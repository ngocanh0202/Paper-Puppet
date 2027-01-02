import { expect, test } from 'vitest'
import { actAt } from '../src/shared/acts.ts'
import { imageKeys, puppetKey } from '../src/shared/draw.ts'
import { GAIT_PIECES, drawGait, gaitAt, gaitKey } from '../src/shared/gait.ts'
import { facingAt } from '../src/shared/layout.ts'
import { isBlinking } from '../src/shared/motion.ts'
import { MANNEQUIN } from '../src/shared/paper/look.ts'
import { stanceAt } from '../src/shared/paper/stance.ts'
import { arrange, type Clip, type Timeline, type TimelineScene } from '../src/shared/timeline.ts'
import { backward, brokenLinks } from '../src/shared/watch.ts'
import { contextOf, loadSprite, newCanvas } from '../src/server/canvas.ts'
import { drawGaitPieces, drawProp, drawPuppetSheet } from '../src/server/paper.ts'

const world = { images: { get: () => undefined }, width: 1600, height: 900 }
const base = { start: 0, duration: 6, effects: [], auto: true, locked: [], kept: [] }
const place = (x: number, scale = 0.5) => ({ x, y: 0.95, scale, rotate: 0, flip: false })
const actor = (ref: string, x: number, more: Partial<Clip> = {}): Clip => ({ ...base, id: ref, track: 'actor', ref, expression: 'vui', place: place(x), ...more })
const prop = (ref: string, x: number, more: Partial<Clip> = {}): Clip => ({ ...base, id: ref, track: 'prop', ref, place: place(x, 0.4), ...more })
const fx = (ref: string, more: Partial<Clip>): Clip => ({ ...base, id: ref, track: 'fx', ref, start: 1, duration: 0.8, ...more })
const stage = (id: string, back: string, ...clips: Clip[]): TimelineScene => arrange({ id, beatId: 'b', tail: 1, framed: true, clips: [{ ...base, id: 'nen', track: 'background', ref: back }, ...clips, { ...base, id: 'v', track: 'voice', ref: `l-${id}`, duration: 5, auto: false }], removed: [], locked: [], kept: [] }, 0)
const film = (...scenes: TimelineScene[]) => ({ rev: 1, basis: '', pause: 0, scenes }) as Timeline

test('mặc vào: món đồ bay tới thân người rồi biến mất, không hiện lại dưới đất', () => {
  const s = stage('s', 'nhà', prop('áo', 0.7), actor('giong', 0.3), fx('mac-vao', { who: 'giong', foe: 'áo' }))
  const at = (t: number) => actAt(s.clips.find((c) => c.ref === 'áo')!, s, world, t)
  expect(at(0.5)).toBeUndefined()
  expect(0.7 + at(1.79)!.dx).toBeCloseTo(0.3, 1)
  expect(at(1.79)!.dy).toBeLessThan(0.05)
  expect(at(2.5)).toMatchObject({ hidden: true })
})

test('chớp mắt: nhắm rồi mở, chỉ trong lúc có hiệu ứng, và cần tờ mảnh có mắt nhắm', async () => {
  const effects = [{ name: 'chop-mat' as const, start: 1, duration: 0.3 }]
  expect([0.9, 1.05, 1.25, 1.5].map((t) => isBlinking(effects, t, 6))).toEqual([false, true, false, false])
  expect(isBlinking([{ name: 'chop-mat', start: 0, duration: 0 }], 0.45, 6)).toBe(true)
  expect(puppetKey(actor('a', 0.5))).toBeNull()
  expect(puppetKey(actor('a', 0.5, { effects }))).toContain('+mat')
  expect((await drawPuppetSheet(MANNEQUIN, 'vui', undefined, false, true)).puppet.pieces.shut).toBeDefined()
  expect((await drawPuppetSheet(MANNEQUIN, 'vui')).puppet.pieces.shut).toBeUndefined()
}, 20000)

test('bò: thân chúi về trước, gối chống đất, đi thì hai gối thay nhau, luôn nhìn sang bên', async () => {
  const { puppet } = await drawPuppetSheet(MANNEQUIN, 'vui', undefined, true)
  const rig = puppet.body.legs!
  const at = (steps?: number) => stanceAt(rig, [{ start: 0, pose: 'bo' }], 1, true, false, steps === undefined ? undefined : { steps, run: false, level: 1 })
  expect(at().tilt).toBeGreaterThan(45)
  expect(at().lift).toBeGreaterThan(rig.thigh)
  expect(at(0.4).legs[0].hip).toBeGreaterThan(at(0.4).legs[1].hip)
  expect(at(1.4).legs[0].hip).toBeLessThan(at(1.4).legs[1].hip)
  expect(facingAt(actor('a', 0.5, { poses: [{ start: 0, pose: 'bo' }] }), 0).turn).not.toBe('thang')
}, 20000)

