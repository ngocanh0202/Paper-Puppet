import { expect, test } from 'vitest'
import type { Scene, SceneActor } from '../src/shared/episode.ts'
import { checkStaging, type StagingKind } from '../src/shared/staging.ts'

const who = (character: string, more: Partial<SceneActor> = {}): SceneActor => ({ character, expression: 'vui', position: 'left', ...more })
const two = (st: Partial<SceneActor> = {}, vua: Partial<SceneActor> = {}) => [who('son-tinh', st), who('vua', { position: 'right', ...vua })]
/** Mỗi cảnh ghi lời của nó; `seconds` là độ dài mỗi câu. */
const check = (scenes: (Partial<Scene> & { say?: string[] })[], seconds = 2.4) => {
  const said = scenes.map((s) => s.say ?? ['Dạ.'])
  const lines = said.flatMap((texts, i) => texts.map((text, k) => ({ id: `${i + 1}${'abcdef'[k]}`, speaker: 'son-tinh', kind: 'dialogue' as const, text, invented: true })))
  return checkStaging(
    { cast: [{ slug: 'son-tinh', name: 'Sơn Tinh' }, { slug: 'vua', name: 'Vua Hùng' }], pauseSeconds: 0.4, beats: [{ id: 'b', lines, lineSeconds: Object.fromEntries(lines.map((l) => [l.id, seconds])) }] },
    [{ beatId: 'b', scenes: scenes.map(({ say, ...s }, i) => ({ id: `s${i + 1}`, background: 'Sân vua', props: [], actors: two(), lineIds: lines.filter((l) => l.id.startsWith(String(i + 1))).map((l) => l.id), shot: { size: 'toan' as const }, ...s })) }],
  )
}
const notes = (kind: StagingKind, ...args: Parameters<typeof check>) => check(...args).find((i) => i.kind === kind)?.places.map((p) => p.where + (p.note ? ` (${p.note})` : ''))

test('động tác trong lời phải được làm đúng lúc đọc câu đó, người khác vẫy tay ở câu khác không tính', () => {
  const say = ['Thần xin phép.', 'Để thần gọi gió cho bệ hạ xem.']
  expect(notes('deed', [{ say, actors: two({ gesture: 'vay', gestureAt: '1a' }) }])).toEqual(['Ý 1 cảnh 1 ("gọi gió")'])
  expect(notes('deed', [{ say, actors: two({ gesture: 'vay', gestureAt: '1b' }) }])).toBeUndefined()
  expect(notes('deed', [{ say, fx: [{ name: 'bay-len', who: 'Chiếu', lineId: '1b' }], props: ['Chiếu'] }])).toBeUndefined()
  for (const text of ['Hô mưa, mưa về.', 'Đem quân đuổi theo.', 'Ta nâng đồi lên.', 'Hắn dâng nước lên.']) expect(notes('deed', [{ say: [text] }]), text).toHaveLength(1)
})

test('lời chỉ vào một thứ thì khung hình phải đưa người xem tới thứ đó', () => {
  const say = ['Bệ hạ có cần cái ao kia không ạ?']
  expect(notes('pointed', [{ say }])).toEqual(['Ý 1 cảnh 1 ("cái ao kia")'])
  expect(notes('pointed', [{ say, props: ['Ao sen'], cuts: [{ lineId: '1a', part: 0.5, size: 'can', who: 'Ao sen' }] }])).toBeUndefined()
  expect(notes('unused', [{ say, props: ['Ao sen'], cuts: [{ lineId: '1a', part: 0.5, size: 'can', who: 'Ao sen' }] }])).toBeUndefined()
  // Cắt vào chính người nói thì vẫn chưa thấy cái ao.
  expect(notes('pointed', [{ say, cuts: [{ lineId: '1a', size: 'trung', who: 'son-tinh' }] }])).toHaveLength(1)
  expect(notes('pointed', [{ say: ['Này anh kia, hôm kia anh đi đâu?'] }])).toBeUndefined()
})

test('đồ vật bỗng có, bỗng mất giữa hai cảnh liền nhau cùng chỗ, hoặc vừa có mặt đã bay đi', () => {
  expect(notes('sudden', [{}, { props: ['Chiếu'] }])).toEqual(['Ý 1 cảnh 2 (Chiếu bỗng hiện ra)'])
  expect(notes('sudden', [{ props: ['Chiếu'] }, {}])).toEqual(['Ý 1 cảnh 2 (Chiếu bỗng biến mất)'])
  expect(notes('sudden', [{ props: ['Chiếu'] }, { props: ['chiếu'] }])).toBeUndefined()
  expect(notes('sudden', [{}, { props: ['Núi'], fx: [{ name: 'moc-len', who: 'Núi' }] }])).toBeUndefined()
  expect(notes('sudden', [{ props: ['Chiếu'], fx: [{ name: 'bay-len', who: 'Chiếu' }] }, {}])).toBeUndefined()
  // Nền đổi, có chuyển cảnh: vẫn là món người xem chưa từng thấy.
  expect(notes('sudden', [{}, { background: 'Sân vua lúc bão', props: ['Chiếu'], fx: [{ name: 'man-giay' }, { name: 'bay-len', who: 'Chiếu' }] }])).toEqual(['Ý 1 cảnh 2 (Chiếu chưa ai thấy đã bay, gãy)'])
  expect(notes('sudden', [{}, { props: ['Chiếu'], fx: [{ name: 'lat-trang' }] }])).toBeUndefined()
})

