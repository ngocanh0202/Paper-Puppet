import type { FastifyInstance } from 'fastify'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { afterEach, expect, test, vi } from 'vitest'
import { createApp } from '../src/server/app.ts'
import { DataDirError, checkDataDir, openSettings } from '../src/server/settings.ts'
import { startFakeComfy } from './fakeComfy.ts'
import { CHANNEL, startKit, type Kit } from './kit.ts'

let kit: Kit | undefined
let app: FastifyInstance | undefined
afterEach(async () => {
  await app?.close()
  await kit?.close()
  kit = app = undefined
})
const temp = () => mkdtemp(join(tmpdir(), 'pup cài đặt '))
const post = async (url: string, body: object) => {
  const res = await app!.inject({ method: 'POST', url, payload: body })
  return { status: res.statusCode, body: res.json() }
}
const get = async (url: string) => (await app!.inject({ url })).json()

test('file viết tay chỉ có comfyUrl: đọc được, sửa được, giữ khóa lạ', async () => {
  const dir = await temp()
  const file = join(dir, 'config.local.json')
  await writeFile(file, JSON.stringify({ comfyUrl: 'http://127.0.0.1:8188', ghiChu: 'của tôi' }))
  const settings = await openSettings({ file, app: false, dataDir: join(dir, 'data'), resultsDir: join(dir, 'results') })
  expect(settings.get()).toMatchObject({ rev: 0, theme: 'system', comfyUrl: 'http://127.0.0.1:8188', voiceUrl: 'http://127.0.0.1:8100' })
  await settings.change({ theme: 'light' }, 0)
  expect(JSON.parse(await readFile(file, 'utf8'))).toMatchObject({ comfyUrl: 'http://127.0.0.1:8188', ghiChu: 'của tôi', theme: 'light', rev: 1 })
})

test('chưa có file thì dùng mặc định và chưa ghi gì', async () => {
  const dir = await temp()
  const settings = await openSettings({ file: join(dir, 'config.local.json'), app: false, dataDir: join(dir, 'data'), resultsDir: join(dir, 'results') })
  expect(settings.get().comfyUrl).toBe('http://127.0.0.1:8000')
  expect(existsSync(join(dir, 'config.local.json'))).toBe(false)
})

test('đổi địa chỉ có tác dụng ngay, không cần bật lại', async () => {
  kit = await startKit()
  app = createApp(kit)
  const other = await startFakeComfy()
  const { rev } = await get('/api/settings')
  expect((await post('/api/settings', { comfyUrl: `${other.url}/`, rev })).status).toBe(200)
  expect(kit.client.baseUrl).toBe(other.url)
  await other.close()
  expect((await app.inject({ url: '/api/doctor' })).json().error).toContain(other.url)
})

test('địa chỉ sai, giọng AI ngoài mạng nhà, và rev cũ đều bị từ chối, không đổi gì', async () => {
  kit = await startKit()
  app = createApp(kit)
  const before = await get('/api/settings')
  expect((await post('/api/settings', { comfyUrl: 'ftp://x', rev: before.rev })).status).toBe(400)
  expect((await post('/api/settings', { voiceUrl: 'https://example.com', rev: before.rev })).status).toBe(400)
  expect((await post('/api/settings', { resultsDir: 'results', rev: before.rev })).status).toBe(400)
  await post('/api/settings', { theme: 'dark', rev: before.rev })
  expect((await post('/api/settings', { theme: 'light', rev: before.rev })).status).toBe(409)
  expect(await get('/api/settings')).toMatchObject({ theme: 'dark', comfyUrl: before.comfyUrl, voiceUrl: before.voiceUrl })
})

test('mặc định đóng cửa sổ thì ở lại dưới khay, chưa mở cùng Windows; đổi thì vỏ đọc được ở trạng thái', async () => {
  kit = await startKit({ app: true })
  app = createApp(kit)
  const { rev, tray, startup } = await get('/api/settings')
  expect({ tray, startup }).toEqual({ tray: true, startup: false })
  expect(await get('/api/status')).toMatchObject({ tray: true, startup: false })
  expect((await post('/api/settings', { tray: 'không', rev })).status).toBe(400)
  expect((await post('/api/settings', { tray: false, startup: true, rev })).body).toMatchObject({ tray: false, startup: true })
  expect(await get('/api/status')).toMatchObject({ tray: false, startup: true })
  expect(JSON.parse(await readFile(kit.settings.file, 'utf8'))).toMatchObject({ tray: false, startup: true })
})

test('chỉ nhận thư mục trống hoặc dữ liệu Paper Puppet, và không nhận thư mục cài app', async () => {
  const dir = await temp()
  const make = async (name: string, inside?: string) => {
    await mkdir(join(dir, name, inside ?? ''), { recursive: true })
    return join(dir, name)
  }
  await expect(checkDataDir(join(dir, 'chưa có'))).resolves.toBeUndefined()
  await expect(checkDataDir(await make('trống'))).resolves.toBeUndefined()
  await expect(checkDataDir(await make('cũ', 'channels'))).resolves.toBeUndefined()
  await expect(checkDataDir(await make('ảnh cưới', 'album'))).rejects.toThrow('không phải dữ liệu Paper Puppet')
  await expect(checkDataDir('data')).rejects.toThrow('đầy đủ')
  await expect(checkDataDir(join(dir, 'app', 'data'), join(dir, 'app'))).rejects.toThrow('thư mục cài app')
  await writeFile(join(dir, 'tệp'), 'x')
  await expect(checkDataDir(join(dir, 'tệp'))).rejects.toThrow('không phải thư mục')
})

