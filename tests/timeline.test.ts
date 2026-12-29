import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { createApp } from '../src/server/app.ts'
import { InvalidError } from '../src/server/errors.ts'
import { ConflictError } from '../src/server/store.ts'
import { clipEnd, findOverlaps, forShort, layoutTimes, sceneSeconds, totalSeconds, type Clip, type ClipPatch, type Timeline, type TimelineScene, type Track } from '../src/shared/timeline.ts'
import { splitClip } from '../src/web/video/edits.ts'
import { scene, startApprovedKit, type EpisodeKit } from './episodeKit.ts'
import { sound } from './sounds.ts'

export const clip = (id: string, track: Track, start: number, duration: number, extra: Partial<Clip> = {}): Clip =>
  ({ id, track, start, duration, effects: [], auto: true, locked: [], kept: [], ...extra })
const voice = (ref: string, start: number, duration: number) => clip(`v-${ref}`, 'voice', start, duration, { ref })
const sceneOf = (clips: Clip[], tail = 0.3): TimelineScene => ({ id: 's', beatId: 'b', tail, clips, removed: [], locked: [], kept: [] })
const timeline = (...scenes: TimelineScene[]): Timeline => ({ rev: 1, basis: '', pause: 0.4, scenes })

describe('forShort', () => {
  const full = timeline(sceneOf([
    voice('a', 0, 2), voice('b', 2.4, 3), voice('c', 5.8, 4),
    clip('cb', 'caption', 2.4, 3, { ref: 'b' }), clip('cc', 'caption', 5.8, 4, { ref: 'c' }),
    clip('bg', 'background', 0, 10.1), clip('p', 'prop', 2.5, 1), clip('m', 'sound', 0, 30),
    clip('who', 'actor', 0, 10.1, { effects: [{ name: 'bob', start: 5.8, duration: 4 }, { name: 'shake', start: 3, duration: 1 }, { name: 'zoom-in', start: 0, duration: 0 }] }),
  ]))
  const cut = (...ids: string[]) => forShort(full, ids)
  const at = (t: Timeline, id: string) => t.scenes[0]!.clips.find((c) => c.id === id)

  test('chỉ còn câu được chọn, thời gian của câu bị bỏ cũng bị cắt', () => {
    const t = cut('a', 'c')
    expect(at(t, 'v-c')!.start).toBeCloseTo(2.4)
    expect(at(t, 'cc')!.start).toBeCloseTo(2.4)
    expect([at(t, 'v-b'), at(t, 'cb'), at(t, 'p')]).toEqual([undefined, undefined, undefined])
    expect(totalSeconds(t)).toBeCloseTo(2 + 0.4 + 4 + 0.3)
    expect(at(t, 'bg')!.duration).toBeCloseTo(6.7)
    expect(at(t, 'who')!.effects).toEqual([{ name: 'bob', start: expect.closeTo(2.4), duration: expect.closeTo(4) }, { name: 'zoom-in', start: 0, duration: 0 }])
  })
  test('bỏ câu đầu hoặc câu cuối; bỏ hết câu của cảnh thì bỏ cảnh; không sửa bản gốc', () => {
    const before = structuredClone(full)
    expect(at(cut('b'), 'v-b')!.start).toBeCloseTo(0)
    expect(totalSeconds(cut('b'))).toBeCloseTo(3.3)
    expect(totalSeconds(cut('a'))).toBeCloseTo(2.3)
    expect(cut('khác').scenes).toEqual([])
    expect(full).toEqual(before)
  })
})

test('hai câu chồng nhau, khối dài hơn cảnh → có trong overlaps; nhạc dài hơn cảnh thì không', () => {
  const t = timeline(sceneOf([voice('a', 0, 2), voice('b', 1.5, 2), clip('p', 'prop', 0, 9, { ref: 'Cọc' }), clip('m', 'sound', 0, 60)]))
  expect(findOverlaps(t).map((o) => o.clipIds)).toEqual([['v-a', 'v-b'], ['p']])
})

