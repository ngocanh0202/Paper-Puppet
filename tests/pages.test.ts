import { expect, test } from 'vitest'
import { LIMIT, paged } from '../src/mcp/pages.ts'

const long = 'lời '.repeat(100)
const all = (value: unknown) => {
  const first = paged(value)
  const pages = typeof first === 'string' ? Number(/trang 1\/(\d+)/.exec(first)?.[1] ?? 1) : (first as any).paging?.pages ?? 1
  return Array.from({ length: pages }, (_, i) => paged(value, i + 1)) as any[]
}
const size = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v)).length

test('ngắn thì trả nguyên, không thêm gì', () => {
  expect(paged({ rev: 1, scenes: [1] })).toEqual({ rev: 1, scenes: [1] })
  expect(paged('ngắn')).toBe('ngắn')
})

test('danh sách dài thì chia trang, không mất và không lặp mục nào, trang nào cũng có rev', () => {
  const scenes = Array.from({ length: 200 }, (_, id) => ({ id, long }))
  const pages = all({ rev: 7, scenes })
  expect(pages.length).toBeGreaterThan(3)
  expect(pages.flatMap((p) => p.scenes)).toEqual(scenes)
  for (const p of pages) { expect(p.rev).toBe(7); expect(size(p)).toBeLessThan(LIMIT * 1.1) }
  expect(pages[0].paging).toMatchObject({ page: 1, note: expect.stringContaining('page: 2') })
  expect(pages.at(-1).paging.note).toContain('cuối')
  expect(all(scenes).flatMap((p) => p.items)).toEqual(scenes)
})

test('một mục quá dài thì chia bên trong mục đó, vẫn giữ id', () => {
  const beats = [{ id: 'a', lines: Array.from({ length: 150 }, (_, n) => ({ n, long })) }, { id: 'b', lines: [] }]
  const pages = all({ beats })
  for (const p of pages) expect(size(p)).toBeLessThan(LIMIT * 1.1)
  expect(pages.flatMap((p) => p.beats).filter((b) => b.id === 'a').flatMap((b) => b.lines)).toEqual(beats[0]!.lines)
})

test('bảng nhiều khóa cũng chia được', () => {
  const images = Object.fromEntries(Array.from({ length: 300 }, (_, n) => [`hinh-${n}`, long]))
  const pages = all({ missing: ['x'], images })
  expect(Object.assign({}, ...pages.map((p) => p.images))).toEqual(images)
})

test('chữ dài cắt ở đầu mục, ghép lại đủ', () => {
  const text = Array.from({ length: 80 }, (_, n) => `## Cảnh ${n}\n${long}`).join('\n')
  const pages = all(text)
  expect(pages.length).toBeGreaterThan(1)
  expect(pages.map((p) => p.split('\n').filter((l: string) => !l.startsWith('[')).join('\n')).join('\n')).toBe(text)
  expect(pages[1].split('\n')[1]).toMatch(/^## Cảnh/)
})

test('chuỗi dài nằm trong một trường cũng chia', () => {
  const markdown = Array.from({ length: 80 }, (_, n) => `## Ý ${n}\n${long}`).join('\n')
  const pages = all({ markdown })
  expect(pages.length).toBeGreaterThan(1)
  expect(pages.map((p) => p.markdown).join('\n')).toBe(markdown)
})

test('hỏi trang không có thì báo rõ', () => {
  expect(() => paged({ a: 1 }, 2)).toThrow('chỉ có 1 trang')
})
