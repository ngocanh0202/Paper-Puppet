import { rm } from 'node:fs/promises'
import sharp from 'sharp'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { sceneSeconds } from '../src/shared/timeline.ts'
import { scene, startApprovedKit, type EpisodeKit } from './episodeKit.ts'
import { sound } from './sounds.ts'

vi.setConfig({ testTimeout: 60_000 })
let kit: EpisodeKit
let lineIds: string[]
let beatId: string
beforeEach(async () => {
  kit = await startApprovedKit()
  const beat = (await kit.script.get(kit.slug))!.beats[0]!
  beatId = beat.id
  lineIds = beat.lines.map((l) => l.id)
  await kit.board.propose(kit.slug, beatId, lineIds.map((id) => scene([id])))
  for (const id of lineIds) await kit.voice.add(kit.slug, id, sound([1, 0.5]), { source: 'record', by: 'owner' })
  await kit.timeline.build(kit.slug)
})
afterEach(() => kit.close())
const render = async () => {
  const { id } = await kit.renders.start(kit.slug, { draft: true, width: 160 })
  await kit.renders.idle()
  return id
}
const startOf = async (i: number) => {
  const { timeline } = (await kit.timeline.get(kit.slug))!
  return (await import('../src/shared/timeline.ts')).layoutTimes(timeline)[i]!.start
}
const wait = async (tail: number) => {
  const { timeline } = (await kit.timeline.get(kit.slug))!
  await kit.timeline.edit(kit.slug, [{ sceneId: timeline.scenes[0]!.id, tail }], timeline.rev, 'agent')
}

test('hỏi một giây của timeline: ra đúng cảnh, câu, người', async () => {
  const at = (await startOf(1)) + 0.2
  const { now, asked } = await kit.moments.get(kit.slug, { at })
  expect(asked).toBeUndefined()
  expect(now).toMatchObject({ scene: { number: 2, background: 'Cửa sông Bạch Đằng' }, lines: [{ id: lineIds[1], who: 'Lính Nam Hán', text: 'Sếp ơi, nước rút rồi ạ.', now: true }], people: [{ slug: 'linh-nam-han', name: 'Lính Nam Hán', speaking: true }] })
  await expect(kit.moments.get(kit.slug, { at: 999 })).rejects.toThrow('dài')
})

test('giờ trong file đã xuất vẫn tìm ra câu đó sau khi timeline đổi', async () => {
  const id = await render()
  const at = (await startOf(1)) + 0.2
  expect(await kit.moments.get(kit.slug, { at, renderId: id })).toMatchObject({ found: 'same', asked: { renderId: id, outdated: false }, now: { at } })
  await wait(5)
  const later = await kit.moments.get(kit.slug, { at, renderId: `${id}.mp4` })
  expect(later).toMatchObject({ found: 'line', asked: { outdated: true, text: 'Sếp ơi, nước rút rồi ạ.' }, now: { scene: { number: 2 } } })
  expect(later.now!.at).toBeCloseTo((await startOf(1)) + 0.2)
  await expect(kit.moments.get(kit.slug, { at: 1, renderId: 'khong-co' })).rejects.toThrow('Không có bản xuất')
})

test('bản xuất từ trước khi app ghi mốc: nói rõ là chỉ đoán theo giờ', async () => {
  const id = await render()
  const path = `episodes/${kit.slug}/renders/${id}.json`
  const { marks, ...old } = (await kit.store.read(path, (await import('../src/shared/render.ts')).RenderSchema))!
  expect(marks).toHaveLength(2)
  await kit.store.write(path, old, old.rev)
  await wait(5)
  expect(await kit.moments.get(kit.slug, { at: 0.2, renderId: id })).toMatchObject({ found: 'guess', note: expect.stringContaining('bản cũ'), now: { at: 0.2 } })
})

test('danh sách bản xuất không kéo theo mốc cảnh', async () => {
  await render()
  expect((await kit.renders.list(kit.slug))[0]).not.toHaveProperty('marks')
})

test('xem hình ngay trong file đã xuất, và một dải nhiều khung', async () => {
  const id = await render()
  const file = await sharp(await kit.moments.frame(kit.slug, { at: 0.3, renderId: id })).metadata()
  expect(file).toMatchObject({ width: 160, height: 90, format: 'png' })
  // Hỏi quá cuối file thì ra khung cuối, không lỗi.
  expect((await kit.moments.frame(kit.slug, { at: 500, renderId: id })).length).toBeGreaterThan(100)
  for (const renderId of [undefined, id]) {
    const strip = sharp(await kit.moments.strip(kit.slug, { from: 0, to: 2, count: 5, width: 200, renderId }))
    const { width, height } = await strip.metadata()
    expect(width!).toBeGreaterThan(600)
    expect(height!).toBeGreaterThan(180)
  }
  await expect(kit.moments.strip(kit.slug, { from: 2, to: 1, count: 4 })).rejects.toThrow('sau')
  await rm(kit.store.mediaPath((await kit.renders.list(kit.slug))[0]!.file!))
  await expect(kit.moments.frame(kit.slug, { at: 0, renderId: id })).rejects.toThrow('không còn')
})

