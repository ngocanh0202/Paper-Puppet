import { afterEach, beforeEach, expect, test } from 'vitest'
import { actAt, fireAt } from '../src/shared/acts.ts'
import { boundsOf, movedAt } from '../src/shared/draw.ts'
import { isShown } from '../src/shared/layout.ts'
import { arrange, clipEnd, forShort, sceneSeconds, type Clip, type TimelineScene } from '../src/shared/timeline.ts'
import { scene, startApprovedKit, type EpisodeKit } from './episodeKit.ts'
import { sound } from './sounds.ts'
import { actParts } from '../src/web/video/edits.ts'

const world = { images: { get: () => undefined }, width: 1600, height: 900 }
const base = { start: 0, duration: 6, effects: [], auto: true, locked: [], kept: [] }
const place = (x: number, scale = 0.5) => ({ x, y: 0.95, scale, rotate: 0, flip: false })
const actor = (ref: string, x: number, more: Partial<Clip> = {}): Clip => ({ ...base, id: ref, track: 'actor', ref, expression: 'vui', place: place(x), ...more })
const prop = (ref: string, x: number, more: Partial<Clip> = {}): Clip => ({ ...base, id: ref, track: 'prop', ref, place: place(x, 0.4), ...more })
const act = (ref: string, more: Partial<Clip>): Clip => ({ ...base, id: 'fx', track: 'fx', ref, start: 1, ...more })
const stage = (...clips: Clip[]): TimelineScene => arrange({ id: 's', beatId: 'b', tail: 1, framed: true, clips: [...clips, { ...base, id: 'v', track: 'voice', ref: 'l', duration: 5, auto: false }], removed: [], locked: [], kept: [] }, 0)
const find = (s: TimelineScene, ref: string) => s.clips.find((c) => c.ref === ref)!

test('gãy đôi: nguyên vẹn trước đó, rồi hai nửa văng ra hai phía, rơi xuống và nằm yên tới hết cảnh', () => {
  const s = stage(prop('roi sắt', 0.5), actor('giong', 0.3), act('gay-doi', { who: 'Roi sắt' }))
  expect(find(s, 'gay-doi').duration).toBeCloseTo(5)
  const at = (t: number) => actAt(find(s, 'roi sắt'), s, world, t)
  expect(at(0.5)).toBeUndefined()
  expect(at(1.1)?.halves).toBeUndefined()
  const [a, b] = at(2)!.halves!
  expect(a.dx).toBeLessThan(-0.02)
  expect(b.dx).toBeGreaterThan(0.02)
  expect(at(5.5)!.halves).toEqual(at(4)!.halves)
  expect(actAt(find(s, 'giong'), s, world, 2)).toBeUndefined()
})

test('gậy dựng đứng gãy đôi thì cả hai nửa rơi xuống đất, nửa trên không lơ lửng', () => {
  const s = stage(prop('roi sắt', 0.5, { place: { x: 0.5, y: 0.95, scale: 0.4, rotate: 0, flip: false } }), act('gay-doi', { who: 'roi sắt' }))
  const tall = { source: undefined as never, width: 40, height: 400, box: { x: 0, y: 0, w: 40, h: 400 } }
  const [top, low] = actAt(find(s, 'roi sắt'), s, { ...world, images: { get: () => tall } }, 5)!.halves!
  // Giữa của nửa trên cao 3/4 cây, của nửa dưới 1/4 cây.
  expect(0.95 - 0.3 + top.dy).toBeGreaterThan(0.88)
  expect(0.95 - 0.1 + low.dy).toBeGreaterThan(0.88)
  expect(top.dy).toBeLessThan(0.33)
})

test('nhổ lên: đồ vật rung tại chỗ rồi về tay người nhổ, đi theo người đó', () => {
  const s = stage(prop('cây tre', 0.7), actor('giong', 0.3), act('nho-len', { who: 'giong', foe: 'cây tre' }))
  const tre = find(s, 'cây tre')
  expect(Math.abs(actAt(tre, s, world, 1.2)!.dx)).toBeLessThan(0.02)
  const held = actAt(tre, s, world, 4)!
  expect(0.7 + held.dx).toBeGreaterThan(0.3)
  expect(0.7 + held.dx).toBeLessThan(0.45)
  expect(held.dy).toBeLessThan(-0.02)
})

test('rơi xuống: trước đó chưa thấy, rơi từ người mặc xuống đúng chỗ của nó', () => {
  const s = stage(prop('áo giáp', 0.4), actor('giong', 0.5), act('roi-xuong', { who: 'áo giáp', foe: 'giong' }))
  const giap = find(s, 'áo giáp')
  expect(actAt(giap, s, world, 0.5)).toMatchObject({ hidden: true })
  const from = actAt(giap, s, world, 1)!
  expect(from.dx).toBeCloseTo(0.1)
  expect(from.dy).toBeLessThan(-0.1)
  expect(actAt(giap, s, world, 3)).toBeUndefined()
})

