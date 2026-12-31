import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, open, readFile, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, test } from 'vitest'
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

test('ghi hình dở dang không để lại file hỏng ở đường dẫn thật', async () => {
  const bad = { length: 10 } as unknown as Buffer
  await expect(store.saveMedia('m/b.png', bad)).rejects.toThrow()
  await store.saveMedia('m/b.png', Buffer.from('đủ'))
  expect(await store.list('m')).toEqual(['b.png'])
})

test('file chỉ xuất hiện khi đã ghi xong', async () => {
  const big = Buffer.alloc(30_000_000, 1)
  const saving = store.saveMedia('m/to.png', big)
  let partial = 0
  let done = false
  void saving.then(() => (done = true))
  while (!done) {
    const size = await stat(join(root, 'm/to.png')).then((s) => s.size, () => null)
    if (size !== null && size !== big.length) partial++
  }
  expect(partial).toBe(0)
})

test('tạo file từ nơi khác mang về: giữ nguyên rev, có dấu niêm, không đè file có sẵn', async () => {
  const rel = 'episodes/a/timeline.json'
  expect((await store.create(rel, { rev: 7, text: 'gốc' })).rev).toBe(7)
  expect(JSON.parse(await readFile(join(root, rel), 'utf8'))).toMatchObject({ rev: 7, text: 'gốc', seal: expect.any(String) })
  await expect(store.create(rel, { rev: 9, text: 'đè' })).rejects.toBeInstanceOf(ConflictError)
  expect(await store.read(rel, Doc)).toEqual({ rev: 7, text: 'gốc' })
})

test('đặt file có sẵn trên đĩa vào kho: chép đúng, không đè', async () => {
  const from = join(await mkdtemp(join(tmpdir(), 'pup từ ')), 'a.png')
  await writeFile(from, 'một')
  await store.place('library/x/a.png', from)
  await writeFile(from, 'hai')
  await expect(store.place('library/x/a.png', from)).rejects.toMatchObject({ code: 'EEXIST' })
  expect(await readFile(join(root, 'library/x/a.png'), 'utf8')).toBe('một')
  expect(await store.list('library/x')).toEqual(['a.png'])
})

describe('dời một tập vào thùng rác', () => {
  const file = 'episodes/bach-dang/episode.json'
  const here = () => existsSync(join(root, 'episodes/bach-dang'))
  const binned = () => existsSync(join(root, 'trash/bach-dang/episode.json'))
  beforeEach(() => store.write(file, { rev: 0, text: 'gốc' }, 0))

  test('dời đi rồi thì ghi trễ bị từ chối, và thư mục cũ không mọc lại', async () => {
    await store.moveEpisode('bach-dang', 'trash')
    expect([here(), binned()]).toEqual([false, true])
    // Mở lại app thì tập trong thùng rác vẫn bị chặn ghi.
    for (const s of [store, new Store(root)]) {
      await expect(s.write(file, { rev: 1, text: 'trễ' }, 1)).rejects.toThrow('đã bị xóa')
      await expect(s.create('episodes/bach-dang/moi.json', { rev: 1 })).rejects.toThrow('đã bị xóa')
      await expect(s.saveMedia('episodes/bach-dang/voice/a.wav', Buffer.from('a'))).rejects.toThrow('đã bị xóa')
    }
    expect(here()).toBe(false)
    expect(await store.write('episodes/khac/episode.json', { rev: 0, text: 'tập khác' }, 0)).toMatchObject({ rev: 1 })
  })
  test('dời đúng lúc đang ghi dồn dập: không mất tập, không sót thư mục rỗng', async () => {
    const writes = Array.from({ length: 20 }, (_, i) => store.saveMedia(`episodes/bach-dang/voice/${i}.wav`, Buffer.alloc(20_000)))
    const move = store.moveEpisode('bach-dang', 'trash')
    const late = Promise.allSettled(Array.from({ length: 20 }, (_, i) => store.saveMedia(`episodes/bach-dang/voice/tre-${i}.wav`, Buffer.alloc(20_000))))
    expect((await Promise.allSettled(writes)).every((r) => r.status === 'fulfilled')).toBe(true)
    expect((await late).every((r) => r.status === 'rejected')).toBe(true)
    await move
    expect([here(), binned()]).toEqual([false, true])
    expect(await store.list('trash/bach-dang/voice')).toHaveLength(20)
  })
  test('lấy về thì đọc và ghi lại được', async () => {
    await store.moveEpisode('bach-dang', 'trash')
    await store.moveEpisode('bach-dang', 'episodes')
    expect(binned()).toBe(false)
    expect(await store.write(file, { rev: 1, text: 'tiếp' }, 1)).toEqual({ rev: 2, text: 'tiếp' })
  })
  test('nơi tới đã có tập cùng tên thì từ chối, hai bên còn nguyên', async () => {
    await mkdir(join(root, 'trash/bach-dang'), { recursive: true })
    await writeFile(join(root, 'trash/bach-dang/cu.txt'), 'bản cũ')
    await expect(store.moveEpisode('bach-dang', 'trash')).rejects.toThrow('Thùng rác')
    expect([here(), existsSync(join(root, 'trash/bach-dang/cu.txt'))]).toEqual([true, true])
  })
  test.runIf(process.platform === 'win32')('có chương trình đang giữ file: báo rõ, tập còn nguyên và vẫn ghi được', async () => {
    const held = await open(join(root, file))
    try {
      await expect(store.moveEpisode('bach-dang', 'trash')).rejects.toThrow('đang được mở')
      expect([here(), binned()]).toEqual([true, false])
    } finally { await held.close() }
    expect(await store.write(file, { rev: 1, text: 'tiếp' }, 1)).toMatchObject({ rev: 2 })
  })
  test('xóa hẳn: chỉ xóa trong thùng rác, tên cũ vẫn giữ chỗ tới khi mở lại app', async () => {
    await expect(store.dropTrash('bach-dang')).rejects.toThrow('Thùng rác')
    expect(here()).toBe(true)
    await store.moveEpisode('bach-dang', 'trash')
    expect(await store.episodeNames()).toEqual(['bach-dang'])
    await store.dropTrash('bach-dang')
    expect(await store.list('trash')).toEqual([])
    // Cửa sổ nào còn mở tập đó mà lưu trễ thì không được dựng lại nó, hay ghi nhầm vào tập mới cùng tên.
    expect(await store.episodeNames()).toEqual(['bach-dang'])
    await expect(store.write(file, { rev: 0, text: 'ma' }, 0)).rejects.toThrow('đã bị xóa')
    expect(await new Store(root).episodeNames()).toEqual([])
  })
  test('app tắt lúc đang xóa hẳn: lần mở sau dọn nốt, tập khác trong thùng rác còn nguyên', async () => {
    await store.moveEpisode('bach-dang', 'trash')
    await mkdir(join(root, 'trash/.xoa-tam-cam-1'), { recursive: true })
    await store.sweepTrash()
    expect(await store.list('trash')).toEqual(['bach-dang'])
  })
})
