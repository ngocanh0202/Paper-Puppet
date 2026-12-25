import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { runCli } from '../src/cli/run.ts'
import { createApp } from '../src/server/app.ts'
import { startKit, type Kit } from './kit.ts'

let kit: Kit
let app: FastifyInstance
let url: string
let results: string
beforeEach(async () => {
  kit = await startKit()
  results = await mkdtemp(join(tmpdir(), 'pup-results-'))
  app = createApp(kit, results)
  url = await app.listen({ port: 0, host: '127.0.0.1' })
})
afterEach(async () => {
  await app.close()
  await kit.close()
})
const pup = (...argv: string[]) => runCli(argv, url)

test('chọn style rồi tạo nhân vật bằng lệnh', async () => {
  await pup('style', 'seed')
  expect(await pup('style', 'generate', 'all')).toHaveLength(15)
  await kit.queue.idle()
  await pup('style', 'lock', 'net-tho', '--palette', '#111, #a8463a', '--line', 'dày', '--ratio', '1:2')
  expect((await kit.styles.active('lich-su-hai'))!.palette).toEqual(['#111', '#a8463a'])
  await pup('char', 'create', '--name', 'Ngô Quyền', '--desc', 'a calm king')
  expect(await pup('char', 'show', 'ngo-quyen')).toMatchObject({ name: 'Ngô Quyền', description: 'a calm king' })
  expect(await pup('char', 'options', 'ngo-quyen', '--count', '2', '--note', 'bigger hat')).toHaveLength(2)
})

test('đặt khung mặt và vẽ mọi biểu cảm', async () => {
  const c = await kit.readyCharacter()
  await pup('char', 'face-box', c.slug, '52', '42', '80', '70')
  expect((await kit.characters.get(c.slug)).faceBox).toEqual({ x: 52, y: 42, w: 80, h: 70 })
  expect(await pup('char', 'express', c.slug, 'all')).toHaveLength(8)
})

test('trộn style với nhiều --ref', async () => {
  await kit.lockedStyle()
  const files = Object.values((await kit.styles.get('lich-su-hai', 'dong-ho')).images).map((a) => a[0]!.file)
  const made = await pup('style', 'add', '--name', 'Trộn', '--prompt', 'mix', '--ref', files[0]!, '--ref', files[1]!)
  expect(made).toMatchObject({ id: 'tron', refs: [files[0], files[1]] })
})

test('share ghi kết quả ra thư mục', async () => {
  expect(await pup('share')).toEqual({ folder: results, files: ['report.json'] })
})

test('hủy tất cả lượt vẽ', async () => {
  kit.comfy.hold(true)
  await pup('style', 'seed')
  await pup('style', 'generate', 'net-tho')
  expect(await pup('cancel', 'all')).toEqual({ cancelled: 3 })
})

test('không có lệnh duyệt', async () => {
  await expect(pup('char', 'approve', 'x')).rejects.toThrow('Không có lệnh "char approve"')
  await expect(pup()).rejects.toThrow('Không có lệnh')
})

test('thiếu tham số thì báo cách dùng', async () => {
  await expect(pup('char', 'create', '--desc', 'x')).rejects.toThrow('--name')
  await expect(pup('char', 'face-box', 'a', '1', 'hai', '3', '4')).rejects.toThrow('x y w h')
})

test('lỗi từ server hiện nguyên văn; server chưa bật thì chỉ cách bật', async () => {
  await expect(pup('char', 'show', 'khong-co')).rejects.toThrow('Không có nhân vật "khong-co"')
  await expect(runCli(['jobs'], 'http://127.0.0.1:9')).rejects.toThrow('Chưa bật Paper Puppet. Chạy: npm start')
})
