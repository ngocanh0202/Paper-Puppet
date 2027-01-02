import { expect, test } from 'vitest'
import { checkDialogue } from '../src/shared/dialogue.ts'
import { NARRATOR, type CastMember, type Line } from '../src/shared/episode.ts'

let n = 0
const say = (speaker: string, text: string): Line => ({ id: `l${n++}`, kind: 'dialogue', speaker, text, invented: true })
const tell = (text: string, invented = true): Line => ({ id: `l${n++}`, kind: 'narration', speaker: NARRATOR, text, invented })
const cast: CastMember[] = ['me', 'giong'].map((slug) => ({ slug, name: slug, manner: { address: 'xưng tôi', habit: 'hay hỏi lại' } }))
const kinds = (lines: Line[], more: { cast?: CastMember[]; narrated?: number } = {}) => checkDialogue({ beats: [{ id: 'b', lines }], cast, narrated: 0, ...more }).map((i) => i.kind)

/** Hai người cãi nhau dài hơi, câu dài câu ngắn, trả lời không ăn khớp. */
const quarrel = () => [
  say('me', 'Con vừa nói gì đấy?'), say('giong', 'Con có nói gì đâu ạ, chắc là gió nó thổi qua cái chum nước ngoài sân đấy mẹ.'),
  say('me', 'Gió nào mà gió biết đòi ăn cơm?'), say('giong', 'Thì gió đói.'), say('me', 'Ba năm nay mẹ đút cho con từng thìa, hàng xóm hỏi mẹ toàn phải bảo cháu nó ngại người lạ.'),
  say('giong', 'Con ngại thật mà.'), say('me', 'Thế sao sứ giả đứng ngoài ngõ mà con không ngại?'), say('giong', 'Tại ông ấy đứng xa, với lại ông ấy đang khóc nên con thấy ông ấy còn ngại hơn con.'),
]

test('cãi nhau dài hơi, câu dài câu ngắn thì không bị nhắc', () => expect(kinds(quarrel())).toEqual([]))

test('hỏi một câu đáp một câu chốt, câu nào cũng cụt thì bị nhắc', () => {
  const lines = Array.from({ length: 6 }, (_, i) => [say('me', `Con đi đâu ${i} thế?`), say('giong', 'Đi đánh giặc.')]).flat()
  expect(kinds(lines)).toEqual(['choppy', 'quip'])
})

test('người kể chen vào bình phẩm sau thoại, đối đáp bị cắt vụn, kể quá nhiều', () => {
  const lines = quarrel().flatMap((l, i) => (i % 2 ? [l, tell('Đúng là mẹ nào con nấy.')] : [l]))
  expect(kinds(lines, { narrated: 0.38 })).toEqual(['told', 'short', 'comment'])
  // Lời kể sự thật nối chuyện thì không phải bình phẩm.
  expect(kinds(quarrel().flatMap((l, i) => (i % 3 === 2 ? [l, tell('Giặc tới chân núi Trâu.', false)] : [l])))).not.toContain('comment')
})

test('khuôn câu của AI chỉ bị nhắc khi lặp lại dày', () => {
  const cliche = () => say('me', 'Đây không phải là cơm, mà là niềm tin.')
  expect(kinds([...quarrel(), cliche()])).toEqual([])
  expect(kinds([...quarrel(), cliche(), cliche()])).toEqual(['pattern'])
  expect(kinds([...Array.from({ length: 30 }, quarrel).flat(), cliche(), cliche()])).toEqual([])
})

test('người nói nhiều mà chưa có cách nói thì nhắc tên', () => {
  const plain = quarrel().concat(say('giong', 'Mẹ cứ để cửa cho con là được rồi, con đi một lát con về.'))
  expect(checkDialogue({ beats: [{ id: 'b', lines: plain }], cast: [cast[0]!, { slug: 'giong', name: 'Gióng' }], narrated: 0 })).toMatchObject([{ kind: 'manner', message: expect.stringContaining('Gióng') }])
})

test('nếp của kênh: kể 30%, cà khịa hai câu một ý thì không nhắc', () => {
  const lines = [say('a', 'Bà ơi sao hôm nay bà đứng mãi ở ngoài ruộng thế, có chuyện gì à?'), tell('Có chuyện thật.'), say('b', 'Không, tôi đứng cho mát.'), tell('Trời đang ba mươi chín độ.')]
  expect(kinds(lines, { narrated: 0.3 })).toEqual([])
})

test('nhắc chuyện cũ mà khán giả chưa từng nghe thì bị nhắc, gộp một lần cho cả tập', () => {
  const check = (...beats: Line[][]) => checkDialogue({ beats: beats.map((lines, i) => ({ id: `b${i}`, lines })), cast, narrated: 0 }).filter((i) => i.kind === 'setup')
  const confess = say('giong', 'Hôm ở cửa hang ấy, lúc ấy tôi cũng có đẩy một hòn.')
  const silly = say('me', 'Lần trước anh đội cái mũ xanh cơ mà?')
  expect(check([say('me', 'Cơm chín rồi.')], [confess, silly])).toMatchObject([{ kind: 'setup', lineIds: [confess.id, silly.id] }])
  // Đã cài ở ý trước thì thôi, dù cài bằng lời kể.
  expect(check([tell('Quèn đẩy một hòn bé nhất ra cửa hang.')], [confess])).toEqual([])
  // Ý mở đầu nhắc chuyện trước phim là bình thường; lời kể cũng vậy.
  expect(check([confess])).toEqual([])
  expect(check([say('me', 'Cơm chín rồi.')], [tell('Hôm ấy trời mưa gió bão bùng.')])).toEqual([])
})

test('ý chỉ có nói: chưa ghi ai làm gì, hoặc làm mà không thứ gì đổi khác, thì nhắc ngay từ lúc viết lời', () => {
  const plan = (acts?: { who: string; does: string; changes?: string }[]) => checkDialogue({ beats: [{ id: 'b', lines: quarrel(), chosen: 'x', stagings: [{ id: 'x', ...(acts && { acts }) }] }], cast, narrated: 0 }).filter((i) => i.kind === 'talk')
  expect(plan()).toMatchObject([{ message: expect.stringContaining('Ý 1') }])
  expect(plan([{ who: 'me', does: 'đút cơm' }])).toMatchObject([{ message: expect.stringContaining('đổi khác') }])
  expect(plan([{ who: 'me', does: 'đút cơm', changes: 'bát cơm vơi dần' }])).toEqual([])
})
