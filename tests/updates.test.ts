import type { FastifyInstance } from 'fastify'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createApp } from '../src/server/app.ts'
import { VERSION } from '../src/server/settings.ts'
import { isNewer } from '../src/server/updates.ts'
import { startFakeGithub, type FakeGithub } from './fakeGithub.ts'
import { startKit, type Kit } from './kit.ts'

const TOKEN = 'github_pat_dung'
let github: FakeGithub
let kit: Kit
let app: FastifyInstance | undefined
const open = async (inApp = true) => {
  kit = await startKit({ app: inApp, github: github.url })
  app = createApp(kit)
}
beforeEach(async () => { github = await startFakeGithub() })
afterEach(async () => { await app?.close(); if (app) await kit.close(); app = undefined; await github.close() })
const call = async (url: string, payload?: object) => {
  const res = await app!.inject({ method: payload ? 'POST' : 'GET', url, headers: { host: 'localhost:4310' }, ...(payload && { payload }) })
  return { status: res.statusCode, body: res.json(), text: res.body }
}
const home = () => dirname(kit.settings.file)
const downloaded = () => readdir(join(home(), 'updates')).catch(() => [])
const settled = async () => {
  await vi.waitFor(async () => expect((await call('/api/update')).body.downloading).toBeNull(), 5000)
  return (await call('/api/update')).body
}

test('so phiên bản theo số, không theo chữ', () => {
  expect(isNewer('0.10.0', '0.9.0')).toBe(true)
  expect(isNewer('0.2.0', '0.2.0')).toBe(false)
  expect(isNewer('0.1.9', '0.2.0')).toBe(false)
  expect(isNewer('1.0.0', '0.99.99')).toBe(true)
})

test('repo riêng tư: chưa có token thì nói cần gì; có token thì thấy bản mới', async () => {
  await open()
  expect((await call('/api/update/check', {})).body).toMatchObject({ current: VERSION, token: false, available: null, error: expect.stringContaining('token') })
  const { status, body } = await call('/api/update/token', { token: ` ${TOKEN}\n` })
  expect(status).toBe(200)
  expect(body).toMatchObject({ token: true, tokenUntil: '2027-06-01T08:00:00.000Z', available: { version: '9.9.9', notes: 'Có nút cập nhật' } })
  expect(body.error).toBeUndefined()
  expect((await call('/api/status')).body.update).toEqual({ version: '9.9.9', install: null })
})

test('repo công khai: không cần token, token cũ hết hạn cũng không cản', async () => {
  await open()
  await call('/api/update/token', { token: TOKEN })
  github.token = null
  expect((await call('/api/update/check', {})).body).toMatchObject({ available: { version: '9.9.9' } })
  await call('/api/update/token', { token: null })
  expect((await call('/api/update/check', {})).body).toMatchObject({ token: false, available: { version: '9.9.9' } })
})

test('token được mã hóa trên đĩa, còn nguyên sau khi mở lại, và không lộ ra ở đâu', async () => {
  await open()
  const answers = [await call('/api/update/token', { token: TOKEN }), await call('/api/update'), await call('/api/settings'), await call('/api/status')]
  for (const { text } of answers) expect(text).not.toContain(TOKEN)
  for (const name of (await readdir(home(), { recursive: true, withFileTypes: true })).filter((f) => f.isFile())) {
    const bytes = await readFile(join(name.parentPath, name.name), 'latin1')
    expect(bytes).not.toContain(TOKEN)
    expect(bytes).not.toContain(Buffer.from(TOKEN).toString('base64'))
  }
  expect(await kit.updates.reopen().check()).toMatchObject({ token: true, available: { version: '9.9.9' } })
  expect((await call('/api/update/token', { token: null })).body.token).toBe(false)
  expect(await kit.updates.reopen().check()).toMatchObject({ token: false })
})

test('token sai hoặc không phải token: không lưu, giữ token cũ, không nhắc lại nội dung', async () => {
  await open()
  await call('/api/update/token', { token: TOKEN })
  for (const token of ['github_pat_sai', 'mat khau cua toi']) {
    const { status, body } = await call('/api/update/token', { token })
    expect(status).toBe(400)
    expect(body.error).not.toContain(token)
  }
  expect((await call('/api/update/check', {})).body).toMatchObject({ token: true, available: { version: '9.9.9' } })
})

test('mất mạng: báo rõ, không làm hỏng việc khác', async () => {
  await open()
  github.token = null
  await call('/api/update/check', {})
  github.down = true
  expect((await call('/api/update/check', {})).body).toMatchObject({ error: expect.stringContaining('GitHub'), available: { version: '9.9.9' } })
  expect((await call('/api/status')).status).toBe(200)
})

