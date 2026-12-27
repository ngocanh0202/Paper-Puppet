import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { createApp } from '../src/server/app.ts'
import { startApprovedKit, type EpisodeKit } from './episodeKit.ts'

/** Bấm một lần: VieNeu đang tắt thì bật lên, xong thì đọc hết các câu còn thiếu. */
let kit: EpisodeKit
let dir: string
beforeEach(async () => {
  const s = createServer().listen(0, '127.0.0.1')
  await new Promise((r) => s.once('listening', r))
  const { port } = s.address() as AddressInfo
  await new Promise((r) => s.close(r))
  kit = await startApprovedKit({ voiceUrl: `http://127.0.0.1:${port}` })
  dir = await mkdtemp(join(tmpdir(), 'Giọng của tôi '))
  const python = process.platform === 'win32' ? ['Scripts', 'python.exe'] : ['bin', 'python']
  await mkdir(join(dir, 'apps'))
  await mkdir(join(dir, '.venv', python[0]!), { recursive: true })
  await writeFile(join(dir, 'apps', 'openai_speech.py'), '')
  await writeFile(join(dir, '.venv', ...python), '')
})
afterEach(async () => { await kit.close() })
const use = () => kit.settings.change({ voiceDir: dir }, kit.settings.get().rev)
const mode = (text: string) => writeFile(join(dir, 'mode.txt'), text)
const lines = async () => (await kit.voice.get(kit.slug)).lines.filter((l) => l.text.trim())

test('giọng AI đang tắt: tự bật rồi đọc hết câu còn thiếu, không cần ai đứng chờ', async () => {
  await use()
  const app = createApp(kit)
  const res = await app.inject({ method: 'POST', url: `/api/episodes/${kit.slug}/voice/speak`, payload: { voice: 'Mai Anh', start: true } })
  const all = await lines()
  expect(res.json()).toEqual({ queued: all.length })
  expect((await app.inject('/api/tts')).json()).toMatchObject({ online: false, waiting: all.length, service: { state: 'starting' } })
  await kit.speech.idle()
  expect((await lines()).every((l) => l.takes[0]?.voice === 'Mai Anh')).toBe(true)
  expect(await kit.speech.status()).toMatchObject({ online: true, waiting: 0, failed: [] })
  await app.close()
}, 30_000)

test('không nhờ bật thì như trước: báo giọng AI chưa chạy, không tự bật', async () => {
  await use()
  await expect(kit.speech.add(kit.slug, { voice: 'Mai Anh' })).rejects.toThrow(/chưa chạy/)
  expect((await kit.voiceHost.view()).state).toBe('off')
})

test('chưa chọn giọng: vẫn bật để có giọng mà chọn, nhưng không đọc', async () => {
  await use()
  expect(await kit.speech.add(kit.slug, { start: true })).toEqual({ queued: 0, needsVoice: true })
  await expect.poll(async () => (await kit.voiceHost.view()).state, { timeout: 15_000 }).toBe('on')
  expect((await kit.speech.status()).waiting).toBe(0)
}, 30_000)

test('bật không lên: bỏ hàng chờ, chỉ báo một lý do, bấm lại được', async () => {
  await use()
  await mode('no-model')
  await kit.speech.add(kit.slug, { voice: 'Mai Anh', start: true })
  await kit.speech.idle()
  expect(await kit.speech.status()).toMatchObject({ waiting: 0, failed: [] })
  expect(await kit.voiceHost.view()).toMatchObject({ state: 'failed', needsModel: true })
  await mode('')
  await kit.speech.add(kit.slug, { voice: 'Mai Anh', start: true })
  await kit.speech.idle()
  expect((await lines()).every((l) => l.takes.length === 1)).toBe(true)
}, 40_000)

test('giọng đã chọn không còn trong VieNeu: báo ở từng câu, không treo', async () => {
  await use()
  await kit.speech.add(kit.slug, { voice: 'Giọng cũ', start: true })
  await kit.speech.idle()
  const { waiting, failed } = await kit.speech.status()
  expect(waiting).toBe(0)
  expect(failed[0]!.error).toContain('Không có giọng "Giọng cũ"')
}, 30_000)

test('đang chờ bật mà bấm Dừng: không đọc câu nào', async () => {
  await use()
  await mode('slow')
  await kit.speech.add(kit.slug, { voice: 'Mai Anh', start: true })
  expect(kit.speech.cancel()).toBeGreaterThan(0)
  await kit.speech.idle()
  expect((await lines()).every((l) => l.takes.length === 0)).toBe(true)
  expect((await kit.speech.status()).failed).toEqual([])
}, 30_000)

test('chưa chỉ thư mục VieNeu: nói rõ, không xếp hàng', async () => {
  await expect(kit.speech.add(kit.slug, { voice: 'Mai Anh', start: true })).rejects.toThrow(/VieNeu nằm ở đâu/)
  expect(kit.speech.waiting).toBe(0)
})
