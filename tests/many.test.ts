import { afterEach, beforeEach, expect, test } from 'vitest'
import { createApp } from '../src/server/app.ts'
import type { TimelineView } from '../src/shared/timeline.ts'
import { scene, startApprovedKit, type EpisodeKit } from './episodeKit.ts'

let kit: EpisodeKit
let view: TimelineView
beforeEach(async () => {
  kit = await startApprovedKit()
  for (const b of (await kit.script.get(kit.slug))!.beats) await kit.board.propose(kit.slug, b.id, [scene(b.lines.map((l) => l.id))])
  view = await kit.timeline.build(kit.slug)
})
afterEach(() => kit.close())
const send = async (body: object, headers = {}) => {
  const res = await createApp(kit).inject({ method: 'POST', url: `/api/episodes/${kit.slug}/timeline/edit`, headers: { host: '127.0.0.1', ...headers }, payload: { rev: view.timeline.rev, ...body } })
  return { code: res.statusCode, body: res.json() }
}
const props = (v: TimelineView) => v.timeline.scenes.map((s) => s.clips.find((c) => c.track === 'prop'))

test('một lần sửa đổi mọi cảnh có đạo cụ đó, phần không ghi giữ nguyên, tên không phân biệt hoa thường', async () => {
  const before = props(view)
  const { code, body } = await send({ many: [{ track: 'prop', ref: 'cọc GỖ', set: { place: { x: 0.2 }, tall: { y: 0.9 } } }] })
  expect(code).toBe(200)
  expect(before).toHaveLength(3)
  props(body).forEach((c, i) => expect(c).toMatchObject({ place: { ...before[i]!.place!, x: 0.2 }, tall: { y: 0.9 } }))
  // Lần sau chỉ đổi một số của khung dọc thì số kia còn.
  view = body
  expect(props((await send({ many: [{ track: 'prop', ref: 'Cọc gỗ', set: { tall: { x: 0.3 } } }] })).body)[0]!.tall).toEqual({ x: 0.3, y: 0.9 })
})

test('giới hạn ở vài cảnh, và xóa hẳn', async () => {
  const [first] = view.timeline.scenes
  const { body } = await send({ many: [{ track: 'prop', ref: 'Cọc gỗ', sceneIds: [first!.id], remove: true }] })
  expect(props(body).map(Boolean)).toEqual([false, true, true])
})

test('không trúng khối nào, cảnh lạ, hoặc không có gì để sửa thì báo lỗi', async () => {
  for (const [body, message] of [
    [{ many: [{ track: 'prop', ref: 'Cây thị', set: { layer: 3 } }] }, 'Cây thị'],
    [{ many: [{ track: 'prop', ref: 'Cọc gỗ', sceneIds: ['la'], set: { layer: 3 } }] }, 'la'],
    [{ many: [{ track: 'prop', ref: 'Cọc gỗ' }] }, 'set'],
    [{}, 'patches'],
  ] as const) {
    const res = await send(body)
    expect(res.code).toBe(400)
    expect(JSON.stringify(res.body)).toContain(message)
  }
})

test('trúng khối chủ kênh đã khóa thì cả lô không được ghi', async () => {
  const [, second] = view.timeline.scenes
  view = await kit.timeline.edit(kit.slug, [{ sceneId: second!.id, id: props(view)[1]!.id, set: { place: { ...props(view)[1]!.place!, x: 0.7 } } }], view.timeline.rev, 'owner')
  const { code, body } = await send({ many: [{ track: 'prop', ref: 'Cọc gỗ', set: { place: { x: 0.2 } } }] }, { 'x-paper-puppet-actor': 'agent', 'x-paper-puppet-asked': encodeURIComponent('sửa đi') })
  expect([code, JSON.stringify(body)]).toEqual([400, expect.stringContaining('chủ kênh')])
  expect((await kit.timeline.get(kit.slug))!.timeline.rev).toBe(view.timeline.rev)
})

test('hai mục cùng trúng một khối thì cộng dồn; sửa riêng một khối trong cùng lô thì thắng', async () => {
  const [first] = view.timeline.scenes
  const clip = props(view)[0]!
  const { body } = await send({
    many: [{ track: 'prop', ref: 'Cọc gỗ', set: { place: { x: 0.2 } } }, { track: 'prop', ref: 'Cọc gỗ', set: { place: { y: 0.8 } } }],
    patches: [{ sceneId: first!.id, id: clip.id, set: { place: { ...clip.place!, x: 0.6 } } }],
  })
  expect(props(body)[1]!.place).toMatchObject({ x: 0.2, y: 0.8 })
  expect(props(body)[0]!.place!.x).toBe(0.6)
})
