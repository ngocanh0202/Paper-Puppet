import { afterEach, beforeEach, expect, test } from 'vitest'
import { blowAt, brokenAt, hitSounds } from '../src/shared/fight.ts'
import { actProblem } from '../src/shared/fx.ts'
import { actParts } from '../src/web/video/edits.ts'
import { needsLegs } from '../src/shared/layout.ts'
import { arrange, sceneSeconds, type Clip, type TimelineScene } from '../src/shared/timeline.ts'
import { scene, startApprovedKit, type EpisodeKit } from './episodeKit.ts'

const world = { images: { get: () => undefined }, width: 1600, height: 900 }
const base = { start: 0, duration: 6, effects: [], auto: true, locked: [], kept: [] }
const actor = (ref: string, x: number, more: Partial<Clip> = {}): Clip => ({ ...base, id: ref, track: 'actor', ref, expression: 'vui', place: { x, y: 0.95, scale: 0.5, rotate: 0, flip: false }, ...more })
const strike = (ref: string, more: Partial<Clip> = {}): Clip => ({ ...base, id: 'don', track: 'fx', ref, start: 1, who: 'giong', foe: 'giac', auto: false, duration: 1.9, ...more })
const stage = (...clips: Clip[]): TimelineScene => arrange({ id: 's', beatId: 'b', tail: 3, framed: true, clips: [...clips, { ...base, id: 'v', track: 'voice', ref: 'l', duration: 3, auto: false }], removed: [], locked: [], kept: [] }, 0)
const who = (s: TimelineScene, ref: string) => s.clips.find((c) => c.ref === ref)!

test('chém: người đánh lao tới rồi về chỗ, người kia chỉ bật ra sau khi trúng', () => {
  const s = stage(actor('giong', 0.3), actor('giac', 0.7), strike('don-chem'))
  const at = (ref: string, t: number) => blowAt(who(s, ref), s, world, 1 + t)
  expect(blowAt(who(s, 'giong'), s, world, 0.5)).toBeUndefined()
  expect(at('giong', 0.8)!.dx).toBeGreaterThan(0.1)
  expect(0.3 + at('giong', 0.8)!.dx).toBeLessThan(0.7)
  expect(at('giac', 0.7)!.dx).toBeCloseTo(0)
  expect(at('giac', 1.2)!.dx).toBeGreaterThan(0.02)
  expect(at('giac', 1.2)!.rotate).toBeGreaterThan(3)
  for (const ref of ['giong', 'giac']) expect(at(ref, 1.89)!.dx, ref).toBeCloseTo(0, 1)
  // Lúc trúng thì cả hai khựng lại một nhịp.
  expect(at('giong', 0.82)!.dx).toBeCloseTo(at('giong', 0.9)!.dx)
  expect(at('giong', 0.8)!.gesture?.id).toBe('chem')
})

test('đánh ngã thì nằm tới hết cảnh, đánh từ bên phải thì văng sang trái', () => {
  const s = stage(actor('giong', 0.8), actor('giac', 0.5), strike('don-dam', { fall: true, auto: true }))
  expect(who(s, 'don-dam').duration).toBeCloseTo(sceneSeconds(s) - 1)
  const down = blowAt(who(s, 'giac'), s, world, 5.9)!
  expect(down.poses!.at(-1)!.pose).toBe('nga')
  expect(down.dx).toBeLessThan(-0.05)
  expect(down.fallen).toBe(1)
})

test('quét: hạ mọi người ở phía trước, không đụng người đứng sau; đỡ thì không ai ngã', () => {
  const crowd = [actor('giong', 0.4), actor('giac', 0.6), actor('linh', 0.8), actor('ban', 0.15)]
  const s = stage(...crowd, strike('don-quet', { auto: true }))
  expect(['giac', 'linh'].map((r) => blowAt(who(s, r), s, world, 4)?.fallen)).toEqual([1, 1])
  expect(blowAt(who(s, 'ban'), s, world, 4)).toBeUndefined()
  const guard = stage(...crowd, strike('don-do'))
  expect(blowAt(who(guard, 'giac'), guard, world, 1.8)).toMatchObject({ fallen: 0, gesture: { id: 'do-don' } })
})

