import { afterEach, beforeEach, expect, test } from 'vitest'
import { InvalidError, NotFoundError } from '../src/server/errors.ts'
import { ConflictError } from '../src/server/store.ts'
import { StoryboardSchema } from '../src/shared/episode.ts'
import { mutate } from '../src/server/assets.ts'
import { scene, staging, startApprovedKit, type EpisodeKit } from './episodeKit.ts'
import { CHANNEL } from './kit.ts'

let kit: EpisodeKit
let ids: string[]
beforeEach(async () => {
  kit = await startApprovedKit()
  ids = (await script()).beats.map((b) => b.id)
})
afterEach(() => kit.close())
const script = async () => (await kit.script.get(kit.slug))!
const lineIds = async (beat = 0) => (await script()).beats[beat]!.lines.map((l) => l.id)
const board = async (beat = 0) => (await kit.board.get(kit.slug)).beats[beat]!
const rev = async () => (await kit.board.get(kit.slug)).rev
const propose = async (beat = 0, extra = {}) => kit.board.propose(kit.slug, ids[beat]!, [scene(await lineIds(beat), extra)])
const editLine = async (beat: number, text: string) => {
  const s = await script()
  const [first, ...rest] = s.beats[beat]!.lines
  return kit.script.editLines(kit.slug, ids[beat]!, [{ ...first!, text }, ...rest], s.rev)
}

test('chỉ nhận cảnh cho ý đã duyệt kịch bản', async () => {
  const s = await script()
  await kit.script.approve(kit.slug, ids[0]!, false, s.rev)
  await expect(propose()).rejects.toThrow('chưa được duyệt')
  await expect(kit.board.propose(kit.slug, 'ma', [scene([])])).rejects.toThrow(NotFoundError)
  expect((await kit.board.get(kit.slug)).beats.every((b) => !b.current)).toBe(true)
})

test('cảnh bỏ sót, lặp hoặc đảo thứ tự câu → lỗi nêu đúng câu', async () => {
  const [a, b] = (await lineIds()) as [string, string]
  const send = (...groups: string[][]) => kit.board.propose(kit.slug, ids[0]!, groups.map((g) => scene(g)))
  await expect(send([a])).rejects.toThrow(b)
  await expect(send([a, b], [a])).rejects.toThrow(a)
  await expect(send([a, 'ma', b])).rejects.toThrow('ma')
  await expect(send([b], [a])).rejects.toThrow('thứ tự')
  expect((await board()).current).toBeUndefined()
  await send([a], [], [b])
  expect((await board()).current!.scenes.map((x) => x.lineIds)).toEqual([[a], [], [b]])
})

test('mỗi ý 1-40 cảnh, mỗi cảnh có nền và tối đa 8 nhân vật', async () => {
  const all = await lineIds()
  const actor = scene([]).actors[0]!
  for (const bad of [[], [scene(all), ...Array(40).fill(scene([]))], [scene(all, { background: ' ' })], [scene(all, { actors: Array(9).fill(actor) })]]) {
    await expect(kit.board.propose(kit.slug, ids[0]!, bad)).rejects.toThrow(InvalidError)
  }
})

/** Chủ kênh đã xem cảnh của ý này. */
const settle = async (beat = 0) => { for (const ok of [true, false]) await kit.board.approve(kit.slug, ids[beat]!, ok, await rev()) }

test('cảnh chưa ai duyệt thì bản gửi sau thay thẳng; cảnh giữ đúng các câu cũ thì giữ id', async () => {
  const [a, b] = (await lineIds()) as [string, string]
  await kit.board.propose(kit.slug, ids[0]!, [scene([a]), scene([b])])
  const old = (await board()).current!.scenes
  await kit.board.propose(kit.slug, ids[0]!, [scene([a], { background: 'Trại lính' }), scene([b])])
  let now = await board()
  expect(now.proposal).toBeUndefined()
  expect(now.current!.scenes[0]!.background).toBe('Trại lính')
  expect(now.current!.scenes.map((s) => s.id)).toEqual(old.map((s) => s.id))
  await propose()
  now = await board()
  expect(old.map((s) => s.id)).not.toContain(now.current!.scenes[0]!.id)
})

