import { afterEach, beforeEach, expect, test } from 'vitest'
import { layoutTimes } from '../src/shared/timeline.ts'
import { scene, startApprovedKit, type EpisodeKit } from './episodeKit.ts'
import { sound } from './sounds.ts'

let kit: EpisodeKit
let lineIds: string[]
beforeEach(async () => {
  kit = await startApprovedKit()
  const beat = (await kit.script.get(kit.slug))!.beats[0]!
  lineIds = beat.lines.map((l) => l.id)
  await kit.board.propose(kit.slug, beat.id, lineIds.map((id) => scene([id])))
  for (const id of lineIds) await kit.voice.add(kit.slug, id, sound([1, 0.5]), { source: 'record', by: 'owner' })
  await kit.timeline.build(kit.slug)
})
afterEach(() => kit.close())
const cut = async () => (await kit.timeline.get(kit.slug))!.timeline
const startOf = async (i: number) => layoutTimes(await cut())[i]!.start
const note = async (text = 'Đọc chậm lại') => {
  const from = (await startOf(1)) + 0.1
  return (await kit.notes.add(kit.slug, { from, to: from + 0.8, text: ` ${text} ` })).notes[0]!
}

test('ghi chú một khoảng trong video', async () => {
  const from = (await startOf(1)) + 0.1
  const { notes } = await kit.notes.add(kit.slug, { from, to: from + 0.8, text: ' Đọc chậm lại ' })
  expect(notes).toEqual([{ id: expect.any(String), createdAt: expect.any(String), from: expect.closeTo(from), to: expect.closeTo(from + 0.8), text: 'Đọc chậm lại', state: 'open', replies: [], found: 'line' }])
  await expect(kit.notes.add(kit.slug, { from, to: from + 1, text: '  ' })).rejects.toThrow('ghi chú')
  await expect(kit.notes.add(kit.slug, { from: 2, to: 1, text: 'a' })).rejects.toThrow('sau')
  await expect(kit.notes.add(kit.slug, { from: 900, to: 901, text: 'a' })).rejects.toThrow('dài')
  await expect(kit.notes.add(kit.slug, { shortId: 'khong', from: 0, to: 1, text: 'a' })).rejects.toThrow('short')
})

test('timeline đổi thì ghi chú đi theo câu nó nói tới', async () => {
  const { from } = await note()
  const { scenes, rev } = await cut()
  await kit.timeline.edit(kit.slug, [{ sceneId: scenes[0]!.id, tail: 5 }], rev, 'agent')
  const [moved] = (await kit.notes.get(kit.slug)).notes
  expect(moved!.from).toBeGreaterThan(from + 3)
  expect(moved!.from).toBeCloseTo((await startOf(1)) + 0.1)
  expect(moved!.to - moved!.from).toBeCloseTo(0.8)
})

test('đoạn đã bỏ thì ghi chú vẫn còn, và nói rõ là không còn đoạn đó', async () => {
  await kit.shorts.propose(kit.slug, { title: 'Ngắn', lineIds: [lineIds[0]!] })
  const { shorts, rev } = await kit.shorts.get(kit.slug)
  await kit.notes.add(kit.slug, { shortId: shorts[0]!.id, from: 0, to: 0.5, text: 'Short này nhạt' })
  await kit.shorts.remove(kit.slug, shorts[0]!.id, rev)
  expect((await kit.notes.get(kit.slug)).notes).toContainEqual(expect.objectContaining({ text: 'Short này nhạt', found: 'gone' }))
})

test('AI trả lời, chủ kênh nói chưa được rồi được', async () => {
  const { id } = await note()
  await expect(kit.notes.answer(kit.slug, id, ' ')).rejects.toThrow('sửa gì')
  expect((await kit.notes.answer(kit.slug, id, 'Đã thêm nửa giây nghỉ')).notes[0]).toMatchObject({ state: 'answered', replies: ['Đã thêm nửa giây nghỉ'] })
  let now = await kit.notes.get(kit.slug)
  await expect(kit.notes.settle(kit.slug, id, true, now.rev - 1)).rejects.toThrow()
  now = await kit.notes.settle(kit.slug, id, false, now.rev)
  expect(now.notes[0]).toMatchObject({ state: 'open', replies: ['Đã thêm nửa giây nghỉ'] })
  await kit.notes.answer(kit.slug, id, 'Thêm một giây')
  now = await kit.notes.get(kit.slug)
  now = await kit.notes.settle(kit.slug, id, true, now.rev)
  expect(now.notes[0]).toMatchObject({ state: 'done', replies: ['Đã thêm nửa giây nghỉ', 'Thêm một giây'] })
  await expect(kit.notes.answer(kit.slug, id, 'nữa')).rejects.toThrow('xong')
})

test('sửa chữ, dời khoảng, xóa', async () => {
  const { id } = await note()
  await kit.notes.answer(kit.slug, id, 'Xong')
  let now = await kit.notes.get(kit.slug)
  now = await kit.notes.edit(kit.slug, id, { text: 'Chậm nữa', from: 0, to: 0.5 }, now.rev)
  // Đổi yêu cầu thì AI phải làm lại.
  expect(now.notes[0]).toMatchObject({ text: 'Chậm nữa', from: 0, to: 0.5, state: 'open' })
  now = await kit.notes.remove(kit.slug, id, now.rev)
  expect(now.notes).toEqual([])
  await expect(kit.notes.remove(kit.slug, id, now.rev)).rejects.toThrow('Không có ghi chú')
})

test('bản cho AI đọc: mặc định chỉ việc chưa làm, kèm cảnh, câu và khối để sửa', async () => {
  const { id } = await note()
  await kit.notes.add(kit.slug, { from: 0, to: (await startOf(1)) + 0.5, text: 'Hai cảnh' })
  await kit.notes.answer(kit.slug, id, 'Xong')
  const { notes } = await kit.notes.brief(kit.slug, false)
  expect(notes).toHaveLength(1)
  expect(notes[0]).toMatchObject({ text: 'Hai cảnh', clock: expect.stringMatching(/^0:00\.0 - 0:0/), scenes: [{ scene: { number: 1 } }, { scene: { number: 2 }, lines: [{ text: 'Sếp ơi, nước rút rồi ạ.', clipId: expect.any(String) }] }] })
  expect((await kit.notes.brief(kit.slug, true)).notes).toHaveLength(2)
})