test('app: lần đầu nhận nơi để dữ liệu và nhớ; thư mục đó mất thì báo, không tạo kho trống mới', async () => {
  const home = await temp()
  const file = join(home, 'settings.json')
  const dataDir = join(home, 'kho')
  await expect(openSettings({ file, app: true, resultsDir: home })).rejects.toThrow(DataDirError)
  const first = await openSettings({ file, app: true, dataDir, resultsDir: home })
  expect(first.dataDir).toBe(dataDir)
  expect(existsSync(dataDir)).toBe(true)
  const again = await openSettings({ file, app: true, resultsDir: home })
  expect(again.dataDir).toBe(dataDir)
  await rm(dataDir, { recursive: true })
  await expect(openSettings({ file, app: true, resultsDir: home })).rejects.toThrow('Không thấy thư mục dữ liệu')
  expect(existsSync(dataDir)).toBe(false)
})

test('đổi thư mục dữ liệu: chỉ trong app, chỉ khi rảnh, và để nguyên dữ liệu cũ', async () => {
  let restarts = 0
  kit = await startKit({ app: true, restart: () => void restarts++ })
  app = createApp(kit)
  const old = kit.settings.dataDir
  const next = join(await temp(), 'kho mới')
  let { rev } = await get('/api/settings')

  const [style] = await kit.styles.seed(CHANNEL)
  await kit.styles.generate(CHANNEL, style!.id)
  const busy = await post('/api/settings/data-dir', { dataDir: next, rev })
  expect(busy).toMatchObject({ status: 400, body: { error: expect.stringContaining('đang vẽ') } })
  await kit.queue.idle()

  expect((await post('/api/settings/data-dir', { dataDir: next, rev })).status).toBe(200)
  expect(restarts).toBe(1)
  expect(existsSync(join(old, 'channels'))).toBe(true)
  expect((await get('/api/settings')).nextDataDir).toBe(next)
  rev = (await get('/api/settings')).rev
  expect(JSON.parse(await readFile(kit.settings.file, 'utf8')).dataDir).toBe(next)
})

test('bản mã nguồn: không đổi được thư mục dữ liệu, và nói vì sao', async () => {
  kit = await startKit()
  app = createApp(kit)
  const { rev, canMoveData } = await get('/api/settings')
  expect(canMoveData).toBe(false)
  expect((await post('/api/settings/data-dir', { dataDir: await temp(), rev })).body.error).toContain('PAPER_PUPPET_DATA')
})

test('trạng thái: đang vẽ mấy hình, và bản xuất gần nhất', async () => {
  kit = await startKit()
  app = createApp(kit)
  expect(await get('/api/status')).toMatchObject({ app: 'paper-puppet', version: expect.any(String), dataDir: kit.settings.dataDir, comfy: null, drawing: 0, speaking: 0, render: null, lastRender: null, update: null })
  await get('/api/doctor')
  const [style] = await kit.styles.seed(CHANNEL)
  await kit.styles.generate(CHANNEL, style!.id)
  const now = await get('/api/status')
  expect(now.drawing).toBeGreaterThan(0)
  expect(now.comfy).toEqual(expect.any(String))
})

test('dữ liệu có file hỏng: thoát mã 76 và chỉ ra file nào, để app cho chọn thư mục khác', async () => {
  const home = await mkdtemp(join(tmpdir(), 'pup-hong-'))
  await mkdir(join(home, 'data', 'channels'), { recursive: true })
  await writeFile(join(home, 'data', 'jobs.json'), '{"rev":1,"jobs":[')
  const child = spawn(process.execPath, ['--import', 'tsx', 'src/server/main.ts'], { env: { ...process.env, PAPER_PUPPET_HOME: home, PAPER_PUPPET_DATA: join(home, 'data'), PAPER_PUPPET_PORT: '4387' } })
  let said = ''
  child.stderr.on('data', (d) => { said += d })
  expect(await new Promise((r) => child.on('exit', r))).toBe(76)
  expect(said).toContain('jobs.json')
  expect(said).toContain('sao lưu')
  expect(said).not.toContain('SyntaxError')
})

test('đang sao lưu thì trạng thái nói rõ, và chưa cho đổi thư mục dữ liệu', async () => {
  kit = await startKit({ app: true, restart: () => {} })
  app = createApp(kit)
  const { store } = kit
  const call = (url: string, payload?: object) => app!.inject({ method: payload ? 'POST' : 'GET', url, headers: { host: 'localhost:4310' }, ...(payload && { payload }) })
  const read = store.readBytes.bind(store)
  let go = () => {}
  const held = new Promise<void>((r) => { go = r })
  store.readBytes = async (rel) => { await held; return read(rel) }
  const saving = call('/api/backup', { folder: await mkdtemp(join(tmpdir(), 'pup-zip-')) })
  await vi.waitFor(async () => expect((await call('/api/status')).json().backingUp).toBe(true))
  const refused = await call('/api/settings/data-dir', { dataDir: join(tmpdir(), 'pup-khac'), rev: (await call('/api/settings')).json().rev })
  expect([refused.statusCode, refused.json().error]).toEqual([400, expect.stringContaining('đang sao lưu')])
  go()
  expect((await saving).statusCode).toBe(200)
  expect((await call('/api/status')).json().backingUp).toBe(false)
})
