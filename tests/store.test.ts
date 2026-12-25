import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, expect, test } from 'vitest'
import { z } from 'zod'
import { ConflictError, Store } from '../src/server/store.ts'

const Doc = z.object({ rev: z.number(), text: z.string() })
let root: string
let store: Store

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'pup-store-'))
  store = new Store(root)
})

test('file chưa có đọc ra null', async () => {
  expect(await store.read('khong-co.json', Doc)).toBeNull()
})

test('ghi với rev cũ bị từ chối và không đổi file', async () => {
  const first = await store.write('a/doc.json', { rev: 0, text: 'đầu' }, 0)
  expect(first.rev).toBe(1)
  await expect(store.write('a/doc.json', { rev: 0, text: 'đè' }, 0)).rejects.toBeInstanceOf(ConflictError)
  expect(await store.read('a/doc.json', Doc)).toEqual({ rev: 1, text: 'đầu' })
})

test('hai lần ghi đồng thời cùng rev: đúng một lần thành công', async () => {
  await store.write('doc.json', { rev: 0, text: 'gốc' }, 0)
  const results = await Promise.allSettled([
    store.write('doc.json', { rev: 1, text: 'A' }, 1),
    store.write('doc.json', { rev: 1, text: 'B' }, 1),
  ])
  expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected'])
  expect((await store.read('doc.json', Doc))?.rev).toBe(2)
})

test('saveMedia không ghi đè file đã có', async () => {
  await store.saveMedia('m/a.png', Buffer.from('một'))
  await expect(store.saveMedia('m/a.png', Buffer.from('hai'))).rejects.toThrow()
  expect(await readFile(join(root, 'm/a.png'), 'utf8')).toBe('một')
})

test('mediaPath chặn đường dẫn ra ngoài kho', () => {
  expect(() => store.mediaPath('../ngoai.png')).toThrow('Đường dẫn không hợp lệ')
  expect(() => store.mediaPath('C:/Windows/a.png')).toThrow('Đường dẫn không hợp lệ')
  expect(() => store.mediaPath('/etc/passwd')).toThrow('Đường dẫn không hợp lệ')
  expect(store.mediaPath('m/a.png')).toBe(join(root, 'm', 'a.png'))
})

test('list trả tên con, thư mục chưa có thì rỗng', async () => {
  expect(await store.list('x')).toEqual([])
  await store.write('x/b/doc.json', { rev: 0, text: '' }, 0)
  await store.write('x/a/doc.json', { rev: 0, text: '' }, 0)
  expect(await store.list('x')).toEqual(['a', 'b'])
})

test('đọc dồn dập trong lúc ghi không làm hỏng lần ghi nào', async () => {
  await store.write('doc.json', { rev: 0, text: 'x'.repeat(50_000) }, 0)
  let writing = true
  const readers = Array.from({ length: 8 }, async () => {
    while (writing) expect((await store.read('doc.json', Doc))!.rev).toBeGreaterThan(0)
  })
  try {
    for (let rev = 1; rev <= 100; rev++) await store.write('doc.json', { rev, text: 'x'.repeat(50_000) }, rev)
  } finally {
    writing = false
    await Promise.all(readers)
  }
  expect((await store.read('doc.json', Doc))!.rev).toBe(101)
})
