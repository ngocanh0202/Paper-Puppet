import { createHash } from 'node:crypto'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import { packEpisode } from '../src/server/transfer/pack.ts'
import { receive } from '../src/server/transfer/receive.ts'
import { openPackage } from '../src/server/transfer/unpack.ts'
import { startApprovedKit, type EpisodeKit } from './episodeKit.ts'
import { CHANNEL, startKit, type Kit } from './kit.ts'
import { fullEpisode } from './transferKit.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })
let from: EpisodeKit
let file: string
let to: Kit
const temp = (name = 'pup nhận ') => mkdtemp(join(tmpdir(), name))
beforeAll(async () => {
  from = await startApprovedKit()
  await fullEpisode(from, { draw: true })
  await from.renders.start(from.slug, { draft: true, width: 160 })
  await from.renders.idle()
  file = join(await temp(), 'Bạch Đằng.paperpuppet')
  await packEpisode(from, from.slug, { renders: true, to: file })
})
afterAll(() => from.close())
beforeEach(async () => { to = await startKit() })
afterEach(() => to.close())

const open = async (path = file) => openPackage(path, await temp())
const take = async (path = file) => receive(to, await open(path))
const shot = async (kit: Kit, slug: string, at: number) => createHash('sha256').update(await kit.frames.snapshot(slug, { at, width: 480 })).digest('hex')

describe('nhận vào kho trống', () => {
  test('khung hình giống từng pixel, phần đã duyệt vẫn là đã duyệt, video vẫn còn mới', async () => {
    const got = await take()
    expect(got).toMatchObject({ slug: from.slug, title: 'Bạch Đằng', notes: [], style: { version: 1 } })
    for (const at of [0.1, 0.9, 2.2]) expect(await shot(to, got.slug, at)).toBe(await shot(from, from.slug, at))
    const [script, board, shorts, view] = await Promise.all([to.script.get(got.slug), to.board.get(got.slug), to.shorts.get(got.slug), to.timeline.get(got.slug)])
    expect(script!.beats.every((b) => b.approved)).toBe(true)
    expect(board.beats[0]).toMatchObject({ approved: true, stale: false })
    expect(shorts.shorts[0]).toMatchObject({ approved: true })
    expect(board.beats[0]!.current!.scenes[0]).toMatchObject({ light: 'chieu', actors: [{}, { frozen: true, reacts: [{ kind: 'sung' }] }] })
    expect(view).toMatchObject({ stale: false, canUndo: true, timeline: { lively: true, scenes: [{ light: 'chieu' }, {}] } })
    expect((await to.renders.list(got.slug))[0]).toMatchObject({ state: 'done', outdated: false })
    expect((await to.publish.view(got.slug)).covers).toHaveLength(1)
    expect((await to.styles.channel(CHANNEL)).activeStyle).toBeNull()
  })

  test('xuất được video, và hoàn tác vẫn chạy', async () => {
    const { slug } = await take()
    const undone = await to.timeline.undo(slug, (await to.timeline.get(slug))!.timeline.rev)
    expect(undone.timeline.scenes).toHaveLength(2)
    await to.renders.start(slug, { draft: true, width: 160 })
    await to.renders.idle()
    expect((await to.renders.list(slug))[0]).toMatchObject({ state: 'done' })
  })

  test('dùng style nhận về cho kênh rồi vẽ thêm được, hình cũ không đổi', async () => {
    const { slug, style } = await take()
    const before = await shot(to, slug, 0.5)
    await to.styles.use(CHANNEL, style!.version, (await to.styles.channel(CHANNEL)).rev)
    const c = await to.characters.create(CHANNEL, { name: 'Người Mới', description: 'an old man' })
    expect((await to.characters.addPaper(c.slug, {})).asset.warning).toBeUndefined()
    expect(await shot(to, slug, 0.5)).toBe(before)
  })
})

test('nhân vật của kênh và nhịp đọc đi theo tập', async () => {
  const other = await startApprovedKit()
  try {
    const profile = await other.profiles.get(CHANNEL)
    await other.profiles.save(CHANNEL, { ...profile, pauseSeconds: 0.9, host: { name: 'Bác Tư', description: 'an old man', personality: 'hay cãi' } }, profile.rev)
    const path = join(await temp(), 'a.paperpuppet')
    await packEpisode(other, other.slug, { renders: true, to: path })
    const before = (await to.profiles.get(CHANNEL)).host
    const { slug } = await take(path)
    expect(await to.script.get(slug)).toMatchObject({ pauseSeconds: 0.9 })
    expect((await to.episodes.get(slug)).made!.host!.slug).toBe('bac-tu')
    expect((await to.profiles.get(CHANNEL)).host).toEqual(before)
  } finally { await other.close() }
})

test('tập còn dang dở vẫn nhận được', async () => {
  const { slug } = await from.episodes.create(CHANNEL, { title: 'Mới có chủ đề', topic: 'x' })
  const path = join(await temp(), 'moi.paperpuppet')
  await packEpisode(from, slug, { renders: true, to: path })
  expect(await take(path)).toMatchObject({ slug: 'moi-co-chu-de', notes: [] })
  expect((await to.episodes.list()).map((e) => e.title)).toEqual(['Mới có chủ đề'])
})