test('mỗi khung hình một tấm: đủ mọi cảnh và mọi lần cắt, chụp giữa khung đó', async () => {
  const { timeline } = (await kit.timeline.get(kit.slug))!
  const [a] = timeline.scenes
  const seconds = sceneSeconds(a!)
  // Cắt sang gần ở giữa cảnh, rồi hết khối thì về khung của cảnh.
  await kit.timeline.edit(kit.slug, [{ sceneId: a!.id, track: 'camera', set: { start: seconds / 3, duration: seconds / 3, shot: { size: 'can', move: 'yen' }, who: 'linh-nam-han' } }], timeline.rev, 'agent')
  const takes = await kit.moments.takes(kit.slug)
  expect(takes).toHaveLength(timeline.scenes.length + 2)
  expect(takes.map((t) => t.number)).toEqual(takes.map((_, i) => i + 1))
  expect(takes.slice(0, 4).map((t) => [t.scene, t.sceneId, t.shot])).toEqual([[1, a!.id, 'Trung cảnh'], [1, a!.id, 'Cận cảnh'], [1, a!.id, 'Trung cảnh'], [2, timeline.scenes[1]!.id, 'Trung cảnh']])
  expect(takes[1]).toMatchObject({ who: 'Lính Nam Hán', at: expect.closeTo(seconds / 2), seconds: expect.closeTo(seconds / 3) })
  const size = async (from: number, count: number) => { const { width, height } = await sharp(await kit.moments.takeSheet(kit.slug, { from, count, width: 160 })).metadata(); return [width, height] }
  expect(await size(1, 2)).toEqual([160 * 2 + 6, 90])
  // Còn ít hơn số xin thì trả đúng số còn lại.
  expect(await size(takes.length, 8)).toEqual([160, 90])
  await expect(kit.moments.takeSheet(kit.slug, { from: takes.length + 1, count: 4 })).rejects.toThrow(String(takes.length))
})

test('kiểm tra trước khi xuất chỉ ra chỗ đứng hình và người biến mất', async () => {
  const { timeline } = (await kit.timeline.get(kit.slug))!
  const [a, b] = timeline.scenes
  // Cảnh đầu: người dẫn đọc, lính đứng im 6 giây. Cảnh hai: lính đang nói mà không có mặt.
  await kit.timeline.edit(kit.slug, [{ sceneId: a!.id, tail: 5 }, ...a!.clips.filter((c) => c.track === 'actor').map((c) => ({ sceneId: a!.id, id: c.id, set: { effects: [], gestures: [] } })), ...b!.clips.filter((c) => c.track === 'actor').map((c) => ({ sceneId: b!.id, id: c.id, remove: true }))], timeline.rev, 'agent')
  const { warnings } = await kit.renders.check(kit.slug)
  expect(warnings).toContainEqual({ message: expect.stringMatching(/^0:0\d.*đứng yên \d/), sceneId: a!.id, go: 'timeline' })
  expect(warnings).toContainEqual({ message: expect.stringMatching(/Lính Nam Hán.*biến mất/), sceneId: b!.id, go: 'timeline' })
})

test('thêm nhân vật vào tập mà không phải viết lại lời', async () => {
  const before = (await kit.script.get(kit.slug))!
  const { cast, beats } = await kit.script.addCast(kit.slug, [{ name: 'Linh hồn ông cụ', description: 'a ghost' }])
  expect(cast).toContainEqual({ slug: 'linh-hon-ong-cu', name: 'Linh hồn ông cụ', description: 'a ghost' })
  expect(beats).toEqual(before.beats)
  await expect(kit.script.addCast(kit.slug, [{ name: ' ' }])).rejects.toThrow('tên')
})

test('đặt người lên ngựa thì tự cưỡi, xuống ngựa thì đứng lại', async () => {
  const { timeline } = (await kit.timeline.get(kit.slug))!
  const target = timeline.scenes[1]!
  const rider = target.clips.find((c) => c.track === 'actor')!
  const seconds = rider.duration
  await kit.timeline.edit(kit.slug, [{ sceneId: target.id, track: 'prop', set: { ref: 'ngựa sắt', start: 0, duration: seconds } }], timeline.rev, 'agent')
  const next = (await kit.timeline.get(kit.slug))!.timeline
  await kit.timeline.edit(kit.slug, [{ sceneId: target.id, id: rider.id, set: { on: { prop: 'ngựa sắt' } } }], next.rev, 'agent')
  const { now } = await kit.moments.get(kit.slug, { at: (await startOf(1)) + 0.2 })
  expect(now!.people[0]).toMatchObject({ pose: 'Cưỡi', on: 'ngựa sắt' })
  const last = (await kit.timeline.get(kit.slug))!.timeline
  await kit.timeline.edit(kit.slug, [{ sceneId: target.id, id: rider.id, set: { on: { prop: '' } } }], last.rev, 'agent')
  expect((await kit.moments.get(kit.slug, { at: (await startOf(1)) + 0.2 })).now!.people[0]).toMatchObject({ pose: 'Đứng' })
})

test('đọc cả video theo thứ tự phát; file cũ thì chỉ ra câu đã sửa', async () => {
  const id = await render()
  const now = await kit.moments.read(kit.slug, {})
  expect(now.scenes.map((s) => s.lines.map((l) => l.id))).toEqual(lineIds.map((l) => [l]))
  expect(now.scenes[1]).toMatchObject({ number: 2, background: 'Cửa sông Bạch Đằng', lines: [{ who: 'Lính Nam Hán', text: 'Sếp ơi, nước rút rồi ạ.' }] })
  expect(now.scenes[1]!.from).toBeCloseTo(await startOf(1))
  const s = (await kit.script.get(kit.slug))!
  const lines = s.beats[0]!.lines.map((l) => (l.id === lineIds[1] ? { ...l, text: 'Nước rút rồi!' } : l))
  await kit.script.editLines(kit.slug, beatId, lines, s.rev)
  const old = await kit.moments.read(kit.slug, { renderId: id })
  expect(old).toMatchObject({ renderId: id })
  expect(old.scenes[1]!.lines[0]).toMatchObject({ text: 'Sếp ơi, nước rút rồi ạ.', now: 'Nước rút rồi!' })
  expect(old.scenes[0]!.lines[0]!.now).toBeUndefined()
})
