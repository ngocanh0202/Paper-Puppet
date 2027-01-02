import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, expect, test } from 'vitest'
import type { SceneInput } from '../src/shared/episode.ts'
import type { SceneReviewView } from '../src/shared/sceneReview.ts'
import { createApp } from '../src/server/app.ts'
import { drawAll, scene, startApprovedKit } from './episodeKit.ts'

type Kit = Awaited<ReturnType<typeof startApprovedKit>>
let kit: Kit
let app: FastifyInstance
let beat: string
let ids: string[]
beforeEach(async () => {
  // Cảnh ở đây dựng để thử việc rà, không diễn theo việc nào đã ghi trước.
  kit = await startApprovedKit({ acts: null })
  app = createApp(kit)
  const b = (await kit.script.get(kit.slug))!.beats[0]!
  beat = b.id
  ids = b.lines.map((l) => l.id)
})
afterEach(async () => { await app.close(); await kit.close() })

const agent = { 'x-paper-puppet-actor': 'agent', 'x-paper-puppet-owner-said': encodeURIComponent('duyệt cảnh đi'), 'x-paper-puppet-asked': encodeURIComponent('sửa đi') }
const send = async (path: string, body?: object, headers: Record<string, string> = agent) => {
  const res = await app.inject({ method: body ? 'POST' : 'GET', url: `/api/episodes/${kit.slug}/${path}`, headers: { host: '127.0.0.1', ...headers }, ...(body && { payload: body }) })
  return { status: res.statusCode, body: res.headers['content-type']?.toString().includes('json') ? res.json() : null }
}
const ok = async (path: string, body?: object, headers?: Record<string, string>) => {
  const res = await send(path, body, headers)
  expect(res.status, JSON.stringify(res.body)).toBe(200)
  return res.body
}
const calm = (extra: Partial<SceneInput> = {}) => [scene([ids[0]!], { props: [], ...extra }), scene([ids[1]!], { props: [], shot: { size: 'trung' }, cuts: [{ lineId: ids[1]!, part: 0.5, size: 'can' }] })]
const propose = async (scenes: SceneInput[]) => (await kit.board.propose(kit.slug, beat, scenes)).beats.find((b) => b.beatId === beat)!.current!.scenes.map((s) => s.id)
const approve = async (headers?: Record<string, string>) => send(`board/${beat}/approve`, { approved: true, rev: (await kit.board.get(kit.slug)).rev }, headers)
const view = (stage: string): Promise<SceneReviewView> => ok(`scene-review?stage=${stage}`)
const note = (sceneId: string, n: number, more = {}) => ({ sceneId, doing: `Lính cầm cọc gỗ giơ lên lần thứ ${n}`, said: 'Lời nhắc nước rút, thấy ở nền sông', joins: 'Cùng bờ sông, lính vẫn đứng bên trái', ...more })
const submit = (stage: string, scenes: object[]) => send('scene-review', { stage, scenes })

test('agent phải xem hết khung và rà từng cảnh thì mới duyệt được cảnh; chủ kênh trên trang thì không bị chặn', async () => {
  const [a, b] = await propose(calm())
  const refused = await approve()
  expect(refused.status).toBe(400)
  expect(refused.body.error).toContain('view_sketch')
  expect((await view('board')).scenes.filter((s) => s.beatId === beat).map((s) => s.state)).toEqual(['unseen', 'unseen'])
  // Chưa xem thì không khai được.
  expect((await submit('board', [note(a!, 1)])).body.error).toContain('chưa xem')
  // Cảnh hai có hai khung: xem một khung chưa đủ.
  await ok(`board/${beat}/sketch/sheet?from=1&count=2&width=100`)
  expect((await view('board')).scenes.filter((s) => s.beatId === beat).map((s) => s.state)).toEqual(['seen', 'unseen'])
  await ok(`board/${beat}/sketch/sheet?from=3&count=1&width=100`)
  expect((await submit('board', [note(a!, 1)])).status).toBe(200)
  expect((await approve()).status).toBe(400)
  // Rà ra lỗi thì cũng chưa duyệt được, phải sửa.
  await submit('board', [note(b!, 2, { problem: 'Lính đứng không, chưa cầm gì' })])
  expect((await approve()).body.error).toContain('cần sửa')
  await submit('board', [note(b!, 2)])
  expect((await approve()).status).toBe(200)
  // Cảnh đổi thì lời rà cũ hết hiệu lực, kể cả cảnh đứng ngay sau nó.
  const entry = (await kit.board.get(kit.slug)).beats.find((x) => x.beatId === beat)!
  await kit.board.editScenes(kit.slug, beat, entry.current!.scenes.map((s, i) => (i ? s : { ...s, background: 'Trại' })), (await kit.board.get(kit.slug)).rev)
  expect((await view('board')).scenes.filter((s) => s.beatId === beat).map((s) => s.state)).toEqual(['unseen', 'unseen'])
  expect((await approve({})).status).toBe(200)
})

