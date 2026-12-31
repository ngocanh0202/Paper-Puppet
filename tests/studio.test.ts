import { writeFile } from 'node:fs/promises'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createApp } from '../src/server/app.ts'
import { totalSeconds } from '../src/shared/timeline.ts'
import type { StudioView } from '../src/shared/studio.ts'
import { research, scene, soldier, staging } from './episodeKit.ts'
import { CHANNEL, startKit, type Kit } from './kit.ts'
import { sound } from './sounds.ts'

let kit: Kit
beforeEach(async () => { kit = await startKit() })
afterEach(async () => { vi.restoreAllMocks(); await kit.close() })
const view = async (): Promise<StudioView> => {
  const res = await createApp(kit).inject({ url: '/api/studio', headers: { host: '127.0.0.1' } })
  expect(res.statusCode, res.body).toBe(200)
  return res.json()
}
const card = async () => (await view()).episodes[0]!
const add = (title = 'Bạch Đằng') => kit.episodes.create(CHANNEL, { title, topic: '938' })

test('thẻ đi theo tập từ lúc trống tới lúc xuất xong', async () => {
  const { slug } = await add()
  expect(await card()).toMatchObject({ slug, title: 'Bạch Đằng', seconds: null, stage: 'Tìm tư liệu', built: false, shorts: 0 })
  const r = await kit.research.add(slug, research())
  expect((await card()).stage).toBe('Chọn góc kể')
  let s = await kit.script.start(slug, 'g1', {}, r.rev)
  expect((await card()).stage).toBe('Đang viết lời')
  for (const { id } of s.beats) {
    s = await kit.script.propose(slug, id, { stagings: [staging()], cast: [soldier] })
    s = await kit.script.choose(slug, id, s.beats.find((b) => b.id === id)!.stagings[0]!.id, {}, s.rev)
    s = await kit.script.approve(slug, id, true, s.rev)
  }
  expect(await card()).toMatchObject({ stage: 'Đang chia cảnh', estimated: true, seconds: expect.closeTo(s.seconds) })
  for (const b of s.beats) {
    await kit.board.propose(slug, b.id, [scene(b.lines.map((l) => l.id))])
    await kit.board.approve(slug, b.id, true, (await kit.board.get(slug)).rev)
  }
  const lines = s.beats.flatMap((b) => b.lines.map((l) => l.id))
  expect((await card()).stage).toBe(`Chờ giọng ${lines.length} câu`)
  const early = await kit.timeline.build(slug)
  expect(await card()).toMatchObject({ built: true, estimated: true, seconds: expect.closeTo(totalSeconds(early.timeline)), image: expect.stringContaining('/frame?') })
  for (const id of lines) await kit.voice.add(slug, id, sound([1, 0.5]), { source: 'record', by: 'owner' })
  const { timeline } = await kit.timeline.build(slug)
  expect(await card()).toMatchObject({ stage: 'Chưa xuất', estimated: false, seconds: expect.closeTo(totalSeconds(timeline)) })
  await kit.shorts.propose(slug, { title: 'Cọc', lineIds: lines.slice(0, 2) })
  const { id } = await kit.renders.start(slug, { draft: true, width: 160 })
  await vi.waitFor(async () => expect((await kit.renders.one(slug, id)).state).toBe('done'), 40_000)
  expect(await card()).toMatchObject({ stage: 'Chưa xuất', shorts: 1 }) // bản nháp chưa tính
  const { rev, ...made } = JSON.parse(String(await kit.store.readBytes(`episodes/${slug}/renders/${id}.json`)))
  await kit.store.write(`episodes/${slug}/renders/${id}.json`, { ...made, rev, draft: false }, rev)
  expect((await card()).stage).toBe('Đã xuất')
}, 60_000)

test('tên lấy tiêu đề video, hình lấy bìa đã chọn; đổi chữ trên bìa thì hình đổi địa chỉ', async () => {
  const { slug } = await add()
  await kit.store.write(`episodes/${slug}/publish.json`, { rev: 0, covers: [], posts: { long: { titles: [], title: 'Dòng sông có giờ tan ca', description: '', hashtags: [], owner: [] } } }, 0)
  expect(await card()).toMatchObject({ title: 'Bạch Đằng', name: 'Dòng sông có giờ tan ca' })
  const shown = await kit.publish.view(slug)
  const cover = (version: string) => vi.spyOn(kit.publish, 'view').mockResolvedValue({ ...shown, coverId: 'b1', covers: [{ id: 'b1', name: 'Bìa', at: 0, by: 'agent', version }] })
  const image = async (version: string) => {
    cover(version)
    await kit.episodes.rename(slug, `Tên ${version}`, (await kit.episodes.get(slug)).rev)
    return (await card()).image
  }
  const [one, two] = [await image('x1'), await image('x2')]
  expect(one).toContain(`/api/episodes/${slug}/publish/covers/b1/image`)
  expect(two).not.toBe(one)
})

test('một tập hỏng file: thẻ đó báo hỏng, tập khác vẫn đủ', async () => {
  const [a, b] = [await add('Một'), await add('Hai')]
  await writeFile(kit.store.mediaPath(`episodes/${a.slug}/episode.json`), '{hỏng')
  const { episodes } = await view()
  expect(episodes.find((e) => e.slug === a.slug)).toMatchObject({ title: a.slug, broken: expect.stringContaining('hỏng') })
  expect(episodes.find((e) => e.slug === b.slug)).toMatchObject({ title: 'Hai', stage: 'Tìm tư liệu' })
})

test('vừa sửa thì đứng trước; tập trong Thùng rác nằm riêng; không đổi gì thì không tính lại', async () => {
  const [a, b] = [await add('Một'), await add('Hai')]
  await new Promise((r) => setTimeout(r, 30))
  await kit.episodes.rename(a.slug, 'Một mới', a.rev)
  expect((await view()).episodes.map((e) => e.slug)).toEqual([a.slug, b.slug])
  const read = vi.spyOn(kit.script, 'get')
  await view()
  expect(read).not.toHaveBeenCalled()
  await kit.trash.trash(b.slug)
  expect(await view()).toMatchObject({ episodes: [{ slug: a.slug }], trash: [{ slug: b.slug, title: 'Hai' }] })
})