test('chủ kênh đã duyệt, sửa, nhận xét, nhận hay từ chối thì bản mới phải chờ', async () => {
  const waits = async (beat: number) => {
    await propose(beat, { background: 'Bản mới' })
    expect((await board(beat)).proposal!.scenes[0]!.background).toBe('Bản mới')
    expect((await board(beat)).current!.scenes[0]!.background).not.toBe('Bản mới')
  }
  await propose(0)
  await settle(0)
  await waits(0)
  await kit.board.acceptProposal(kit.slug, ids[0]!, await rev())
  await propose(0, { background: 'Bản nữa' })
  expect((await board(0)).proposal).toBeDefined()
  await propose(1)
  await kit.board.editScenes(kit.slug, ids[1]!, (await board(1)).current!.scenes.map((s) => ({ ...s, background: 'Chủ kênh sửa' })), await rev())
  await waits(1)
  await propose(2)
  await kit.board.setNote(kit.slug, ids[2]!, 'Cho trời mưa', await rev())
  await kit.board.propose(kit.slug, ids[2]!, [scene(await lineIds(2), { background: 'Mưa' })], 'Cho trời mưa')
  expect((await board(2)).proposal!.scenes[0]!.background).toBe('Mưa')
})

test('cảnh sai nhiều chỗ thì báo hết một lần, kèm số cảnh, và không lưu gì', async () => {
  const [a, b] = (await lineIds()) as [string, string]
  const error = await kit.board.propose(kit.slug, ids[0]!, [scene([a], { background: ' ', sounds: [{ sound: 'khong-co' }] }), scene([a], { actors: [{ character: 'ngo-quyen', expression: 'la-lam', position: 'left', turn: 'xoay-tit' }] })]).catch((e: Error) => e.message)
  for (const part of ['Cảnh 1: Mỗi cảnh cần mô tả nền', 'khong-co', 'Cảnh 2', 'ngo-quyen', 'la-lam', 'xoay-tit', `"${a}" bị lặp`, `chứa câu "${b}"`]) expect(error).toContain(part)
  expect((await board()).current).toBeUndefined()
})

test('kiểm thử cảnh cả tập: nháp hay cảnh đang lưu, có lỗi và lời nhắc, không lưu gì', async () => {
  const off = { actors: [] as [], props: [] }
  const before = await rev()
  const { beats, hints } = await kit.board.check(kit.slug, [
    { beat: ids[0]!, scenes: [scene(await lineIds(0), { actors: [{ character: 'linh-quen', expression: 'so', position: 'left' }] })] },
    { beat: ids[1]!, scenes: [scene([], off)] },
  ])
  expect(beats.map((b) => [b.beatId, b.problems.length])).toEqual([[ids[0], 0], [ids[1], 2]])
  expect(hints).toMatchObject([{ kind: 'unseen', places: [{ beatId: ids[0], where: 'Ý 1 cảnh 1', note: 'Lính Nam Hán' }] }, { kind: 'unused', places: [{ note: 'Cọc gỗ' }] },
    { kind: 'promised', places: [{ beatId: ids[0] }, { beatId: ids[1] }] }])
  expect(await rev()).toBe(before)
  await propose(2)
  await editLine(2, 'Câu đã đổi.')
  await kit.script.editLines(kit.slug, ids[2]!, (await script()).beats[2]!.lines.slice(1), (await script()).rev)
  expect((await kit.board.check(kit.slug)).beats).toMatchObject([{ beatId: ids[2], problems: [expect.stringContaining('chưa được duyệt'), expect.stringContaining('bị lặp hoặc không có')] }])
  await expect(kit.board.check(kit.slug, [{ beat: 'ma', scenes: [] }])).rejects.toThrow(NotFoundError)
})

test('đề xuất thứ hai không đụng cảnh hiện tại; nhận thì thay, từ chối thì giữ và lưu nhận xét', async () => {
  await propose()
  await settle()
  await propose(0, { background: 'Trại lính' })
  expect(await board()).toMatchObject({ current: { scenes: [{ background: 'Cửa sông Bạch Đằng' }] }, proposal: { scenes: [{ background: 'Trại lính' }] } })
  await expect(kit.board.approve(kit.slug, ids[0]!, true, await rev())).rejects.toThrow('đề xuất')
  await kit.board.declineProposal(kit.slug, ids[0]!, 'Giữ bờ sông', await rev())
  expect(await board()).toMatchObject({ note: 'Giữ bờ sông', current: { scenes: [{ background: 'Cửa sông Bạch Đằng' }] } })
  expect((await board()).proposal).toBeUndefined()
  await expect(propose()).rejects.toThrow('Giữ bờ sông')
  await kit.board.propose(kit.slug, ids[0]!, [scene(await lineIds(), { background: 'Bờ sông' })], 'Giữ bờ sông')
  expect((await board()).note).toBeUndefined()
  await kit.board.acceptProposal(kit.slug, ids[0]!, await rev())
  expect((await board()).current!.scenes[0]!.background).toBe('Bờ sông')
  expect((await board()).proposal).toBeUndefined()
  await expect(kit.board.acceptProposal(kit.slug, ids[0]!, await rev())).rejects.toThrow(InvalidError)
})

