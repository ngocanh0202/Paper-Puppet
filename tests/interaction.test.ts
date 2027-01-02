import { afterEach, beforeEach, expect, test } from 'vitest'
import { actAt, topLayer } from '../src/shared/acts.ts'
import { pathAt } from '../src/shared/camera.ts'
import { headShift } from '../src/shared/paper/stance.ts'
import type { Scene, SceneActor } from '../src/shared/episode.ts'
import { checkStaging, type StagingKind } from '../src/shared/staging.ts'
import { arrange, type Clip, type TimelineScene } from '../src/shared/timeline.ts'
import { actParts } from '../src/web/video/edits.ts'
import { scene, startApprovedKit, type EpisodeKit } from './episodeKit.ts'

const world = { images: { get: () => undefined }, width: 1600, height: 900 }
const base = { start: 0, duration: 6, effects: [], auto: true, locked: [], kept: [] }
const place = (x: number, scale = 0.5) => ({ x, y: 0.95, scale, rotate: 0, flip: false })
const actor = (ref: string, x: number, more: Partial<Clip> = {}): Clip => ({ ...base, id: ref, track: 'actor', ref, expression: 'vui', place: place(x), ...more })
const prop = (ref: string, x: number, more: Partial<Clip> = {}): Clip => ({ ...base, id: ref, track: 'prop', ref, place: place(x, 0.2), ...more })
const act = (ref: string, more: Partial<Clip>): Clip => ({ ...base, id: `${ref}${more.who}`, track: 'fx', ref, start: 1, ...more })
const stage = (...clips: Clip[]): TimelineScene => arrange({ id: 's', beatId: 'b', tail: 1, framed: true, clips: [...clips, { ...base, id: 'v', track: 'voice', ref: 'l', speaker: 'quen', duration: 5, auto: false }], removed: [], locked: [], kept: [] }, 0)
const find = (s: TimelineScene, ref: string) => s.clips.find((c) => c.ref === ref)!
const at = (s: TimelineScene, ref: string, t: number) => actAt(find(s, ref), s, world, t)

test('cầm lấy: món đồ nằm yên, tới tay rồi đi theo người, vẽ trước thân họ', () => {
  const s = stage(prop('bánh', 0.6), actor('quen', 0.3, { path: { x: 0.8, start: 3, duration: 1 }, kept: ['path'] }), act('cam-lay', { who: 'quen', foe: 'Bánh' }))
  expect(find(s, 'cam-lay').duration).toBeCloseTo(5)
  expect(at(s, 'bánh', 0.5)).toBeUndefined()
  expect(at(s, 'bánh', 1)!.dx).toBeCloseTo(0)
  const held = at(s, 'bánh', 2.5)!
  expect(Math.abs(0.6 + held.dx - 0.3)).toBeLessThan(0.08)
  expect(held.dy).toBeLessThan(-0.05)
  expect(at(s, 'bánh', 5)!.dx - held.dx).toBeCloseTo(0.5)
  expect(topLayer(find(s, 'bánh'), s, 0.5)).toBe(10)
  expect(topLayer(find(s, 'bánh'), s, 2.5)).toBeGreaterThan(topLayer(find(s, 'quen'), s, 2.5))
})

test('ngồi, quỳ mà cầm thì món đồ hạ theo thân, không che mặt; đổi dáng thì hạ dần', () => {
  const held = (poses?: Clip['poses'], t = 3) => at(stage(prop('bánh', 0.6, { place: place(0.6, 0.08) }), actor('quen', 0.3, { ...(poses && { poses }), kept: ['poses'] }), act('cam-lay', { who: 'quen', foe: 'Bánh' })), 'bánh', t)!.dy
  const standing = held()
  for (const pose of ['ngoi', 'quy'] as const) expect(held([{ start: 0, pose }]) - standing, pose).toBeCloseTo(headShift(pose).y * 0.5)
  const sits = [{ start: 0, pose: 'dung' as const }, { start: 3, pose: 'ngoi' as const }]
  expect(held(sits, 2.99)).toBeCloseTo(standing)
  const [half, end] = [held(sits, 3.15), held(sits, 3.4)]
  expect(half).toBeGreaterThan(standing)
  expect(half).toBeLessThan(end)
})

test('cầm món dài thì nắm ở dưới và đưa ra cạnh người, không che mặt', () => {
  const s = stage(prop('chổi', 0.6, { place: place(0.6, 0.5) }), actor('quen', 0.3), act('cam-lay', { who: 'quen', foe: 'chổi' }))
  const held = at(s, 'chổi', 2.5)!
  // Mặt rộng chừng 0,15 chiều cao người mỗi bên, tính theo bề ngang khung.
  expect(0.6 + held.dx - 0.3).toBeGreaterThan((0.18 * 0.5 * world.height) / world.width)
  // Chân món đồ không thấp hơn đất.
  expect(0.95 + held.dy).toBeLessThanOrEqual(0.95 + 1e-6)
})

