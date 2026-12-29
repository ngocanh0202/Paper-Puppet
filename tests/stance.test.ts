import { afterEach, beforeEach, expect, test } from 'vitest'
import { pathAt, strideAt } from '../src/shared/camera.ts'
import { layerOf, posesOf, puppetKey, standOf } from '../src/shared/layout.ts'
import { BUILDS, LOWERS } from '../src/shared/paper/body.ts'
import { legArt } from '../src/shared/paper/legs.ts'
import { STANCES, STANCE_NAMES, stanceAt, stanceOf, walkStance } from '../src/shared/paper/stance.ts'
import { seatOf } from '../src/shared/seats.ts'
import { forShort, type Clip, type TimelineScene } from '../src/shared/timeline.ts'
import { splitClip } from '../src/web/video/edits.ts'
import { scene, startApprovedKit, type EpisodeKit } from './episodeKit.ts'

const wear = { shoes: 'ung', shoesColor: '#222222', skin: '#efc398', under: '#333333' }
const rig = legArt({ ...BUILDS.thuong!, turned: true }, { ...wear, lower: 'ta-ngan' }, ['#2f7186', '#222222']).rig
const clip = (more: Partial<Clip>): Clip => ({ id: 'a', track: 'actor', ref: 'giong', expression: 'vui', start: 0, duration: 4, effects: [], auto: true, locked: [], kept: [], place: { x: 0.5, y: 0.95, scale: 0.5, rotate: 0, flip: false }, ...more })
const world = { images: { get: () => undefined }, width: 1600, height: 900 }
const stage = (clips: Clip[]): TimelineScene => ({ id: 's', beatId: 'b', tail: 0, framed: true, clips, removed: [], locked: [], kept: [] })

test('mọi kiểu phần dưới đều có đủ mảnh chân, tà thả và tà vén', () => {
  for (const lower of Object.keys(LOWERS)) for (const build of Object.values(BUILDS)) {
    const { pieces, skirt, lap } = legArt({ ...build, turned: true }, { ...wear, lower }, ['#2f7186', '#222222'])
    expect(Object.keys(pieces).sort(), lower).toEqual(['foot', 'footFar', 'shin', 'shinFar', 'thigh', 'thighFar'])
    expect([skirt, lap].every(Boolean), lower).toBe(true)
    expect(JSON.stringify([pieces, skirt, lap])).not.toMatch(/NaN|undefined/)
  }
})

test('ngồi, quỳ, xuống tấn thì hông hạ xuống; nằm và ngã thì cả người ngả', () => {
  const lift = (name: 'dung') => stanceOf(rig, name, true).lift
  const standing = lift('dung')
  expect(standing).toBeCloseTo(rig.thigh + rig.shin + rig.foot)
  for (const name of ['ngoi', 'quy', 'tan', 'nam', 'nga']) expect(lift(name as 'dung'), name).toBeLessThan(standing * 0.95)
  for (const name of STANCE_NAMES) expect(Math.abs(stanceOf(rig, name, true).tilt) > 60, name).toBe(['nam', 'nga'].includes(name))
  // Trên ghế thì cẳng chân buông thẳng xuống, không co lên như ngồi đất.
  const [near] = stanceOf(rig, 'ngoi', true, true).legs
  expect(near.hip - near.knee).toBeCloseTo(0, -1)
})

test('bước đi: hai chân ngược nhau, tà dài bước ngắn, đứng lại thì thẳng chân', () => {
  const at = (steps: number, more = {}) => walkStance({ ...rig, ...more }, { steps, run: false, level: 1 }, true)
  expect(at(0.4).legs[0].hip * at(0.4).legs[1].hip).toBeLessThan(0)
  expect(Math.abs(at(0.4, { robe: true }).legs[0].hip)).toBeLessThan(Math.abs(at(0.4).legs[0].hip))
  expect(walkStance(rig, { steps: 3.4, run: false, level: 0 }, true).legs[0].hip).toBeCloseTo(0)
  const walker = clip({ path: { x: 1.25, start: 1, duration: 2 } })
  expect(strideAt(walker, 0.5)).toBeUndefined()
  expect(strideAt(walker, 2)).toMatchObject({ run: false, level: 1 })
  expect(strideAt(clip({ path: { x: 1.25, start: 1, duration: 0.9 } }), 1.4)).toMatchObject({ run: true })
})