test('cùng nhóm người, đang dở chuyện mà nền đổi: chuyển cảnh cũng không che được', () => {
  expect(notes('hop', [{}, { background: 'Đồng cỏ', fx: [{ name: 'xe-giay' }] }])).toEqual(['Ý 1 cảnh 2 (Sân vua sang Đồng cỏ)'])
  expect(notes('hop', [{}, { background: 'Đồng cỏ', fx: [{ name: 'giay-o' }] }])).toBeUndefined()
  expect(notes('hop', [{}, { background: 'Đồng cỏ', actors: two({ enter: 'left' }) }])).toBeUndefined()
  expect(notes('hop', [{}, { background: 'Đồng cỏ', actors: [who('vua')] }])).toBeUndefined()
})

test('núi, sóng tự mọc lên mà không thấy ai ra tay', () => {
  const rise = { props: ['Sóng'], fx: [{ name: 'moc-len' as const, who: 'Sóng' }] }
  expect(notes('magic', [rise])).toEqual(['Ý 1 cảnh 1 (Sóng)'])
  expect(notes('magic', [{ ...rise, actors: two({ gesture: 'vay' }) }])).toBeUndefined()
  expect(notes('magic', [{ ...rise, actors: [] }])).toBeUndefined()
})

test('người nhảy chỗ giữa hai cảnh cùng nền', () => {
  expect(notes('moved', [{}, { actors: two({ position: 'center' }) }])).toEqual(['Ý 1 cảnh 2 (Sơn Tinh)'])
  expect(notes('moved', [{ actors: two({ go: 'center' }) }, { actors: two({ position: 'center' }) }])).toBeUndefined()
  expect(notes('moved', [{}, { actors: two({ position: 'center', enter: 'left' }) }])).toBeUndefined()
  expect(notes('moved', [{}, { actors: two({ position: 'center' }), fx: [{ name: 'lat-trang' }] }])).toBeUndefined()
})

test('việc tay chân xảy ra lúc khung đang sát mặt thì không ai thấy', () => {
  const grab = { props: ['Bánh'], fx: [{ name: 'cam-lay' as const, who: 'vua', foe: 'Bánh', lineId: '1a' }] }
  expect(notes('hidden', [{ ...grab, cuts: [{ lineId: '1a', size: 'can', who: 'vua' }] }])).toEqual(['Ý 1 cảnh 1'])
  expect(notes('hidden', [grab])).toBeUndefined()
  expect(notes('hidden', [{ ...grab, cuts: [{ lineId: '1a', size: 'dac-ta', who: 'Bánh' }] }])).toBeUndefined()
  expect(notes('hidden', [{ actors: two({}, { gesture: 'vay', gestureAt: '1a' }), cuts: [{ lineId: '1a', size: 'can', who: 'son-tinh' }] }])).toHaveLength(1)
})

test('mười lăm giây liền không ai làm gì, kể cả nằm gọn trong một cảnh dài', () => {
  const say = ['Dạ.', 'Vâng.', 'Thôi.', 'Ừ.']
  expect(notes('quiet', [{ say }], 5)).toEqual(['Ý 1 cảnh 1 (20 giây)'])
  expect(notes('quiet', [{ say, actors: two({ gesture: 'vay', gestureAt: '1c' }) }], 5)).toBeUndefined()
  expect(notes('quiet', [{ say: say.slice(0, 2) }, { say: say.slice(0, 2) }], 5)).toEqual(['Ý 1 cảnh 1 đến 2 (20 giây)'])
  expect(notes('quiet', [{ say: say.slice(0, 2) }], 5)).toBeUndefined()
})

test('cách diễn hứa việc gì thì cảnh của ý phải có việc đó, cả người làm lẫn chỗ đổi khác', () => {
  const acts = [{ who: 'son-tinh', does: 'vẫy tay', changes: 'núi mọc lên giữa sân' }]
  const lines = [{ id: 'a', speaker: 'son-tinh', kind: 'dialogue' as const, text: 'Dạ.', invented: true }]
  const told = (scene: Partial<Scene>, stagings = [{ id: 'x', situation: '', conflict: '', punchline: '', lines: [], acts }]) => checkStaging(
    { cast: [{ slug: 'son-tinh', name: 'Sơn Tinh' }, { slug: 'vua', name: 'Vua Hùng' }], pauseSeconds: 0.4, beats: [{ id: 'b', lines, lineSeconds: { a: 2 }, chosen: 'x', stagings }] },
    [{ beatId: 'b', scenes: [{ id: 's', background: 'Sân vua', props: ['Núi'], actors: two(), lineIds: ['a'], ...scene }] }],
  ).find((i) => i.kind === 'promised')?.places.map((p) => p.note)
  expect(told({})).toEqual(['Sơn Tinh: vẫy tay; núi mọc lên giữa sân'])
  expect(told({ actors: two({ gesture: 'vay' }) })).toEqual(['núi mọc lên giữa sân'])
  expect(told({ actors: two({ gesture: 'vay' }), fx: [{ name: 'moc-len', who: 'Núi' }] })).toBeUndefined()
  expect(told({}, [])).toBeUndefined()
})
