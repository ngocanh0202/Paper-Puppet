import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { createApp } from '../src/server/app.ts'
import { NARRATOR } from '../src/shared/episode.ts'
import { scene, startApprovedKit, type EpisodeKit } from './episodeKit.ts'
import { startFakeOmni, type FakeOmni } from './fakeOmni.mjs'
import { startFakeTts, type FakeTts } from './fakeTts.ts'
import { sound } from './sounds.ts'

/** OmniVoice: giọng theo đoạn mẫu, chọn được theo từng vai như VieNeu, nhưng không dùng cho video kiếm tiền. */
const SOLDIER = 'linh-nam-han'
const OLD = { name: 'Ông Lý', text: 'Ngày xưa có một ông lão.', source: 'file' as const, allowed: true }
let omni: FakeOmni
let tts: FakeTts
let kit: EpisodeKit
let app: FastifyInstance
beforeEach(async () => {
  omni = await startFakeOmni()
  tts = await startFakeTts()
  kit = await startApprovedKit({ voiceUrl: tts.url, omniUrl: omni.url })
  app = createApp(kit)
})
afterEach(async () => {
  await app.close()
  await kit.close()
  await omni.close()
  await tts.close()
})
const view = () => kit.voice.get(kit.slug)
const assign = async (voices: Record<string, string | null>) => kit.speech.assign(kit.slug, voices, (await view()).rev)
const speak = async (how: Parameters<typeof kit.speech.add>[1] = {}) => {
  const { queued } = await kit.speech.add(kit.slug, how)
  await kit.speech.idle()
  return queued
}
const use = (patch: object) => kit.settings.change(patch, kit.settings.get().rev).then(kit.applySettings)
const agent = { 'x-paper-puppet-actor': 'agent' }
const said = { ...agent, 'x-paper-puppet-owner-said': encodeURIComponent('dùng giọng đó đi') }
const freePort = async () => {
  const s = createServer().listen(0, '127.0.0.1')
  await new Promise((r) => s.once('listening', r))
  const { port } = s.address() as AddressInfo
  await new Promise((r) => s.close(r))
  return port
}

test('thêm giọng từ file: giữ đoạn mẫu và lời của nó, hiện trong danh sách giọng với nhãn không kiếm tiền', async () => {
  const { voices } = await kit.omniVoices.add(sound([5, 0.5]), OLD)
  expect(voices).toMatchObject([{ name: 'Ông Lý', text: OLD.text, source: 'file', seconds: expect.closeTo(5, 0) }])
  expect(existsSync(kit.store.mediaPath(voices[0]!.file))).toBe(true)
  const status = await kit.speech.status()
  expect(status.voices.map((v) => v.name)).toEqual(['Mai Anh', 'Xuân Vĩnh', 'omni:Ông Lý'])
  expect(status.voices[2]!.description).toMatch(/không.*kiếm tiền/i)
})

test('đoạn mẫu không dùng được thì nói rõ: thiếu phép, thiếu lời, ngắn quá, dài quá, trùng tên', async () => {
  const add = (about: object, seconds = 5) => kit.omniVoices.add(sound([seconds, 0.5]), { ...OLD, ...about })
  await expect(add({ allowed: false })).rejects.toThrow(/cho phép/)
  await expect(add({ text: ' ' })).rejects.toThrow(/lời/)
  await expect(add({ name: '' })).rejects.toThrow(/tên/)
  await expect(add({}, 1)).rejects.toThrow(/3.*20 giây/)
  await expect(add({}, 25)).rejects.toThrow(/3.*20 giây/)
  await add({})
  await expect(add({ name: 'ông lý' })).rejects.toThrow(/đã có giọng/)
  expect((await kit.omniVoices.view()).voices).toHaveLength(1)
})

test('trộn hai bên trong một tập: câu của ai đọc bằng đúng bên đó, câu OmniVoice bị cấm kiếm tiền và được nhắc khi xuất', async () => {
  await kit.omniVoices.add(sound([5, 0.5]), OLD)
  await assign({ [NARRATOR]: 'Mai Anh', [SOLDIER]: 'omni:Ông Lý' })
  expect(await speak()).toBe(6)
  const { lines } = await view()
  for (const l of lines) {
    const mine = l.speaker === SOLDIER
    expect(l.takes).toMatchObject([mine ? { source: 'omnivoice', voice: 'omni:Ông Lý', nonCommercial: true } : { source: 'vieneu', voice: 'Mai Anh' }])
    if (!mine) expect(l.takes[0]!.nonCommercial).toBeUndefined()
  }
  const count = lines.filter((l) => l.speaker === SOLDIER).length
  expect(omni.heard).toHaveLength(count)
  expect(omni.heard[0]).toMatchObject({ text: lines.find((l) => l.speaker === SOLDIER)!.text, ref_text: OLD.text })
  expect(Buffer.from(omni.heard[0]!.ref_audio!, 'base64').subarray(0, 4).toString()).toBe('RIFF')
  for (const { id, lines: own } of (await kit.script.get(kit.slug))!.beats) await kit.board.propose(kit.slug, id, [scene(own.map((l) => l.id))])
  await kit.timeline.build(kit.slug)
  expect((await kit.renders.check(kit.slug)).warnings.map((w) => w.message)).toContain(`Có ${count} câu dùng giọng không được phép kiếm tiền`)
})