test('trao tay: người sau lấy từ tay người trước, không phải từ dưới đất', () => {
  const s = stage(prop('bánh', 0.5), actor('quen', 0.2), actor('cu', 0.8), act('cam-lay', { who: 'quen', foe: 'bánh' }), act('cam-lay', { who: 'cu', foe: 'bánh', start: 3 }))
  const [before, after] = [at(s, 'bánh', 2.99)!, at(s, 'bánh', 3)!]
  expect(after.dx).toBeCloseTo(before.dx, 2)
  expect(after.dy).toBeCloseTo(before.dy, 2)
  expect(Math.abs(0.5 + at(s, 'bánh', 5)!.dx - 0.8)).toBeLessThan(0.08)
})

test('cầm lấy thì tay tự đưa ra đúng lúc; đứng yên tay hoặc đã chỉnh cử chỉ thì thôi', () => {
  const reach = (more: Partial<Clip> = {}) => stage(prop('bánh', 0.6), actor('quen', 0.3, more), act('cam-lay', { who: 'quen', foe: 'bánh', start: 2 }))
  expect(find(reach(), 'quen').gestures).toContainEqual({ id: 'dua-ra', start: 2, duration: 0 })
  // Xếp lại lần nữa thì không thêm trùng.
  expect(find(arrange(reach(), 0), 'quen').gestures!.filter((g) => g.id === 'dua-ra')).toHaveLength(1)
  expect(find(reach({ acting: { id: 'khong', loop: false } }), 'quen').gestures).toBeUndefined()
  expect(find(reach({ gestures: [], kept: ['gestures'] }), 'quen').gestures).toEqual([])
})

test('cầm rồi đánh rơi: rơi từ tay xuống đất rồi nằm đó, không bay ngược về tay', () => {
  const s = stage(prop('bánh', 0.6), actor('quen', 0.3), act('cam-lay', { who: 'quen', foe: 'bánh' }), act('roi-xuong', { who: 'bánh', foe: 'quen', start: 3 }))
  const [before, after] = [at(s, 'bánh', 2.99)!, at(s, 'bánh', 3)!]
  expect(after.dx).toBeCloseTo(before.dx, 2)
  expect(after.dy).toBeCloseTo(before.dy, 2)
  expect(at(s, 'bánh', 5)).toBeUndefined()
  expect(topLayer(find(s, 'bánh'), s, 5)).toBe(10)
})

test('khung dọc: người đi thì món đồ vẫn ở trong tay', () => {
  const tall = { ...world, width: 900, height: 1600 }
  const s = stage(prop('bánh', 0.5), actor('quen', 0.3, { path: { x: 0.8, start: 3, duration: 1 }, kept: ['path'] }), act('cam-lay', { who: 'quen', foe: 'bánh' }))
  const moved = (t: number) => actAt(find(s, 'bánh'), s, tall, t)!.dx
  const quen = find(s, 'quen')
  expect(moved(5) - moved(2.5)).toBeCloseTo(pathAt(quen, 5, true).dx - pathAt(quen, 2.5, true).dx)
})

test('người quay lưng thì món ôm trước ngực nằm sau lưng họ', () => {
  const s = stage(prop('bánh', 0.6), actor('quen', 0.3, { turn: 'quay-lung' }), act('cam-lay', { who: 'quen', foe: 'bánh' }))
  expect(topLayer(find(s, 'bánh'), s, 2.5)).toBeLessThan(topLayer(find(s, 'quen'), s, 2.5))
})

test('mọc lên: chưa thấy trước đó, trồi từ dưới mép khung lên đúng chỗ rồi đứng yên', () => {
  const s = stage(prop('núi', 0.7), act('moc-len', { who: 'núi' }))
  expect(at(s, 'núi', 0.5)).toMatchObject({ hidden: true })
  expect(at(s, 'núi', 1)!.dy).toBeGreaterThan(0.2)
  expect(at(s, 'núi', 1.6)!.dy).toBeLessThan(at(s, 'núi', 1.2)!.dy)
  expect(at(s, 'núi', 5)).toBeUndefined()
})