test('đổi dáng giữa khối thì chuyển dần, không nhảy phắt', () => {
  const poses = [{ start: 0, pose: 'dung' as const }, { start: 1, pose: 'quy' as const }]
  const lift = (t: number) => stanceAt(rig, poses, t, true, false).lift
  expect(lift(0.9)).toBeCloseTo(stanceOf(rig, 'dung', true).lift)
  expect(lift(1.1)).toBeLessThan(lift(0.9))
  expect(lift(1.1)).toBeGreaterThan(lift(2))
  expect(lift(2)).toBeCloseTo(stanceOf(rig, 'quy', true).lift)
})

test('chỉ người đổi dáng hoặc đang đi mới cần bộ rối có chân', () => {
  expect(puppetKey(clip({}))).toBeNull()
  expect(puppetKey(clip({ poses: [{ start: 0, pose: 'dung' }] }))).toBeNull()
  const plain = puppetKey(clip({ gestures: [{ id: 'vay', start: 0, duration: 0 }] }))
  expect(puppetKey(clip({ poses: [{ start: 1, pose: 'nga' }] }))).toBe(`${plain}+chan`)
  expect(puppetKey(clip({ path: { x: 1, start: 0, duration: 1 } }))).toBe(`${plain}+chan`)
  // Cưỡi thì phải nhìn sang bên, dù cảnh để nhìn thẳng.
  expect(posesOf(clip({ poses: [{ start: 0, pose: 'cuoi' }] }))[0]!.turn).toBe('chech')
})

test('người ngồi trên đồ vật đi theo đồ vật đó, và đồ vật chạy theo người cưỡi', () => {
  const horse = clip({ id: 'h', track: 'prop', ref: 'con ngựa sắt', place: { x: 0.3, y: 0.95, scale: 0.55, rotate: 0, flip: false }, layer: 10 })
  const rider = clip({ poses: [{ start: 0, pose: 'cuoi' }], on: { prop: 'Con ngựa sắt' }, path: { x: 1.25, start: 0, duration: 2 } })
  const s = stage([horse, rider])
  const at = standOf(rider, s, world)
  expect(Math.abs(at.x - 0.3)).toBeLessThan(0.1)
  expect(at.y).toBeLessThan(0.85)
  expect(at.scale).toBe(0.5)
  expect(standOf({ ...rider, on: undefined }, s, world).x).toBe(0.5)
  expect(pathAt(rider, 1).dx).not.toBe(0)
  expect(layerOf(rider)).toBe(20)
  expect(seatOf('con ngựa sắt').pose).toBe('cuoi')
  expect(seatOf('cái nôi tre')).toMatchObject({ pose: 'nam', rim: expect.any(Number) })
  // Khung dọc: ngựa và người vẫn dính nhau.
  const tall = { ...world, width: 900, height: 1600 }
  expect(Math.abs(standOf(rider, s, tall).x - standOf(horse, s, tall).x)).toBeLessThan(0.2)
})

let kit: EpisodeKit
beforeEach(async () => { kit = await startApprovedKit() })
afterEach(() => kit.close())

