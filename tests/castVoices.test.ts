import { afterEach, beforeEach, expect, test } from 'vitest'
import { createApp } from '../src/server/app.ts'
import { mapVoice, type Names } from '../src/server/transfer/names.ts'
import { NARRATOR } from '../src/shared/episode.ts'
import { startApprovedKit, type EpisodeKit } from './episodeKit.ts'
import { startFakeTts, type FakeTts } from './fakeTts.ts'
import { voicesInUse } from '../src/shared/voice.ts'
import { sound } from './sounds.ts'

/** Mỗi nhân vật một giọng: app nhớ, và đọc câu nào cũng tự đúng giọng của người nói. */
const SOLDIER = 'linh-nam-han'
let tts: FakeTts
let kit: EpisodeKit
beforeEach(async () => {
  tts = await startFakeTts()
  kit = await startApprovedKit({ voiceUrl: tts.url })
})
afterEach(async () => {
  await kit.close()
  await tts.close()
})
const view = () => kit.voice.get(kit.slug)
const assign = async (voices: Record<string, string | null>) => kit.speech.assign(kit.slug, voices, (await view()).rev)
const speak = async (how: Parameters<typeof kit.speech.add>[1] = {}) => {
  const { queued } = await kit.speech.add(kit.slug, how)
  await kit.speech.idle()
  return queued
}
const heardBy = async () => Object.fromEntries((await view()).lines.map((l) => [l.speaker, l.takes.at(-1)?.voice]))

test('đọc cả tập một lần: ai nói câu nào thì đúng giọng người đó', async () => {
  await assign({ [NARRATOR]: 'Xuân Vĩnh', [SOLDIER]: 'Mai Anh' })
  expect((await view()).voices).toEqual({ [NARRATOR]: 'Xuân Vĩnh', [SOLDIER]: 'Mai Anh' })
  expect(await speak()).toBe(6)
  expect(await heardBy()).toEqual({ [NARRATOR]: 'Xuân Vĩnh', [SOLDIER]: 'Mai Anh' })
})

test('vai chưa chọn giọng thì theo người dẫn chuyện của tập, rồi tới giọng của kênh', async () => {
  await kit.profiles.save('lich-su-hai', { narratorVoice: 'Mai Anh' }, 0)
  const [first] = (await view()).lines.filter((l) => l.speaker === SOLDIER)
  await speak({ lineIds: [first!.lineId] })
  expect(tts.heard.at(-1)!.voice).toBe('Mai Anh')
  await assign({ [NARRATOR]: 'Xuân Vĩnh' })
  await speak({ lineIds: [first!.lineId] })
  expect(tts.heard.at(-1)!.voice).toBe('Xuân Vĩnh')
})

test('ghi rõ voice thì giọng đó thắng, cho lần đọc ấy thôi', async () => {
  await assign({ [SOLDIER]: 'Mai Anh' })
  await speak({ voice: 'Xuân Vĩnh' })
  expect(await heardBy()).toEqual({ [NARRATOR]: 'Xuân Vĩnh', [SOLDIER]: 'Xuân Vĩnh' })
  expect((await view()).voices).toEqual({ [SOLDIER]: 'Mai Anh' })
})

test('còn vai không biết đọc bằng giọng nào thì báo tên vai, không đọc dở dang', async () => {
  await assign({ [SOLDIER]: 'Mai Anh' })
  await expect(kit.speech.add(kit.slug, {})).rejects.toThrow('Chưa chọn giọng đọc')
  expect(kit.speech.waiting).toBe(0)
})

test('đổi giọng một vai rồi đọc lại riêng vai đó; câu chủ kênh tự thu thì để yên', async () => {
  await speak({ voice: 'Xuân Vĩnh' })
  const mine = (await view()).lines.find((l) => l.speaker === SOLDIER)!
  await kit.voice.add(kit.slug, mine.lineId, sound([1, 0.5]), { source: 'record', by: 'owner' })
  await assign({ [SOLDIER]: 'Mai Anh' })
  expect(await speak({ speakers: [SOLDIER] })).toBe(2)
  const { lines } = await view()
  const using = (l: (typeof lines)[number]) => l.takes.find((t) => t.id === l.chosen)!
  expect(lines.filter((l) => l.speaker === SOLDIER && l.lineId !== mine.lineId).map((l) => using(l).voice)).toEqual(['Mai Anh', 'Mai Anh'])
  expect(lines.filter((l) => l.speaker === NARRATOR).every((l) => l.takes.length === 1)).toBe(true)
  expect(using(lines.find((l) => l.lineId === mine.lineId)!).source).toBe('record')
  // Đã đúng giọng cả rồi thì không đọc thêm.
  expect(await speak({ speakers: [SOLDIER] })).toBe(0)
  await expect(kit.speech.add(kit.slug, { speakers: ['ai-do'] })).rejects.toThrow('ai-do')
})

