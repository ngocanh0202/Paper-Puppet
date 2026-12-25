import { mkdtemp, readFile, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { share } from '../src/server/share.ts'
import { startApprovedKit } from './episodeKit.ts'
import { startKit, type Kit } from './kit.ts'

let kit: Kit
let out: string
beforeEach(async () => {
  kit = await startKit()
  out = await mkdtemp(join(tmpdir(), 'pup-share-'))
})
afterEach(() => kit.close())
const report = async () => JSON.parse(await readFile(join(out, 'report.json'), 'utf8'))

test('xuất bảng hình style, nhân vật và thời gian vẽ', async () => {
  const c = await kit.readyCharacter()
  await kit.characters.generateExpression(c.slug, 'so', {})
  await kit.queue.idle()
  await share(kit, out)
  expect((await readdir(out)).sort()).toEqual(['characters.jpg', 'report.json', 'styles.jpg'])
  const { width, height } = await sharp(join(out, 'styles.jpg')).metadata()
  expect(width).toBeGreaterThan(600)
  expect(height).toBeGreaterThan(300)
  expect(await report()).toMatchObject({
    comfy: { ok: true, device: kit.comfy.device.name },
    style: { name: expect.any(String), version: 1 },
    timings: { create: { count: 3 }, 'edit-1ref': { count: 2 } },
    failures: [],
  })
})

test('ComfyUI tắt và chưa có hình vẫn xuất được báo cáo', async () => {
  await kit.comfy.setOnline(false)
  await share(kit, out)
  expect(await readdir(out)).toEqual(['report.json'])
  expect((await report()).comfy.error).toContain('Không nối được ComfyUI')
})

test('ghi lại lỗi vẽ', async () => {
  kit.comfy.failNext('XPU out of memory')
  const [s] = await kit.styles.seed('lich-su-hai')
  await kit.styles.generate('lich-su-hai', s!.id)
  await kit.queue.idle()
  await share(kit, out)
  expect((await report()).failures).toEqual([{ workflow: 'create', error: 'SamplerCustomAdvanced: XPU out of memory' }])
})

test('share ghi results/<slug>.md cho tập đã có kịch bản', async () => {
  await kit.close()
  const ep = await startApprovedKit()
  kit = ep
  await ep.episodes.create('lich-su-hai', { title: 'Chưa viết', topic: 'x' })
  expect(await share(ep, out)).toEqual(['bach-dang.md', 'report.json'])
  expect(await readFile(join(out, 'bach-dang.md'), 'utf8')).toContain('Nước bắt đầu rút.')
})
