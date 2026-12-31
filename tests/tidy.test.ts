import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createApp } from '../src/server/app.ts'
import type { TimelineView } from '../src/shared/timeline.ts'
import { scene, soldier, startApprovedKit, type EpisodeKit } from './episodeKit.ts'
import { drawAll } from './transferKit.ts'

vi.setConfig({ testTimeout: 60_000 })
const WHERE = 'Sân nhà'
let kit: EpisodeKit
let beat: string
let ids: string[]
type Actors = NonNullable<Parameters<typeof scene>[1]>['actors']
const alone: Actors = [{ character: soldier.slug, expression: 'so', position: 'left' }]
const propose = (actors: Actors = alone, props: string[] = []) => kit.board.propose(kit.slug, beat, [scene(ids, { background: WHERE, props, actors, shot: { size: 'toan' } })])
beforeEach(async () => {
  kit = await startApprovedKit()
  const { beats } = (await kit.script.get(kit.slug))!
  beat = beats[0]!.id
  ids = beats[0]!.lines.map((l) => l.id)
  await propose()
  await drawAll(kit)
  // Nền có vại rượu nằm ngay chỗ người đứng bên trái.
  const { slug } = (await kit.library.list('background')).find((b) => b.name === WHERE)!
  const { asset } = await kit.library.addPaper('background', slug, { recipe: { things: [{ what: 'vai-ruou', x: 33, y: 84, size: 1 }] } })
  await kit.library.review('background', slug, asset.id, 'approved', (await kit.library.list('background')).find((b) => b.slug === slug)!.rev)
}, 60_000)
afterEach(() => kit.close())
const post = async (path: string, body: object = {}) => {
  const res = await createApp(kit).inject({ method: 'POST', url: `/api/episodes/${kit.slug}/timeline/${path}`, headers: { host: '127.0.0.1' }, payload: body })
  expect(res.statusCode, res.body).toBe(200)
  return res.json()
}
const who = (v: TimelineView, ref = soldier.slug) => v.timeline.scenes[0]!.clips.find((c) => c.ref === ref && c.track !== 'voice')!
const get = async () => (await kit.timeline.get(kit.slug))!
const clashes = async () => (await kit.renders.check(kit.slug)).warnings.filter((w) => /đè lên|che mất/.test(w.message))

test('dựng xong thì người đã tránh món vẽ sẵn, mà không bị coi là chỉnh tay', async () => {
  const view: TimelineView = await post('build')
  const plain = 0.5 - 0.28 / 1.44
  const man = who(view)
  expect(Math.abs(man.place!.x - plain)).toBeGreaterThan(0.02)
  expect(man).toMatchObject({ locked: [], kept: [], nudge: { from: expect.closeTo(plain), to: man.place!.x } })
  expect(view.moved).toMatchObject([{ who: soldier.name, to: man.place!.x }])
  expect(await clashes()).toEqual([])
  // Dựng lại hay dời lần nữa khi đã ổn thì không ghi gì.
  await post('build')
  expect((await post('tidy')).moved).toEqual([])
  expect((await get()).timeline.rev).toBe(view.timeline.rev)
})

test('storyboard đổi chỗ đứng thì theo storyboard', async () => {
  await post('build')
  const { beats, rev } = await kit.board.get(kit.slug)
  const [s] = beats.find((b) => b.beatId === beat)!.current!.scenes
  await kit.board.editScenes(kit.slug, beat, [{ ...s!, actors: [{ ...s!.actors[0]!, position: 'right' }] }], rev)
  expect(who(await post('build')).place!.x).toBeGreaterThan(0.6)
})

test('đã chỉnh tay: dựng lại không đụng; bảo dời giúp thì dời chỗ agent chỉnh, chừa chỗ chủ kênh khóa, và hoàn tác được', async () => {
  let view = await kit.timeline.build(kit.slug)
  const man = who(view)
  const place = man.place!
  const set = (by: 'owner' | 'agent') => kit.timeline.edit(kit.slug, [{ sceneId: view.timeline.scenes[0]!.id, id: man.id, set: { place } }], view.timeline.rev, by)
  view = await set('agent')
  expect(await clashes()).toHaveLength(1)
  const { moved, rev } = await post('tidy')
  expect(moved).toHaveLength(1)
  expect(await clashes()).toEqual([])
  view = await kit.timeline.undo(kit.slug, rev)
  expect(who(view).place).toEqual(place)
  view = await set('owner')
  expect((await post('tidy')).moved).toEqual([])
  expect(who(await get()).place).toEqual(place)
})

test('chưa dựng thì báo lỗi dễ hiểu', async () => {
  const res = await createApp(kit).inject({ method: 'POST', url: `/api/episodes/${kit.slug}/timeline/tidy`, headers: { host: '127.0.0.1' }, payload: {} })
  expect([res.statusCode, res.json().error]).toEqual([400, expect.stringContaining('chưa dựng')])
})

test('cảnh có người thêm tay mà chưa đặt chỗ đứng: vẫn dựng và dời được', async () => {
  const view = await kit.timeline.build(kit.slug)
  await kit.timeline.edit(kit.slug, [{ sceneId: view.timeline.scenes[0]!.id, track: 'actor', set: { ref: soldier.slug + '-2', start: 0, duration: 2 } }], view.timeline.rev, 'agent')
  expect((await post('tidy')).moved).toHaveLength(1)
})

test('dời chỗ bị vướng giữa chừng thì bản vừa dựng vẫn được trả về, không báo lỗi', async () => {
  vi.spyOn(kit.frames, 'tidy').mockRejectedValue(new Error('bận'))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const view: TimelineView = await post('build')
  expect(view.timeline.scenes.length).toBeGreaterThan(0)
  expect(view.moved ?? []).toEqual([])
})
