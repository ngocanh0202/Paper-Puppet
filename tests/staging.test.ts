import { expect, test } from 'vitest'
import { checkStaging, type StagingKind } from '../src/shared/staging.ts'
import type { Scene, SceneActor } from '../src/shared/episode.ts'

const cast = [{ slug: 'sanh', name: 'Thạch Sanh' }, { slug: 'sanh-giap', name: 'Thạch Sanh Mặc Giáp', of: 'sanh' }, { slug: 'thong', name: 'Lý Thông' }]
const who = (character: string): SceneActor => ({ character, expression: 'vui', position: 'left' })
const LINES = [['a', 'sanh'], ['b', 'thong'], ['c', 'sanh'], ['d', 'thong'], ['e', 'sanh'], ['f', 'thong']] as const
/** Mỗi câu 2 giây, đọc xong nghỉ 0,4 giây. */
const check = (...scenes: Partial<Scene>[]) => checkStaging(
  { cast, pauseSeconds: 0.4, beats: [{ id: 'b1', lines: LINES.map(([id, speaker]) => ({ id, speaker, kind: 'dialogue' as const, text: id, invented: true })), lineSeconds: Object.fromEntries(LINES.map(([id]) => [id, 2.4])) }] },
  [{ beatId: 'b1', scenes: scenes.map((s, i) => ({ id: `s${i + 1}`, background: 'Gốc đa', props: [], actors: [who('sanh'), who('thong')], lineIds: [LINES[i]![0]], shot: { size: i % 2 ? 'can' as const : 'trung' as const, who: 'sanh' }, ...s })) }],
)
const places = (kind: StagingKind, ...scenes: Partial<Scene>[]) => check(...scenes).find((i) => i.kind === kind)?.places.map((p) => p.where)

test('cảnh bình thường thì không nhắc gì', () => expect(check({}, {}, { actors: [{ ...who('sanh'), gesture: 'vay' }, who('thong')] }, {})).toEqual([]))

test('khung hình dưới 0,8 giây', () => {
  // Cắt lúc đọc xong câu a rồi cắt tiếp đầu câu b: chỉ cách nhau 0,4 giây.
  expect(places('short', { lineIds: ['a', 'b'], cuts: [{ lineId: 'a', at: 'end', size: 'can' }, { lineId: 'b', size: 'trung' }] })).toEqual(['Ý 1 cảnh 1'])
  expect(places('short', { lineIds: ['a', 'b'], cuts: [{ lineId: 'a', size: 'can' }, { lineId: 'b', size: 'trung' }] })).toBeUndefined()
  expect(places('short', { lineIds: ['a'], cuts: [{ lineId: 'a', part: 0.2, size: 'can' }] })).toEqual(['Ý 1 cảnh 1'])
})

test('người nói không có trong hình; bản khác đứng thay, đồ vật biết nói, cảnh chỉ có đồ vật thì không tính', () => {
  expect(check({ actors: [who('thong')] }).find((i) => i.kind === 'unseen')!.places).toMatchObject([{ beatId: 'b1', sceneId: 's1', where: 'Ý 1 cảnh 1', note: 'Thạch Sanh' }])
  expect(places('unseen', { actors: [who('sanh-giap')] })).toBeUndefined()
  expect(places('unseen', { actors: [who('thong')], props: ['Sanh'] })).toBeUndefined()
  expect(places('unseen', { actors: [], props: ['Cây đàn'] })).toBeUndefined()
})

test('từ bốn cảnh liền cùng cỡ mà không đổi khung', () => {
  const same = { shot: { size: 'trung' as const } }
  expect(places('same', same, same, same)).toBeUndefined()
  expect(places('same', {}, { shot: { size: 'toan' } }, same, same, same, same)).toEqual(['Ý 1 cảnh 3 đến 6'])
  expect(places('same', same, same, { ...same, lineIds: ['c', 'd'], cuts: [{ lineId: 'd', size: 'can' }] }, same)).toBeUndefined()
})

test('hai bản của một người cùng cảnh, và đổi bản giữa chừng cùng chỗ', () => {
  expect(places('twins', { actors: [who('sanh'), who('sanh-giap')] })).toEqual(['Ý 1 cảnh 1'])
  expect(places('swap', {}, { actors: [who('sanh-giap'), who('thong')] })).toEqual(['Ý 1 cảnh 2'])
  expect(places('swap', {}, { background: 'Triều đình', actors: [who('sanh-giap'), who('thong')] })).toBeUndefined()
  expect(places('swap', {}, { actors: [who('sanh-giap'), who('thong')], fx: [{ name: 'lat-trang' }] })).toBeUndefined()
})

test('băng gạc: mất ở cảnh giữa, hoặc mất hẳn; cảnh không có người đó hay hồi tưởng thì không tính', () => {
  const on = { fx: [{ name: 'bang-gac' as const, who: 'thong' }] }
  expect(places('bandage', on, {}, on)).toEqual(['Ý 1 cảnh 2'])
  expect(places('bandage', on, on, {}, {})).toEqual(['Ý 1 cảnh 3'])
  expect(places('bandage', on, { actors: [who('sanh')], lineIds: ['a'] }, on)).toBeUndefined()
  expect(places('bandage', on, { fx: [{ name: 'giay-o' }] }, on)).toBeUndefined()
  // Không ghi dán cho ai thì là người đang nói.
  expect(places('bandage', { lineIds: ['b'], fx: [{ name: 'bang-gac', lineId: 'b' }] }, {}, {})).toEqual(['Ý 1 cảnh 2'])
})
