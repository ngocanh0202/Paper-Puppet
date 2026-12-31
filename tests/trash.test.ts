import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createApp } from '../src/server/app.ts'
import { backup, readZip } from '../src/server/backup.ts'
import { scene, startApprovedKit, type EpisodeKit } from './episodeKit.ts'
import { startFakeTts, type FakeTts } from './fakeTts.ts'
import { CHANNEL } from './kit.ts'
import { sound } from './sounds.ts'

let kit: EpisodeKit
let tts: FakeTts
let slug: string
let ids: string[]
beforeEach(async () => {
  tts = await startFakeTts()
  kit = await startApprovedKit({ voiceUrl: tts.url })
  slug = kit.slug
  const beat = (await kit.script.get(slug))!.beats[0]!
  ids = beat.lines.map((l) => l.id)
  await kit.board.propose(slug, beat.id, [scene(ids)])
  await kit.voice.add(slug, ids[0]!, sound([1, 0.5]), { source: 'record', by: 'owner' })
})
afterEach(async () => { vi.restoreAllMocks(); await kit.close(); await tts.close() })

const root = () => kit.store.mediaPath('episodes').replace(/episodes$/, '')
const inside = async (dir: string) => {
  const files = (await readdir(join(root(), dir), { recursive: true, withFileTypes: true })).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name)).sort()
  return Object.fromEntries(await Promise.all(files.map(async (f) => [f.slice(join(root(), dir).length), (await readFile(f)).toString('base64')] as const)))
}
const send = (url: string, body: object = {}, headers: Record<string, string> = {}) =>
  createApp(kit).inject({ method: 'POST', url, headers: { host: '127.0.0.1', ...headers }, payload: body })

test('xóa rồi lấy lại: từng file của tập giống hệt, kho dùng chung không đổi', async () => {
  const [before, library] = [await inside(`episodes/${slug}`), await inside('library').catch(() => ({}))]
  expect((await send(`/api/episodes/${slug}/trash`)).statusCode).toBe(200)
  expect(await kit.episodes.list()).toEqual([])
  await expect(kit.episodes.get(slug)).rejects.toThrow('Không có tập')
  expect(await kit.trash.list()).toMatchObject([{ slug, title: 'Bạch Đằng', at: expect.any(String), recorded: 1, renders: 0, bytes: expect.any(Number) }])
  expect((await send(`/api/trash/${slug}/restore`)).statusCode).toBe(200)
  expect(await inside(`episodes/${slug}`)).toEqual(before)
  expect(await inside('library').catch(() => ({}))).toEqual(library)
  expect(await kit.trash.list()).toEqual([])
})

describe('tập đang có việc chạy nền thì chưa cho xóa', () => {
  const refused = async (why: string) => {
    const res = await send(`/api/episodes/${slug}/trash`)
    expect(res.statusCode).toBe(400)
    expect(res.json().error).toContain(why)
    expect((await kit.episodes.get(slug)).slug).toBe(slug)
  }
  test('đang xuất video', async () => {
    await kit.timeline.build(slug)
    const { id } = await kit.renders.start(slug, { draft: true, width: 160 }, { threads: 1 })
    await refused('đang xuất video')
    await kit.renders.cancel(slug, id)
    await vi.waitFor(() => expect(kit.renders.busyWith(slug)).toBe(false), 20_000)
    expect((await send(`/api/episodes/${slug}/trash`)).statusCode).toBe(200)
    expect(existsSync(join(root(), 'episodes', slug))).toBe(false)
  }, 60_000)
  test('đang đọc giọng AI', async () => {
    const [voice] = await kit.tts.voices()
    await kit.speech.add(slug, { voice: voice!.name })
    await refused('đang đọc giọng')
    await kit.speech.idle()
    expect(kit.speech.busyWith(slug)).toBe(false)
  })
  test('đang gói để chia sẻ', async () => {
    const to = await mkdtemp(join(tmpdir(), 'pup-gui-'))
    await kit.transfer.share(slug, 'file', { folder: to })
    await refused('đang chia sẻ')
    await vi.waitFor(() => expect(kit.transfer.view().share?.state).toBe('saved'), 20_000)
    expect(kit.transfer.busyWith(slug)).toBe(false)
  }, 30_000)
})

