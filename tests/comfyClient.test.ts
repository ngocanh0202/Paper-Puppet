import { afterEach, beforeEach, expect, test } from 'vitest'
import { ComfyClient, ComfyOfflineError, ComfyRejectedError, type Graph } from '../src/server/comfy/client.ts'
import { REJECTION, startFakeComfy, type FakeComfy } from './fakeComfy.ts'

const graph: Graph = { save: { class_type: 'SaveImage', inputs: {} } }
let comfy: FakeComfy
let client: ComfyClient

beforeEach(async () => {
  comfy = await startFakeComfy()
  client = new ComfyClient(comfy.url, 'test')
})
afterEach(() => comfy.close())

test('gửi graph, chờ xong, tải đúng bytes hình', async () => {
  comfy.setImage(() => Buffer.from([1, 2, 3]))
  comfy.hold(true)
  const id = await client.submit(graph)
  expect(await client.status(id)).toEqual({ state: 'pending' })
  comfy.hold(false)
  const status = await client.status(id)
  if (status.state !== 'done') throw new Error(status.state)
  expect(await client.download(status.files[0]!)).toEqual(Buffer.from([1, 2, 3]))
  expect(comfy.submitted).toEqual([graph])
})

test('tải hình lên trả về tên dùng cho LoadImage', async () => {
  expect(await client.uploadImage('mat.png', Buffer.from('x'))).toBe('mat.png')
  expect(comfy.uploads).toEqual(['mat.png'])
})

test('đọc được card đồ họa', async () => {
  const { version, devices } = await client.systemStats()
  expect(version).toBe('0.45.0')
  expect(devices[0]).toMatchObject({ type: 'xpu', vramTotal: 12 * 2 ** 30 })
})

test('server tắt thì mọi lời gọi báo ComfyOfflineError', async () => {
  await comfy.setOnline(false)
  const calls = [
    client.systemStats(), client.objectInfo(), client.uploadImage('a.png', Buffer.from('')),
    client.submit(graph), client.status('p1'), client.download({ filename: 'a', subfolder: '', type: 'output' }),
  ]
  for (const call of await Promise.allSettled(calls)) {
    expect(call.status === 'rejected' && call.reason).toBeInstanceOf(ComfyOfflineError)
  }
})

test('ComfyUI từ chối graph thì có nodeErrors', async () => {
  const error = await client.submit({}).catch((e) => e)
  expect(error).toBeInstanceOf(ComfyRejectedError)
  expect(error.nodeErrors).toEqual(REJECTION)
  expect(error.message).toContain("UNETLoader: Value not in list, unet_name: 'a.safetensors' not in []")
})

test('promptId lạ là missing', async () => {
  expect(await client.status('khong-co')).toEqual({ state: 'missing' })
})

test('lượt vẽ lỗi trả về lời báo của ComfyUI', async () => {
  comfy.failNext('XPU out of memory')
  const id = await client.submit(graph)
  expect(await client.status(id)).toEqual({ state: 'error', message: 'SamplerCustomAdvanced: XPU out of memory' })
})

test('mất kết nối giữa lúc tải hình cũng là ComfyOfflineError', async () => {
  const id = await client.submit(graph)
  comfy.cutNextDownload()
  await expect(client.download({ filename: `${id}.png`, subfolder: '', type: 'output' })).rejects.toBeInstanceOf(ComfyOfflineError)
})