test('chủ kênh xem trên trang thì không tính là agent đã xem', async () => {
  await propose(calm())
  await ok(`board/${beat}/sketch/sheet?from=1&count=12&width=100`, undefined, {})
  expect((await view('board')).scenes.find((s) => s.beatId === beat)!.state).toBe('unseen')
})

test('khai cho có thì bị trả lại: quá ngắn, chép một câu cho mọi cảnh, lờ lời nhắc của máy', async () => {
  const [a, b] = await propose([scene([ids[0]!], { props: [] }), scene([ids[1]!], { props: ['Cọc gỗ'] })])
  await ok(`board/${beat}/sketch/sheet?count=12&width=100`)
  expect((await submit('board', [{ ...note(a!, 1), doing: 'Ổn' }])).body.error).toContain('ai làm gì')
  expect((await submit('board', [note(a!, 1), note(b!, 1, { keep: 'Cọc này cố ý hiện ra bất ngờ' })])).body.error).toContain('giống')
  const found = (await view('board')).scenes.find((s) => s.id === b)!
  expect(found.hints.join()).toContain('Cọc gỗ bỗng hiện ra')
  expect((await submit('board', [note(b!, 2)])).body.error).toContain('bỗng hiện ra')
  expect((await submit('board', [note(b!, 2, { keep: 'Cọc này cố ý hiện ra bất ngờ' })])).status).toBe(200)
})

test('dựng xong agent phải xem chuyển động rồi rà lại mới xuất được video; không còn xuất bản nháp', async () => {
  const scenes = await propose(calm({ actors: [{ character: 'linh-nam-han', expression: 'so', position: 'left', go: 'right' }] }))
  await approve({})
  await drawAll(kit)
  await ok('timeline/build', {}, {})
  // Bản nháp chỉ để xem trong tab Dựng video, kể cả khi chính chủ kênh bấm.
  const draft = await send('renders', { draft: true, width: 160 }, {})
  expect(draft.status).toBe(400)
  expect(draft.body.error).toContain('tab Dựng video')
  expect(await kit.renders.list(kit.slug)).toEqual([])
  const refused = await send('renders', { width: 160 })
  expect(refused.status).toBe(400)
  expect(refused.body.error).toContain('view_scenes')
  expect((await ok('render-check')).warnings.map((w: { message: string }) => w.message).join()).toContain('AI chưa rà lại 2 cảnh')
  await ok('takes/sheet?count=12&width=100')
  // Cảnh có người đi: ảnh tĩnh không đủ.
  const shown = (await view('video')).scenes
  expect(shown.map((s) => s.state)).toEqual(['unseen', 'seen'])
  expect(shown[0]!.look).toContain('view_motion')
  await ok(`strip?from=${shown[0]!.from}&to=${shown[0]!.to}&count=12&width=100`)
  expect((await view('video')).scenes.map((s) => s.state)).toEqual(['seen', 'seen'])
  const sent = await submit('video', scenes.map((id, i) => note(id, i, { keep: 'Cố ý' })))
  expect(sent.status, JSON.stringify(sent.body)).toBe(200)
  expect((await send('renders', { width: 160 })).status).toBe(200)
  await kit.renders.idle()
  expect((await kit.renders.list(kit.slug))[0]).toMatchObject({ state: 'done', draft: false })
  const cut = (await kit.timeline.get(kit.slug))!.timeline
  const actor = cut.scenes[1]!.clips.find((c) => c.track === 'actor')!
  await ok('timeline/edit', { patches: [{ sceneId: scenes[1], id: actor.id, set: { place: { ...actor.place, x: 0.3 } } }], rev: cut.rev })
  expect((await send('renders', { width: 160 })).body.error).toContain('cảnh 2')
}, 60_000)