test('tải và cài: đúng mã thì trao cho vỏ, và token không theo sang kho file', async () => {
  await open()
  await call('/api/update/token', { token: TOKEN })
  expect((await call('/api/update/install', {})).status).toBe(200)
  const { install, error } = await settled()
  expect(error).toBeUndefined()
  expect(install.file).toBe(join(home(), 'updates', 'Paper-Puppet-Setup-9.9.9.exe'))
  expect(await readFile(install.file)).toEqual(github.installer)
  expect((await call('/api/status')).body.update).toEqual({ version: '9.9.9', install })
  expect(github.storage).toHaveLength(1)
  expect(github.storage[0]!.authorization).toBeUndefined()
  // Bấm lại thì dùng file đã tải, nhưng là một lần nhờ mới.
  await call('/api/update/install', {})
  const again = (await settled()).install
  expect(again.id).not.toBe(install.id)
  expect(github.storage).toHaveLength(1)
})

test.each([['file .sha256', { sum: `${'0'.repeat(64)}  x` }], ['mã của GitHub', { digest: `sha256:${'0'.repeat(64)}` }], ['.sha256 không đọc được', { sum: '<html>' }]])('sai mã ở %s: không cài và xóa file', async (_, wrong) => {
  await open()
  github.token = null
  Object.assign(github, wrong)
  await call('/api/update/check', {})
  await call('/api/update/install', {})
  expect(await settled()).toMatchObject({ install: null, error: expect.stringContaining('không khớp') })
  expect(await downloaded()).toEqual([])
})

test('file đã tải bị sửa thì tải lại, không cài file đó', async () => {
  await open()
  github.token = null
  await call('/api/update/check', {})
  await mkdir(join(home(), 'updates'), { recursive: true })
  await writeFile(join(home(), 'updates', 'Paper-Puppet-Setup-9.9.9.exe'), 'thứ khác')
  await call('/api/update/install', {})
  expect(await readFile((await settled()).install.file)).toEqual(github.installer)
})

test('đang xuất, đọc giọng hay sao lưu thì chưa cài; việc bắt đầu trong lúc tải cũng vậy', async () => {
  await open()
  github.token = null
  await call('/api/update/check', {})
  const busy = vi.spyOn(kit.renders, 'current').mockReturnValue({ episode: 'Bạch Đằng', title: 'Video dài', progress: 0.5, waiting: 0 })
  expect(await call('/api/update/install', {})).toMatchObject({ status: 400, body: { error: expect.stringContaining('đang xuất video') } })
  busy.mockReturnValue(null)
  let go = () => {}
  github.hold = new Promise((r) => { go = r })
  expect((await call('/api/update/install', {})).body.downloading).toEqual(expect.any(Number))
  expect(await call('/api/update/install', {})).toMatchObject({ status: 400, body: { error: expect.stringContaining('Đang tải') } })
  busy.mockReturnValue({ episode: 'Bạch Đằng', title: 'Video dài', progress: 0.5, waiting: 0 })
  go()
  expect(await settled()).toMatchObject({ install: null, error: expect.stringContaining('đang xuất video') })
  busy.mockRestore()
})

test('đang dùng bản mới nhất: nói vậy, không cài, và dọn bộ cài cũ', async () => {
  await open()
  Object.assign(github, { token: null, version: VERSION })
  await mkdir(join(home(), 'updates'), { recursive: true })
  await writeFile(join(home(), 'updates', `Paper-Puppet-Setup-${VERSION}.exe`), 'cũ')
  await writeFile(join(home(), 'updates', 'của tôi.txt'), 'giữ')
  expect((await call('/api/update/check', {})).body).toMatchObject({ available: null, checkedAt: expect.any(String) })
  expect(await downloaded()).toEqual(['của tôi.txt'])
  expect((await call('/api/status')).body.update).toBeNull()
  expect((await call('/api/update/install', {})).status).toBe(400)
})

test('bản mã nguồn: chỉ cách cập nhật bằng git', async () => {
  await open(false)
  expect((await call('/api/update')).body).toMatchObject({ canInstall: false })
  for (const [url, body] of [['check', {}], ['install', {}], ['token', { token: TOKEN }]] as const) {
    expect(await call(`/api/update/${url}`, body)).toMatchObject({ status: 400, body: { error: expect.stringContaining('git pull') } })
  }
})

test('nhật ký việc làm thay không giữ token lỡ nằm trong câu nói', async () => {
  await open()
  await kit.ownerActions.add('/api/update/token', `dùng ${TOKEN} nhé`)
  expect((await kit.ownerActions.list()).actions[0]!.ownerSaid).toBe('dùng (token đã che) nhé')
})
