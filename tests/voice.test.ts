import { afterEach, beforeEach, expect, test } from 'vitest'
import { createApp } from '../src/server/app.ts'
import { toWav } from '../src/server/audio.ts'
import { InvalidError, NotFoundError } from '../src/server/errors.ts'
import { ConflictError } from '../src/server/store.ts'
import { startApprovedKit, type EpisodeKit } from './episodeKit.ts'
import { sound } from './sounds.ts'

let kit: EpisodeKit
let line: { id: string; text: string }
beforeEach(async () => {
  kit = await startApprovedKit()
  line = (await kit.script.get(kit.slug))!.beats[0]!.lines[0]!
})
afterEach(() => kit.close())
const beep = (seconds = 1) => sound([seconds, 0.5])
const add = (seconds: number, source: 'record' | 'upload' | 'vieneu', by: 'owner' | 'agent' = source === 'record' ? 'owner' : 'agent') =>
  kit.voice.add(kit.slug, line.id, beep(seconds), { source, by })
const view = async () => (await kit.voice.get(kit.slug)).lines.find((l) => l.lineId === line.id)!
const rewrite = async (text: string) => {
  const s = (await kit.script.get(kit.slug))!
  await kit.script.editLines(kit.slug, s.beats[0]!.id, s.beats[0]!.lines.map((l) => (l.id === line.id ? { ...l, text } : l)), s.rev)
}

test('cắt im lặng hai đầu, đo độ dài và độ to, miệng có lúc mở lúc đóng', async () => {
  const { wav, seconds, peakDb, mouth } = await toWav(sound([0.5, 0], [0.5, 0.5], [0.2, 0], [0.3, 0.5], [0.5, 0]))
  expect(seconds).toBeGreaterThan(0.95)
  expect(seconds).toBeLessThan(1.1)
  expect(peakDb).toBeCloseTo(-6, 0)
  expect(wav.readUInt32LE(24)).toBe(48_000)
  expect(wav.length).toBe(44 + Math.round(seconds * 48_000) * 2)
  expect(mouth).toHaveLength(Math.ceil(seconds * 15))
  expect(mouth).toMatch(/1.*0{2}.*1/)
})

test('sửa lời sau khi thu: báo cũ, bản thu và lựa chọn còn nguyên; sửa khoảng trắng thì không', async () => {
  await add(1, 'record')
  const before = await view()
  expect(before).toMatchObject({ stale: false, chosen: before.takes[0]!.id, seconds: expect.closeTo(1, 1) })
  await rewrite(` ${line.text}  `)
  expect((await view()).stale).toBe(false)
  await rewrite('Lời khác hẳn.')
  expect(await view()).toMatchObject({ stale: true, chosen: before.chosen, takes: [{ id: before.chosen }] })
})

test('lời lúc bấm thu khác lời hiện tại thì báo cũ ngay', async () => {
  await kit.voice.add(kit.slug, line.id, beep(), { source: 'record', by: 'owner', text: 'Lời trước khi sửa' })
  expect((await view()).stale).toBe(true)
})

test('chủ kênh đã thu thì giọng AI hay file của agent thêm sau không giành chỗ, kể cả khi bản thu đã cũ', async () => {
  await add(1, 'record')
  const { chosen } = await view()
  await add(1, 'vieneu')
  await add(1, 'upload')
  await rewrite('Lời khác.')
  await add(1, 'vieneu')
  expect(await view()).toMatchObject({ chosen, takes: { length: 4 } })
  await add(1, 'upload', 'owner')
  expect((await view()).chosen).toBe((await view()).takes[4]!.id)
})

test('giọng AI thay giọng AI cũ, nhưng không thay bản chủ kênh đã tự chọn', async () => {
  await add(1, 'vieneu')
  await add(1, 'vieneu')
  const { takes, chosen } = await view()
  expect(chosen).toBe(takes[1]!.id)
  const { rev } = await kit.voice.get(kit.slug)
  await kit.voice.choose(kit.slug, line.id, takes[0]!.id, rev)
  await expect(kit.voice.choose(kit.slug, line.id, takes[1]!.id, rev)).rejects.toThrow(ConflictError)
  await add(1, 'vieneu')
  expect((await view()).chosen).toBe(takes[0]!.id)
  await rewrite('Lời khác.')
  await add(1, 'vieneu')
  expect((await view()).chosen).not.toBe(takes[0]!.id)
})

test.each([
  ['file hỏng', () => Buffer.from('không phải tiếng'), 'Không đọc được'],
  ['im lặng', () => sound([1, 0]), 'Không nghe thấy tiếng'],
  ['dài 61 giây', () => beep(61), '60 giây'],
  ['trống', () => Buffer.alloc(0), 'Không đọc được'],
])('%s → báo rõ, không có bản thu nào được thêm', async (_name, audio, message) => {
  const failed = kit.voice.add(kit.slug, line.id, audio(), { source: 'record', by: 'owner' })
  await expect(failed).rejects.toThrow(InvalidError)
  await expect(failed).rejects.toThrow(message)
  expect((await view()).takes).toEqual([])
  expect(await kit.store.list(`episodes/${kit.slug}/voice`)).toEqual([])
})

test('câu không có trong kịch bản → NotFoundError; chưa có giọng thì thời lượng là ước tính', async () => {
  await expect(kit.voice.add(kit.slug, 'ma', beep(), { source: 'record', by: 'owner' })).rejects.toThrow(NotFoundError)
  const v = await kit.voice.get(kit.slug)
  expect(v.lines).toHaveLength(6)
  expect(v.seconds).toBeCloseTo((await kit.script.get(kit.slug))!.seconds, 5)
})

test('trang gửi file lên, nghe lại được từng đoạn khi trình duyệt hỏi Range; file quá lớn báo bằng tiếng Việt', async () => {
  const app = createApp(kit)
  const url = `/api/episodes/${kit.slug}/voice/${line.id}/takes`
  const headers = { 'content-type': 'application/octet-stream' }
  const sent = await app.inject({ method: 'POST', url: `${url}?source=record&text=${encodeURIComponent(line.text)}`, headers, payload: beep() })
  expect(sent.statusCode).toBe(200)
  const [take] = sent.json().lines[0].takes
  expect(take).toMatchObject({ source: 'record', text: line.text })
  const part = await app.inject({ url: `/media/${take.file}`, headers: { range: 'bytes=0-99' } })
  expect([part.statusCode, part.headers['content-type'], part.rawPayload.length]).toEqual([206, 'audio/wav', 100])
  expect((await app.inject({ url: `/media/episodes/${kit.slug}/script.json` })).statusCode).toBe(404)
  const huge = await app.inject({ method: 'POST', url, headers, payload: Buffer.alloc(21_000_000) })
  expect([huge.statusCode, huge.json().error]).toEqual([413, expect.stringContaining('quá lớn')])
  await app.close()
})
