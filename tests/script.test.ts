import { afterEach, beforeEach, expect, test } from 'vitest'
import { InvalidError, NotFoundError } from '../src/server/errors.ts'
import { ConflictError } from '../src/server/store.ts'
import { NARRATOR, type Line, type ScriptView, type StagingInput } from '../src/shared/episode.ts'
import { angle, soldier, staging, startEpisodeKit, type EpisodeKit } from './episodeKit.ts'

let kit: EpisodeKit
let s: ScriptView
beforeEach(async () => {
  kit = await startEpisodeKit()
  s = await kit.script.start(kit.slug, 'g1', {}, (await kit.research.get(kit.slug)).rev)
})
afterEach(() => kit.close())

const propose = (beat: number, stagings: StagingInput[], extra = {}) => kit.script.propose(kit.slug, s.beats[beat]!.id, { stagings, cast: [soldier], ...extra })
const load = async () => (await kit.script.get(kit.slug))!
const line = (text: string, extra: Partial<Line> = {}): Line => ({ id: 'l1', kind: 'narration', speaker: NARRATOR, text, invented: false, ...extra })
const texts = (v: ScriptView, beat = 0) => v.beats[beat]!.lines.map((l) => l.text)
/** Ý đầu có lời của cách diễn đầu tiên và đã duyệt. */
const approveBeat = async (beat: number) => {
  s = await propose(beat, [staging()])
  const { id, stagings } = s.beats[beat]!
  s = await kit.script.choose(kit.slug, id, stagings[0]!.id, {}, s.rev)
  s = await kit.script.approve(kit.slug, id, true, s.rev)
}

test('chọn góc kể dựng đủ ý theo thứ tự, chưa có lời, có sẵn người dẫn chuyện', async () => {
  expect(s.beats.map((b) => b.idea)).toEqual(angle().outline.map((o) => o.idea))
  expect(s.beats.every((b) => !b.lines.length && !b.stale && !b.approved && b.seconds === 0)).toBe(true)
  expect(s.cast).toMatchObject([{ slug: NARRATOR, name: 'Người dẫn chuyện' }, { slug: 'linh-quen' }])
  expect((await kit.research.get(kit.slug)).chosenAngle).toBe('g1')
  expect(await load()).toEqual(s)
})

test('chưa chọn góc kể thì chưa có kịch bản', async () => {
  const other = await kit.episodes.create('lich-su-hai', { title: 'Khác', topic: 'x' })
  expect(await kit.script.get(other.slug)).toBeNull()
  await expect(kit.script.propose(other.slug, 'x', { stagings: [staging()] })).rejects.toThrow('chọn góc kể')
})

test('agent đề xuất 3 cách diễn: chưa chọn thì lời vẫn trống, chọn thì lời được chép sang', async () => {
  s = await propose(0, [staging('A'), staging('B'), staging('C')])
  const { id, stagings } = s.beats[0]!
  expect(stagings).toHaveLength(3)
  expect(texts(s)).toEqual([])
  s = await kit.script.choose(kit.slug, id, stagings[1]!.id, {}, s.rev)
  expect(texts(s)).toEqual(['B', 'Sếp ơi, nước rút rồi ạ.'])
  expect(s.beats[0]).toMatchObject({ chosen: stagings[1]!.id, edited: false })
  expect(new Set(s.beats[0]!.lines.map((l) => l.id)).size).toBe(2)
  await expect(kit.script.choose(kit.slug, id, 'ma', {}, s.rev)).rejects.toThrow(NotFoundError)
})

test('đề xuất phải có 1-3 cách diễn, mỗi cách 1-40 câu có chữ', async () => {
  const none = staging('A', { lines: [] })
  const many = staging('A', { lines: Array(41).fill(staging().lines[0]) })
  for (const bad of [[], Array(4).fill(staging()), [none], [many], [staging('  ')]]) await expect(propose(0, bad)).rejects.toThrow(InvalidError)
  expect((await load()).beats[0]!.stagings).toEqual([])
})

test('đề xuất thêm không đổi lời chủ kênh đã sửa', async () => {
  const id = s.beats[0]!.id
  s = await kit.script.editLines(kit.slug, id, [line('Của tôi')], s.rev)
  expect(s.beats[0]!.edited).toBe(true)
  s = await propose(0, [staging('AI')])
  expect(texts(s)).toEqual(['Của tôi'])
})