test('nhảy ra: bật từ chân người đó lên cao rồi rơi xuống chỗ của nó; không có ai thì từ chỗ của nó', () => {
  const s = stage(prop('cá', 0.6), actor('quen', 0.3), act('nhay-ra', { who: 'cá', foe: 'quen' }))
  expect(at(s, 'cá', 0.5)).toMatchObject({ hidden: true })
  expect(0.6 + at(s, 'cá', 1)!.dx).toBeCloseTo(0.3)
  expect(at(s, 'cá', 1.35)!.dy).toBeLessThan(-0.15)
  expect(at(s, 'cá', 5)).toBeUndefined()
  const alone = stage(prop('cá', 0.6), act('nhay-ra', { who: 'cá' }))
  expect(at(alone, 'cá', 1.35)!.dx).toBeCloseTo(0)
  expect(at(alone, 'cá', 1.35)!.dy).toBeLessThan(-0.15)
})

test('trên trang: chọn hiệu ứng mới thì điền sẵn người và đồ vật', () => {
  const s = stage(prop('cá', 0.6), actor('quen', 0.3))
  expect(actParts('cam-lay', s)).toEqual({ who: 'quen', foe: 'cá' })
  expect(actParts('nhay-ra', s)).toEqual({ who: 'cá', foe: 'quen' })
  expect(actParts('moc-len', s)).toEqual({ who: 'cá', foe: undefined })
})

const who = (character: string, more: Partial<SceneActor> = {}): SceneActor => ({ character, expression: 'vui', position: 'left', ...more })
const check = (texts: string[], ...scenes: Partial<Scene>[]) => checkStaging(
  { cast: [{ slug: 'quen', name: 'Lính Quèn' }], pauseSeconds: 0.4, beats: [{ id: 'b1', lines: texts.map((text, i) => ({ id: `l${i}`, speaker: 'quen', kind: 'dialogue' as const, text, invented: true })), lineSeconds: Object.fromEntries(texts.map((_, i) => [`l${i}`, 2.4])) }] },
  [{ beatId: 'b1', scenes: scenes.map((s, i) => ({ id: `s${i + 1}`, background: 'Sân', props: [], actors: [who('quen')], lineIds: [`l${i}`], shot: { size: i % 2 ? 'can' as const : 'trung' as const }, ...s })) }],
)
const places = (kind: StagingKind, ...args: Parameters<typeof check>) => check(...args).find((i) => i.kind === kind)?.places.map((p) => p.where + (p.note ? ` (${p.note})` : ''))
const plain = ['Dạ.', 'Vâng.', 'Thôi.', 'Ừ.']

test('bốn cảnh liền chỉ đứng nói thì nhắc; có một việc xen vào, hoặc cảnh không có ai thì không', () => {
  expect(places('idle', plain, {}, {}, {}, {})).toEqual(['Ý 1 cảnh 1 đến 4'])
  expect(places('idle', plain, {}, {}, {})).toBeUndefined()
  expect(places('idle', plain, {}, {}, { actors: [who('quen', { gesture: 'xua-tay' })] }, {})).toBeUndefined()
  expect(places('idle', plain, {}, {}, { actors: [who('quen', { gesture: 'khong', pose: 'ngoi' })] }, {})).toEqual(['Ý 1 cảnh 1 đến 4'])
  expect(places('idle', plain, {}, {}, { actors: [who('quen', { pose: 'quy' })] }, {})).toBeUndefined()
  expect(places('idle', plain, {}, {}, { props: ['cá'], fx: [{ name: 'nhay-ra', who: 'cá' }] }, {})).toBeUndefined()
  expect(places('idle', plain, {}, {}, { actors: [] }, {})).toBeUndefined()
})

test('đạo cụ không ai đụng tới: nhắc một lần cho cả tập, ở cảnh đầu có nó', () => {
  expect(places('unused', plain, { props: ['Mâm cơm'] }, { props: ['mâm cơm', 'Ghế'], actors: [who('quen', { on: 'Ghế' })] })).toEqual(['Ý 1 cảnh 1 (Mâm cơm, có ở 2 cảnh)'])
  expect(places('unused', plain, { props: ['Mâm cơm'] }, { props: ['mâm cơm'], fx: [{ name: 'cam-lay', who: 'quen', foe: 'Mâm cơm' }] })).toBeUndefined()
})

test('lời có động tác mà cảnh không làm gì', () => {
  const said = (text: string, more: Partial<Scene> = {}) => places('deed', [text], more)
  expect(said('Rồi một giọt nước rơi trúng giữa bát.')).toEqual(['Ý 1 cảnh 1 ("rơi trúng")'])
  expect(said('Đưa đây tôi xem.')).toEqual(['Ý 1 cảnh 1 ("Đưa đây")'])
  expect(said('Ông ấy vẫy tay.', { actors: [who('quen', { gesture: 'vay' })] })).toBeUndefined()
  // Chữ nằm trong chữ khác, hay chữ nhiều nghĩa, thì không tính.
  expect(said('Cả bên nhà ấy đào đâu ra vàng?')).toBeUndefined()
})

