import { expect, test } from 'vitest'
import { afterApproval, mayPress, nextAfter } from '../src/web/script/review.ts'

const items = (...approved: string[]) => ['a', 'b', 'c', 'd'].map((id) => ({ id, approved: approved.includes(id) }))

test('sang mục chưa duyệt kế tiếp, vòng lại từ đầu, hết thì đứng yên', () => {
  expect(nextAfter(items('a'), 'a')).toBe('b')
  expect(nextAfter(items('b', 'c'), 'b')).toBe('d')
  expect(nextAfter(items('b', 'c', 'd'), 'd')).toBe('a')
  expect(nextAfter(items('a', 'b', 'c', 'd'), 'b')).toBe('b')
  expect(nextAfter(items(), 'mất rồi')).toBe('a')
})

test('mục đã duyệt nhưng đã cũ thì vẫn cần xem lại', () => {
  expect(nextAfter([{ id: 'a', approved: true }, { id: 'b', approved: true, stale: true }], 'a')).toBe('b')
})

test('chỉ đi tiếp khi mục vừa bấm đã thành "đã duyệt"; bị từ chối thì ở lại', () => {
  expect(afterApproval(null, items('a'))).toBeNull()
  expect(afterApproval('a', items())).toBeNull()
  expect(afterApproval('a', items('a'))).toBe('b')
  expect(afterApproval('a', items('a', 'b', 'c', 'd'))).toBe('a')
})

test('phím duyệt bị bỏ qua khi giữ phím, vừa tự sang mục mới, hoặc đang ở bảng khác đè lên', () => {
  const now = { repeat: false, elsewhere: false, sinceAdvance: 5000 }
  expect(mayPress(now)).toBe(true)
  expect(mayPress({ ...now, repeat: true })).toBe(false)
  expect(mayPress({ ...now, elsewhere: true })).toBe(false)
  // Bấm đúp khi mạng chậm: lần bấm thứ hai rơi trúng mục mới, chưa ai đọc.
  expect(mayPress({ ...now, sinceAdvance: 600 })).toBe(false)
})
