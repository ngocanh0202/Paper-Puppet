import { afterEach, beforeEach, expect, test } from 'vitest'
import { InvalidError, NotFoundError } from '../src/server/errors.ts'
import { ConflictError } from '../src/server/store.ts'
import type { ScriptView } from '../src/shared/episode.ts'
import { staging, startApprovedKit, type EpisodeKit } from './episodeKit.ts'

let kit: EpisodeKit
let s: ScriptView
beforeEach(async () => {
  kit = await startApprovedKit()
  s = (await kit.script.get(kit.slug))!
})
afterEach(() => kit.close())
const ids = (...at: [number, number][]) => at.map(([b, l]) => s.beats[b]!.lines[l]!.id)
const propose = (lineIds = ids([0, 0], [2, 1])) => kit.shorts.propose(kit.slug, { title: 'Sông tan ca', reason: 'Vào chuyện nhanh', lineIds })
const first = async () => (await kit.shorts.get(kit.slug)).shorts[0]!

test('short lấy đúng câu của video dài, luôn theo thứ tự kịch bản', async () => {
  expect(await kit.shorts.get(kit.slug)).toEqual({ rev: 0, shorts: [] })
  await propose(ids([2, 1], [0, 0]))
  const short = await first()
  expect(short).toMatchObject({ title: 'Sông tan ca', approved: false, stale: false, lineIds: ids([0, 0], [2, 1]) })
  expect(short.seconds).toBeCloseTo((4 + 6) * 0.28 + 0.8)
})

test('đề xuất thứ hai chỉ thêm, không thay bản cũ', async () => {
  await propose()
  await propose()
  expect((await kit.shorts.get(kit.slug)).shorts).toHaveLength(2)
})

test('không có câu, câu lạ, câu của ý chưa duyệt, hoặc quá 3 phút → lỗi', async () => {
  await expect(propose([])).rejects.toThrow(InvalidError)
  await expect(propose(['ma'])).rejects.toThrow('ma')
  const long = await kit.script.editLines(kit.slug, s.beats[0]!.id, [{ ...s.beats[0]!.lines[0]!, text: 'chữ '.repeat(700) }], s.rev)
  await expect(propose(ids([0, 0]))).rejects.toThrow('chưa được duyệt')
  s = await kit.script.approve(kit.slug, s.beats[0]!.id, true, long.rev)
  await expect(propose(ids([0, 0]))).rejects.toThrow('3 phút')
})

test('duyệt; sửa lời một câu trong short thì báo cũ, sửa câu ngoài short thì không', async () => {
  await propose(ids([0, 0]))
  const { rev } = await kit.shorts.get(kit.slug)
  await kit.shorts.approve(kit.slug, (await first()).id, true, rev)
  expect((await first()).approved).toBe(true)
  const edit = async (beat: number, text: string) => {
    s = (await kit.script.get(kit.slug))!
    const [a, ...rest] = s.beats[beat]!.lines
    s = await kit.script.editLines(kit.slug, s.beats[beat]!.id, [{ ...a!, text }, ...rest], s.rev)
    s = await kit.script.approve(kit.slug, s.beats[beat]!.id, true, s.rev)
  }
  await edit(1, 'Ngoài short')
  expect(await first()).toMatchObject({ approved: true, stale: false })
  await edit(0, 'Trong short')
  expect(await first()).toMatchObject({ approved: false, stale: true })
})

test('câu bị bỏ khỏi kịch bản: short báo cũ, nói thiếu mấy câu, và không duyệt được tới khi chọn lại', async () => {
  await propose(ids([0, 0], [1, 0]))
  let s2 = await kit.script.propose(kit.slug, s.beats[0]!.id, { stagings: [staging('Khác')] })
  s2 = await kit.script.choose(kit.slug, s.beats[0]!.id, s2.beats[0]!.stagings[1]!.id, {}, s2.rev)
  await kit.script.approve(kit.slug, s.beats[0]!.id, true, s2.rev)
  const short = await first()
  expect(short).toMatchObject({ stale: true, missing: 1 })
  let { rev } = await kit.shorts.get(kit.slug)
  await expect(kit.shorts.approve(kit.slug, short.id, true, rev)).rejects.toThrow(InvalidError)
  ;({ rev } = await kit.shorts.edit(kit.slug, short.id, { lineIds: ids([1, 0]) }, rev))
  await kit.shorts.approve(kit.slug, short.id, true, rev)
  expect(await first()).toMatchObject({ approved: true, missing: 0 })
})

test('sửa tên, bỏ bớt câu, xóa short; rev cũ → ConflictError; id lạ → NotFoundError', async () => {
  const { rev } = await propose()
  const { id } = await first()
  await expect(kit.shorts.edit(kit.slug, 'ma', { title: 'x' }, rev)).rejects.toThrow(NotFoundError)
  const next = await kit.shorts.edit(kit.slug, id, { title: 'Mới' }, rev)
  expect((await first()).title).toBe('Mới')
  await expect(kit.shorts.remove(kit.slug, id, rev)).rejects.toThrow(ConflictError)
  expect((await kit.shorts.remove(kit.slug, id, next.rev)).shorts).toEqual([])
})