test('tạo tập cùng tên khi bản cũ ở Thùng rác: hai tập ở hai thư mục, bản cũ vẫn lấy lại được', async () => {
  await kit.trash.trash(slug)
  const other = await kit.episodes.create(CHANNEL, { title: 'Bạch Đằng', topic: '938' })
  expect(other.slug).toBe(`${slug}-2`)
  await kit.trash.restore(slug)
  expect((await kit.episodes.list()).map((e) => e.slug).sort()).toEqual([slug, `${slug}-2`])
})

test('xóa hẳn: chỉ với tập trong Thùng rác, và mất cả thư mục', async () => {
  await expect(kit.trash.remove(slug)).rejects.toThrow('Thùng rác')
  await kit.trash.trash(slug)
  expect((await send(`/api/trash/${slug}/delete`)).statusCode).toBe(200)
  expect(await kit.trash.list()).toEqual([])
  expect(existsSync(join(root(), 'trash', slug))).toBe(false)
  expect((await send('/api/trash/..%2Fepisodes/delete')).statusCode).toBe(404)
})

test('chỉ đếm câu chủ kênh tự thu: đó là thứ không làm lại được bằng máy', async () => {
  await kit.voice.add(slug, ids[1]!, sound([1, 0.5]), { source: 'vieneu', voice: 'Mai', by: 'agent' })
  await kit.trash.trash(slug)
  expect((await kit.trash.list())[0]!.recorded).toBe(1)
})

test('tập có file hỏng vẫn xóa và lấy lại được', async () => {
  for (const file of ['episode.json', 'voice.json']) await writeFile(join(root(), 'episodes', slug, file), '{hỏng')
  await kit.trash.trash(slug)
  expect(await kit.trash.list()).toMatchObject([{ slug, title: slug }])
  await kit.trash.restore(slug)
  expect(await readFile(join(root(), 'episodes', slug, 'episode.json'), 'utf8')).toBe('{hỏng')
})

test('sao lưu có cả tập trong Thùng rác, trừ video đã xuất', async () => {
  await kit.store.saveMedia(`episodes/${slug}/renders/r1.mp4`, Buffer.from('video'))
  await kit.trash.trash(slug)
  const names = [...(await readZip((await backup(kit.store, root(), join(await mkdtemp(join(tmpdir(), 'pup-luu-')), 'a'))).file)).keys()]
  expect(names).toContain(`data/trash/${slug}/script.json`)
  expect(names.filter((n) => n.includes('/renders/'))).toEqual([])
})

test('đổi tên: chỉ đổi tên hiển thị; trống, quá dài hay bản cũ thì từ chối', async () => {
  const { rev } = await kit.episodes.get(slug)
  for (const title of ['  ', 'a'.repeat(121)]) expect((await send(`/api/episodes/${slug}/rename`, { title, rev })).statusCode).toBe(400)
  expect((await send(`/api/episodes/${slug}/rename`, { title: ' Cọc và nước ', rev })).json()).toMatchObject({ slug, title: 'Cọc và nước' })
  expect((await send(`/api/episodes/${slug}/rename`, { title: 'Khác', rev })).statusCode).toBe(409)
})

test('AI không tự xóa hay đổi tên, kể cả khi tập đang tự động', async () => {
  await kit.auto.set(slug, true)
  const agent = { 'x-paper-puppet-actor': 'agent' }
  const { rev } = await kit.episodes.get(slug)
  expect((await send(`/api/episodes/${slug}/trash`, {}, agent)).statusCode).toBe(403)
  expect((await send(`/api/episodes/${slug}/rename`, { title: 'X', rev }, agent)).statusCode).toBe(403)
  expect((await send(`/api/episodes/${slug}/trash`, {}, { ...agent, 'x-paper-puppet-owner-said': encodeURIComponent('xóa tập đó đi') })).statusCode).toBe(200)
  expect((await send(`/api/trash/${slug}/delete`, {}, agent)).statusCode).toBe(403)
})
