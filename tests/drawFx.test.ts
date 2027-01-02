import { describe, expect, test } from 'vitest'
import { layers, newCanvas } from '../src/server/canvas.ts'
import { boundsOf, drawFrame, scenesNear, placeOf } from '../src/shared/draw.ts'
import { FX, isAct, isStrike, isTaking, FX_NAMES, type FxName } from '../src/shared/fx.ts'
import { yearPages } from '../src/shared/drawPast.ts'
import type { Clip, Timeline, TimelineScene } from '../src/shared/timeline.ts'

const clip = (id: string, track: Clip['track'], extra: Partial<Clip> = {}): Clip =>
  ({ id, track, start: 0, duration: 4, effects: [], auto: true, locked: [], kept: [], ref: id, ...extra })
const actor = (id: string, x = 0.5) => clip(id, 'actor', { expression: 'so', place: { x, y: 0.95, scale: 0.72, rotate: 0, flip: false } })
const scene = (id: string, ...clips: Clip[]): TimelineScene => ({ id, beatId: 'b', tail: 0, clips: [clip(`${id}-line`, 'voice'), clip(`Nền ${id}`, 'background'), ...clips], removed: [], locked: [], kept: [] })
const fx = (ref: FxName, extra: Partial<Clip> = {}) => clip(`fx-${ref}`, 'fx', { ref, duration: FX[ref].seconds || 4, ...extra })
const film = (...scenes: TimelineScene[]): Timeline => ({ rev: 1, basis: '', pause: 0, scenes })
const none = { get: () => undefined }
const layer = layers()
/** Một cây gậy đỏ: đồ vật phải có hình thật thì mới gãy đôi được. */
const stick = newCanvas(40, 200)
Object.assign(stick.getContext('2d'), { fillStyle: '#b03020' }).fillRect(0, 0, 40, 200)
const things = { get: (key: string) => (key === 'prop:cay' ? { source: stick as never, width: 40, height: 200, box: { x: 0, y: 0, w: 40, h: 200 } } : undefined) }

function render(timeline: Timeline, t: number, w = 320, h = 180): Buffer {
  const canvas = newCanvas(w, h)
  drawFrame(canvas.getContext('2d') as never, { timeline, images: things, mouths: {}, names: {}, width: w, height: h, draft: true, layer }, t)
  return Buffer.from(canvas.data())
}
/** Tỉ lệ điểm ảnh khác nhau. */
const differ = (a: Buffer, b: Buffer) => {
  let n = 0
  for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!) > 12) n++
  return n / (a.length / 4)
}

