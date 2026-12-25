import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { afterEach, beforeEach, expect, test } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { runCli } from '../src/cli/run.ts'
import { createApp } from '../src/server/app.ts'
import { episodeMarkdown } from '../src/server/episodeExport.ts'
import { research, scene, soldier, source, staging, startApprovedKit, type EpisodeKit } from './episodeKit.ts'

let kit: EpisodeKit
let app: FastifyInstance
let url: string
let dir: string
beforeEach(async () => {
  kit = await startApprovedKit()
  app = createApp(kit)
  url = await app.listen({ port: 0, host: '127.0.0.1' })
  dir = await mkdtemp(join(tmpdir(), 'pup-ep-'))
})
afterEach(async () => {
  await app.close()
  await kit.close()
})
const call = async (path: string, payload?: object, headers = {}) => {
  const res = await app.inject({ method: payload ? 'POST' : 'GET', url: `/api${path}`, ...(payload && { payload }), headers: { host: 'localhost:4310', ...headers } })
  return { status: res.statusCode, body: res.json() }
}
const ok = async (path: string, payload?: object) => {
  const { status, body } = await call(path, payload)
  expect(status, JSON.stringify(body)).toBe(200)
  return body
}
const pup = (...argv: string[]) => runCli(argv, url)
const file = async (name: string, content: string) => {
  await writeFile(join(dir, name), content)
  return join(dir, name)
}

test('đi trọn đường qua API: tạo tập → tư liệu → góc kể → cách diễn → duyệt → cảnh → duyệt', async () => {
  const { slug } = await ok('/episodes', { title: 'Tập Hai', topic: 'x' })
  const at = `/episodes/${slug}`
  const { rev } = await ok(`${at}/research`, research())
  let s = await ok(`${at}/angle`, { angleId: 'g1', rev })
  const beat = `${at}/beats/${s.beats[0].id}`
  s = await ok(`${beat}/stagings`, { stagings: [staging()], cast: [soldier] })
  s = await ok(`${beat}/choose`, { stagingId: s.beats[0].stagings[0].id, rev: s.rev })
  s = await ok(`${beat}/lines`, { lines: s.beats[0].lines.map((l: object) => ({ ...l, text: 'Của tôi' })), rev: s.rev })
  s = await ok(`${beat}/choose`, { stagingId: s.beats[0].stagings[0].id, discardEdits: true, rev: s.rev })
  s = await ok(`${beat}/undo`, { rev: s.rev })
  s = await ok(`${beat}/note`, { note: '', rev: s.rev })
  expect((await call(`${beat}/approve`, { approved: true, rev: s.rev })).body.error).toContain('researchRev')
  s = await ok(`${beat}/approve`, { approved: true, researchRev: (await ok(at)).research.rev, rev: s.rev })
  s = await ok(`${at}/beats`, { beats: s.beats.slice(0, 2), rev: s.rev })
  expect(s.beats[0]).toMatchObject({ approved: true, lines: [{ text: 'Của tôi' }, { text: 'Của tôi' }] })
  const scenes = [scene(s.beats[0].lines.map((l: { id: string }) => l.id))]
  const board = `${at}/board/${s.beats[0].id}`
  await ok(`${beat}/scenes`, { scenes })
  let b = await ok(`${beat}/scenes`, { scenes })
  b = await ok(`${board}/accept`, { proposalId: b.beats[0].proposal.id, rev: b.rev })
  b = await ok(`${beat}/scenes`, { scenes })
  b = await ok(`${board}/decline`, { proposalId: b.beats[0].proposal.id, note: 'Thôi', rev: b.rev })
  b = await ok(`${board}/note`, { note: '', rev: b.rev })
  b = await ok(`${board}/scenes`, { scenes: b.beats[0].current.scenes, rev: b.rev })
  await ok(`${board}/approve`, { approved: true, rev: b.rev })
  let short = await ok(`${at}/shorts`, { title: 'Ngắn', lineIds: [s.beats[0].lines[0].id] })
  const one = `${at}/shorts/${short.shorts[0].id}`
  short = await ok(`${one}/edit`, { title: 'Ngắn hơn', rev: short.rev })
  short = await ok(`${one}/approve`, { approved: true, rev: short.rev })
  await ok(`${one}/remove`, { rev: short.rev })
  expect(await ok(`${at}/length`, { minMinutes: 14, maxMinutes: 16 })).toMatchObject({ maxMinutes: 16 })
  const all = await ok(at)
  expect(Object.keys(all).sort()).toEqual(['board', 'episode', 'needs', 'research', 'script', 'shorts'])
  expect(all.board.beats[0].approved).toBe(true)
  expect(all.needs.characters).toEqual([soldier])
  expect((await ok('/episodes')).map((e: { slug: string }) => e.slug)).toEqual(['bach-dang', 'tap-hai'])
})

