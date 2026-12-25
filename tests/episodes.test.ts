import { mkdir } from 'node:fs/promises'
import { afterEach, beforeEach, expect, test } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { runCli } from '../src/cli/run.ts'
import { createApp } from '../src/server/app.ts'
import { InvalidError, NotFoundError } from '../src/server/errors.ts'
import { ConflictError } from '../src/server/store.ts'
import { lineSeconds } from '../src/shared/episode.ts'
import { CHANNEL, startKit, type Kit } from './kit.ts'

let kit: Kit
let app: FastifyInstance | undefined
beforeEach(async () => { kit = await startKit() })
afterEach(async () => {
  await app?.close()
  app = undefined
  await kit.close()
})

test('tạo tập: slug tiếng Việt, mặc định khoảng 15 phút, có research rỗng', async () => {
  const e = await kit.episodes.create(CHANNEL, { title: 'Trận Bạch Đằng', topic: 'Ngô Quyền năm 938' })
  expect(e).toMatchObject({ slug: 'tran-bach-dang', channel: CHANNEL, title: 'Trận Bạch Đằng', topic: 'Ngô Quyền năm 938', minMinutes: 13, maxMinutes: 17 })
  expect(await kit.episodes.get(e.slug)).toEqual(e)
  expect(await kit.store.list(`episodes/${e.slug}`)).toEqual(['episode.json', 'research.json'])
})

test('hai tập trùng tên không đè nhau, thư mục lạ bị bỏ qua', async () => {
  await kit.episodes.create(CHANNEL, { title: 'Bạch Đằng', topic: 'a' })
  expect((await kit.episodes.create(CHANNEL, { title: 'Bạch Đằng', topic: 'b' })).slug).toBe('bach-dang-2')
  await mkdir(kit.store.mediaPath('episodes/linh-tinh'))
  expect((await kit.episodes.list()).map((e) => e.topic)).toEqual(['a', 'b'])
})

test('thời lượng ngược, chủ đề rỗng → InvalidError; tập không có → NotFoundError', async () => {
  const create = (extra: object) => kit.episodes.create(CHANNEL, { title: 'A', topic: 'b', ...extra })
  await expect(create({ minMinutes: 18 })).rejects.toThrow(InvalidError)
  await expect(create({ minMinutes: 0 })).rejects.toThrow(InvalidError)
  await expect(create({ topic: '  ' })).rejects.toThrow(InvalidError)
  expect(await kit.episodes.list()).toEqual([])
  for (const slug of ['khong-co', '../channels', '']) await expect(kit.episodes.get(slug)).rejects.toThrow(NotFoundError)
})

test('đổi thời lượng tập, giữ phần khác; thời lượng sai → InvalidError', async () => {
  const e = await kit.episodes.create(CHANNEL, { title: 'A', topic: 'b' })
  expect(await kit.episodes.setLength(e.slug, 3, 5)).toMatchObject({ title: 'A', minMinutes: 3, maxMinutes: 5 })
  await expect(kit.episodes.setLength(e.slug, 9, 5)).rejects.toThrow(InvalidError)
  expect(await kit.episodes.get(e.slug)).toMatchObject({ minMinutes: 3 })
})

test('hồ sơ kênh có sẵn mặc định; sửa một trường giữ trường khác; rev cũ → ConflictError', async () => {
  const p = await kit.profiles.get(CHANNEL)
  expect(p).toMatchObject({ secondsPerWord: 0.28, pauseSeconds: 0.4 })
  expect(p.voice).toContain('tỉnh bơ')
  const saved = await kit.profiles.save(CHANNEL, { voice: 'Nghiêm trang' }, p.rev)
  expect(await kit.profiles.get(CHANNEL)).toEqual({ ...p, voice: 'Nghiêm trang', rev: saved.rev })
  await expect(kit.profiles.save(CHANNEL, { voice: 'x' }, p.rev)).rejects.toThrow(ConflictError)
  await expect(kit.profiles.save(CHANNEL, { secondsPerWord: 0 }, saved.rev)).rejects.toThrow(InvalidError)
})

test('lineSeconds: 10 tiếng = 3.2 giây, câu rỗng = 0', () => {
  const p = { secondsPerWord: 0.28, pauseSeconds: 0.4 }
  expect(lineSeconds('một hai ba bốn năm  sáu bảy tám chín mười ', p)).toBeCloseTo(3.2)
  expect(lineSeconds('  ', p)).toBe(0)
})

test('"all" chỉ vẽ 4 biểu cảm chính, biểu cảm mới vẽ riêng được', async () => {
  app = createApp(kit)
  const url = await app.listen({ port: 0, host: '127.0.0.1' })
  const c = await kit.readyCharacter()
  expect(await runCli(['char', 'express', c.slug, 'all'], url)).toHaveLength(8)
  expect(await runCli(['char', 'express', c.slug, 'ngac-nhien'], url)).toHaveLength(2)
  await kit.queue.idle()
  expect(Object.keys((await kit.characters.get(c.slug)).expressions).sort()).toEqual(['ngac-nhien', 'so', 'tinh-bo', 'tuc', 'venh-vao'])
})