test('bay lên: người và ngựa cùng bay, ra khỏi phía trên khung khi hết cảnh', () => {
  const s = stage(prop('ngựa sắt', 0.5), actor('giong', 0.5, { on: { prop: 'ngựa sắt' } }), act('bay-len', { who: 'giong' }))
  for (const ref of ['ngựa sắt', 'giong']) {
    expect(actAt(find(s, ref), s, world, 1)!.dy).toBeCloseTo(0)
    expect(actAt(find(s, ref), s, world, 5.99)!.dy).toBeLessThan(-0.95)
  }
  expect(actAt(find(s, 'ngựa sắt'), s, world, 3)).toEqual(actAt(find(s, 'giong'), s, world, 3))
})

test('bay lên xong trước khi hết cảnh thì không hiện lại dưới đất', () => {
  const s = stage(prop('ngựa sắt', 0.5), actor('giong', 0.5, { on: { prop: 'ngựa sắt' } }), act('bay-len', { who: 'giong', duration: 2, kept: ['duration'] }))
  expect(find(s, 'bay-len').duration).toBe(2)
  for (const ref of ['ngựa sắt', 'giong']) expect(actAt(find(s, ref), s, world, 5)?.hidden).toBe(true)
})

test('trên trang: chọn hiệu ứng đồ vật thì điền sẵn đồ vật và người của cảnh; thiếu thì nói rõ', () => {
  const s = stage(prop('cây tre', 0.7), actor('giong', 0.3))
  expect(actParts('nho-len', s)).toEqual({ who: 'giong', foe: 'cây tre' })
  expect(actParts('gay-doi', s, { who: 'giong' })).toEqual({ who: 'cây tre', foe: undefined })
  expect(actParts('roi-xuong', s)).toEqual({ who: 'cây tre', foe: 'giong' })
  expect(actParts('bay-len', s, { who: 'cây tre' })).toEqual({ who: 'cây tre', foe: undefined })
  expect(() => actParts('gay-doi', stage(actor('giong', 0.3)))).toThrow('đạo cụ')
})

test('đạo cụ có path thì trượt theo, không nhún như người đi', () => {
  const flame = prop('ngọn lửa', 0.2, { path: { x: 0.7, start: 0, duration: 2 } })
  const s = stage(flame)
  const at = (t: number) => boundsOf(find(s, 'ngọn lửa'), s, world, t)
  expect(at(3).x - at(0).x).toBeCloseTo(800, 0)
  expect(at(1).y).toBeCloseTo(at(0).y)
  expect(movedAt(flame, 0.77)).toMatchObject({ dy: 0, rotate: 0 })
})

const steps = (more: Partial<Clip> = {}): Clip => ({ ...base, id: 'st', track: 'sound', ref: 'chay', duration: 5.7, anchor: { at: 'start', seconds: 5.7, steps: true }, ...more })
test('tiếng bước chân dừng khi người dừng, và không tràn sang cảnh sau', () => {
  const runs = stage(actor('linh', 0.3, { entering: { x: -0.25, fast: true } }), steps())
  const { from } = find(runs, 'linh')
  expect(clipEnd(find(runs, 'chay'))).toBeCloseTo(from!.start + from!.duration, 1)
  expect(find(runs, 'chay').effects.map((e) => e.name)).toEqual(['fade-out'])
  const still = stage(actor('linh', 0.3), steps({ start: 3, kept: ['start'] }))
  expect(clipEnd(find(still, 'chay'))).toBeCloseTo(sceneSeconds(still))
  // Người chỉnh tay độ dài thì giữ.
  expect(find(stage(actor('linh', 0.3), steps({ kept: ['duration'] })), 'chay').duration).toBe(5.7)
})

let kit: EpisodeKit
beforeEach(async () => { kit = await startApprovedKit() })
afterEach(() => kit.close())