describe('TimelineService', () => {
  let kit: EpisodeKit
  let lineIds: string[][]
  beforeEach(async () => {
    kit = await startApprovedKit()
    const s = (await kit.script.get(kit.slug))!
    lineIds = s.beats.map((b) => b.lines.map((l) => l.id))
    // Ý 1 có hai cảnh, ý 2 có một cảnh, ý 3 chưa chia cảnh.
    await kit.board.propose(kit.slug, s.beats[0]!.id, [scene([lineIds[0]![0]!]), scene([lineIds[0]![1]!], { background: 'Trại' })])
    await kit.board.propose(kit.slug, s.beats[1]!.id, [scene(lineIds[1]!)])
  })
  afterEach(() => kit.close())
  const record = (lineId: string, seconds: number) => kit.voice.add(kit.slug, lineId, sound([seconds, 0.5]), { source: 'record', by: 'owner' })
  const build = () => kit.timeline.build(kit.slug)
  const get = async () => (await kit.timeline.get(kit.slug))!
  const edit = async (by: 'owner' | 'agent', ...patches: ClipPatch[]) => kit.timeline.edit(kit.slug, patches, (await get()).timeline.rev, by)
  const find = (t: Timeline, scene: number, track: Track, nth = 0) => t.scenes[scene]!.clips.filter((c) => c.track === track)[nth]!
  const patch = (t: Timeline, scene: number, track: Track, set: ClipPatch['set'], nth = 0): ClipPatch => ({ sceneId: t.scenes[scene]!.id, id: find(t, scene, track, nth).id, set })

  test('dựng nháp khi chưa có giọng: dùng độ dài ước tính, đủ các hàng, người mới trượt vào, người nói thì nhún', async () => {
    expect(await kit.timeline.get(kit.slug)).toBeNull()
    const { timeline: t, stale, unplaced } = await build()
    expect([t.scenes.length, stale, unplaced]).toEqual([3, false, 2])
    expect(find(t, 0, 'background')).toMatchObject({ ref: 'Cửa sông Bạch Đằng', start: 0, effects: [] })
    expect(find(t, 0, 'camera')).toMatchObject({ shot: { size: 'trung', move: 'yen' }, duration: find(t, 0, 'background').duration })
    expect(find(t, 0, 'actor')).toMatchObject({ ref: 'linh-nam-han', expression: 'so', place: { x: expect.closeTo(0.306, 3), y: 0.95, scale: 0.5, flip: false }, effects: [{ name: 'slide-left', start: 0, duration: 0.4 }] })
    // Cảnh sau vẫn người đó: không trượt vào nữa, và đang nói nên nhún.
    expect(find(t, 1, 'actor').effects).toEqual([{ name: 'bob', start: 0, duration: find(t, 1, 'voice').duration }])
    expect(find(t, 1, 'caption')).toMatchObject({ text: 'Sếp ơi, nước rút rồi ạ.', speaker: 'linh-nam-han' })
    expect(t.scenes.map((s) => s.tail)).toEqual([0.3, 0.8, 0.8])
    expect(find(t, 0, 'actor').duration).toBeCloseTo(sceneSeconds(t.scenes[0]!))
  })

  test('đạo cụ đứng ở chỗ trống, không nấp sau người', async () => {
    const { timeline: t } = await build()
    for (const s of t.scenes) {
      const [who, prop] = ['actor', 'prop'].map((track) => s.clips.find((c) => c.track === track)!.place!.x)
      expect(Math.abs(who! - prop!)).toBeGreaterThan(0.25 / 1.44)
    }
  })

  test('hai đạo cụ giữa hai người: không ai đè lên ai', async () => {
    const beatId = (await kit.script.get(kit.slug))!.beats[2]!.id
    const actors = (['left', 'right'] as const).map((position, i) => ({ character: ['linh-nam-han', 'nguoi-dan-chuyen'][i]!, expression: 'so', position }))
    await kit.board.propose(kit.slug, beatId, [scene(lineIds[2]!, { actors, props: ['Thuyền', 'Mái chèo'] })])
    const xs = (await build()).timeline.scenes[3]!.clips.flatMap((c) => c.place?.x ?? []).sort((a, b) => a - b)
    expect(xs).toHaveLength(4)
    xs.slice(1).forEach((x, i) => expect(x - xs[i]!).toBeGreaterThan(0.15 / 1.44))
  })

  test('thu một câu dài hơn 2 giây: cảnh sau lùi đúng 2 giây, khối tự chỉnh giữ thời điểm so với đầu cảnh', async () => {
    await record(lineIds[0]![0]!, 1)
    let { timeline: t } = await build()
    await edit('owner', patch(t, 1, 'prop', { start: 0.5 }))
    const before = layoutTimes((await get()).timeline)
    await record(lineIds[0]![0]!, 3)
    expect((await get()).stale).toBe(true)
    const view = await build()
    t = view.timeline
    expect(view.stale).toBe(false)
    layoutTimes(t).slice(1).forEach((x, i) => expect(x.start - before[i + 1]!.start).toBeCloseTo(2, 1))
    expect(find(t, 1, 'prop').start).toBe(0.5)
  })

  test('khối giọng đã cắt mà câu được đọc lại: giữ chỗ cắt nhưng báo cần xem lại; chỉnh lại khối đó thì hết báo', async () => {
    const id = lineIds[0]![0]!
    await record(id, 2)
    const { timeline: t } = await build()
    const { duration } = find(t, 0, 'voice')
    expect((await edit('owner', patch(t, 0, 'voice', { duration: duration - 0.1 }))).overlaps).toEqual([])
    await record(id, 5)
    const { overlaps, timeline } = await build()
    expect(find(timeline, 0, 'voice').duration).toBeCloseTo(duration - 0.1)
    expect(overlaps).toMatchObject([{ sceneId: t.scenes[0]!.id, clipIds: [find(t, 0, 'voice').id], message: expect.stringContaining('đọc lại') }])
    expect((await edit('owner', patch(timeline, 0, 'voice', { duration: 4.5 }))).overlaps).toEqual([])
  })

  test('cắt đôi người rồi thu lại dài hơn: người không biến mất trước cuối cảnh', async () => {
    await record(lineIds[0]![0]!, 1)
    const { timeline: t } = await build()
    await edit('owner', ...splitClip(t, find(t, 0, 'actor').id, 0.5))
    await record(lineIds[0]![0]!, 4)
    const [s] = (await build()).timeline.scenes
    expect(clipEnd(find({ ...t, scenes: [s!] }, 0, 'actor', 1))).toBeCloseTo(sceneSeconds(s!))
  })

  test('dựng lại: giữ trường đã khóa và trường agent chỉnh, cập nhật trường khác, giữ khối tự thêm, không dựng lại khối đã xóa', async () => {
    const { timeline: t } = await build()
    const sceneId = t.scenes[2]!.id
    const place = { ...find(t, 2, 'actor').place!, x: 0.4 }
    await edit('owner', patch(t, 2, 'actor', { place }), { sceneId, id: find(t, 2, 'prop').id, remove: true }, { sceneId, tail: 2 },
      { sceneId, track: 'caption', set: { start: 0, duration: 1, text: 'BÙM', effects: [] } })
    await edit('agent', patch(t, 2, 'actor', { effects: [{ name: 'shake', start: 0, duration: 1 }] }))
    await record(lineIds[1]![0]!, 5)
    const after = (await build()).timeline
    expect(find(after, 2, 'actor')).toMatchObject({ place, locked: ['place'], kept: ['effects'], effects: [{ name: 'shake' }] })
    expect(find(after, 2, 'actor').duration).toBeGreaterThan(5)
    expect(find(after, 2, 'prop')).toBeUndefined()
    expect(after.scenes[2]!.tail).toBe(2)
    expect(after.scenes[2]!.clips.find((c) => c.text === 'BÙM')).toMatchObject({ auto: false })
  })

  test('agent sửa trường đã khóa → lỗi nêu khối và trường, cả lô không được ghi; trường khác thì được', async () => {
    const { timeline: t } = await build()
    await edit('owner', patch(t, 0, 'actor', { expression: 'vui' }))
    const { rev } = (await get()).timeline
    const failed = edit('agent', patch(t, 1, 'actor', { layer: 5 }), patch(t, 0, 'actor', { expression: 'so' }))
    await expect(failed).rejects.toThrow(/linh-nam-han.*expression/)
    await expect(edit('agent', { sceneId: t.scenes[0]!.id, id: find(t, 0, 'actor').id, remove: true })).rejects.toThrow('chủ kênh')
    await expect(edit('agent', { ...patch(t, 0, 'actor', undefined), unlock: ['expression'] })).rejects.toThrow('chủ kênh')
    expect((await get()).timeline.rev).toBe(rev)
    await edit('agent', patch(t, 0, 'actor', { layer: 5 }))
    expect(find((await get()).timeline, 0, 'actor')).toMatchObject({ expression: 'vui', layer: 5 })
  })

  test('mở khóa thì trường trở về giá trị tự động', async () => {
    const { timeline: t } = await build()
    await edit('owner', patch(t, 0, 'caption', { text: 'Khác', start: 1 }))
    await edit('owner', { ...patch(t, 0, 'caption', undefined), unlock: ['text'] })
    expect(find((await get()).timeline, 0, 'caption')).toMatchObject({ text: 'Nước bắt đầu rút.', start: 1, locked: ['start'] })
  })

  test('hai người sửa cùng rev → người sau nhận ConflictError, sửa đổi của người trước còn nguyên', async () => {
    const { timeline: t } = await build()
    await kit.timeline.edit(kit.slug, [patch(t, 0, 'caption', { text: 'Của chủ kênh' })], t.rev, 'owner')
    await expect(kit.timeline.edit(kit.slug, [patch(t, 0, 'caption', { text: 'Của agent' })], t.rev, 'agent')).rejects.toThrow(ConflictError)
    expect(find((await get()).timeline, 0, 'caption').text).toBe('Của chủ kênh')
  })

  test('hoàn tác rồi làm lại trả đúng nội dung, rev luôn tăng; sửa mới thì xóa nhánh làm lại', async () => {
    const { timeline: t } = await build()
    const text = async () => find((await get()).timeline, 0, 'caption').text
    const scenes = async () => (await get()).timeline.scenes
    await edit('owner', patch(t, 0, 'caption', { text: 'Một' }))
    const one = await scenes()
    await edit('owner', patch(t, 0, 'caption', { text: 'Hai' }), patch(t, 1, 'caption', { text: 'Hai nữa' }))
    const two = await scenes()
    const { rev } = (await get()).timeline
    await kit.timeline.undo(kit.slug, rev)
    expect(await scenes()).toEqual(one)
    await kit.timeline.undo(kit.slug, rev + 1)
    expect(await scenes()).toEqual(t.scenes)
    expect(await get()).toMatchObject({ canUndo: false, canRedo: true })
    await expect(kit.timeline.undo(kit.slug, rev + 2)).rejects.toThrow(InvalidError)
    await kit.timeline.redo(kit.slug, rev + 2)
    await kit.timeline.redo(kit.slug, rev + 3)
    expect(await scenes()).toEqual(two)
    await kit.timeline.undo(kit.slug, rev + 4)
    await edit('owner', patch(t, 0, 'caption', { text: 'Ba' }))
    expect([await text(), (await get()).canRedo]).toEqual(['Ba', false])
  })

  test('hoàn tác sau khi thu lại giọng: chỉnh tay được lùi, độ dài vẫn theo giọng mới', async () => {
    const { timeline: t } = await build()
    await edit('owner', patch(t, 0, 'caption', { text: 'Một' }))
    await record(lineIds[0]![0]!, 5)
    const { rev } = (await build()).timeline
    const after = (await kit.timeline.undo(kit.slug, rev)).timeline
    expect(find(after, 0, 'caption').text).toBe('Nước bắt đầu rút.')
    expect(find(after, 0, 'voice').duration).toBeCloseTo(5, 0)
  })

  test('cảnh có chỉnh tay bị bỏ khỏi storyboard: bản cũ được cất vào versions', async () => {
    const { timeline: t } = await build()
    const versions = () => kit.store.list(`episodes/${kit.slug}/versions`)
    const { rev } = await edit('owner', patch(t, 0, 'caption', { text: 'Công sức' })).then((v) => v.timeline)
    const beatId = (await kit.script.get(kit.slug))!.beats[0]!.id
    const old = (await kit.board.get(kit.slug)).beats[0]!.current!.scenes
    await kit.board.editScenes(kit.slug, beatId, [{ ...old[1]!, lineIds: lineIds[0]! }], (await kit.board.get(kit.slug)).rev)
    expect(await versions()).toEqual([])
    expect((await build()).timeline.scenes).toHaveLength(2)
    expect(await versions()).toEqual([`timeline-${rev}.json`])
  })

  test.each<[string, (t: Timeline) => ClipPatch]>([
    ['cảnh lạ', () => ({ sceneId: 'ma', tail: 1 })],
    ['khối lạ', (t) => ({ sceneId: t.scenes[0]!.id, id: 'ma', set: { start: 1 } })],
    ['thêm khối thiếu hàng', (t) => ({ sceneId: t.scenes[0]!.id, set: { start: 0, duration: 1 } })],
    ['thêm khối thiếu độ dài', (t) => ({ sceneId: t.scenes[0]!.id, track: 'caption', set: { start: 0 } })],
  ])('%s → lỗi rõ', async (_name, make) => {
    const { timeline: t } = await build()
    await expect(edit('owner', make(t))).rejects.toThrow()
    expect((await get()).timeline.rev).toBe(t.rev)
  })

  test('qua API: agent bị chặn ở trường đã khóa, có lời chủ kênh thì được tính là chủ kênh và được ghi nhật ký', async () => {
    const app = createApp(kit)
    const { timeline: t } = await build()
    await edit('owner', patch(t, 0, 'caption', { text: 'Của chủ kênh' }))
    const send = async (headers: object) => app.inject({
      method: 'POST', url: `/api/episodes/${kit.slug}/timeline/edit`, headers: { 'x-paper-puppet-actor': 'agent', ...headers },
      payload: { patches: [patch(t, 0, 'caption', { text: 'Mới' })], rev: (await get()).timeline.rev },
    })
    expect((await send({ 'x-paper-puppet-asked': encodeURIComponent('sửa cảnh đầu đi') })).statusCode).toBe(400)
    expect((await kit.ownerActions.list()).actions).toEqual([])
    expect((await send({ 'x-paper-puppet-owner-said': encodeURIComponent('đổi chữ đi') })).statusCode).toBe(200)
    expect((await kit.ownerActions.list()).actions).toMatchObject([{ ownerSaid: 'đổi chữ đi' }])
    expect(find((await get()).timeline, 0, 'caption')).toMatchObject({ text: 'Mới', locked: ['text'] })
    await app.close()
  })

  test('chưa chia cảnh nào → InvalidError nói phải chia cảnh', async () => {
    const other = await startApprovedKit()
    await expect(other.timeline.build(other.slug)).rejects.toThrow('chia cảnh')
    await other.close()
  })
})
