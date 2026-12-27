import { afterEach, beforeEach, expect, test } from 'vitest'
import { createApp } from '../src/server/app.ts'
import { InvalidError } from '../src/server/errors.ts'
import { TtsClient } from '../src/server/tts.ts'
import { startApprovedKit, type EpisodeKit } from './episodeKit.ts'
import { startFakeTts, type FakeTts } from './fakeTts.ts'
import { sound } from './sounds.ts'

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
const lines = async () => (await kit.voice.get(kit.slug)).lines
const speak = async (lineIds?: string[], voice = 'Mai Anh') => {
  const { queued } = await kit.speech.add(kit.slug, { lineIds, voice })
  await kit.speech.idle()
  return queued
}
const rewriteFirst = async (text: string) => {
  const s = (await kit.script.get(kit.slug))!
  await kit.script.editLines(kit.slug, s.beats[0]!.id, s.beats[0]!.lines.map((l, i) => (i ? l : { ...l, text })), s.rev)
}

test('đọc mọi câu còn thiếu hoặc đã cũ, bỏ qua câu đã có giọng', async () => {
  const [first] = await lines()
  await kit.voice.add(kit.slug, first!.lineId, sound([1, 0.5]), { source: 'record', by: 'owner' })
  expect(await speak()).toBe(5)
  expect((await lines()).map((l) => l.takes.map((t) => t.source))).toEqual([['record'], ...Array(5).fill(['vieneu'])])
  expect((await lines())[1]!.takes[0]).toMatchObject({ voice: 'Mai Anh', seconds: expect.closeTo(0.5, 1) })
  expect(await speak()).toBe(0)
  await rewriteFirst('Lời mới.')
  expect(await speak()).toBe(1)
  // Bản thu của chủ kênh vẫn được giữ, và không đọc lại mãi câu đó.
  expect((await lines())[0]!.stale).toBe(true)
  expect(await speak()).toBe(0)
})

test('429 thì chờ rồi đọc tiếp; một câu lỗi thì các câu khác vẫn xong, lỗi được liệt kê, đọc lại thì hết lỗi', async () => {
  tts.answer(429, 429, 500)
  const all = await lines()
  await speak()
  expect((await lines()).map((l) => l.takes.length)).toEqual([0, 1, 1, 1, 1, 1])
  expect(await kit.speech.status()).toMatchObject({ online: true, waiting: 0, failed: [{ slug: kit.slug, lineId: all[0]!.lineId, error: expect.stringContaining('server busy') }] })
  await speak()
  expect((await kit.speech.status()).failed).toEqual([])
})

test('lời đổi trong lúc đang đọc: bản thu cuối cùng khớp lời mới', async () => {
  tts.answer(() => rewriteFirst('Lời mới tinh.'))
  await speak([(await lines())[0]!.lineId])
  expect(tts.heard.at(-1)!.input).toBe('Lời mới tinh.')
  expect((await lines())[0]).toMatchObject({ stale: false, takes: { length: 1 } })
})

test('hủy: câu đang chờ không được đọc nữa, và chưa có giọng nào bị thêm', async () => {
  let release = () => {}
  tts.answer(() => new Promise((r) => (release = r)))
  await kit.speech.add(kit.slug, { voice: 'Mai Anh' })
  await expect.poll(() => tts.heard.length).toBe(1)
  expect((await kit.speech.status()).waiting).toBe(6)
  kit.speech.cancel()
  release()
  await kit.speech.idle()
  expect((await lines()).every((l) => !l.takes.length)).toBe(true)
  expect(await kit.speech.status()).toMatchObject({ waiting: 0, failed: [] })
})

test('không ghi giọng thì dùng giọng trong hồ sơ kênh; chưa có thì báo; giọng lạ bị từ chối ngay', async () => {
  await expect(kit.speech.add(kit.slug, {})).rejects.toThrow('Chưa chọn giọng')
  await expect(kit.speech.add(kit.slug, { voice: 'Ma' })).rejects.toThrow('Không có giọng "Ma"')
  await kit.profiles.save('lich-su-hai', { narratorVoice: 'Xuân Vĩnh' }, 0)
  await kit.speech.add(kit.slug, { lineIds: [(await lines())[0]!.lineId] })
  await kit.speech.idle()
  expect(tts.heard[0]!.voice).toBe('Xuân Vĩnh')
})

test('dịch vụ tắt: trạng thái ghi rõ, gửi đọc thì 503 và chỉ cách bật', async () => {
  await tts.close()
  const app = createApp(kit)
  expect((await app.inject('/api/tts')).json()).toMatchObject({ online: false, voices: [] })
  const res = await app.inject({ method: 'POST', url: `/api/episodes/${kit.slug}/voice/speak`, payload: { voice: 'Mai Anh' } })
  expect([res.statusCode, res.json().error]).toEqual([503, expect.stringContaining('Bật giọng AI')])
  await app.close()
})

test.each(['https://api.vieneu.io', 'http://8.8.8.8:8100', 'http://192.168.evil.com', 'http://10.evil.com'])('địa chỉ ngoài %s bị từ chối', (url) => {
  expect(() => new TtsClient(url)).toThrow(InvalidError)
})
test.each(['http://127.0.0.1:8100', 'http://localhost:8100', 'http://192.168.1.20:8100', 'http://10.0.0.5:1', 'http://172.20.0.2:1'])('địa chỉ nội bộ %s dùng được', (url) => {
  expect(() => new TtsClient(url)).not.toThrow()
})
