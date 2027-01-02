import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { createServer as createTcp, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { createApp } from '../src/server/app.ts'
import { kill } from '../src/server/voiceHost.ts'
import { startKit, type Kit } from './kit.ts'
import { startFakeTts } from './fakeTts.ts'

const freePort = async () => {
  const s = createTcp().listen(0, '127.0.0.1')
  await new Promise((r) => s.once('listening', r))
  const { port } = s.address() as AddressInfo
  await new Promise((r) => s.close(r))
  return port
}
let kit: Kit
let port: number
let dir: string
let closing: (() => Promise<unknown>)[]
beforeEach(async () => {
  port = await freePort()
  kit = await startKit({ voiceUrl: `http://127.0.0.1:${port}` })
  // Tên có dấu cách và dấu tiếng Việt, như thư mục thật của chủ kênh.
  dir = await mkdtemp(join(tmpdir(), 'Giọng của tôi '))
  await mkdir(join(dir, 'apps'))
  await mkdir(join(dir, '.venv', process.platform === 'win32' ? 'Scripts' : 'bin'), { recursive: true })
  await writeFile(join(dir, 'apps', 'openai_speech.py'), '')
  await writeFile(join(dir, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python'), '')
  closing = []
})
afterEach(async () => {
  await kit.voiceHost.stop()
  await kit.close()
  for (const close of closing) await close()
})
const use = (folder = dir) => kit.settings.change({ voiceDir: folder }, kit.settings.get().rev)
const view = () => kit.voiceHost.view()
const reaches = (state: string) => expect.poll(async () => (await view()).state, { timeout: 15_000 }).toBe(state)
const runs = async () => (await readFile(join(dir, 'runs.txt'), 'utf8')).trim().split('\n').map((l) => JSON.parse(l))

test('chưa chỉ thư mục thì nói rõ; thư mục sai hoặc chưa cài thư viện thì không nhận và chỉ cách sửa', async () => {
  expect(await view()).toMatchObject({ state: 'off', mine: false })
  await expect(kit.voiceHost.start()).rejects.toThrow(/thư mục VieNeu/)
  await expect(use(tmpdir())).rejects.toThrow(/openai_speech/)
  await expect(use('VieNeu')).rejects.toThrow(/đường dẫn đầy đủ/)
  const bare = await mkdtemp(join(tmpdir(), 'pup-bare-'))
  await mkdir(join(bare, 'apps'))
  await writeFile(join(bare, 'apps', 'openai_speech.py'), '')
  await expect(use(bare)).rejects.toThrow(/uv sync/)
  expect((await use()).voiceDir).toBe(dir)
  expect(kit.settings.view().voiceDir).toBe(dir)
})

test('bật: chạy đúng cổng, chỉ nghe ở máy này, không tự tải model; tắt thì cổng trống lại', async () => {
  await use()
  expect((await kit.voiceHost.start()).state).toBe('starting')
  await reaches('on')
  expect(await view()).toMatchObject({ mine: true, folder: dir })
  expect((await kit.speech.status()).voices.map((v) => v.name)).toEqual(['Mai Anh'])
  expect(await runs()).toEqual([{ PORT: String(port), HOST: '127.0.0.1', HF_HUB_OFFLINE: '1', VIENEU_BACKEND: 'onnx', PYTHONUTF8: '1' }])
  // Bấm bật hai lần không mở hai tiến trình.
  await kit.voiceHost.start()
  expect(await runs()).toHaveLength(1)
  await kit.voiceHost.stop()
  expect(await view()).toMatchObject({ state: 'off', mine: false })
  await kit.voiceHost.start()
  await reaches('on')
}, 40_000)

test('thiếu model thì báo và chờ cho phép; cho phép rồi mới được lên mạng', async () => {
  await use()
  await writeFile(join(dir, 'mode.txt'), 'no-model')
  await kit.voiceHost.start()
  await reaches('failed')
  expect(await view()).toMatchObject({ needsModel: true, error: expect.stringContaining('0,5 GB') })
  await kit.voiceHost.start({ download: true })
  await reaches('on')
  expect((await runs()).map((r) => r.HF_HUB_OFFLINE)).toEqual(['1', undefined])
}, 40_000)

test('bật không lên: nói lý do và việc cần làm', async () => {
  await use()
  for (const [mode, words] of [['no-library', /uv sync/], ['broken', /model hỏng rồi/], ['blocked', /menu Start.*uv sync/]] as const) {
    await writeFile(join(dir, 'mode.txt'), mode)
    await kit.voiceHost.start()
    await reaches('failed')
    expect((await view()).error).toMatch(words)
    expect((await view()).needsModel).toBeFalsy()
  }
}, 40_000)

test('đang bật dở mà tắt thì dừng hẳn, không báo lỗi', async () => {
  await use()
  await writeFile(join(dir, 'mode.txt'), 'slow')
  await kit.voiceHost.start()
  await kit.voiceHost.stop()
  expect(await view()).toMatchObject({ state: 'off', mine: false })
  expect((await view()).error).toBeUndefined()
})

test('địa chỉ là trang khác (như trang dùng thử): trạng thái wrong, không bật chồng lên', async () => {
  const page = createServer((_, res) => res.setHeader('content-type', 'text/html').end('<html>Gradio</html>')).listen(port, '127.0.0.1')
  closing.push(() => new Promise((r) => { page.closeAllConnections(); page.close(r) }))
  await use()
  expect((await view()).state).toBe('wrong')
  await expect(kit.voiceHost.start()).rejects.toThrow(/chương trình khác/)
})

test('dịch vụ bật từ ngoài: dùng được, không bị app tắt; trỏ sang máy khác thì không bật được', async () => {
  const outside = await startFakeTts()
  closing.push(outside.close)
  const change = (voiceUrl: string) => kit.settings.change({ voiceUrl }, kit.settings.get().rev).then(kit.applySettings)
  await use()
  await change(outside.url)
  expect(await view()).toMatchObject({ state: 'on', mine: false })
  expect(await kit.voiceHost.start()).toMatchObject({ state: 'on', mine: false })
  await kit.voiceHost.stop()
  expect((await view()).state).toBe('on')
  await change('http://192.168.250.250:8100')
  await expect(kit.voiceHost.start()).rejects.toThrow(/máy khác/)
})

test('API: agent bật được, nhưng tải model thì phải có lời chủ kênh; nghe thử trả WAV phát được, chỉ đọc một lần', async () => {
  const app = createApp(kit)
  closing.push(() => app.close())
  await use()
  const agent = { 'x-paper-puppet-actor': 'agent' }
  const start = (payload: object, headers = {}) => app.inject({ method: 'POST', url: '/api/tts/start', payload, headers: { ...agent, ...headers } })
  expect((await start({ download: true })).statusCode).toBe(400)
  expect((await start({ download: true }, { 'x-paper-puppet-owner-said': encodeURIComponent('tải model đi') })).json()).toMatchObject({ state: 'starting' })
  await reaches('on')
  expect((await app.inject('/api/tts')).json()).toMatchObject({ online: true, service: { state: 'on', mine: true } })
  expect((await app.inject({ method: 'POST', url: '/api/tts/stop', payload: {}, headers: agent })).json()).toMatchObject({ state: 'off' })

  const tts = await startFakeTts()
  closing.push(tts.close)
  await kit.settings.change({ voiceUrl: tts.url }, kit.settings.get().rev)
  kit.applySettings()
  const sample = () => app.inject('/api/tts/sample?voice=Mai%20Anh')
  const { rawPayload, headers, statusCode } = await sample()
  expect([statusCode, headers['content-type']]).toEqual([200, 'audio/wav'])
  // VieNeu không ghi độ dài vào WAV; trình duyệt cần độ dài đúng.
  expect([rawPayload.readUInt32LE(4), rawPayload.readUInt32LE(40)]).toEqual([rawPayload.length - 8, rawPayload.length - 44])
  await sample()
  expect(tts.heard).toHaveLength(1)
  expect((await app.inject('/api/tts/sample?voice=Ma')).statusCode).toBe(400)
}, 40_000)

test('tắt được giọng AI cả khi PATH của app thiếu thư mục hệ thống', async () => {
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' })
  const gone = once(child, 'exit')
  const { PATH } = process.env
  process.env.PATH = ''
  try { kill(child) } finally { process.env.PATH = PATH }
  await gone
})