test('đổi cách diễn khi đã sửa lời: bị chặn, cho phép rõ ràng thì undoLines lấy lại đúng bản đã sửa', async () => {
  s = await propose(0, [staging('A')])
  const { id, stagings } = s.beats[0]!
  s = await kit.script.editLines(kit.slug, id, [line('Của tôi')], s.rev)
  await expect(kit.script.choose(kit.slug, id, stagings[0]!.id, {}, s.rev)).rejects.toThrow('Bạn đã sửa lời của ý này')
  s = await kit.script.choose(kit.slug, id, stagings[0]!.id, { discardEdits: true }, s.rev)
  expect(texts(s)[0]).toBe('A')
  s = await kit.script.undoLines(kit.slug, id, s.rev)
  expect(s.beats[0]).toMatchObject({ lines: [line('Của tôi')], edited: true })
  await expect(kit.script.undoLines(kit.slug, id, s.rev)).rejects.toThrow(InvalidError)
})

test('bấm lại cách diễn đang dùng thì không đổi gì, để cảnh không bị báo cũ', async () => {
  s = await propose(0, [staging('A')])
  const { id, stagings } = s.beats[0]!
  s = await kit.script.choose(kit.slug, id, stagings[0]!.id, {}, s.rev)
  const { lines } = s.beats[0]!
  s = await kit.script.choose(kit.slug, id, stagings[0]!.id, {}, s.rev)
  expect(s.beats[0]!.lines).toEqual(lines)
})

test('duyệt khi tư liệu vừa đổi mà chủ kênh chưa thấy → ConflictError', async () => {
  const id = s.beats[0]!.id
  s = await kit.script.editLines(kit.slug, id, [line('x')], s.rev)
  const seen = (await kit.research.get(kit.slug)).rev
  const { rev } = await kit.research.correctFact(kit.slug, 'f2', { text: 'Khác' })
  await expect(kit.script.approve(kit.slug, id, true, s.rev, seen)).rejects.toThrow(ConflictError)
  expect((await load()).beats[0]!.approved).toBe(false)
  expect((await kit.script.approve(kit.slug, id, true, s.rev, rev)).beats[0]!.approved).toBe(true)
})

test('lấy lại bản cũ khi bản mới cũng đã sửa: không mất bản nào', async () => {
  s = await propose(0, [staging('A')])
  const { id, stagings } = s.beats[0]!
  s = await kit.script.editLines(kit.slug, id, [line('Một')], s.rev)
  s = await kit.script.choose(kit.slug, id, stagings[0]!.id, { discardEdits: true }, s.rev)
  s = await kit.script.editLines(kit.slug, id, [line('Hai')], s.rev)
  s = await kit.script.undoLines(kit.slug, id, s.rev)
  expect(texts(s)).toEqual(['Một'])
  s = await kit.script.undoLines(kit.slug, id, s.rev)
  expect(texts(s)).toEqual(['Hai'])
})

test('ý có nhận xét thì đề xuất phải có reply; trả lời đúng nhận xét thì nhận xét được xóa', async () => {
  const id = s.beats[0]!.id
  s = await kit.script.setNote(kit.slug, id, 'Ngắn hơn', s.rev)
  await expect(propose(0, [staging()])).rejects.toThrow('Ngắn hơn')
  s = await propose(0, [staging('A', { reply: 'Đã cắt một nửa' })], { answeredNote: 'Ngắn hơn' })
  expect(s.beats[0]!.note).toBeUndefined()
  expect(s.beats[0]!.stagings[0]!.reply).toBe('Đã cắt một nửa')
})

test('chủ kênh viết nhận xét mới trong lúc agent trả lời nhận xét cũ: nhận xét mới còn nguyên', async () => {
  s = await kit.script.setNote(kit.slug, s.beats[0]!.id, 'Ngắn hơn, và bớt lố', s.rev)
  s = await propose(0, [staging('A', { reply: 'Đã cắt' })], { answeredNote: 'Ngắn hơn' })
  expect(s.beats[0]!.note).toBe('Ngắn hơn, và bớt lố')
  s = await kit.script.setNote(kit.slug, s.beats[0]!.id, ' ', s.rev)
  expect(s.beats[0]!.note).toBeUndefined()
})

test('lời thoại của người ngoài cast → lỗi nêu tên; lời dẫn phải do người dẫn chuyện; lời thoại luôn invented', async () => {
  const say = (kind: Line['kind'], speaker: string) => [staging('A', { lines: [{ kind, speaker, text: 'x', invented: true }] })]
  await expect(propose(0, say('dialogue', 'ngo-quyen'))).rejects.toThrow('ngo-quyen')
  await expect(propose(0, say('narration', 'linh-nam-han'))).rejects.toThrow(InvalidError)
  s = await propose(0, [staging('A', { lines: [{ kind: 'dialogue', speaker: 'linh-nam-han', text: 'x', invented: false }] })])
  expect(s.beats[0]!.stagings[0]!.lines[0]!.invented).toBe(true)
  s = await kit.script.editLines(kit.slug, s.beats[0]!.id, [line('Dạ', { kind: 'dialogue', speaker: 'linh-nam-han' })], s.rev)
  expect(s.beats[0]!.lines[0]!.invented).toBe(true)
})