describe.each([['ngang', 320, 180], ['dọc', 180, 320]] as const)('khung %s', (_, w, h) => {
  // Gãy trên tay cần người có tay khớp đang cầm đồ: xem gesture.test.ts và fight.test.ts.
  test.each(FX_NAMES.filter((n) => n !== 'gay-tren-tay'))('%s: hiện ra, cùng giờ cho cùng hình, hết giờ thì trả lại cảnh như cũ, trừ thứ đã bay mất', (name) => {
    const pair = isStrike(name) ? [actor('b', 0.3), actor('c', 0.7)].map((c) => ({ ...c, fighting: true })) : [actor('b'), ...(isAct(name) ? [clip('cay', 'prop', { place: { x: 0.8, y: 0.95, scale: 0.5, rotate: 0, flip: false } })] : [])]
    const plain = film(scene('A', actor('a')), scene('B', ...pair))
    const start = FX[name].group === 'transition' ? 0 : 0.5
    const long = FX[name].seconds || 2
    const drawn = film(plain.scenes[0]!, scene('B', ...pair, fx(name, { start, duration: long, ...(isStrike(name) && { who: 'b', foe: 'c' }), ...(isAct(name) && (isTaking(name) ? { who: 'b', foe: 'cay' } : { who: 'cay' })) })))
    const mid = 4 + start + long * 0.45
    expect(differ(render(plain, mid, w, h), render(drawn, mid, w, h))).toBeGreaterThan(0.004)
    expect(render(drawn, mid, w, h).equals(render(drawn, mid, w, h))).toBe(true)
    expect(render(plain, 4 + start + long + 0.1, w, h).equals(render(drawn, 4 + start + long + 0.1, w, h))).toBe(!['bay-len', 'mac-vao'].includes(name))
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

describe('hồi tưởng', () => {
  /** Độ rực màu trung bình. */
  const vivid = (d: Buffer) => { let sum = 0; for (let i = 0; i < d.length; i += 4) sum += Math.max(d[i]!, d[i + 1]!, d[i + 2]!) - Math.min(d[i]!, d[i + 1]!, d[i + 2]!); return sum / (d.length / 4) }
  const red = (d: Buffer) => { let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i]! > 150 && d[i + 1]! < 95 && d[i + 2]! < 80) n++; return n }

  test('rối bóng biến người thành bóng đen, nền vẫn sáng', () => {
    const at = (d: Buffer, x: number, y: number) => d[(Math.round(y * 180) * 320 + Math.round(x * 320)) * 4]!
    const d = render(film(scene('A', actor('a'), fx('roi-bong'))), 2)
    expect(at(d, 0.5, 0.7)).toBeLessThan(60)
    expect(at(d, 0.3, 0.45)).toBeGreaterThan(100)
  })

  test('giấy ố không làm phai bảng thời gian', () => {
    const aged = render(film(scene('A', actor('a'), fx('giay-o'))), 1)
    const both = render(film(scene('A', actor('a'), fx('giay-o'), fx('bang-gio', { text: '3 năm trước' }))), 1)
    expect(red(both)).toBeGreaterThan(red(aged) + 300)
    expect(vivid(aged)).toBeGreaterThan(5)
  })

  test('từ quá khứ về hiện tại thì lỗ cháy khép lại thay vì loang ra', () => {
    const [then, now] = [scene('A', actor('a'), fx('roi-bong')), scene('B', actor('b'))]
    const turned = film(then, { ...now, clips: [...now.clips, fx('chay-giay')] })
    const [old, fresh] = [render(film(then, now), 3.99), render(film(then, now), 4.1)]
    const early = render(turned, 4.1)
    // Giữa khung còn là quá khứ khi mép khung đã về hiện tại.
    const pixel = (d: Buffer, x: number, y: number) => [...d.subarray((y * 320 + x) * 4, (y * 320 + x) * 4 + 3)]
    expect(pixel(early, 160, 60)).toEqual(pixel(old, 160, 60).map((v) => expect.closeTo(v, -1.5)))
    expect(differ(render(turned, 4 + FX['chay-giay'].seconds - 0.02), render(film(then, now), 4 + FX['chay-giay'].seconds - 0.02))).toBeLessThan(0.06)
    expect(pixel(render(turned, 4.7), 3, 175)).toEqual(pixel(render(film(then, now), 4.7), 3, 175))
    expect(fresh).toBeDefined()
  })

  test('các trang ghi năm: đi từ năm này tới năm kia, trở về thì ngược lại', () => {
    expect(yearPages('938-934')).toEqual(['938', '937', '936', '935', '934'])
    expect(yearPages('1000 → 938')).toEqual(['1000', '985', '969', '954', '938'])
    expect(yearPages('938-937')).toEqual(['938', '937'])
    expect(yearPages('934')).toEqual(['938', '937', '936', '935', '934'])
    expect(yearPages('938-934', true)).toEqual(['934', '935', '936', '937', '938'])
    expect(yearPages(undefined)).toEqual(['−1', '−2', '−3', '−4', '−5'])
    expect(yearPages('hồi nhỏ', true)).toEqual(['+1', '+2', '+3', '+4', '+5'])
  })
})

test('mồ hôi và mặt tối sầm dán đúng trán, dù người đội mũ cao hay quay mặt', () => {
  const [width, height] = [640, 360]
  const draw = (hat: number, extra: Partial<Clip> = {}) => {
    // Người cao 200 điểm ảnh, mũ cao thêm `hat`; khung mặt rộng 40 nằm ngay dưới mũ.
    const sprite = { source: stick as never, width: 112, height: 212 + hat, box: { x: 6, y: 6, w: 100, h: 200 + hat } }
    const faces = { a: { x: 30, y: hat + 20, w: 40, h: 40 } }
    const input = { images: { get: () => sprite }, faces, width, height }
    const who = { ...actor('a'), ...extra }
    const at = (ref: FxName) => { const mark = fx(ref, { who: 'a' }); const b = boundsOf(mark, scene('A', who, mark), input); return { x: b.x + b.w / 2, top: b.y, bottom: b.y + b.h } }
    const body = boundsOf(who, scene('A', who), input)
    return { brow: body.y + (body.h * (hat + 20)) / (200 + hat), middle: body.x + body.w / 2, tall: body.h, at }
  }
  for (const hat of [0, 80]) for (const ref of ['mo-hoi', 'toi-mat'] as const) {
    const { brow, middle, tall, at } = draw(hat)
    expect(Math.abs(at(ref).top - brow) / tall, `${ref} ${hat}`).toBeLessThan(0.05)
    expect(Math.abs(at(ref).x - middle)).toBeLessThan(3)
  }
  expect(draw(0, { turn: 'chech', face: 'phai' }).at('toi-mat').x).toBeGreaterThan(draw(0, { turn: 'chech', face: 'trai' }).at('toi-mat').x)
})

test.each([[640, 360], [360, 640]])('nước bắn (%i x %i): từ miệng cái bát, từ chân người và chân núi, và theo cỡ của thứ bị bắn', (width, height) => {
  const input = { images: none, width, height }
  const thing = (id: string, x: number, scale: number) => clip(id, 'prop', { place: { x, y: 0.95, scale, rotate: 0, flip: false } })
  const bowl = thing('bat', 0.3, 0.1)
  const hill = thing('nui', 0.7, 0.8)
  const at = (who: string) => {
    const mark = fx('nuoc-ban', { who })
    const s = scene('A', actor('a', 0.5), bowl, hill, mark)
    return { splash: placeOf(mark, s, input), body: boundsOf(s.clips.find((c) => c.ref === who)!, s, input) }
  }
  const [small, big, person] = [at('bat'), at('nui'), at('a')]
  expect(small.splash.x * width).toBeCloseTo(small.body.x + small.body.w / 2)
  expect(small.splash.y * height).toBeCloseTo(small.body.y + small.body.h * 0.1)
  expect(big.splash.y * height).toBeCloseTo(big.body.y + big.body.h)
  expect(person.splash.y * height).toBeCloseTo(person.body.y + person.body.h)
  expect(big.splash.scale).toBeGreaterThan(small.splash.scale * 1.5)
})

test('cúi chào thì băng gạc nghiêng theo đầu, về phía đang nhìn', () => {
  const sprite = { source: stick as never, width: 112, height: 212, box: { x: 6, y: 6, w: 100, h: 200 } }
  const legs = { hips: [400, 440], y: 850, thigh: 130, shin: 130, foot: 46, half: 40, lie: 60 }
  const puppet = { width: 100, height: 200, scale: 0.2, view: { x: 0, y: 0 }, body: { cx: 420, chin: 500, turned: true, legs }, pieces: {} }
  const input = { images: { get: () => sprite }, faces: { a: { x: 30, y: 20, w: 40, h: 40 } }, puppets: { 'puppet:a:x@chech+chan': puppet as never }, width: 640, height: 360 }
  const at = (face: 'trai' | 'phai', extra: Partial<Clip> = {}) => { const mark = fx('bang-gac', { who: 'a' }); return placeOf(mark, scene('A', { ...actor('a'), expression: 'x', turn: 'chech', face, ...extra }, mark), input) }
  const bow: Partial<Clip> = { poses: [{ start: -5, pose: 'cui' }] }
  expect(at('phai', bow).x).toBeGreaterThan(at('phai').x + 0.05)
  expect(at('trai', bow).x).toBeLessThan(at('trai').x - 0.05)
  expect(at('phai', bow).rotate).toBeCloseTo(28)
  expect(at('trai', bow).rotate).toBeCloseTo(-28)
  expect(at('phai', bow).y).toBeGreaterThan(at('phai').y)
})

test('sao choáng váng quay quanh đầu cả khi người đó đang ngã nằm', () => {
  const sprite = { source: stick as never, width: 112, height: 212, box: { x: 6, y: 6, w: 100, h: 200 } }
  const legs = { hips: [400, 440], y: 850, thigh: 130, shin: 130, foot: 46, half: 40, lie: 60 }
  const puppet = { width: 100, height: 200, scale: 0.2, view: { x: 0, y: 0 }, body: { cx: 420, chin: 500, turned: true, legs }, pieces: {} }
  const input = { images: { get: () => sprite }, faces: { a: { x: 30, y: 20, w: 40, h: 40 } }, puppets: { 'puppet:a:x@chech+chan': puppet as never }, width: 640, height: 360 }
  const at = (extra: Partial<Clip> = {}) => { const mark = fx('sao-choang', { who: 'a' }); const p = placeOf(mark, scene('A', { ...actor('a'), expression: 'x', turn: 'chech', face: 'phai', ...extra }, mark), input); return { x: p.x, y: p.y - p.scale / 2, rotate: p.rotate } }
  const down = at({ poses: [{ start: -5, pose: 'nga' }] })
  expect(Math.abs(down.x - at().x)).toBeGreaterThan(0.08)
  expect(down.y).toBeGreaterThan(at().y + 0.1)
  expect(down.rotate).toBe(0)
})