test('chỉ dùng OmniVoice thì không cần VieNeu; giọng lạ bị từ chối; dịch vụ tắt thì nói đúng tên', async () => {
  await kit.omniVoices.add(sound([5, 0.5]), OLD)
  await tts.close()
  await expect(assign({ [SOLDIER]: 'omni:Ma' })).rejects.toThrow('Không có giọng "Ma (OmniVoice)"')
  expect(await speak({ voice: 'omni:Ông Lý' })).toBe(6)
  await omni.close()
  await expect(kit.speech.add(kit.slug, { voice: 'omni:Ông Lý', lineIds: [(await view()).lines[0]!.lineId] })).rejects.toThrow(/OmniVoice.*chưa chạy/)
})

test('bận thì chờ rồi đọc tiếp, lỗi thì liệt kê đúng câu', async () => {
  await kit.omniVoices.add(sound([5, 0.5]), OLD)
  omni.answer(429, 500)
  await speak({ voice: 'omni:Ông Lý' })
  expect((await view()).lines.map((l) => l.takes.length)).toEqual([0, 1, 1, 1, 1, 1])
  expect((await kit.speech.status()).failed).toMatchObject([{ error: expect.stringContaining('hết bộ nhớ card') }])
})

test('tả giọng: nghe thử chưa lưu gì, ưng thì lưu chính đoạn đó làm mẫu', async () => {
  const res = await app.inject('/api/omni/design?gender=male&age=elderly&pitch=low')
  expect([res.statusCode, res.headers['content-type']]).toEqual([200, 'audio/wav'])
  expect(omni.heard[0]!.instruct).toBe('male, elderly, low pitch')
  expect((await kit.omniVoices.view()).voices).toEqual([])
  const save = await app.inject({ method: 'POST', url: `/api/omni/voices?${new URLSearchParams({ name: 'Ông Từ', source: 'design' })}`, headers: { 'content-type': 'application/octet-stream' }, payload: res.rawPayload })
  // Lời của đoạn mẫu là câu app vừa đọc, không phải gõ lại.
  expect(save.json().voices).toMatchObject([{ name: 'Ông Từ', source: 'design', text: omni.heard[0]!.text }])
  expect((await app.inject('/api/omni/design?gender=robot')).statusCode).toBe(400)
})

test('nghe thử giọng đã lưu: đọc một lần rồi nhớ; bỏ giọng thì xóa hẳn đoạn mẫu, câu đã đọc vẫn còn', async () => {
  const { voices: [saved], rev } = await kit.omniVoices.add(sound([5, 0.5]), OLD)
  await speak({ voice: 'omni:Ông Lý' })
  const before = omni.heard.length
  const sample = () => app.inject(`/api/tts/sample?${new URLSearchParams({ voice: 'omni:Ông Lý' })}`)
  expect((await sample()).statusCode).toBe(200)
  await sample()
  expect(omni.heard).toHaveLength(before + 1)
  const remove = (r: number) => app.inject({ method: 'POST', url: '/api/omni/voices/remove', payload: { name: 'Ông Lý', rev: r } })
  expect((await remove(rev - 1)).statusCode).toBe(409)
  expect((await remove(rev)).json().voices).toEqual([])
  expect(existsSync(kit.store.mediaPath(saved!.file))).toBe(false)
  expect((await sample()).statusCode).toBe(400)
  expect((await view()).lines.every((l) => existsSync(kit.store.mediaPath(l.takes[0]!.file)))).toBe(true)
})

test('agent không tự chọn giọng cấm kiếm tiền, kể cả khi tập đang tự động', async () => {
  await kit.omniVoices.add(sound([5, 0.5]), OLD)
  await kit.auto.set(kit.slug, true)
  const cast = async (headers: object, voice: string) => app.inject({ method: 'POST', url: `/api/episodes/${kit.slug}/voice/cast`, headers: { ...headers }, payload: { voices: { [SOLDIER]: voice }, rev: (await view()).rev } })
  const read = () => app.inject({ method: 'POST', url: `/api/episodes/${kit.slug}/voice/speak`, headers: agent, payload: { voice: 'omni:Ông Lý' } })
  expect((await cast(agent, 'Mai Anh')).statusCode).toBe(200)
  const refused = await cast(agent, 'omni:Ông Lý')
  expect([refused.statusCode, refused.json().error]).toEqual([400, expect.stringMatching(/kiếm tiền.*chủ kênh/)])
  expect((await read()).statusCode).toBe(400)
  expect((await cast(said, 'omni:Ông Lý')).statusCode).toBe(200)
  // Chủ kênh đã chọn giọng đó cho tập thì agent đọc được.
  expect((await read()).statusCode).toBe(200)
  await kit.speech.idle()
})