test('nước rơi, sóng đập vào núi mà không bắn ra thì nhắc; có nước bắn thì thôi', () => {
  const drop = { props: ['Mâm cơm', 'Giọt nước'], fx: [{ name: 'roi-xuong', who: 'Giọt nước' }] } satisfies Partial<Scene>
  expect(places('splash', plain, drop)).toEqual(['Ý 1 cảnh 1 (Giọt nước)'])
  expect(places('splash', plain, { ...drop, fx: [...drop.fx, { name: 'nuoc-ban', who: 'Mâm cơm' }] })).toBeUndefined()
  const clash = { props: ['Sóng nước', 'Dãy núi'], fx: [{ name: 'moc-len', who: 'Sóng nước' }, { name: 'moc-len', who: 'Dãy núi' }] } satisfies Partial<Scene>
  expect(places('splash', plain, clash)).toEqual(['Ý 1 cảnh 1 (Sóng nước, Dãy núi)'])
  // Nước chỉ dâng lên, hay thứ rơi không phải nước, thì không cần bắn.
  expect(places('splash', plain, { props: ['Sóng nước'], fx: [{ name: 'moc-len', who: 'Sóng nước' }] })).toBeUndefined()
  expect(places('splash', plain, { props: ['Giáp'], fx: [{ name: 'roi-xuong', who: 'Giáp' }] })).toBeUndefined()
  // Thứ bị nước bắn vào thì không còn là đồ để trưng.
  expect(places('unused', plain, { props: ['Mâm cơm'], fx: [{ name: 'nuoc-ban', who: 'Mâm cơm' }] })).toBeUndefined()
})

test('nước bắn: nói rõ bắn ở đâu, nhận cả người lẫn đồ vật', async () => {
  const beat = (await kit.script.get(kit.slug))!.beats[0]!
  const ids = beat.lines.map((l) => l.id)
  const by = scene(ids).actors[0]!.character
  const send = (fx: object) => kit.board.propose(kit.slug, beat.id, [{ ...scene(ids), props: ['Bát'], fx: [fx] as never }])
  await expect(send({ name: 'nuoc-ban' })).rejects.toThrow('who')
  await expect(send({ name: 'nuoc-ban', who: 'lạ' })).rejects.toThrow('lạ')
  await send({ name: 'nuoc-ban', who: by })
  await send({ name: 'nuoc-ban', who: 'bát', lineId: ids[1] })
  const clips = (await kit.timeline.build(kit.slug)).timeline.scenes[0]!.clips
  expect(clips.find((c) => c.ref === 'nuoc-ban')).toMatchObject({ who: 'bát', start: clips.find((c) => c.track === 'voice' && c.ref === ids[1])!.start })
})

let kit: EpisodeKit
beforeEach(async () => { kit = await startApprovedKit() })
afterEach(() => kit.close())

test('cảnh gửi hiệu ứng mới và cử chỉ đúng câu: sai thì báo, đúng thì vào timeline đúng lúc, kể cả người không nói', async () => {
  const beat = (await kit.script.get(kit.slug))!.beats[0]!
  const ids = beat.lines.map((l) => l.id)
  const [first] = scene(ids).actors
  const by = first!.character
  const last = ids.at(-1)!
  const send = (actorMore: Partial<SceneActor>, fx: object[] = []) => kit.board.propose(kit.slug, beat.id, [{ ...scene(ids), props: ['Bánh'], actors: [{ ...first!, ...actorMore }], fx: fx as never }])
  await expect(send({}, [{ name: 'cam-lay', who: by, foe: 'lạ' }])).rejects.toThrow('đạo cụ')
  await expect(send({}, [{ name: 'moc-len', who: by }])).rejects.toThrow('đạo cụ')
  await expect(send({}, [{ name: 'nhay-ra', who: 'Bánh', foe: 'lạ' }])).rejects.toThrow('foe')
  await expect(send({ gesture: 'vay', gestureAt: 'lạ' })).rejects.toThrow('không thuộc cảnh')
  await expect(send({ gestureAt: last })).rejects.toThrow('gesture')
  await send({ gesture: 'vay', gestureAt: last }, [{ name: 'cam-lay', who: by, foe: 'Bánh', lineId: last }])
  const clips = (await kit.timeline.build(kit.slug)).timeline.scenes[0]!.clips
  const spoken = clips.find((c) => c.track === 'voice' && c.ref === last)!
  const doing = clips.find((c) => c.track === 'actor' && c.ref === by)!.gestures!
  expect(doing.find((g) => g.id === 'vay')!.start).toBeCloseTo(Math.max(spoken.start, 0.4))
  expect(clips.find((c) => c.ref === 'cam-lay')).toMatchObject({ who: by, foe: 'Bánh', start: spoken.start })
})