test('người trong đòn tự quay vào nhau và có chân gập được, bỏ đòn thì về như cũ', () => {
  const s = stage(actor('giong', 0.7), actor('giac', 0.3), strike('don-chem'))
  expect(who(s, 'giong').faces).toEqual([{ start: 1, turn: 'chech', face: 'trai' }])
  expect(who(s, 'giac').faces).toEqual([{ start: 1, turn: 'chech', face: 'phai' }])
  expect(needsLegs(who(s, 'giac'))).toBe(true)
  const calm = arrange({ ...s, clips: s.clips.filter((c) => c.track !== 'fx') }, 0)
  expect(who(calm, 'giong').faces).toBeUndefined()
  expect(needsLegs(who(calm, 'giac'))).toBe(false)
  // Hướng do người đặt thì giữ.
  const mine = [{ start: 0, turn: 'thang' }]
  expect(who(stage(actor('giong', 0.7, { faces: mine, kept: ['faces'] }), actor('giac', 0.3), strike('don-chem')), 'giong').faces).toEqual(mine)
})

test('tiếng vung và tiếng va đi theo khối, volume 0 thì im', () => {
  const s = stage(actor('giong', 0.3), actor('giac', 0.7), strike('don-chem'))
  const sounds = hitSounds(s)
  expect(sounds.length).toBeGreaterThan(0)
  expect(sounds.at(-1)).toMatchObject({ track: 'sound', ref: expect.stringMatching(/^pack-/), start: expect.closeTo(1.8, 1) })
  expect(hitSounds(stage(actor('giong', 0.3), actor('giac', 0.7), strike('don-chem', { volume: 0 })))).toEqual([])
})

let kit: EpisodeKit
beforeEach(async () => { kit = await startApprovedKit() })
afterEach(() => kit.close())

test('đòn cần hai người khác nhau trong cảnh', async () => {
  const beat = (await kit.script.get(kit.slug))!.beats[0]!
  const ids = beat.lines.map((l) => l.id)
  const [a] = scene(ids).actors
  const send = (fx: object) => kit.board.propose(kit.slug, beat.id, [{ ...scene(ids), fx: [fx as never] }])
  await expect(send({ name: 'don-chem', who: a!.character })).rejects.toThrow('foe')
  await expect(send({ name: 'don-chem', who: a!.character, foe: a!.character })).rejects.toThrow('foe')
  await expect(send({ name: 'don-quet' })).rejects.toThrow('who')
  await expect(send({ name: 'mua', foe: a!.character })).rejects.toThrow('foe')
})

test('gãy trên tay: đặt cùng đòn thì gãy đúng lúc trúng, không có đòn thì gãy sau một nhịp; người khác không bị', () => {
  const snap = (more: Partial<Clip> = {}): Clip => ({ ...base, id: 'gay', track: 'fx', ref: 'gay-tren-tay', start: 1, who: 'giong', auto: false, ...more })
  const s = stage(actor('giong', 0.3), actor('giac', 0.7), strike('don-chem'), snap())
  expect(brokenAt(who(s, 'giong'), s)).toBeCloseTo(1.8)
  expect(brokenAt(who(s, 'giac'), s)).toBeUndefined()
  expect(brokenAt(who(s, 'giong'), stage(actor('giong', 0.3), snap()))).toBeCloseTo(1.3)
  expect(actProblem('gay-tren-tay', {}, () => true, () => true)).toContain('who')
  expect(actProblem('gay-tren-tay', { who: 'giong' }, (x) => x === 'giong', () => false)).toBeUndefined()
  expect(actParts('gay-tren-tay', s)).toEqual({ who: 'giong', foe: undefined })
})