test('ngựa: chỉ lúc chở người chạy mới cần chân rời; bốn chân lệch nhịp và khác hình đứng yên', async () => {
  const ride = (more: Partial<Clip>) => imageKeys(film(stage('s', 'nhà', prop('ngựa', 0.5), actor('giong', 0.5, { on: { prop: 'ngựa' }, ...more }))))
  expect(ride({}).some((k) => k.includes('~than'))).toBe(false)
  expect(ride({ path: { x: 1.3, start: 0, duration: 2 } }).filter((k) => /~(than|dui|cang)/.test(k))).toHaveLength(GAIT_PIECES.length)
  expect(new Set(gaitAt({ steps: 0.6, run: true, level: 1 }).map((l) => Math.round(l.hip))).size).toBeGreaterThan(2)
  const whole = await loadSprite((await drawProp({ thing: 'ngua' })).picture.cutout, true)
  const pieces = new Map(await Promise.all(Object.entries(await drawGaitPieces({ thing: 'ngua' })).map(async ([name, image]) => [name, await loadSprite(image, true)] as const)))
  const paint = (steps: number, level: number) => {
    const canvas = newCanvas(900, 900)
    const ctx = contextOf(canvas)
    ctx.translate(450, 850)
    expect(drawGait(ctx, (name) => pieces.get(name), whole, { steps, run: true, level })).toBe(true)
    return canvas.toBuffer('image/png')
  }
  expect(paint(0.4, 1).equals(paint(1, 1))).toBe(false)
  expect(paint(0.4, 0).equals(paint(1, 0))).toBe(true)
  expect(drawGait(contextOf(newCanvas(10, 10)), () => undefined, whole, { steps: 0, run: true, level: 1 })).toBe(false)
  expect(gaitKey('prop:x', 'than')).toBe('prop:x~than')
}, 30000)

test('liền mạch: đang ở chỗ này bỗng sang chỗ khác, đang nằm bỗng đứng dậy', () => {
  const field = stage('a', 'chiến trường', actor('tuong', 0.7), actor('linh', 0.3))
  expect(brokenLinks(film(field, stage('b', 'sân làng', actor('tuong', 0.5))))).toMatchObject([{ kind: 'place', who: ['tuong'], from: 'chiến trường', to: 'sân làng' }])
  expect(brokenLinks(film(field, stage('b', 'sân làng', actor('tuong', 0.5), fx('lat-trang', { start: 0 }))))).toEqual([])
  expect(brokenLinks(film(field, stage('b', 'sân làng', actor('vua', 0.5))))).toEqual([])
  const hit = stage('a', 'x', actor('giong', 0.3), actor('linh', 0.6), fx('don-quet', { who: 'giong', duration: 5 }))
  expect(brokenLinks(film(hit, stage('b', 'x', actor('linh', 0.6))))).toMatchObject([{ kind: 'stood', who: ['linh'] }])
  expect(brokenLinks(film(hit, stage('b', 'x', actor('linh', 0.6, { poses: [{ start: 0, pose: 'bo' }] }))))).toEqual([])
})

test('bò vào cảnh thì bò ngay từ ngoài, không đứng đi rồi mới bò', () => {
  const s = stage('s', 'x', actor('a', 0.5, { posing: 'bo', entering: { x: -0.25 } }))
  expect(s.clips.find((c) => c.ref === 'a')).toMatchObject({ poses: [{ start: 0, pose: 'bo' }], from: { x: -0.25 } })
})

test('người đi về một phía mà mặt và thân quay phía kia là đi lùi; đi ngang, quay lưng, bị đánh văng thì không tính', () => {
  const walk = (extra: object) => {
    const s = stage('a', 'sân', actor('vua', 0.46, { turn: 'chech', face: 'phai', path: { x: -0.25, start: 1, duration: 2 } }))
    return backward(film({ ...s, clips: s.clips.map((c) => (c.track === 'actor' ? { ...c, ...extra } : c)) }))
  }
  expect(walk({})).toEqual([{ sceneId: 'a', start: 1, who: 'vua' }])
  expect(walk({ faces: [{ start: 1, turn: 'chech', face: 'trai' }] })).toEqual([])
  expect(walk({ faces: [{ start: 1, turn: 'chech', face: 'trai', head: true }] })).toHaveLength(1)
  for (const extra of [{ turn: 'thang', face: undefined }, { turn: 'quay-lung', face: undefined }, { fighting: true }]) expect(walk(extra)).toEqual([])
})
