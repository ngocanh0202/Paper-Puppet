import { readFile, stat, writeFile } from 'node:fs/promises'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createApp } from '../src/server/app.ts'
import { ConflictError } from '../src/server/store.ts'
import { newestAndDaily } from '../src/server/copies.ts'
import { scene, startApprovedKit, staging, type EpisodeKit } from './episodeKit.ts'
import { startFakeTts, type FakeTts } from './fakeTts.ts'
import { sound } from './sounds.ts'

let kit: EpisodeKit
let tts: FakeTts
let slug: string
let ids: string[]
beforeEach(async () => {
  tts = await startFakeTts()
  kit = await startApprovedKit({ voiceUrl: tts.url })
  slug = kit.slug
  const beat = (await kit.script.get(slug))!.beats[0]!
  ids = beat.lines.map((l) => l.id)
  await kit.board.propose(slug, beat.id, [scene(ids)])
  await kit.voice.add(slug, ids[0]!, sound([1, 0.5]), { source: 'record', by: 'owner' })
  await kit.timeline.build(slug)
})
afterEach(async () => { vi.restoreAllMocks(); await kit.close(); await tts.close() })

const AGENT = { 'x-paper-puppet-actor': 'agent' }
const said = (text: string) => ({ ...AGENT, 'x-paper-puppet-owner-said': encodeURIComponent(text) })
const send = (url: string, body: object = {}, headers: Record<string, string> = {}) =>
  createApp(kit).inject({ method: 'POST', url: `/api/episodes/${slug}/${url}`, headers: { host: '127.0.0.1', ...headers }, payload: body })
const file = (name: string) => kit.store.mediaPath(`episodes/${slug}/${name}`)
const rewrite = async (text: string) => {
  const s = (await kit.script.get(slug))!
  return kit.script.editLines(slug, s.beats[0]!.id, s.beats[0]!.lines.map((l, i) => (i ? l : { ...l, text })), s.rev)
}
const words = async () => (await kit.script.get(slug))!.beats[0]!.lines[0]!.text

test('chụp, sửa, so, rồi lấy lại: lời về như cũ và rev không lùi', async () => {
  const copy = await kit.copies.make(slug, { name: 'Bản tốt', by: 'owner' })
  expect(copy).toMatchObject({ name: 'Bản tốt', by: 'owner' })
  const broken = await rewrite('Lời bị làm hỏng.')
  const diff = await kit.copies.compare(slug, copy.id)
  expect(diff.parts.find((p) => p.part === 'script')).toMatchObject({ state: 'changed', rows: [{ was: expect.stringContaining('Nước bắt đầu rút.'), now: expect.stringContaining('Lời bị làm hỏng.') }] })
  expect(diff.parts.find((p) => p.part === 'research')!.state).toBe('same')

  const done = await kit.copies.restore(slug, copy.id)
  expect(done.restored).toContain('script')
  expect(await words()).toBe('Nước bắt đầu rút.')
  expect((await kit.script.get(slug))!.rev).toBeGreaterThan(broken.rev)
  // Trang còn mở bản hỏng không đè được lên bản vừa lấy lại.
  await expect(kit.script.editLines(slug, broken.beats[0]!.id, broken.beats[0]!.lines, broken.rev)).rejects.toThrow(ConflictError)
  expect((await kit.copies.compare(slug, copy.id)).parts.every((p) => p.state === 'same')).toBe(true)
  // Đổi ý: bản ngay trước khi lấy lại vẫn còn.
  await kit.copies.restore(slug, done.before)
  expect(await words()).toBe('Lời bị làm hỏng.')
})