test('hồ sơ kênh đọc và sửa qua API', async () => {
  const p = await ok('/profile')
  expect(await ok('/profile', { voice: 'Trầm', rev: p.rev })).toMatchObject({ voice: 'Trầm', humor: p.humor })
})

const ownerOnly = [
  '/profile', '/episodes/SLUG/angle', '/episodes/SLUG/beats',
  ...['choose', 'lines', 'undo', 'note', 'approve'].map((x) => `/episodes/SLUG/beats/BEAT/${x}`),
  ...['accept', 'decline', 'scenes', 'note', 'approve'].map((x) => `/episodes/SLUG/board/BEAT/${x}`),
  ...['edit', 'approve', 'remove'].map((x) => `/episodes/SLUG/shorts/x/${x}`),
  '/characters/x/base', '/characters/x/review', '/styles/x/pick',
]
test('mọi đường dẫn của chủ kênh trả 403 khi agent gọi, và dữ liệu không đổi', async () => {
  const s = (await kit.script.get(kit.slug))!
  const [beat] = s.beats
  const before = await ok(`/episodes/${kit.slug}`)
  // Dữ liệu hợp lệ cho mọi đường dẫn, để chỉ có chốt chặn mới ngăn được.
  for (const path of ownerOnly) {
    const body = {
      voice: 'x', angleId: 'g2', replace: true, beats: [beat], stagingId: beat!.stagings[0]!.id, discardEdits: true, lines: [], note: 'x', approved: false, scenes: [],
      rev: path.includes('board') || path === '/profile' ? 0 : path.endsWith('angle') ? before.research.rev : s.rev,
    }
    const res = await call(path.replace('SLUG', kit.slug).replace('BEAT', beat!.id), body, { 'x-paper-puppet-actor': 'agent' })
    expect(res, path).toEqual({ status: 403, body: { error: 'Việc này chỉ chủ kênh làm được trên trang' } })
  }
  expect(await ok(`/episodes/${kit.slug}`)).toEqual(before)
  expect((await kit.profiles.get('lich-su-hai')).rev).toBe(0)
})

test('dữ liệu thiếu "invented" bị từ chối, để agent không quên đánh dấu câu bịa', async () => {
  const [beat] = (await kit.script.get(kit.slug))!.beats
  const { invented, ...line } = staging().lines[0]!
  const res = await call(`/episodes/${kit.slug}/beats/${beat!.id}/stagings`, { stagings: [{ ...staging(), lines: [line] }] })
  expect(invented).toBe(false)
  expect(res.status).toBe(400)
  expect(res.body.error).toContain('invented')
})

