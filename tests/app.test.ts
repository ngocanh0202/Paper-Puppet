import { afterEach, beforeEach, expect, test } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createApp } from '../src/server/app.ts'
import { startKit, type Kit } from './kit.ts'

let kit: Kit
let app: FastifyInstance
beforeEach(async () => {
  kit = await startKit()
  app = createApp(kit)
})
afterEach(async () => {
  await app.close()
  await kit.close()
})
const call = (method: 'GET' | 'POST', url: string, payload?: object, headers = {}) =>
  app.inject({ method, url, ...(payload && { payload }), headers: { host: 'localhost:4310', ...headers } })

test('đi trọn đường: chốt style, tạo nhân vật, chọn gốc, khung mặt, biểu cảm, duyệt', async () => {
  const style = (await call('POST', '/api/styles/seed')).json()[0]
  expect((await call('POST', `/api/styles/${style.id}/generate`)).json()).toHaveLength(3)
  await kit.queue.idle()
  const locked = await call('POST', `/api/styles/${style.id}/lock`, { palette: ['#111'], lineWeight: 'dày', headBodyRatio: '1:2' })
  expect(locked.json().version).toBe(1)
  let c = (await call('POST', '/api/characters', { name: 'Hoằng Tháo' })).json()
  c = (await call('POST', `/api/characters/${c.slug}/base`, { assetId: c.options[0].id, rev: c.rev })).json()
  c = (await call('POST', `/api/characters/${c.slug}/face-box`, { box: { x: 50, y: 40, w: 90, h: 80 }, rev: c.rev })).json()
  expect((await call('POST', `/api/characters/${c.slug}/expressions/so`, {})).json()).toHaveLength(2)
  await kit.queue.idle()
  c = (await call('GET', `/api/characters/${c.slug}`)).json()
  const done = await call('POST', `/api/characters/${c.slug}/review`, { target: { expression: 'so', index: 0 }, status: 'approved', rev: c.rev })
  expect(done.json().expressions.so[0].status).toBe('approved')
  const image = await call('GET', `/media/${done.json().expressions.so[0].closed.cutoutFile}`)
  expect(image.headers['content-type']).toBe('image/png')
  expect((await call('GET', '/api/jobs')).json().every((j: any) => j.state === 'done')).toBe(true)
})

test('dữ liệu sai trả 400, không có trả 404, rev cũ trả 409, đều có lời báo', async () => {
  await kit.lockedStyle()
  const c = await kit.characters.create('lich-su-hai', { name: 'Hoằng Tháo' })
  const cases = [
    [400, await call('POST', '/api/characters', { name: 5 })],
    [400, await call('POST', '/api/characters', { name: '!!!', description: 'x' })],
    [400, await call('POST', '/api/characters', { name: 'Không Mô Tả' })],
    [404, await call('GET', '/api/characters/khong-co')],
    [404, await call('POST', '/api/jobs/khong-co/retry')],
    [409, await call('POST', `/api/characters/${c.slug}/base`, { assetId: c.options[0]!.id, rev: 99 })],
  ] as const
  for (const [code, res] of cases) {
    expect(res.statusCode).toBe(code)
    expect(res.json().error).toEqual(expect.any(String))
  }
})

test('ComfyUI tắt thì doctor trả 503, phần còn lại vẫn chạy', async () => {
  expect((await call('GET', '/api/doctor')).json()).toMatchObject({ ok: true })
  await kit.comfy.setOnline(false)
  const res = await call('GET', '/api/doctor')
  expect(res.statusCode).toBe(503)
  expect(res.json().error).toContain('Không nối được ComfyUI')
  expect((await call('GET', '/api/styles')).statusCode).toBe(200)
})

test('/media chỉ phục vụ hình trong kho', async () => {
  for (const url of ['/media/..%2f..%2fpackage.json', '/media/..%2f..%2fx.png', '/media/jobs.json', '/media/khong-co.png', '/media/C:%2fa.png']) {
    expect((await call('GET', url)).statusCode).toBe(404)
  }
})

test('trang web lạ không gọi được vào server', async () => {
  expect((await call('GET', '/api/styles', undefined, { host: 'evil.example' })).statusCode).toBe(403)
  expect((await call('POST', '/api/styles/seed', {}, { origin: 'https://evil.example' })).statusCode).toBe(403)
  expect((await call('POST', '/api/styles/seed', {}, { origin: 'http://localhost:5173' })).statusCode).toBe(200)
})