test('chỉ lấy lại phần được chọn', async () => {
  const { id } = await kit.copies.make(slug, { by: 'owner' })
  await rewrite('Lời mới.')
  const t = (await kit.timeline.get(slug))!.timeline
  await kit.timeline.edit(slug, [{ sceneId: t.scenes[0]!.id, tail: 5 }], t.rev, 'agent')
  expect((await kit.copies.compare(slug, id)).parts.find((p) => p.part === 'timeline')).toMatchObject({ state: 'changed', rows: [{ where: 'Cảnh 1, khoảng nghỉ cuối', was: String(t.scenes[0]!.tail), now: '5' }, { where: 'Cảnh 1' }] })
  expect((await kit.copies.restore(slug, id, ['timeline'])).restored).toEqual(['timeline'])
  expect((await kit.timeline.get(slug))!.timeline.scenes[0]!.tail).toBe(t.scenes[0]!.tail)
  expect(await words()).toBe('Lời mới.')
})

test('file bị hỏng: vẫn chụp được, và lấy lại từ bản tốt', async () => {
  const { id } = await kit.copies.make(slug, { by: 'owner' })
  const old = (await kit.script.get(slug))!.rev
  await writeFile(file('script.json'), '{hỏng')
  expect((await kit.copies.compare(slug, id)).parts.find((p) => p.part === 'script')!.state).toBe('broken')
  const { before } = await kit.copies.restore(slug, id)
  expect(await words()).toBe('Nước bắt đầu rút.')
  expect((await kit.script.get(slug))!.rev).toBeGreaterThan(old)
  // Bản chụp lúc hỏng không lấy lại được phần hỏng, và không đụng gì tới tập.
  await expect(kit.copies.restore(slug, before)).rejects.toThrow(/Lời/)
  expect(await words()).toBe('Nước bắt đầu rút.')
})

test('bản thu có sau khi chụp không mất', async () => {
  const { id } = await kit.copies.make(slug, { by: 'owner' })
  const first = (await kit.voice.get(slug)).lines[0]!.chosen
  await kit.voice.add(slug, ids[0]!, sound([1, 0.7]), { source: 'record', by: 'owner' })
  await kit.voice.add(slug, ids[1]!, sound([1, 0.7]), { source: 'record', by: 'owner' })
  await kit.copies.restore(slug, id)
  const { lines } = await kit.voice.get(slug)
  expect(lines[0]).toMatchObject({ chosen: first })
  expect(lines[0]!.takes).toHaveLength(2)
  expect(lines[1]!.takes).toHaveLength(1)
  expect(lines[1]!.chosen).toBe(lines[1]!.takes[0]!.id)
})

describe('tự chụp trước khi agent ghi', () => {
  const beat = async () => (await kit.script.get(slug))!.beats[1]!.id
  const propose = async (text: string) => expect((await send(`beats/${await beat()}/stagings`, { stagings: [staging(text)] }, AGENT)).statusCode).toBe(200)
  test('một đợt agent làm thì một bản; chủ kênh vừa sửa thì chụp lại', async () => {
    await propose('Một.')
    await propose('Hai.')
    expect((await kit.copies.list(slug)).copies).toMatchObject([{ by: 'app' }])
    const s = (await kit.script.get(slug))!
    expect((await send(`beats/${s.beats[0]!.id}/note`, { note: 'Của chủ kênh', rev: s.rev })).statusCode).toBe(200)
    await propose('Ba.')
    const { copies } = await kit.copies.list(slug)
    expect(copies).toHaveLength(2)
    expect(JSON.stringify(await kit.copies.content(slug, copies[0]!.id, 'script'))).toContain('Của chủ kênh')
  })
  test('chủ kênh tự làm thì không chụp; chụp không tính là sửa tập', async () => {
    const before = (await kit.studio.view()).episodes[0]!.changedAt
    await kit.copies.make(slug, { by: 'owner' })
    expect((await kit.studio.view()).episodes[0]!.changedAt).toBe(before)
    const s = (await kit.script.get(slug))!
    await send(`beats/${s.beats[0]!.id}/note`, { note: 'x', rev: s.rev })
    expect((await kit.copies.list(slug)).copies).toHaveLength(1)
  })
  test('không chụp được thì agent vẫn làm tiếp', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await writeFile(file('copies.json'), '{hỏng')
    await propose('Một.')
  })
})