/** Thư mục giống bản OmniVoice đã cài. */
async function installed(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'Giọng Omni '))
  const [bin, python, lib] = process.platform === 'win32' ? ['Scripts', 'python.exe', ['Lib', 'site-packages']] as const : ['bin', 'python', ['lib', 'site-packages']] as const
  await mkdir(join(dir, '.venv', bin), { recursive: true })
  await writeFile(join(dir, '.venv', bin, python), '')
  await mkdir(join(dir, '.venv', ...lib, 'omnivoice'), { recursive: true })
  return dir
}
const reaches = (state: string) => expect.poll(async () => (await kit.omniHost.view()).state, { timeout: 15_000 }).toBe(state)

test('thư mục chưa cài OmniVoice thì không nhận và chỉ cách sửa', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pup-bare-'))
  await expect(use({ omniDir: 'OmniVoice' })).rejects.toThrow(/đường dẫn đầy đủ/)
  await expect(use({ omniDir: dir })).rejects.toThrow(/chưa cài/)
  await expect(use({ omniUrl: 'https://example.com' })).rejects.toThrow(/mạng nhà/)
  await use({ omniDir: await installed() })
  expect(kit.settings.view()).toMatchObject({ omniUrl: omni.url, omniDir: expect.stringContaining('Giọng Omni') })
})

test('bật, tắt OmniVoice: không tự tải model; model tải dở cũng nhận ra; VieNeu không bị đụng tới', async () => {
  const dir = await installed()
  await use({ omniDir: dir, omniUrl: `http://127.0.0.1:${await freePort()}` })
  for (const mode of ['no-model', 'half-model']) {
    await writeFile(join(dir, 'mode.txt'), mode)
    await kit.omniHost.start()
    await reaches('failed')
    expect(await kit.omniHost.view()).toMatchObject({ needsModel: true, error: expect.stringContaining('3,3 GB') })
  }
  const start = (headers: object, payload: object) => app.inject({ method: 'POST', url: '/api/tts/start', headers: { ...headers }, payload: { engine: 'omnivoice', ...payload } })
  expect((await start(agent, { download: true })).json().error).toContain('3,3 GB')
  expect((await start(said, { download: true })).json()).toMatchObject({ state: 'starting' })
  await reaches('on')
  expect((await app.inject('/api/tts')).json()).toMatchObject({ online: true, service: { state: 'on', mine: false }, omni: { state: 'on', mine: true } })
  const runs = (await readFile(join(dir, 'runs.txt'), 'utf8')).trim().split('\n').map((l) => JSON.parse(l))
  expect(runs.map((r) => r.HF_HUB_OFFLINE)).toEqual(['1', '1', undefined])
  expect(runs[2]).toMatchObject({ HOST: '127.0.0.1', PYTHONUTF8: '1' })
  expect((await app.inject({ method: 'POST', url: '/api/tts/stop', payload: { engine: 'omnivoice' } })).json()).toMatchObject({ state: 'off' })
}, 40_000)

test('đọc với start: chỉ bật bên cần dùng; bật không lên thì chỉ bỏ câu của bên đó', async () => {
  const dir = await installed()
  await kit.omniVoices.add(sound([5, 0.5]), OLD)
  await use({ omniDir: dir, omniUrl: `http://127.0.0.1:${await freePort()}` })
  await writeFile(join(dir, 'mode.txt'), 'no-library')
  await assign({ [NARRATOR]: 'Mai Anh', [SOLDIER]: 'omni:Ông Lý' })
  await speak({ start: true })
  const spoken = async (who: string) => (await view()).lines.filter((l) => l.speaker === who).every((l) => l.takes.length === 1)
  expect([await spoken(NARRATOR), await spoken(SOLDIER)]).toEqual([true, false])
  expect(await kit.speech.status()).toMatchObject({ waiting: 0, failed: [] })
  expect((await kit.omniHost.view()).error).toMatch(/OmniVoice thiếu thư viện/)
  await writeFile(join(dir, 'mode.txt'), '')
  await speak({ start: true })
  expect(await spoken(SOLDIER)).toBe(true)
}, 40_000)