test('slug lệch tên hoặc bỏ trống: app đặt lại và sửa luôn người nói trong lời gửi kèm', async () => {
  const says = (speaker: string) => [staging('A', { lines: [{ kind: 'dialogue', speaker, text: 'x', invented: true }] })]
  s = await propose(0, says('linh'), { cast: [{ slug: 'linh', name: 'Lính Nam Hán' }] })
  expect(s.cast.map((c) => c.slug)).toContain('linh-nam-han')
  expect(s.cast.map((c) => c.slug)).not.toContain('linh')
  expect(s.beats[0]!.stagings[0]!.lines[0]!.speaker).toBe('linh-nam-han')
  s = await propose(0, says('hoang-thao'), { cast: [{ name: 'Hoằng Tháo' }] })
  expect(s.beats[0]!.stagings[1]!.lines[0]!.speaker).toBe('hoang-thao')
})

test('mã ý: lần đầu giữ đúng mã AI đặt; đổi góc kể thì mã mới, không trùng ý của kịch bản cũ', async () => {
  expect(s.beats.map((b) => b.id)).toEqual(['o1', 'o2', 'o3'])
  const next = await kit.script.start(kit.slug, 'g2', { replace: true }, (await kit.research.get(kit.slug)).rev)
  expect(next.beats.every((b, i) => b.id.startsWith(`o${i + 1}-`))).toBe(true)
  const again = await kit.script.start(kit.slug, 'g1', { replace: true }, (await kit.research.get(kit.slug)).rev)
  expect(new Set([...s.beats, ...next.beats, ...again.beats].map((b) => b.id)).size).toBe(9)
})

test('cast: thêm lại thì giữ tên cũ và bù mô tả còn thiếu', async () => {
  s = await propose(0, [staging()], { cast: [{ slug: 'linh-nam-han', name: 'Lính Nam Hán' }] })
  s = await propose(0, [staging()], { cast: [soldier] })
  s = await propose(0, [staging()], { cast: [{ ...soldier, description: 'khác' }] })
  expect(s.cast.filter((c) => c.slug === soldier.slug)).toEqual([soldier])
})

test('câu dẫn khẳng định sự thật trong ý không có sự kiện → không đề xuất và không duyệt được', async () => {
  s = await kit.script.setBeats(kit.slug, [...s.beats, { idea: 'Lời chào', factIds: [] }], s.rev)
  await expect(propose(3, [staging()])).rejects.toThrow('hư cấu')
  const id = s.beats[3]!.id
  s = await kit.script.editLines(kit.slug, id, [line('Chào.')], s.rev)
  await expect(kit.script.approve(kit.slug, id, true, s.rev)).rejects.toThrow('hư cấu')
  s = await kit.script.editLines(kit.slug, id, [line('Chào.', { invented: true })], s.rev)
  expect((await kit.script.approve(kit.slug, id, true, s.rev)).beats[3]!.approved).toBe(true)
})

test('chưa có lời thì không duyệt được', async () => {
  const id = s.beats[0]!.id
  await expect(kit.script.approve(kit.slug, id, true, s.rev)).rejects.toThrow(InvalidError)
  s = await kit.script.editLines(kit.slug, id, [line('  ')], s.rev)
  await expect(kit.script.approve(kit.slug, id, true, s.rev)).rejects.toThrow(InvalidError)
})

test('sửa sự kiện: ý dùng nó thành stale và hết approved, ý khác vẫn approved', async () => {
  await approveBeat(0)
  await approveBeat(1)
  await kit.research.correctFact(kit.slug, 'f1', { text: 'Cọc bịt sắt.' })
  s = await load()
  expect(s.beats.map((b) => [b.approved, b.stale])).toEqual([[true, false], [false, true], [false, false]])
})

test('sửa lời sau khi duyệt → stale; duyệt lại → hết stale; bỏ duyệt → không stale', async () => {
  await approveBeat(0)
  const id = s.beats[0]!.id
  s = await kit.script.editLines(kit.slug, id, [line('Mới')], s.rev)
  expect(s.beats[0]).toMatchObject({ approved: false, stale: true })
  s = await kit.script.approve(kit.slug, id, true, s.rev)
  expect(s.beats[0]).toMatchObject({ approved: true, stale: false })
  s = await kit.script.approve(kit.slug, id, false, s.rev)
  expect(s.beats[0]).toMatchObject({ approved: false, stale: false })
})

