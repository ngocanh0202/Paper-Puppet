import type { FastifyInstance } from 'fastify'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { EpisodeSchema } from '../src/shared/episode.ts'
import type { TransferView } from '../src/shared/transfer.ts'
import { mutate } from '../src/server/assets.ts'
import { createApp } from '../src/server/app.ts'
import type { TransferOptions } from '../src/server/transfer/service.ts'
import { startApprovedKit } from './episodeKit.ts'
import { CHANNEL, startKit, type Kit } from './kit.ts'

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })
let from: Awaited<ReturnType<typeof startApprovedKit>>
const open: { kit: Kit; app: FastifyInstance }[] = []
let sender: ReturnType<typeof machine>
let receiver: ReturnType<typeof machine>
const machine = (kit: Kit) => {
  const app = createApp(kit)
  open.push({ kit, app })
  const call = async (path: string, body?: object, headers: Record<string, string> = {}) => {
    const res = await app.inject({ method: body ? 'POST' : 'GET', url: `/api/transfer${path}`, ...(body && { payload: body }), headers: { host: '127.0.0.1', ...headers } })
    return { code: res.statusCode, body: res.json() as TransferView & { error?: string } }
  }
  const until = async (part: 'share' | 'incoming', state: string) => {
    await expect.poll(async () => (await call('')).body[part]?.state, { timeout: 30_000 }).toBe(state)
    return (await call('')).body[part] as any
  }
  return { kit, app, call, until }
}
const other = (transfer?: TransferOptions) => startKit(transfer && { transfer })
beforeEach(async () => {
  from = await startApprovedKit()
  sender = machine(from)
  receiver = machine(await other())
})
afterEach(async () => { for (const { kit, app } of open.splice(0)) { await kit.transfer.quit(); await app.close(); await kit.close() } })

test('cùng wifi: mở link, bên kia xem trước rồi nhận, dừng thì link chết', async () => {
  expect((await sender.call('/share', { slug: from.slug, way: 'lan' })).code).toBe(200)
  const { links, title } = await sender.until('share', 'on')
  expect(title).toBe('Bạch Đằng')
  expect((await sender.call('/share', { slug: from.slug, way: 'lan' })).body.error).toMatch(/Dừng lại trước/)
  expect((await receiver.call('/receive', {})).code).toBe(400)
  await receiver.call('/fetch', { link: links[0] })
  const { plan } = await receiver.until('incoming', 'ready')
  expect(plan).toMatchObject({ title: 'Bạch Đằng', reused: [], renamed: [] })
  expect(await receiver.kit.episodes.list()).toEqual([])
  await receiver.call('/receive', {})
  expect((await receiver.until('incoming', 'done')).result).toMatchObject({ slug: from.slug })
  expect((await receiver.kit.script.get(from.slug))!.beats.every((b) => b.approved)).toBe(true)
  await expect.poll(async () => (await sender.call('')).body.share?.done).toBe(1)
  expect(sender.kit.transfer.busy()).toMatch(/chia sẻ/)
  expect((await sender.call('/stop', {})).body.share).toBeNull()
  await expect(fetch(links[0])).rejects.toThrow()
  expect(sender.kit.transfer.busy()).toBe(false)
  const left = (await readdir(tmpdir())).filter((n) => n.startsWith(`paper-puppet-transfer-${process.pid}-`))
  expect(left).toEqual([])
})

test('lưu ra file không đè file cũ, rồi gửi file lên theo dòng để nhận', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'pup ra file '))
  const save = async () => { await sender.call('/export', { slug: from.slug, folder }); return (await sender.until('share', 'saved')).file as string }
  const [first, second] = [await save(), await save()]
  expect([first, second]).toEqual([join(folder, 'bach-dang.paperpuppet'), join(folder, 'bach-dang (2).paperpuppet')])
  expect((await sender.call('/export', { slug: from.slug, folder: join(folder, 'không có') })).body.error).toMatch(/Không có thư mục/)
  const url = await receiver.app.listen({ port: 0, host: '127.0.0.1' })
  const send = async (body: Buffer) => (await fetch(`${url}/api/transfer/upload`, { method: 'POST', headers: { 'content-type': 'application/x-paper-puppet' }, body: new Uint8Array(body) })).status
  expect(await send(Buffer.from('không phải zip'))).toBe(200)
  expect((await receiver.until('incoming', 'failed')).error).toMatch(/không phải gói/)
  expect(await send(await readFile(first))).toBe(200)
  await receiver.until('incoming', 'ready')
  expect((await receiver.call('/discard', {})).body.incoming).toBeNull()
})

test('agent không có lời chủ kênh thì không mở, không nhận được', async () => {
  const agent = { 'x-paper-puppet-actor': 'agent' }
  for (const [path, body] of [['/share', { slug: from.slug, way: 'lan' }], ['/export', { slug: from.slug }], ['/fetch', { link: 'x' }], ['/receive', {}], ['/discard', {}], ['/stop', {}], ['/tools/cloudflare', {}], ['/ngrok-token', { token: null }]] as const) {
    expect((await sender.call(path, body, agent)).code, path).toBe(403)
  }
  expect((await sender.call('', undefined, agent)).code).toBe(200)
})

