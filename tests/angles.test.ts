import { afterEach, beforeEach, expect, test } from 'vitest'
import { cameraAt, shoulderOf } from '../src/shared/camera.ts'
import { imageKeys, posesOf } from '../src/shared/layout.ts'
import type { Shot } from '../src/shared/shot.ts'
import { arrange, type Clip, type TimelineScene } from '../src/shared/timeline.ts'
import { sameLooking } from '../src/shared/watch.ts'
import { scene, startApprovedKit, type EpisodeKit } from './episodeKit.ts'

const world = { images: { get: () => undefined }, width: 1600, height: 900 }
const base = { start: 0, duration: 4, effects: [], auto: true, locked: [], kept: [] }
const actor = (ref: string, x: number): Clip => ({ ...base, id: ref, track: 'actor', ref, expression: 'vui', place: { x, y: 0.95, scale: 0.5, rotate: 0, flip: false } })
const pot: Clip = { ...base, id: 'noi', track: 'prop', ref: 'nồi cơm', place: { x: 0.8, y: 0.95, scale: 0.2, rotate: 0, flip: false } }
const stage = (shot: Shot, who?: string, id = 's'): TimelineScene => arrange({ id, beatId: 'b', tail: 1, framed: true, clips: [{ ...base, id: 'cam', track: 'camera', ref: 'may-quay', shot, ...(who && { who }) }, actor('a', 0.3), actor('b', 0.7), pot, { ...base, id: 'v', track: 'voice', ref: 'l', duration: 3, auto: false }], removed: [], locked: [], kept: [] }, 0)
const seen = (s: TimelineScene, t = 0) => cameraAt(s, world, t)

test('qua vai: nhìn người kia, người gần nhất quay lưng ở mép khung', () => {
  const s = stage({ size: 'qua-vai', move: 'yen' }, 'b')
  expect(shoulderOf(s, 0)).toMatchObject({ clip: { ref: 'a' }, side: -1 })
  // Người được nhìn lệch về phía đối diện cái vai.
  const view = seen(s)
  expect((0.7 - view.x) * view.zoom + 0.5).toBeGreaterThan(0.55)
  expect(posesOf(s.clips.find((c) => c.ref === 'a')!).map((p) => p.turn)).toContain('quay-lung')
  expect(imageKeys({ scenes: [s] })).toContain('actor:a:vui@quay-lung:closed')
  expect(imageKeys({ scenes: [stage({ size: 'trung', move: 'yen' }, 'b')] }).join()).not.toContain('quay-lung')
})

test('đặc tả: gần hơn cận cảnh, nhìn được cả đồ vật', () => {
  expect(seen(stage({ size: 'dac-ta', move: 'yen' }, 'a')).zoom).toBeGreaterThan(seen(stage({ size: 'can', move: 'yen' }, 'a')).zoom)
  const thing = seen(stage({ size: 'dac-ta', move: 'yen' }, 'nồi cơm'))
  expect(thing.x).toBeCloseTo(0.8, 1)
  expect(thing.y).toBeCloseTo(0.85, 1)
})

test('phóng nhanh: đứng yên một nhịp rồi lao vào mặt; nghiêng: máy lệch mà không lộ mép', () => {
  const s = stage({ size: 'toan', move: 'phong-nhanh' }, 'a')
  expect(seen(s, 0.2).zoom).toBeCloseTo(1)
  expect(seen(s, 1.2).zoom).toBeCloseTo(seen(stage({ size: 'can', move: 'yen' }, 'a')).zoom, 1)
  const tilted = seen(stage({ size: 'toan', move: 'nghieng' }), 2)
  expect(Math.abs(tilted.tilt!)).toBeGreaterThan(2)
  const tall = (0.5 / tilted.zoom) * (Math.cos((tilted.tilt! * Math.PI) / 180) + (16 / 9) * Math.sin((Math.abs(tilted.tilt!) * Math.PI) / 180))
  expect(tilted.y - tall).toBeGreaterThanOrEqual(-0.002)
  expect(tilted.y + tall).toBeLessThanOrEqual(1.002)
})

test('nhắc khi nhiều cảnh liền nhau nhìn y như nhau', () => {
  const run = (sizes: Shot['size'][]) => sameLooking({ rev: 1, basis: '', pause: 0, scenes: sizes.map((size, i) => stage({ size, move: 'yen' }, undefined, `s${i}`)) })
  expect(run(['toan', 'toan', 'toan'])).toEqual([])
  expect(run(['trung', 'toan', 'toan', 'toan', 'toan'])).toMatchObject([{ sceneId: 's1', count: 4 }])
})

let kit: EpisodeKit
beforeEach(async () => { kit = await startApprovedKit() })
afterEach(() => kit.close())

test('cảnh: qua vai cần hai người, nhìn đồ vật phải có trong cảnh, đứng gần đứng xa đổi cỡ và lớp', async () => {
  const beat = (await kit.script.get(kit.slug))!.beats[0]!
  const ids = beat.lines.map((l) => l.id)
  const [first] = scene(ids).actors
  const send = (more: object) => kit.board.propose(kit.slug, beat.id, [{ ...scene(ids), actors: [first!], ...more }])
  await expect(send({ shot: { size: 'qua-vai', who: first!.character } })).rejects.toThrow('hai người')
  await expect(send({ shot: { size: 'dac-ta', who: 'cái không có' } })).rejects.toThrow('không có trong cảnh')
  await send({ props: ['nồi cơm'], shot: { size: 'dac-ta', who: 'nồi cơm' } })
  const place = async (depth?: 'gan' | 'xa') => {
    const other = await startApprovedKit()
    try {
      const [one] = (await other.script.get(other.slug))!.beats
      const lines = one!.lines.map((l) => l.id)
      await other.board.propose(other.slug, one!.id, [{ ...scene(lines), actors: [{ ...scene(lines).actors[0]!, ...(depth && { depth }) }] }])
      return (await other.timeline.build(other.slug)).timeline.scenes[0]!.clips.find((c) => c.track === 'actor')!
    } finally { await other.close() }
  }
  const [near, normal, far] = [await place('gan'), await place(), await place('xa')]
  expect(near.place!.scale).toBeGreaterThan(normal.place!.scale)
  expect(far.place!.scale).toBeLessThan(normal.place!.scale)
  expect(far.place!.y).toBeLessThan(normal.place!.y)
  expect([far.layer! < 10, near.layer! > normal.layer!]).toEqual([true, true])
})
