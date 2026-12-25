import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createApp } from '../src/server/app.ts'
import { ffmpeg } from '../src/server/audio.ts'
import { scene, startApprovedKit, type EpisodeKit } from './episodeKit.ts'
import { sound } from './sounds.ts'

// Phần nén hình nhường CPU cho việc khác, nên lúc cả bộ test cùng chạy thì lâu hơn bình thường.
vi.setConfig({ testTimeout: 60_000 })
let kit: EpisodeKit
beforeEach(async () => { kit = await startApprovedKit() })
afterEach(() => kit.close())
const from = { name: 'Trống trận', source: 'https://example.com/trong', license: 'CC0' }

test('thêm âm thanh: giữ nguyên độ dài kể cả đoạn lặng, bắt buộc có nguồn và giấy phép', async () => {
  const [made] = await kit.sounds.add(sound([0.5, 0], [1, 0.5]), from)
  expect(made).toMatchObject({ ...from, nonCommercial: false, seconds: expect.closeTo(1.5, 1) })
  expect(await kit.sounds.list()).toEqual([made])
  for (const field of ['name', 'source', 'license']) await expect(kit.sounds.add(sound([1, 0.5]), { ...from, [field]: ' ' })).rejects.toThrow('giấy phép')
  await expect(kit.sounds.add(Buffer.from('không phải tiếng'), from)).rejects.toThrow('Không đọc được')
  for (const license of ['CC BY-NC 4.0', 'Non-commercial', 'phi thương mại']) expect((await kit.sounds.add(sound([0.2, 0.5]), { ...from, license })).at(-1)!.nonCommercial).toBe(true)
  expect(await kit.sounds.list()).toHaveLength(4)
})

test('thêm cùng lúc không mất cái nào; API nhận file thô', async () => {
  await Promise.all([1, 2, 3].map((i) => kit.sounds.add(sound([0.2, 0.5]), { ...from, name: `Tiếng ${i}` })))
  const app = createApp(kit)
  const res = await app.inject({ method: 'POST', url: `/api/sounds?${new URLSearchParams(from)}`, headers: { 'content-type': 'application/octet-stream' }, payload: sound([0.2, 0.5]) })
  expect(res.json()).toHaveLength(4)
  expect((await app.inject({ method: 'POST', url: '/api/sounds?name=x', headers: { 'content-type': 'application/octet-stream' }, payload: sound([0.2, 0.5]) })).statusCode).toBe(400)
  await app.close()
})

test('khối âm thanh có trong file xuất ra; đổi file thì bản cũ thành cũ; giấy phép cấm kiếm tiền thì cảnh báo', async () => {
  const { id: beat, lines } = (await kit.script.get(kit.slug))!.beats[0]!
  await kit.board.propose(kit.slug, beat, [scene(lines.map((l) => l.id))])
  const { timeline } = await kit.timeline.build(kit.slug)
  const [drum] = await kit.sounds.add(sound([1, 0.8]), { ...from, license: 'CC BY-NC' })
  await kit.timeline.edit(kit.slug, [{ sceneId: timeline.scenes[0]!.id, track: 'sound', set: { start: 0, duration: 0.5, ref: drum!.id, volume: 1 } }], timeline.rev, 'owner')
  expect((await kit.frames.assets(kit.slug)).sounds).toEqual({ [drum!.id]: drum!.file })
  expect((await kit.renders.check(kit.slug)).warnings.map((w) => w.message).join()).toContain('Trống trận')
  await kit.renders.start(kit.slug, { draft: true, width: 160 })
  await kit.renders.idle()
  const [render] = await kit.renders.list(kit.slug)
  const raw = await ffmpeg(['-i', kit.store.mediaPath(render!.file!), '-ac', '1', '-ar', '48000', '-f', 's16le', '-'])
  const pcm = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
  const loud = (a: number, b: number) => pcm.slice(a * 48_000, b * 48_000).reduce((m, v) => Math.max(m, Math.abs(v)), 0)
  expect(loud(0.1, 0.4)).toBeGreaterThan(3000)
  expect(loud(0.6, 0.9)).toBeLessThan(300)
})
