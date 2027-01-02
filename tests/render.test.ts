import { existsSync } from 'node:fs'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ffmpeg, mixAudio, probe, wavFile } from '../src/server/audio.ts'
import { createApp } from '../src/server/app.ts'
import { serve } from '../src/server/serve.ts'
import { createServices } from '../src/server/services.ts'
import { mutate } from '../src/server/assets.ts'
import { RenderSchema } from '../src/shared/render.ts'
import { FPS } from '../src/shared/timeline.ts'
import { scene, startApprovedKit, type EpisodeKit } from './episodeKit.ts'
import { sound } from './sounds.ts'

// Phần nén hình nhường CPU cho việc khác, nên lúc cả bộ test cùng chạy thì lâu hơn bình thường.
vi.setConfig({ testTimeout: 60_000 })
let kit: EpisodeKit
beforeEach(async () => {
  kit = await startApprovedKit()
  const { id, lines } = (await kit.script.get(kit.slug))!.beats[0]!
  await kit.board.propose(kit.slug, id, lines.map((l) => scene([l.id])))
  await kit.voice.add(kit.slug, lines[0]!.id, sound([0.6, 0.5]), { source: 'record', by: 'owner' })
  await kit.voice.add(kit.slug, lines[1]!.id, sound([0.5, 0.5]), { source: 'record', by: 'owner' })
  await kit.timeline.build(kit.slug)
})
afterEach(() => kit.close())
const start = (opts: { draft?: boolean; shortId?: string } = {}) => kit.renders.start(kit.slug, { draft: true, width: opts.shortId ? 180 : 320, ...opts })
const only = async () => (await kit.renders.list(kit.slug))[0]!
const files = async () => (await kit.store.list(`episodes/${kit.slug}/renders`)).filter((f) => !f.endsWith('.json'))
const frameAt = (file: string, t: number) => ffmpeg(['-ss', String(t), '-i', file, '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'png', '-'])
/** Mẫu tiếng mono 48 kHz của một file. */
async function samples(file: string): Promise<Int16Array> {
  const raw = await ffmpeg(['-i', file, '-ac', '1', '-ar', '48000', '-f', 's16le', '-'])
  return new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
}
const firstLoud = (pcm: Int16Array) => pcm.findIndex((v) => Math.abs(v) > 3000) / 48_000

test('MP4 ngang: đúng cỡ, 30 hình/giây, có tiếng, đủ khung, khung giữa khớp bản xem trước', async () => {
  await start()
  await kit.renders.idle()
  const render = await only()
  expect(render).toMatchObject({ state: 'done', progress: 1, draft: true, outdated: false })
  const file = kit.store.mediaPath(render.file!)
  const info = await probe(file)
  const { seconds } = (await kit.timeline.get(kit.slug))!
  expect(info).toMatchObject({ width: 320, height: 180, fps: 30, audio: true, frames: Math.round(seconds * FPS) })
  expect(info.seconds).toBeCloseTo(seconds, 0)
  expect(Math.abs(info.seconds - seconds)).toBeLessThan(0.1)
  expect(await files()).toEqual([`${render.id}.mp4`])
  // So với khung xem trước ở cùng thời điểm, giữa cảnh hai.
  const t = Math.round(seconds * 0.7 * FPS) / FPS
  const [a, b] = await Promise.all([frameAt(file, t), kit.frames.snapshot(kit.slug, { at: t, width: 320 })].map(async (x) => sharp(await x).removeAlpha().raw().toBuffer()))
  expect(a!.length).toBe(b!.length)
  expect(a!.reduce((sum, v, i) => sum + Math.abs(v - b![i]!), 0) / a!.length).toBeLessThan(6)
  // Tiếng bắt đầu cùng câu đầu.
  expect(firstLoud(await samples(file))).toBeLessThan(0.1)
})

test('nhiều đoạn ghép lại: không mất, không lặp khung', async () => {
  const plain = await kit.renders.start(kit.slug, { draft: true, width: 320 }, { chunkSeconds: 0.5 })
  await kit.renders.idle()
  const { seconds } = (await kit.timeline.get(kit.slug))!
  const file = kit.store.mediaPath((await only()).file!)
  expect(plain.state).toBe('waiting')
  expect((await probe(file)).frames).toBe(Math.round(seconds * FPS))
  // Hai khung ngay ở hai bên ranh giới đoạn 1 và 2 khớp với bản xem trước.
  for (const frame of [14, 15]) {
    const [a, b] = await Promise.all([frameAt(file, frame / FPS), kit.frames.snapshot(kit.slug, { at: frame / FPS, width: 320 })].map(async (x) => sharp(await x).removeAlpha().raw().toBuffer()))
    expect(a!.reduce((sum, v, i) => sum + Math.abs(v - b![i]!), 0) / a!.length).toBeLessThan(6)
  }
})

test('short xuất dọc, chỉ gồm câu được chọn', async () => {
  const { lines } = (await kit.script.get(kit.slug))!.beats[0]!
  const { shorts } = await kit.shorts.propose(kit.slug, { title: 'Ngắn', lineIds: [lines[1]!.id] })
  await start({ shortId: shorts[0]!.id })
  await kit.renders.idle()
  const { file, seconds } = await only()
  expect(await probe(kit.store.mediaPath(file!))).toMatchObject({ width: 180, height: 320 })
  expect(seconds).toBeLessThan((await kit.timeline.get(kit.slug))!.seconds - 0.5)
})

test('trộn tiếng: tiếng đặt ở giây 1 nằm ở giây 1, âm lượng và mờ dần có tác dụng, độ dài đúng', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pup-mix-'))
  const tone = join(dir, 'a.wav')
  const pcm = Int16Array.from({ length: 48_000 }, (_, i) => Math.round(Math.sin((i / 48_000) * 2 * Math.PI * 440) * 16_000))
  await writeFile(tone, wavFile(Buffer.from(pcm.buffer)))
  const peak = (all: Int16Array, from: number, to: number) => all.subarray(from * 48_000, to * 48_000).reduce((m, v) => Math.max(m, Math.abs(v)), 0)
  const out = join(dir, 'out.m4a')
  await mixAudio([
    { file: tone, at: 1, offset: 0, duration: 0.5, gain: () => 1 },
    { file: tone, at: 2, offset: 0, duration: 1, gain: (t) => 1 - t },
  ], 3.5, out)
  const all = await samples(out)
  expect(all.length / 48_000).toBeCloseTo(3.5, 1)
  expect(Math.abs(firstLoud(all) - 1)).toBeLessThan(0.05)
  expect(peak(all, 1.6, 1.9)).toBeLessThan(300)
  expect(peak(all, 2.8, 2.95)).toBeLessThan(peak(all, 2.05, 2.2) * 0.5)
  expect(peak(all, 0, 3.5)).toBeLessThanOrEqual(32_767 * 0.92)
})

test('hình chưa duyệt chặn bản thật nhưng không chặn bản nháp; lời, cảnh chưa duyệt chỉ cảnh báo', async () => {
  const check = await kit.renders.check(kit.slug)
  expect(check.blockers.map((b) => b.message)).toEqual([expect.stringContaining('Nền "Cửa sông Bạch Đằng"')])
  const warned = check.warnings.map((w) => w.message).join('\n')
  expect(warned).toContain('4 câu chưa nằm trong cảnh nào')
  expect(warned).toContain('cảnh chưa duyệt')
  await expect(start({ draft: false })).rejects.toThrow('Cọc gỗ')
  expect(warned).toContain('Video dừng đột ngột')
  const { timeline } = (await kit.timeline.get(kit.slug))!
  await kit.timeline.edit(kit.slug, [{ sceneId: timeline.scenes.at(-1)!.id, track: 'fx', set: { ref: 'khep-man', start: 0 } }], timeline.rev, 'agent')
  expect((await kit.renders.check(kit.slug)).warnings.map((w) => w.message).join()).not.toContain('Video dừng đột ngột')
  expect(await kit.renders.list(kit.slug)).toEqual([])
})

test('cảnh báo giọng: câu thiếu giọng, giọng đã cũ, giọng không được kiếm tiền', async () => {
  const s = (await kit.script.get(kit.slug))!
  const { id, lines } = s.beats[1]!
  await kit.board.propose(kit.slug, id, [scene(lines.map((l) => l.id))])
  await kit.voice.add(kit.slug, lines[0]!.id, sound([0.5, 0.5]), { source: 'omnivoice', by: 'agent', nonCommercial: true })
  await kit.timeline.build(kit.slug)
  await kit.script.editLines(kit.slug, s.beats[0]!.id, s.beats[0]!.lines.map((l, i) => (i ? l : { ...l, text: 'Khác' })), s.rev)
  const warned = (await kit.renders.check(kit.slug)).warnings.map((w) => w.message).join('\n')
  expect(warned).toContain('Có 1 câu dùng giọng không được phép kiếm tiền')
  expect(warned).toContain('1 câu chưa có giọng')
  expect(warned).toContain('1 câu có giọng đã cũ')
  expect(warned).toContain('Timeline đã cũ')
})

test('sửa timeline sau khi xuất: bản xuất vẫn còn và được ghi là đã cũ', async () => {
  await start()
  await kit.renders.idle()
  const { timeline: t } = (await kit.timeline.get(kit.slug))!
  await kit.timeline.edit(kit.slug, [{ sceneId: t.scenes[0]!.id, tail: 1 }], t.rev, 'owner')
  expect(await only()).toMatchObject({ state: 'done', outdated: true })
})

test('hủy giữa chừng và hủy bản đang chờ: không có file nào sót lại', async () => {
  const first = await start()
  const second = await start()
  await expect.poll(async () => (await kit.renders.list(kit.slug)).find((r) => r.id === first.id)!.state, { timeout: 10_000 }).toBe('running')
  await kit.renders.cancel(kit.slug, second.id)
  await kit.renders.cancel(kit.slug, first.id)
  await kit.renders.idle()
  expect((await kit.renders.list(kit.slug)).map((r) => r.state)).toEqual(['cancelled', 'cancelled'])
  expect(await files()).toEqual([])
})

test('hình bị hỏng giữa chừng: báo lỗi, không có file .mp4', async () => {
  await kit.lockedStyle()
  const item = await kit.library.create('lich-su-hai', 'prop', { name: 'cọc gỗ', description: 'stake' })
  await kit.library.draw('prop', item.slug, { count: 1 })
  await kit.queue.idle()
  const { options, rev } = await kit.library.get('prop', item.slug)
  await kit.library.review('prop', item.slug, options[0]!.id, 'approved', rev)
  await writeFile(kit.store.mediaPath(options[0]!.cutoutFile!), 'hỏng')
  await start()
  await kit.renders.idle()
  expect(await only()).toMatchObject({ state: 'failed', error: expect.any(String) })
  expect(await files()).toEqual([])
})

test('server khởi động lại: bản đang xuất thành lỗi, file dở bị xóa', async () => {
  await start()
  await kit.renders.idle()
  const { id } = await only()
  const path = `episodes/${kit.slug}/renders/${id}`
  const saved = (await kit.store.read(`${path}.json`, { parse: (x: any) => x } as any)) as any
  await kit.store.write(`${path}.json`, { ...saved, state: 'running', file: undefined }, saved.rev)
  const part = kit.store.mediaPath(`${path}.part.mp4`)
  await writeFile(part, 'dở')
  const again = createServices({ settings: kit.settings })
  await again.renders.recover()
  expect((await again.renders.list(kit.slug))[0]).toMatchObject({ state: 'failed', error: expect.stringContaining('Server đã tắt giữa chừng') })
  expect(existsSync(part)).toBe(false)
})

test('hủy ngay sau khi bấm xuất, ở bất kỳ thời điểm nào: không bản nào kẹt ở "Đang xuất"', async () => {
  for (const ms of [0, 1, 3, 5]) {
    const { id } = await start()
    await new Promise((r) => setTimeout(r, ms))
    await kit.renders.cancel(kit.slug, id)
    await kit.renders.idle()
    expect((await only()).state).toBe('cancelled')
  }
})

test('mở server lần thứ hai trên cùng dữ liệu: báo cổng bận, bản đang xuất không bị hỏng', async () => {
  const url = await serve(createApp(kit), async () => {}, 0)
  await start()
  const second = createServices({ settings: kit.settings })
  await expect(serve(createApp(second), second.start, Number(new URL(url).port))).rejects.toThrow('EADDRINUSE')
  await kit.renders.idle()
  expect((await only()).state).toBe('done')
})

test('server chỉ trả lời sau khi khởi động xong', async () => {
  let ready = false
  const app = createApp(kit)
  const url = await serve(app, async () => { await new Promise((r) => setTimeout(r, 200)); ready = true }, 0)
  await fetch(`${url}/api/meta`)
  expect(ready).toBe(true)
  await app.close()
})

test('short cắt từ cảnh sau: nhạc bắt đầu ở cảnh trước không theo sang thì phải báo', async () => {
  const [music] = await kit.sounds.add(sound([5, 0.5]), { name: 'Trống trận', source: 'tự làm', license: 'CC0' })
  const { timeline } = (await kit.timeline.get(kit.slug))!
  await kit.timeline.edit(kit.slug, [{ sceneId: timeline.scenes[0]!.id, track: 'sound', set: { start: 0, duration: 5, ref: music!.id } }], timeline.rev, 'owner')
  const line = (i: number) => timeline.scenes[i]!.clips.find((c) => c.track === 'voice')!.ref!
  const add = async (ref: string) => (await kit.shorts.propose(kit.slug, { title: 'Ngắn', lineIds: [ref] })).shorts.at(-1)!.id
  const messages = async (id: string) => (await kit.renders.check(kit.slug, id)).warnings.map((w) => w.message).join()
  expect(await messages(await add(line(1)))).toContain('Trống trận')
  expect(await messages(await add(line(0)))).not.toContain('Trống trận')
})

test('xóa các bản nháp đã xuất từ trước: mất cả file lẫn dòng trong danh sách, bản thật và bản đang xuất còn nguyên', async () => {
  for (let i = 0; i < 3; i++) await start()
  await kit.renders.idle()
  const [real, done, stopped] = await kit.renders.list(kit.slug)
  const path = (id: string) => `episodes/${kit.slug}/renders/${id}.json`
  const change = (id: string, to: object) => mutate(kit.store, path(id), RenderSchema, (r) => void Object.assign(r, to))
  await change(real!.id, { draft: false })
  await change(stopped!.id, { state: 'cancelled' })
  const running = await start()
  expect(await kit.renders.removeDrafts()).toEqual({ removed: 2, bytes: expect.any(Number), kept: 0 })
  expect((await kit.renders.list(kit.slug)).map((r) => r.id).sort()).toEqual([real!.id, running.id].sort())
  expect(await files()).toContain(`${real!.id}.mp4`)
  expect(await files()).not.toContain(`${done!.id}.mp4`)
  await kit.renders.idle()
  expect((await kit.renders.list(kit.slug)).find((r) => r.id === running.id)!.state).toBe('done')
  expect(await kit.renders.removeDrafts('tap-khac')).toMatchObject({ removed: 0 })
  expect(await kit.renders.removeDrafts(kit.slug)).toMatchObject({ removed: 1 })
  expect((await kit.renders.list(kit.slug)).map((r) => r.id)).toEqual([real!.id])
})
