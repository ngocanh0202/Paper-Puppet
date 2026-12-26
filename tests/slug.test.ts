import { expect, test } from 'vitest'
import { slugify, uniqueSlug } from '../src/server/slug.ts'

test('tên tiếng Việt thành slug không dấu', () => {
  expect(slugify('Hoằng Tháo')).toBe('hoang-thao')
  expect(slugify('Đinh Bộ Lĩnh')).toBe('dinh-bo-linh')
})

test('tên trùng được đánh số', () => {
  expect(uniqueSlug('Lính', ['linh'])).toBe('linh-2')
  expect(uniqueSlug('Lính', ['linh', 'linh-2'])).toBe('linh-3')
})

test('tên không có chữ hay số bị từ chối', () => {
  expect(() => slugify('!!!')).toThrow('Tên không hợp lệ')
})

test('tên rất dài vẫn ra tên thư mục vừa phải', () => {
  const slug = slugify('Bờ sông Bạch Đằng lúc nước rút '.repeat(12))
  expect(slug.length).toBeLessThanOrEqual(60)
  expect(slug).toMatch(/^bo-song.*[a-z0-9]$/)
})