test('biết mỗi vai đang dùng giọng nào, để tập đọc từ trước ghi lại được', async () => {
  expect(voicesInUse((await view()).lines)).toEqual({})
  const { lines } = await view()
  const own = lines.filter((l) => l.speaker === SOLDIER).map((l) => l.lineId)
  await speak({ voice: 'Xuân Vĩnh' })
  await speak({ lineIds: own.slice(0, 2), voice: 'Mai Anh' })
  expect(voicesInUse((await view()).lines)).toEqual({ [NARRATOR]: 'Xuân Vĩnh', [SOLDIER]: 'Mai Anh' })
})

test('null là bỏ giọng riêng; vai lạ, giọng lạ, rev cũ bị từ chối', async () => {
  const { rev } = await view()
  await assign({ [SOLDIER]: 'Mai Anh' })
  await expect(kit.speech.assign(kit.slug, { [SOLDIER]: 'Xuân Vĩnh' }, rev)).rejects.toThrow()
  await expect(assign({ 'ai-do': 'Mai Anh' })).rejects.toThrow('ai-do')
  await expect(assign({ [SOLDIER]: 'Ma' })).rejects.toThrow('Không có giọng "Ma"')
  expect((await assign({ [SOLDIER]: null })).voices).toEqual({})
})

test('bản hình khác của một người dùng chung giọng với người gốc', async () => {
  await kit.script.addCast(kit.slug, [{ slug: 'linh-mac-giap', name: 'Lính Mặc Giáp', of: SOLDIER }])
  expect((await assign({ 'linh-mac-giap': 'Mai Anh' })).voices).toEqual({ [SOLDIER]: 'Mai Anh' })
})

test('chọn giọng là việc của chủ kênh; tập tự động thì agent chọn được, trừ vai chủ kênh đã chọn', async () => {
  const app = createApp(kit)
  const send = async (voices: object, headers: Record<string, string> = {}) =>
    app.inject({ method: 'POST', url: `/api/episodes/${kit.slug}/voice/cast`, payload: { voices, rev: (await view()).rev }, headers })
  const agent = { 'x-paper-puppet-actor': 'agent' }
  expect((await send({ [SOLDIER]: 'Mai Anh' }, agent)).statusCode).toBe(403)
  expect((await send({ [SOLDIER]: 'Mai Anh' }, { ...agent, 'x-paper-puppet-owner-said': encodeURIComponent('chọn giọng đi') })).json().voices).toEqual({ [SOLDIER]: 'Mai Anh' })
  await kit.auto.set(kit.slug, true)
  expect((await send({ [NARRATOR]: 'Xuân Vĩnh' }, agent)).statusCode).toBe(200)
  expect((await send({ [NARRATOR]: 'Mai Anh' }, agent)).statusCode).toBe(200)
  expect((await send({ [SOLDIER]: 'Xuân Vĩnh' }, agent)).json().error).toContain('chủ kênh')
  await app.close()
})

test('nhận tập mà nhân vật phải đổi tên: giọng đi theo tên mới, người dẫn chuyện giữ nguyên', () => {
  const same = (x: string) => x
  const names: Names = { character: (x) => `${x}-2`, background: same, prop: same, sound: same, turn: same, gesture: same }
  expect(mapVoice({ rev: 1, lines: {}, voices: { [NARRATOR]: 'A', [SOLDIER]: 'B' } }, names).voices).toEqual({ [NARRATOR]: 'A', 'linh-nam-han-2': 'B' })
  expect(mapVoice({ rev: 1, lines: {} }, names)).toEqual({ rev: 1, lines: {} })
})