test('hiệu ứng đồ vật cần đúng đạo cụ và người của cảnh', async () => {
  const beat = (await kit.script.get(kit.slug))!.beats[0]!
  const ids = beat.lines.map((l) => l.id)
  const who = scene(ids).actors[0]!.character
  const send = (fx: object) => kit.board.propose(kit.slug, beat.id, [{ ...scene(ids), props: ['roi sắt'], fx: [fx as never] }])
  await expect(send({ name: 'gay-doi' })).rejects.toThrow('đạo cụ')
  await expect(send({ name: 'gay-doi', who })).rejects.toThrow('đạo cụ')
  await expect(send({ name: 'nho-len', who, foe: 'lạ' })).rejects.toThrow('đạo cụ')
  await expect(send({ name: 'roi-xuong', who: 'roi sắt', foe: 'lạ' })).rejects.toThrow('foe')
  await expect(send({ name: 'bay-len', who: 'lạ' })).rejects.toThrow('who')
  await send({ name: 'gay-doi', who: 'roi sắt' })
  const t = (await kit.timeline.build(kit.slug)).timeline
  expect(t.scenes[0]!.clips.find((c) => c.ref === 'gay-doi')).toMatchObject({ who: 'roi sắt' })
  const add = (set: object) => kit.timeline.edit(kit.slug, [{ sceneId: t.scenes[0]!.id, track: 'fx', set: { start: 0, ...set } }], t.rev, 'agent')
  await expect(add({ ref: 'gay-doi', who: 'lạ' })).rejects.toThrow('đạo cụ')
  await send({ name: 'nho-len', who, foe: 'roi sắt' })
  await send({ name: 'bay-len', who: 'roi sắt' })
})

test('tiếng có tên bước chân thì tự biết là tiếng chân, cả trong short', async () => {
  const beat = (await kit.script.get(kit.slug))!.beats[0]!
  const ids = beat.lines.map((l) => l.id)
  const run = (await kit.sounds.add(sound([5, 0.5]), { name: 'Bước chân chạy', source: 'tự làm', license: 'CC0' })).at(-1)!.id
  await kit.board.propose(kit.slug, beat.id, [scene(ids, { sounds: [{ sound: run, lineId: ids.at(-1), at: 'end' }] })])
  const { timeline } = await kit.timeline.build(kit.slug)
  const [s] = timeline.scenes
  expect(clipEnd(find(s!, run))).toBeLessThanOrEqual(sceneSeconds(s!) + 0.001)
  const [short] = forShort(timeline, [ids.at(-1)!]).scenes
  expect(clipEnd(find(short!, run))).toBeLessThanOrEqual(sceneSeconds(short!) + 0.001)
})

test('hai khối nối liền nhau: đúng ranh giới chỉ hiện một hình', () => {
  const clip = (start: number, duration: number) => ({ start, duration }) as Clip
  // 0.1 + 0.2 lớn hơn 0.3 một chút xíu, nên khối trước dễ còn sót lại ở giây 0.3.
  const parts = [clip(0.1, 0.2), clip(0.3, 0.2)]
  expect(parts.filter((c) => isShown(c, 0.3))).toEqual([parts[1]])
})

test('chồm lên: ngựa ngửa ra sau, người cưỡi nghiêng cùng, hết khối thì đứng lại như cũ; lật ngang thì ngửa phía kia', () => {
  const s = stage(prop('ngựa sắt', 0.5), actor('giong', 0.5, { on: { prop: 'ngựa sắt' }, face: 'phai', turn: 'chech' }), act('chom-len', { who: 'ngựa sắt', duration: 2, kept: ['duration'] }))
  const [horse, rider] = [find(s, 'ngựa sắt'), find(s, 'giong')]
  expect(actAt(horse, s, world, 0.5)).toBeUndefined()
  const up = actAt(horse, s, world, 2)!
  expect(up.rotate).toBeLessThan(-18)
  expect(up.rear).toBeDefined()
  expect(actAt(rider, s, world, 2)).toEqual(up)
  expect(actAt(horse, s, world, 3.5)).toBeUndefined()
  const other = stage(prop('ngựa sắt', 0.5), actor('giong', 0.5, { on: { prop: 'ngựa sắt' }, face: 'trai', turn: 'chech' }), act('chom-len', { who: 'ngựa sắt', duration: 2, kept: ['duration'] }))
  expect(actAt(find(other, 'ngựa sắt'), other, world, 2)!.rotate).toBeGreaterThan(18)
})

test('phun lửa: lửa ra từ miệng, về phía con vật đang nhìn, và cao lên khi nó đang chồm', () => {
  const s = (...more: Clip[]) => stage(prop('ngựa sắt', 0.3), act('phun-lua', { who: 'ngựa sắt', duration: 3, kept: ['duration'] }), ...more)
  const calm = s()
  const from = fireAt(find(calm, 'phun-lua'), calm, world, 2)!
  expect(from.x).toBeGreaterThan(0.3)
  expect(from.dir).toBe(1)
  const rearing = s({ ...act('chom-len', { who: 'ngựa sắt', duration: 3, kept: ['duration'] }), id: 'fx2' })
  expect(fireAt(find(rearing, 'phun-lua'), rearing, world, 2)!.y).toBeLessThan(from.y - 0.05)
})