test('đề xuất bị thay trong lúc chủ kênh đang xem → nhận hay từ chối đều báo xung đột', async () => {
  await propose()
  await settle()
  await propose(0, { background: 'Bản đã xem' })
  const seen = (await board()).proposal!.id
  await propose(0, { background: 'Bản chưa xem' })
  await expect(kit.board.acceptProposal(kit.slug, ids[0]!, await rev(), seen)).rejects.toThrow(ConflictError)
  await expect(kit.board.declineProposal(kit.slug, ids[0]!, undefined, await rev(), seen)).rejects.toThrow(ConflictError)
  expect((await board()).proposal!.scenes[0]!.background).toBe('Bản chưa xem')
})

test('đề xuất cũ không khớp lời mới thì không nhận được', async () => {
  await propose()
  await settle()
  await propose()
  const s = await script()
  await kit.script.editLines(kit.slug, ids[0]!, s.beats[0]!.lines.slice(1), s.rev)
  await expect(kit.board.acceptProposal(kit.slug, ids[0]!, await rev())).rejects.toThrow(InvalidError)
})

test('nhân vật ngoài cast hoặc biểu cảm lạ → lỗi', async () => {
  await expect(propose(0, { actors: [{ character: 'ngo-quyen', expression: 'so', position: 'left' }] })).rejects.toThrow('ngo-quyen')
  await expect(propose(0, { actors: [{ character: 'linh-nam-han', expression: 'constructor', position: 'left' }] })).rejects.toThrow('constructor')
})

test('sửa lời sau khi có cảnh → cảnh stale, không duyệt được; ý khác không đổi; lưu lại cảnh thì hết stale', async () => {
  await propose(0)
  await propose(1)
  for (const id of ids.slice(0, 2)) await kit.board.approve(kit.slug, id, true, await rev())
  const s = await editLine(0, 'Nước rút nhanh.')
  expect([await board(0), await board(1)].map((b) => [b.approved, b.stale])).toEqual([[false, true], [true, false]])
  await expect(kit.board.approve(kit.slug, ids[0]!, true, await rev())).rejects.toThrow(InvalidError)
  await kit.script.approve(kit.slug, ids[0]!, true, s.rev)
  expect((await board(0)).stale).toBe(true)
  await kit.board.editScenes(kit.slug, ids[0]!, (await board(0)).current!.scenes, await rev())
  await kit.board.approve(kit.slug, ids[0]!, true, await rev())
  expect(await board(0)).toMatchObject({ approved: true, stale: false })
})

test('sửa sự kiện → cảnh của ý dùng nó báo cũ; duyệt lại lời thì cảnh tự hết cũ', async () => {
  for (const i of [0, 1]) {
    await propose(i)
    await kit.board.approve(kit.slug, ids[i]!, true, await rev())
  }
  await kit.research.correctFact(kit.slug, 'f1', { text: 'Cọc bịt sắt.' })
  expect([await board(0), await board(1)].map((b) => [b.approved, b.stale])).toEqual([[true, false], [false, true]])
  await kit.script.approve(kit.slug, ids[1]!, true, (await script()).rev)
  expect(await board(1)).toMatchObject({ approved: true, stale: false })
})

test('chủ kênh sửa cảnh sau khi duyệt → hết duyệt; bỏ duyệt được', async () => {
  await propose()
  await kit.board.approve(kit.slug, ids[0]!, true, await rev())
  const [first] = (await board()).current!.scenes
  await kit.board.editScenes(kit.slug, ids[0]!, [{ ...first!, background: 'Trại lính' }], await rev())
  expect(await board()).toMatchObject({ approved: false, edited: true })
  await kit.board.approve(kit.slug, ids[0]!, true, await rev())
  await kit.board.approve(kit.slug, ids[0]!, false, await rev())
  expect(await board()).toMatchObject({ approved: false, stale: false })
})