test('CLI làm hết phần của agent', async () => {
  expect(await pup('ep', 'new', '--name', 'Tập Ba', '--topic', 'Chủ đề', '--min', '2', '--max', '4')).toMatchObject({ slug: 'tap-ba', minMinutes: 2, maxMinutes: 4 })
  await pup('ep', 'research', 'tap-ba', '--file', await file('r.json', '\uFEFF' + JSON.stringify(research())))
  expect(await pup('ep', 'fact', 'tap-ba', 'f1', '--file', await file('f.json', '{"text":"Cọc bịt sắt."}'))).toMatchObject({ facts: [{ text: 'Cọc bịt sắt.' }, {}] })
  const [beat] = (await kit.script.get(kit.slug))!.beats
  expect(await pup('ep', 'stage', kit.slug, beat!.id, '--file', await file('s.json', JSON.stringify({ stagings: [staging('Mới')] })))).toMatchObject({ beats: [{ stagings: [{}, {}] }, {}, {}] })
  expect(await pup('ep', 'board', kit.slug, beat!.id, '--file', await file('b.json', JSON.stringify({ scenes: [scene(beat!.lines.map((l) => l.id))] })))).toMatchObject({ beats: [{ current: { scenes: [{}] } }, {}, {}] })
  expect(await pup('ep', 'needs', kit.slug)).toMatchObject({ characters: [soldier] })
  expect(await pup('ep', 'short', kit.slug, '--file', await file('c.json', JSON.stringify({ title: 'Ngắn', lineIds: [beat!.lines[0]!.id] })))).toMatchObject({ shorts: [{ title: 'Ngắn' }] })
  expect(await pup('ep', 'length', kit.slug, '--min', '14', '--max', '16')).toMatchObject({ minMinutes: 14 })
  expect(await pup('ep', 'show', kit.slug)).toMatchObject({ episode: { slug: kit.slug } })
  expect(await pup('ep', 'list')).toHaveLength(2)
  expect(await pup('ep', 'profile')).toMatchObject({ voice: expect.any(String) })
  expect(await pup('ep', 'read', kit.slug)).toContain('# Bạch Đằng')
})

test('CLI: JSON hỏng, thiếu file hoặc thiếu --file → lời báo rõ', async () => {
  const broken = await file('hong.json', '{"facts": [')
  await expect(pup('ep', 'research', kit.slug, '--file', broken)).rejects.toThrow('hong.json')
  await expect(pup('ep', 'research', kit.slug, '--file', join(dir, 'khong-co.json'))).rejects.toThrow('khong-co.json')
  await expect(pup('ep', 'research', kit.slug)).rejects.toThrow('--file')
  await expect(pup('ep', 'approve', kit.slug)).rejects.toThrow('Không có lệnh "ep approve"')
})

test('CLI: --file - đọc từ stdin', async () => {
  const stdin = Readable.from([Buffer.from(JSON.stringify({ sources: [source('s7', { title: 'Việt sử' })] }))])
  expect(await runCli(['ep', 'research', kit.slug, '--file', '-'], url, stdin)).toMatchObject({ sources: [{}, { title: 'Việt sử' }] })
})

test('Markdown đánh dấu câu hư cấu, có link nguồn, thoát ký tự đặc biệt trong tiêu đề nguồn', async () => {
  await kit.research.add(kit.slug, { sources: [source('s2', { title: 'Sử [bản 1] <b>', url: 'https://example.org/a(b) c' })] })
  const [beat] = (await kit.script.get(kit.slug))!.beats
  await kit.board.propose(kit.slug, beat!.id, [scene(beat!.lines.map((l) => l.id))])
  await kit.research.correctFact(kit.slug, 'f2', { disputed: true })
  const md = await episodeMarkdown(kit, kit.slug)
  expect(md).toContain('# Bạch Đằng')
  expect(md).toContain('**Người dẫn chuyện:** Nước bắt đầu rút.\n')
  expect(md).toContain('**Lính Nam Hán:** Sếp ơi, nước rút rồi ạ. (hư cấu)')
  expect(md).toContain('Cửa sông Bạch Đằng')
  expect(md).toContain('Lính Nam Hán (Sợ)')
  expect(md).toContain('còn tranh cãi')
  expect(md).toContain('[Sử \\[bản 1\\] \\<b\\>](https://example.org/a%28b%29%20c)')
})

test('Markdown của tập chưa có kịch bản vẫn đọc được tư liệu', async () => {
  const { slug } = await kit.episodes.create('lich-su-hai', { title: 'Mới', topic: 'x' })
  await kit.research.add(slug, research())
  expect(await episodeMarkdown(kit, slug)).toContain('Ngô Quyền cho đóng cọc nhọn')
})
