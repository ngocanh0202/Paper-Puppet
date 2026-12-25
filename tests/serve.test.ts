import { randomBytes } from 'node:crypto'
import { get } from 'node:http'
import Fastify from 'fastify'
import { expect, test } from 'vitest'
import { shut } from '../src/server/serve.ts'

test('đóng server không chờ trang đang tải dở video, nhưng câu trả lời ngắn vẫn tới nơi', async () => {
  const app = Fastify()
  app.get('/big', () => randomBytes(30_000_000))
  app.get('/slow', async () => { await new Promise((r) => setTimeout(r, 300)); return { saved: true } })
  const url = await app.listen({ port: 0, host: '127.0.0.1' })
  // Trình duyệt chỉ đọc một đoạn đầu rồi để đó, như khi xem video đang dừng.
  await new Promise<void>((resolve) => get(url + '/big', (res) => { res.once('readable', () => resolve()); res.on('error', () => {}) }).on('error', () => {}))
  const slow = fetch(url + '/slow').then((r) => r.json())
  await new Promise((r) => setTimeout(r, 100))
  const from = Date.now()
  await shut(app, 1000)
  expect(Date.now() - from).toBeLessThan(2500)
  expect(await slow).toEqual({ saved: true })
})
