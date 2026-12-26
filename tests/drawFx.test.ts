import { describe, expect, test } from 'vitest'
import { newCanvas } from '../src/server/canvas.ts'
import { boundsOf, drawFrame, scenesNear } from '../src/shared/draw.ts'
import { FX, FX_NAMES, type FxName } from '../src/shared/fx.ts'
import type { Clip, Timeline, TimelineScene } from '../src/shared/timeline.ts'

const clip = (id: string, track: Clip['track'], extra: Partial<Clip> = {}): Clip =>
  ({ id, track, start: 0, duration: 4, effects: [], auto: true, locked: [], kept: [], ref: id, ...extra })
const actor = (id: string, x = 0.5) => clip(id, 'actor', { expression: 'so', place: { x, y: 0.95, scale: 0.72, rotate: 0, flip: false } })
const scene = (id: string, ...clips: Clip[]): TimelineScene => ({ id, beatId: 'b', tail: 0, clips: [clip(`${id}-line`, 'voice'), clip(`Nền ${id}`, 'background'), ...clips], removed: [], locked: [], kept: [] })
const fx = (ref: FxName, extra: Partial<Clip> = {}) => clip(`fx-${ref}`, 'fx', { ref, duration: FX[ref].seconds || 4, ...extra })
const film = (...scenes: TimelineScene[]): Timeline => ({ rev: 1, basis: '', pause: 0, scenes })
const none = { get: () => undefined }

function render(timeline: Timeline, t: number, w = 320, h = 180): Buffer {
  const canvas = newCanvas(w, h)
  drawFrame(canvas.getContext('2d') as never, { timeline, images: none, mouths: {}, names: {}, width: w, height: h, draft: true }, t)
  return Buffer.from(canvas.data())
}
/** Tỉ lệ điểm ảnh khác nhau. */
const differ = (a: Buffer, b: Buffer) => {
  let n = 0
  for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!) > 12) n++
  return n / (a.length / 4)
}

describe.each([['ngang', 320, 180], ['dọc', 180, 320]] as const)('khung %s', (_, w, h) => {
  test.each(FX_NAMES)('%s: hiện ra, cùng giờ cho cùng hình, hết giờ thì trả lại cảnh như cũ', (name) => {
    const plain = film(scene('A', actor('a')), scene('B', actor('b')))
    const start = FX[name].group === 'transition' ? 0 : 0.5
    const long = FX[name].seconds || 2
    const drawn = film(plain.scenes[0]!, scene('B', actor('b'), fx(name, { start, duration: long })))
    const mid = 4 + start + long * 0.45
    expect(differ(render(plain, mid, w, h), render(drawn, mid, w, h))).toBeGreaterThan(0.004)
    expect(render(drawn, mid, w, h).equals(render(drawn, mid, w, h))).toBe(true)
    expect(render(plain, 4 + start + long + 0.1, w, h).equals(render(drawn, 4 + start + long + 0.1, w, h))).toBe(true)
  })

  test.each(FX_NAMES.filter((n) => FX[n].group === 'transition'))('%s: bắt đầu từ cảnh trước, kết thúc ở cảnh sau, không giật', (name) => {
    const plain = film(scene('A', actor('a', 0.2)), scene('B', actor('b', 0.8)))
    const drawn = film(plain.scenes[0]!, scene('B', actor('b', 0.8), fx(name)))
    expect(differ(render(plain, 3.99, w, h), render(drawn, 4, w, h))).toBeLessThan(0.06)
    expect(differ(render(plain, 4 + FX[name].seconds - 0.01, w, h), render(drawn, 4 + FX[name].seconds - 0.01, w, h))).toBeLessThan(0.06)
  })

  test.each([0.12, 0.5, 0.88])('dấu trên đầu người đứng ở %s luôn nằm trong khung', (x) => {
    for (const ref of ['cham-hoi', 'bong-den'] as const) {
      const mark = fx(ref, { who: 'a' })
      const b = boundsOf(mark, scene('A', actor('a', x), mark), { images: none, width: w, height: h })
      expect(b.x, ref).toBeGreaterThanOrEqual(0)
      expect(b.x + b.w).toBeLessThanOrEqual(w)
      expect(b.y).toBeGreaterThanOrEqual(0)
    }
  })
})

test.each([[320, 180], [180, 320]])('hai người đứng cạnh nhau (%i x %i): dấu nằm gần người được chỉ hơn người kia', (width, height) => {
  for (const ref of ['cham-hoi', 'bong-den'] as const) for (const who of ['a', 'b']) {
    const mark = fx(ref, { who })
    const s = scene('A', actor('a', 0.22), actor('b', 0.78), mark)
    const middle = (c: Clip) => { const b = boundsOf(c, s, { images: none, width, height }); return b.x + b.w / 2 }
    const far = (id: string) => Math.abs(middle(mark) - middle(s.clips.find((c) => c.ref === id)!))
    expect(far(who) * 1.8, `${ref} ${who}`).toBeLessThan(far(who === 'a' ? 'b' : 'a'))
  }
})

test('dấu đi theo đúng người được chỉ, và nằm đúng chỗ chủ kênh đã đặt', () => {
  const at = (extra: Partial<Clip>) => {
    const mark = fx('sao-choang', extra)
    const b = boundsOf(mark, scene('A', actor('a', 0.2), actor('b', 0.8), mark), { images: none, width: 320, height: 180 })
    return (b.x + b.w / 2) / 320
  }
  expect(at({ who: 'a' })).toBeCloseTo(0.2)
  expect(at({ who: 'b' })).toBeCloseTo(0.8)
  expect(at({ who: 'a', place: { x: 0.6, y: 0.5, scale: 0.3, rotate: 0, flip: false } })).toBeCloseTo(0.6)
})

test('chớp chỉ sáng lên một lần, để không gây khó chịu cho mắt', () => {
  const t = film(scene('A', fx('chop')))
  const light = Array.from({ length: 40 }, (_, i) => { const d = render(t, i / 30, 64, 36); let sum = 0; for (const v of d) sum += v; return sum / d.length })
  let peaks = 0
  for (let i = 1; i < light.length; i++) if (light[i]! - light[i - 1]! > 8) peaks++
  expect(peaks).toBeLessThanOrEqual(1)
})

test('khung đang chuyển cảnh cần cả hình của cảnh trước', () => {
  const t = film(scene('A'), scene('B', fx('lat-trang')), scene('C'))
  const near = (from: number, to: number) => scenesNear(t, from, to).map((s) => s.id)
  expect(near(4.2, 4.2)).toEqual(['A', 'B'])
  expect(near(8.5, 9)).toEqual(['C'])
  expect(near(0, 12)).toEqual(['A', 'B', 'C'])
})