test('khác wifi: server chỉ nghe ở máy này, link lấy từ đường hầm; đường hầm chết thì báo', async () => {
  const runs = join(await mkdtemp(join(tmpdir(), 'pup-')), 'runs.txt')
  const make = async (mode: string) => {
    const kit = await other({ port: 0, reach: async () => mode !== 'cloudflare' && new Promise((ok) => setTimeout(() => ok(true), 1000)), reachMs: 1, tools: { path: [] }, command: () => [process.execPath, fileURLToPath(new URL('./fakeTunnel.mjs', import.meta.url)), mode, runs] })
    const m = machine(kit)
    return { ...m, slug: (await kit.episodes.create(CHANNEL, { title: 'A', topic: 'b' })).slug }
  }
  const good = await make('cloudflare')
  await good.call('/share', { slug: good.slug, way: 'cloudflare' })
  const { links, note } = await good.until('share', 'on')
  expect(links).toEqual([expect.stringMatching(/^https:\/\/giay-cat-vui\.trycloudflare\.com\/t\/[\w-]{22}$/)])
  expect(note).toMatch(/chưa tự gọi thử/)
  const dead = await make('dies')
  await dead.call('/share', { slug: dead.slug, way: 'cloudflare' })
  expect((await dead.until('share', 'failed')).error).toMatch(/tắt giữa chừng/)
  // Lúc đường hầm chết, app còn đang tự gọi thử link. Gọi xong cũng không được báo là đang chia sẻ.
  await new Promise((ok) => setTimeout(ok, 1500))
  expect((await dead.call('')).body.share).toMatchObject({ state: 'failed', links: [], error: expect.stringMatching(/tắt giữa chừng/) })
  expect(dead.kit.transfer.busy()).toBe(false)
})

test('không tạo được chỗ tạm khi gửi file lên thì báo lỗi, không treo', async () => {
  const usual = { TEMP: process.env.TEMP, TMP: process.env.TMP, TMPDIR: process.env.TMPDIR }
  for (const k of Object.keys(usual)) process.env[k] = join(tmpdir(), 'pup-khong-co')
  try {
    await expect(receiver.kit.transfer.upload(Readable.from(['x']))).rejects.toThrow(/Chưa mở được gói/)
  } finally {
    for (const [k, v] of Object.entries(usual)) if (v === undefined) delete process.env[k]; else process.env[k] = v
  }
})

test('chưa có công cụ thì nói phải làm gì; link sai bị từ chối ngay', async () => {
  expect((await sender.call('/share', { slug: from.slug, way: 'ngrok' })).body).toMatchObject({ error: expect.stringMatching(/chưa có ngrok/) })
  expect((await sender.call('')).body.share).toBeNull()
  expect((await receiver.call('/fetch', { link: 'http://example.com/t/abcdefghijklmnopqrstuv' })).body.error).toMatch(/Link/)
})

test('bấm dừng khi đang gói thì không mở link nữa; mở app dọn gói sót của lần chạy đã chết', async () => {
  await sender.call('/share', { slug: from.slug, way: 'lan' })
  await sender.call('/stop', {})
  await expect.poll(async () => (await readdir(tmpdir())).filter((n) => n.startsWith(`paper-puppet-transfer-${process.pid}-`))).toEqual([])
  const [dead, alive, stranger] = [join(tmpdir(), 'paper-puppet-transfer-999999999-abc123'), join(tmpdir(), `paper-puppet-transfer-${process.ppid}-abc123`), join(tmpdir(), 'paper-puppet-transfer-ghi-chu')]
  for (const d of [dead, alive, stranger]) { await mkdir(d, { recursive: true }); await writeFile(join(d, 'a'), 'x') }
  await sender.kit.transfer.tidy()
  expect([dead, alive, stranger].map((d) => existsSync(d))).toEqual([false, true, true])
  expect((await stat(alive)).isDirectory()).toBe(true)
  const { rm } = await import('node:fs/promises')
  await rm(alive, { recursive: true }); await rm(stranger, { recursive: true })
})

test('lời nhờ AI khác viết lại một tập nhận về dùng nhân vật của kênh đã làm ra tập đó', async () => {
  const host = { slug: 'bac-tu', name: 'Bác Tư', description: 'an old farmer', personality: 'hay cãi' }
  await mutate(sender.kit.store, `episodes/${from.slug}/episode.json`, EpisodeSchema, (e) => void (e.made = { host, secondsPerWord: 0.3, pauseSeconds: 0.2 }))
  const res = await sender.app.inject({ url: `/api/story-prompt?episode=${from.slug}`, headers: { host: '127.0.0.1' } })
  expect(res.json().prompt).toContain('Bác Tư')
})
