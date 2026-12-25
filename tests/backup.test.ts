import { mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { beforeEach, expect, test } from 'vitest'
import { backup, readZip } from '../src/server/backup.ts'
import { Store } from '../src/server/store.ts'

let data: string
let to: string
let store: Store
const big = randomBytes(3_000_000)
const put = async (rel: string, content: string | Buffer) => {
  await mkdir(dirname(join(data, rel)), { recursive: true })
  await writeFile(join(data, rel), content)
}
beforeEach(async () => {
  data = await mkdtemp(join(tmpdir(), 'pup dữ liệu '))
  to = join(await mkdtemp(join(tmpdir(), 'pup lưu ')), 'Sao lưu')
  store = new Store(data)
  await put('channels/kenh/channel.json', '{"rev":1}')
  await put('library/props/Cọc gỗ/a.png', big)
  await put('episodes/a/renders/r1.json', '{"rev":1}')
  await put('episodes/a/renders/r1.mp4', 'video')
  await put('episodes/a/script.json.123.tmp', 'dở')
})
const at = new Date(2026, 11, 25, 21, 40)

test('zip giống dữ liệu từng byte, bỏ video đã xuất và file tạm', async () => {
  const made = await backup(store, data, to, at)
  expect(made.file).toBe(join(to, 'paper-puppet-2026-12-25-2140.zip'))
  const files = await readZip(made.file)
  expect([...files.keys()].sort()).toEqual(['data/channels/kenh/channel.json', 'data/library/props/Cọc gỗ/a.png'])
  expect(files.get('data/library/props/Cọc gỗ/a.png')!.equals(big)).toBe(true)
  expect(made).toMatchObject({ files: 2, bytes: expect.any(Number) })
})

test('hai lần trong cùng một phút: không đè bản trước', async () => {
  const [a, b] = [await backup(store, data, to, at), await backup(store, data, to, at)]
  expect(a.file).not.toBe(b.file)
  expect(await readdir(to)).toHaveLength(2)
})

test('dữ liệu đang được ghi liên tục: mọi JSON trong zip vẫn trọn vẹn', async () => {
  await store.write('episodes/a/script.json', { rev: 0, text: 'x' }, 0)
  let on = true
  const writing = (async () => {
    for (let rev = 1; on; rev++) await store.write('episodes/a/script.json', { rev, text: 'x'.repeat((rev * 997) % 50_000) }, rev)
  })()
  try {
    for (let i = 0; i < 5; i++) {
      const files = await readZip((await backup(store, data, to, at)).file)
      expect(JSON.parse(files.get('data/episodes/a/script.json')!.toString()).rev).toBeGreaterThan(0)
    }
  } finally {
    on = false
    await writing
  }
})

test('không lưu vào trong chính thư mục dữ liệu, và kho trống thì báo', async () => {
  await expect(backup(store, data, join(data, 'lưu'), at)).rejects.toThrow('ngoài thư mục dữ liệu')
  const empty = await mkdtemp(join(tmpdir(), 'pup-trong-'))
  await expect(backup(new Store(empty), empty, to, at)).rejects.toThrow('Chưa có gì để sao lưu')
})

test('hỏng giữa chừng: báo lỗi và không để lại file nào', async () => {
  const broken = new Store(data)
  broken.readBytes = async () => { throw new Error('đọc hỏng') }
  await expect(backup(broken, data, to, at)).rejects.toThrow('đọc hỏng')
  expect(await readdir(to)).toEqual([])
})

test('file zip bị hỏng một byte thì kiểm tra phải phát hiện', async () => {
  const { file } = await backup(store, data, to, at)
  const bytes = await readFile(file)
  bytes[2_000_000]! ^= 0xff
  await writeFile(file, bytes)
  await expect(readZip(file)).rejects.toThrow()
})

test('hình thêm vào trong lúc đọc JSON vẫn có trong zip', async () => {
  const busy = new Store(data)
  const read = busy.readBytes.bind(busy)
  busy.readBytes = async (rel) => {
    await put('library/props/Cọc gỗ/b.png', 'hình mới')
    return read(rel)
  }
  expect([...(await readZip((await backup(busy, data, to, at)).file)).keys()]).toContain('data/library/props/Cọc gỗ/b.png')
})

test('dọn file dở của lần sao lưu bị tắt giữa chừng, không đụng file khác', async () => {
  await mkdir(to, { recursive: true })
  await writeFile(join(to, 'paper-puppet-2026-12-24-0900.zip.4242.part'), 'dở')
  await writeFile(join(to, 'phim.part'), 'của người khác')
  const { file } = await backup(store, data, to, at)
  expect((await readdir(to)).sort()).toEqual([basename(file), 'phim.part'])
})