test('không đổi gì thì không thêm bản mới, nhưng bấm tay thì bản đó được giữ', async () => {
  const auto = await kit.copies.make(slug, { by: 'app' })
  const mine = await kit.copies.make(slug, { name: 'Giữ lại', by: 'owner' })
  expect(mine).toMatchObject({ id: auto.id, name: 'Giữ lại', by: 'owner' })
  expect((await kit.copies.list(slug)).copies).toHaveLength(1)
})

test('tỉa bản tự động: giữ bản mới nhất, bản đầu mỗi ngày, và mọi bản bấm tay', () => {
  const at = (day: number, hour: number) => new Date(2027, 0, day, hour).toISOString()
  const copies = [1, 2, 3].flatMap((d) => [8, 9, 10].map((h) => ({ id: `${d}-${h}`, at: at(d, h), by: d === 2 && h === 9 ? 'owner' as const : 'app' as const })))
  expect(newestAndDaily(copies, 2).map((c) => c.id)).toEqual(['1-8', '2-8', '2-9', '3-8', '3-9', '3-10'])
})

test('lấy lại và xóa là việc của chủ kênh, kể cả khi tập đang tự động', async () => {
  const { id } = await kit.copies.make(slug, { by: 'owner' })
  await rewrite('Hỏng.')
  await kit.auto.set(slug, true)
  for (const what of ['restore', 'remove']) expect((await send(`copies/${id}/${what}`, {}, AGENT)).statusCode).toBe(403)
  expect((await send(`copies/${id}/restore`, {}, said('lấy lại bản cũ đi'))).statusCode).toBe(200)
  expect(await words()).toBe('Nước bắt đầu rút.')
  expect((await send(`copies/${id}/remove`, {}, said('xóa bản đó đi'))).statusCode).toBe(200)
  expect((await kit.copies.list(slug)).copies.some((c) => c.id === id)).toBe(false)
  await expect(stat(file(`copies/${id}.json.gz`))).rejects.toThrow()
})

test('agent lấy lại timeline thì có trong nhật ký sửa video, và hoàn được từ đó', async () => {
  const { id } = await kit.copies.make(slug, { by: 'owner' })
  const t = (await kit.timeline.get(slug))!.timeline
  const tail = t.scenes[0]!.tail
  await kit.timeline.edit(slug, [{ sceneId: t.scenes[0]!.id, tail: 5 }], t.rev, 'agent')
  await send(`copies/${id}/restore`, {}, said('lấy lại đi'))
  expect((await kit.timeline.get(slug))!.timeline.scenes[0]!.tail).toBe(tail)
  const { changes: [change] } = await kit.changes.view(slug)
  expect(change).toMatchObject({ said: 'lấy lại đi', canRestore: true, what: [expect.stringContaining('bản sao lưu')] })
  await kit.changes.restore(slug, change!.id, (await kit.timeline.rev(slug))!)
  expect((await kit.timeline.get(slug))!.timeline.scenes[0]!.tail).toBe(5)
})

test('đang đọc giọng AI thì chưa cho lấy lại', async () => {
  const { id } = await kit.copies.make(slug, { by: 'owner' })
  await rewrite('Hỏng.')
  const [voice] = await kit.tts.voices()
  await kit.speech.add(slug, { voice: voice!.name })
  await expect(kit.copies.restore(slug, id)).rejects.toThrow('đang đọc giọng')
  await kit.speech.idle()
})

test('mã lạ thì báo không có; bản sao theo tập vào Thùng rác rồi về', async () => {
  const { id } = await kit.copies.make(slug, { by: 'owner' })
  for (const bad of ['khong-co', '../../x']) await expect(kit.copies.compare(slug, bad)).rejects.toThrow('Không có bản sao lưu')
  await kit.trash.trash(slug)
  await kit.trash.restore(slug)
  expect((await kit.copies.compare(slug, id)).parts.every((p) => p.state === 'same')).toBe(true)
  expect((await readFile(file(`copies/${id}.json.gz`))).length).toBeLessThan(200_000)
})
