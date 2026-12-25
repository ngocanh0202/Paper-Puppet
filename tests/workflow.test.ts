import { afterEach, beforeEach, expect, test } from 'vitest'
import { ComfyClient } from '../src/server/comfy/client.ts'
import { buildGraph, doctor } from '../src/server/comfy/workflow.ts'
import { startFakeComfy, type FakeComfy } from './fakeComfy.ts'
import { objectInfo } from './objectInfo.ts'

const params = { prompt: 'một ông tướng', seed: 42, width: 832, height: 1216, refs: [] as string[] }
let comfy: FakeComfy
let client: ComfyClient

beforeEach(async () => {
  comfy = await startFakeComfy()
  comfy.objectInfo = objectInfo()
  client = new ComfyClient(comfy.url, 'test')
})
afterEach(() => comfy.close())

test('điền prompt, seed, kích thước vào đúng node', async () => {
  const g = await buildGraph('create', { ...params, width: 640, height: 960 })
  expect(g.pos!.inputs.text).toBe('một ông tướng')
  expect(g.noise!.inputs.noise_seed).toBe(42)
  expect(g.latent!.inputs).toMatchObject({ width: 640, height: 960 })
  expect(g.sigmas!.inputs).toMatchObject({ width: 640, height: 960 })
})

test('edit-2ref nối đủ hai hình vào cả positive và negative', async () => {
  const g = await buildGraph('edit-2ref', { ...params, refs: ['a.png', 'b.png'] })
  const imagesReaching = (nodeId: string): unknown[] =>
    Object.values(g[nodeId]!.inputs).flatMap((v) => (Array.isArray(v) ? imagesReaching(v[0]) : []))
      .concat(g[nodeId]!.class_type === 'LoadImage' ? [g[nodeId]!.inputs.image] : [])
  for (const side of ['positive', 'negative']) {
    expect(imagesReaching((g.guider!.inputs[side] as string[])[0]!).sort()).toEqual(['a.png', 'b.png'])
  }
})

test('sai số lượng hình tham chiếu thì báo rõ', async () => {
  await expect(buildGraph('edit-2ref', { ...params, refs: ['a.png'] })).rejects.toThrow('cần 2 hình tham chiếu, nhận 1')
})

test('workflow lạ thì báo tên', async () => {
  await expect(buildGraph('khong-co', params)).rejects.toThrow('Không có workflow "khong-co"')
})

test('buildGraph không giữ lại giá trị của lần gọi trước', async () => {
  const first = await buildGraph('create', params)
  await buildGraph('create', { ...params, prompt: 'khác' })
  expect(first.pos!.inputs.text).toBe('một ông tướng')
})

test.each([['create', 0], ['edit-1ref', 1], ['edit-2ref', 2]] as const)('mọi liên kết trong %s trỏ tới node có thật', async (name, n) => {
  const g = await buildGraph(name, { ...params, refs: Array(n).fill('a.png') })
  const links = Object.values(g).flatMap((node) => Object.values(node.inputs)).filter(Array.isArray)
  expect(links.length).toBeGreaterThan(8)
  for (const [id] of links) expect(g).toHaveProperty(id)
})

test('doctor đạt khi đủ node, model và có card', async () => {
  expect(await doctor(client)).toEqual({ ok: true, device: comfy.device.name, vramTotalGb: 12, problems: [] })
})

test('doctor nêu đúng tên node và model thiếu', async () => {
  delete comfy.objectInfo.ReferenceLatent
  comfy.objectInfo.UNETLoader = { input: { required: { unet_name: [['khac.safetensors']], weight_dtype: [['default']] } } }
  const report = await doctor(client)
  expect(report.ok).toBe(false)
  expect(report.problems).toHaveLength(2)
  expect(report.problems.join('\n')).toContain('Thiếu node ReferenceLatent')
  expect(report.problems.join('\n')).toMatch(/Thiếu model flux-2-klein-4b-fp8\.safetensors.*diffusion_models.*https:/)
})

test('doctor báo khi thiết bị là cpu', async () => {
  comfy.device = { name: 'cpu', type: 'cpu', vram_total: 32 * 2 ** 30, vram_free: 0 }
  expect((await doctor(client)).problems.join()).toContain('ComfyUI đang chạy bằng CPU')
})

test('doctor báo khi input bắt buộc của node không được điền', async () => {
  const info = objectInfo()
  info.VAEDecode.input.required.tile_size = ['INT']
  comfy.objectInfo = info
  expect((await doctor(client)).problems).toEqual(['Node VAEDecode cần thêm tham số "tile_size". Phiên bản ComfyUI này khác với workflow.'])
})