test('cảnh đặt dáng và chỗ ngồi, timeline tự xếp đồ vật vào đúng chỗ người đó', async () => {
  const beat = (await kit.script.get(kit.slug))!.beats[0]!
  const ids = beat.lines.map((l) => l.id)
  const actor = scene(ids).actors[0]!
  const with_ = (more: object, props = ['con ngựa', 'cây giáo dựng']) => [{ ...scene(ids), props, actors: [{ ...actor, position: 'left' as const, ...more }] }]
  await expect(kit.board.propose(kit.slug, beat.id, with_({ on: 'cái nôi' }))).rejects.toThrow('đạo cụ')
  await kit.board.propose(kit.slug, beat.id, with_({ on: 'con ngựa', enter: 'left', run: true }))
  const { timeline } = await kit.timeline.build(kit.slug)
  const s = timeline.scenes[0]!
  const [rider, horse] = [s.clips.find((c) => c.track === 'actor')!, s.clips.find((c) => c.ref === 'con ngựa')!]
  expect(rider).toMatchObject({ on: { prop: 'con ngựa' }, poses: [{ start: 0, pose: 'cuoi' }] })
  expect(horse.place!.x).toBeCloseTo(rider.place!.x)
  expect(rider.faces!.every((f) => f.turn !== 'thang')).toBe(true)
  // Chỉnh tay thì giữ khi dựng lại, cắt đôi và cắt short vẫn đúng giờ.
  const poses = [{ start: 0, pose: 'cuoi' as const }, { start: 1, pose: 'nga' as const }]
  await expect(kit.timeline.edit(kit.slug, [{ sceneId: s.id, id: rider.id, set: { on: { prop: 'cái nôi' } } }], timeline.rev, 'agent')).rejects.toThrow('đạo cụ')
  const edited = await kit.timeline.edit(kit.slug, [{ sceneId: s.id, id: rider.id, set: { poses } }], timeline.rev, 'agent')
  const now = (await kit.timeline.build(kit.slug)).timeline
  expect(now.scenes[0]!.clips.find((c) => c.id === rider.id)!.poses).toEqual(poses)
  const [, second] = splitClip(edited.timeline, rider.id, 0.6)
  expect(second!.set!.poses).toEqual([{ start: -0.6, pose: 'cuoi' }, { start: expect.closeTo(0.4), pose: 'nga' }])
  expect(forShort(now, ids).scenes[0]!.clips.find((c) => c.track === 'actor')!.poses).toHaveLength(2)
  expect(STANCES.nga.name).toBe('Ngã ngửa')
})

test('chạy vào rồi quỳ: tới nơi mới quỳ, lúc đi tiếp thì đứng dậy', async () => {
  const beat = (await kit.script.get(kit.slug))!.beats[0]!
  const ids = beat.lines.map((l) => l.id)
  await kit.board.propose(kit.slug, beat.id, [{ ...scene(ids), actors: [{ ...scene(ids).actors[0]!, enter: 'left', pose: 'quy', go: 'out-left', goAt: ids.at(-1)! }] }])
  const { timeline } = await kit.timeline.build(kit.slug)
  const who = timeline.scenes[0]!.clips.find((c) => c.track === 'actor')!
  expect(who.poses).toEqual([{ start: 0, pose: 'dung' }, { start: expect.closeTo(who.from!.duration), pose: 'quy' }, { start: expect.closeTo(who.path!.start), pose: 'dung' }])
})

test('em bé trong nôi: đầu tựa gối, thân lọt trong nôi, không nằm vắt ngang lên thành', async () => {
  const beat = (await kit.script.get(kit.slug))!.beats[0]!
  const ids = beat.lines.map((l) => l.id)
  const actor = scene(ids).actors[0]!
  for (const position of ['left', 'right'] as const) {
    await kit.board.propose(kit.slug, beat.id, [{ ...scene(ids), props: ['cái nôi'], actors: [{ ...actor, position, on: 'cái nôi' }] }])
    const baby = (await kit.timeline.build(kit.slug)).timeline.scenes[0]!.clips.find((c) => c.track === 'actor')!
    expect(baby.poses).toEqual([{ start: 0, pose: 'ngoi' }])
    expect(baby.on).toEqual({ prop: 'cái nôi', x: 0.08, y: 0.62 })
    expect(baby.place).toMatchObject({ rotate: -35, flip: false })
    expect(baby.face).toBe('phai')
    expect(baby.faces ?? []).toEqual([])
  }
})