test('chưa có cảnh thì không duyệt được; rev cũ → ConflictError; nhận xét ghi được trước khi có cảnh', async () => {
  await expect(kit.board.approve(kit.slug, ids[0]!, true, await rev())).rejects.toThrow(InvalidError)
  await kit.board.setNote(kit.slug, ids[0]!, 'Ít nhân vật thôi', 0)
  expect((await board()).note).toBe('Ít nhân vật thôi')
  await expect(kit.board.setNote(kit.slug, ids[0]!, 'x', 0)).rejects.toThrow(ConflictError)
})

test('needs: nhân vật chưa có, nền gộp trùng, ghi rõ ý nào; vẫn duyệt được cảnh', async () => {
  await propose(0)
  await propose(1, { background: ' cửa  sông bạch đằng', props: [] })
  expect(await kit.board.needs(kit.slug)).toEqual({
    characters: [{ slug: 'linh-nam-han', name: 'Lính Nam Hán', description: 'a scrawny soldier' }],
    expressions: [],
    backgrounds: [{ description: 'Cửa sông Bạch Đằng', beatIds: [ids[0], ids[1]] }],
    props: [{ description: 'Cọc gỗ', beatIds: [ids[0]] }],
  })
  await kit.board.approve(kit.slug, ids[0]!, true, await rev())
  expect((await board()).approved).toBe(true)
})

test('needs trống dần khi nhân vật có biểu cảm được duyệt', async () => {
  await propose()
  await kit.lockedStyle()
  let c = await kit.characters.create(CHANNEL, { name: 'Lính Nam Hán' })
  expect(await kit.board.needs(kit.slug)).toMatchObject({ characters: [], expressions: [{ character: 'linh-nam-han', expression: 'so' }] })
  c = await kit.characters.chooseBase(c.slug, c.options[0]!.id, c.rev)
  await kit.characters.setFaceBox(c.slug, { x: 50, y: 40, w: 90, h: 80 }, c.rev)
  await kit.characters.generateExpression(c.slug, 'so', {})
  await kit.queue.idle()
  c = await kit.characters.get(c.slug)
  await kit.characters.review(c.slug, { expression: 'so', index: 0 }, 'approved', undefined, c.rev)
  expect(await kit.board.needs(kit.slug)).toMatchObject({ characters: [], expressions: [] })
})

test('đổi góc kể: cảnh của ý không còn trong kịch bản không hiện, file vẫn giữ', async () => {
  await propose()
  await kit.script.start(kit.slug, 'g2', { replace: true }, (await kit.research.get(kit.slug)).rev)
  expect((await kit.board.get(kit.slug)).beats.map((b) => b.current)).toEqual([undefined, undefined, undefined])
  expect(await kit.board.needs(kit.slug)).toEqual({ characters: [], expressions: [], backgrounds: [], props: [] })
  expect(await kit.store.list(`episodes/${kit.slug}`)).toContain('storyboard.json')
})

test('chọn cách diễn khác thì cảnh cũ báo cũ', async () => {
  await propose()
  let s = await kit.script.propose(kit.slug, ids[0]!, { stagings: [staging('Khác')] })
  s = await kit.script.choose(kit.slug, ids[0]!, s.beats[0]!.stagings[1]!.id, {}, s.rev)
  expect((await board()).stale).toBe(true)
})

test('tập làm từ bản app cũ không ghi ai đã đụng vào cảnh: coi như của chủ kênh, bản mới phải chờ', async () => {
  await propose()
  await mutate(kit.store, `episodes/${kit.slug}/storyboard.json`, StoryboardSchema, (doc) => void delete doc.beats[ids[0]!]!.settled)
  await propose(0, { background: 'Bản mới' })
  expect((await board()).current!.scenes[0]!.background).not.toBe('Bản mới')
  expect((await board()).proposal!.scenes[0]!.background).toBe('Bản mới')
})

test('cảnh đang có nhận xét thì bản mới phải chờ, kể cả khi trả lời nhầm nhận xét khác', async () => {
  await propose()
  await mutate(kit.store, `episodes/${kit.slug}/storyboard.json`, StoryboardSchema, (doc) => void (doc.beats[ids[0]!]!.note = 'Cho trời mưa'))
  await kit.board.propose(kit.slug, ids[0]!, [scene(await lineIds(), { background: 'Bản mới' })], 'nhận xét khác')
  expect(await board()).toMatchObject({ note: 'Cho trời mưa', proposal: { scenes: [{ background: 'Bản mới' }] } })
})