test('đổi thứ tự ý giữ nguyên lời và trạng thái duyệt; bỏ ý không ảnh hưởng ý khác và còn bản cũ', async () => {
  await approveBeat(0)
  const [a, b, c] = s.beats
  s = await kit.script.setBeats(kit.slug, [c!, a!, b!], s.rev)
  expect(s.beats.map((x) => x.id)).toEqual([c!.id, a!.id, b!.id])
  expect(s.beats[1]).toEqual(a)
  const { rev } = s
  s = await kit.script.setBeats(kit.slug, [b!], s.rev)
  expect(s.beats).toEqual([b])
  expect(await kit.store.list(`episodes/${kit.slug}/versions`)).toEqual([`script-${rev}.json`])
})

test('danh sách ý: ý lạ, ý lặp, sự kiện lạ, ý trống hoặc danh sách rỗng → lỗi', async () => {
  const [a] = s.beats
  await expect(kit.script.setBeats(kit.slug, [{ ...a!, id: 'ma' }], s.rev)).rejects.toThrow(NotFoundError)
  for (const bad of [[a!, a!], [{ ...a!, factIds: ['ma'] }], [{ ...a!, idea: ' ' }], []]) {
    await expect(kit.script.setBeats(kit.slug, bad, s.rev)).rejects.toThrow(InvalidError)
  }
  expect(await load()).toEqual(s)
})

test('đổi góc kể: cần replace, bản cũ còn trong versions/', async () => {
  await approveBeat(0)
  const { rev } = await kit.research.get(kit.slug)
  await expect(kit.script.start(kit.slug, 'g2', {}, rev)).rejects.toThrow(InvalidError)
  expect((await kit.research.get(kit.slug)).chosenAngle).toBe('g1')
  const old = s
  s = await kit.script.start(kit.slug, 'g2', { replace: true }, rev)
  expect(s.angleId).toBe('g2')
  expect(s.beats.some((b) => old.beats.some((o) => o.id === b.id))).toBe(false)
  expect(await kit.store.list(`episodes/${kit.slug}/versions`)).toEqual([`script-${old.rev}.json`])
})

test('hai câu trùng id bị từ chối; rev cũ → ConflictError', async () => {
  const id = s.beats[0]!.id
  await expect(kit.script.editLines(kit.slug, id, [line('a'), line('b')], s.rev)).rejects.toThrow(InvalidError)
  await kit.script.setNote(kit.slug, id, 'x', s.rev)
  await expect(kit.script.editLines(kit.slug, id, [line('a')], s.rev)).rejects.toThrow(ConflictError)
  await expect(kit.script.approve(kit.slug, id, true, s.rev)).rejects.toThrow(ConflictError)
})

test('agent đề xuất và chủ kênh sửa cùng lúc 20 lượt: đủ đề xuất, lời cuối là của chủ kênh', async () => {
  const id = s.beats[0]!.id
  const agent = Array.from({ length: 20 }, (_, i) => propose(0, [staging(`AI ${i}`)]))
  const owner = (async () => {
    for (let i = 0; i < 20; i++) {
      for (;;) {
        const done = await kit.script.editLines(kit.slug, id, [line(`Tôi ${i}`)], (await load()).rev).catch((e) => {
          if (!(e instanceof ConflictError)) throw e
        })
        if (done) break
      }
    }
  })()
  await Promise.all([...agent, owner])
  const beat = (await load()).beats[0]!
  expect(beat.stagings).toHaveLength(20)
  expect(beat.lines.map((l) => l.text)).toEqual(['Tôi 19'])
})

test.each([[590, true], [610, false], [3600, false]] as const)('dài %i giây: báo đang ngắn = %s, không có mức tối đa', async (seconds, tooShort) => {
  const words = Math.round((seconds - 0.4) / 0.28)
  s = await kit.script.editLines(kit.slug, s.beats[0]!.id, [line(Array(words).fill('chữ').join(' '))], s.rev)
  expect(Math.abs(s.seconds - seconds)).toBeLessThan(1)
  expect(s.tooShort).toBe(tooShort)
})

test('slug đang là của người khác thì báo lỗi, không lẳng lặng bỏ người mới hay gán lời nhầm người', async () => {
  await kit.script.addCast(kit.slug, [soldier])
  const before = (await load()).cast
  await expect(kit.script.addCast(kit.slug, [{ slug: 'linh-nam-han', name: 'Vua Nam Hán', manner: { address: 'xưng trẫm', habit: 'hỏi lại', hides: 'đang sợ' } }])).rejects.toThrow('Lính Nam Hán')
  expect((await load()).cast).toEqual(before)
})
