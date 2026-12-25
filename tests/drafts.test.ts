import { expect, test } from 'vitest'
import { SceneSchema, type Scene } from '../src/shared/episode.ts'
import { fitLines, mergeDraft, moveLine } from '../src/web/script/drafts.ts'

test('mergeDraft: không ghi đè chữ đang gõ, và chỉ báo khi bản lưu đổi thật', () => {
  expect(mergeDraft({ base: 'a', draft: 'a', saved: 'b' })).toEqual({ value: 'b', conflict: false })
  expect(mergeDraft({ base: 'a', draft: 'ax', saved: 'a' })).toEqual({ value: 'ax', conflict: false })
  expect(mergeDraft({ base: 'a', draft: 'ax', saved: 'b' })).toEqual({ value: 'ax', conflict: true })
  expect(mergeDraft({ base: 'a', draft: 'b', saved: 'b' })).toEqual({ value: 'b', conflict: false })
})

test('mergeDraft: gõ tiếp trong lúc bản của chính mình đang lưu thì không báo xung đột', () => {
  expect(mergeDraft({ base: 'a', draft: 'axy', saved: 'ax', sent: 'ax' })).toEqual({ value: 'axy', conflict: false })
  expect(mergeDraft({ base: 'a', draft: 'ax y', saved: 'ax', sent: 'ax ' })).toEqual({ value: 'ax y', conflict: false })
  expect(mergeDraft({ base: 'a', draft: 'axy', saved: 'b', sent: 'ax' })).toEqual({ value: 'axy', conflict: true })
})

test('mergeDraft: dấu cách thừa không tính là đang sửa, nhưng vẫn gõ được', () => {
  expect(mergeDraft({ base: 'a', draft: 'a ', saved: '' })).toEqual({ value: '', conflict: false })
  expect(mergeDraft({ base: 'a', draft: 'a ', saved: 'a' })).toEqual({ value: 'a ', conflict: false })
})

const list = (text: string) => text.split(',').map((x) => x.trim()).filter(Boolean).join(', ')
test('mergeDraft: ô danh sách được server dọn lại thì không phải xung đột', () => {
  expect(mergeDraft({ base: 'cọc', draft: 'cọc, thuyền, trống', saved: 'cọc, thuyền', sent: 'cọc, thuyền, ', clean: list })).toEqual({ value: 'cọc, thuyền, trống', conflict: false })
  expect(mergeDraft({ base: 'cọc', draft: 'cọc,thuyền', saved: 'cọc, thuyền', sent: 'cọc,thuyền', clean: list })).toEqual({ value: 'cọc,thuyền', conflict: false })
})

test('mergeDraft: xóa lại chữ vừa gõ trong lúc đang lưu thì giữ ý định mới nhất', () => {
  expect(mergeDraft({ base: 'a', draft: 'a', saved: 'ab', sent: 'ab' })).toEqual({ value: 'a', conflict: false })
})

const scenes = (...groups: string[][]): Scene[] => groups.map((lineIds, i) => SceneSchema.parse({ id: `c${i}`, background: 'x', props: [], actors: [], lineIds }))
const groups = (list: Scene[]) => list.map((s) => s.lineIds)

test('fitLines: lời đổi thì cảnh vẫn chứa đủ mọi câu, đúng thứ tự', () => {
  expect(groups(fitLines(scenes(['a', 'b'], ['c']), ['a', 'c']))).toEqual([['a'], ['c']])
  expect(groups(fitLines(scenes(['a', 'b'], ['c']), ['a', 'moi', 'b', 'c', 'cuoi']))).toEqual([['a', 'moi', 'b'], ['c', 'cuoi']])
  for (const order of [['c', 'a', 'b'], ['b', 'a'], [], ['x', 'y']]) {
    expect(groups(fitLines(scenes(['a'], ['b'], ['c']), order)).flat()).toEqual(order)
  }
})

test('moveLine: đưa câu ở mép sang cảnh kề bên', () => {
  expect(groups(moveLine(scenes(['a', 'b'], ['c']), 0, 1))).toEqual([['a'], ['b', 'c']])
  expect(groups(moveLine(scenes(['a', 'b'], ['c']), 1, -1))).toEqual([['a', 'b', 'c'], []])
  expect(groups(moveLine(scenes([], ['c']), 0, 1))).toEqual([[], ['c']])
})
