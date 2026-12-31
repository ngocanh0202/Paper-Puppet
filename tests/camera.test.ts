import { createCanvas } from '@napi-rs/canvas'
import { beforeAll, describe, expect, test } from 'vitest'
import { layers, loadSprite, newCanvas } from '../src/server/canvas.ts'
import { cameraAt, pathAt, toScreen, toWorld } from '../src/shared/camera.ts'
import { boundsOf, drawFrame, placeOf, screenBox, type FrameInput } from '../src/shared/draw.ts'
import type { Shot } from '../src/shared/shot.ts'
import type { Sprite } from '../src/shared/sprite.ts'
import type { Clip, Place, TimelineScene } from '../src/shared/timeline.ts'

const clip = (id: string, track: Clip['track'], extra: Partial<Clip> = {}): Clip => ({ id, track, start: 0, duration: 4, effects: [], auto: true, locked: [], kept: [], ref: id, ...extra })
const at = (x: number, scale = 0.5): Place => ({ x, y: 0.95, scale, rotate: 0, flip: false })
const actor = (id: string, x: number, scale = 0.5, extra: Partial<Clip> = {}) => clip(id, 'actor', { expression: 'so', place: at(x, scale), ...extra })
const camera = (size: Shot['size'], move: Shot['move'] = 'yen', extra: Partial<Clip> = {}) => clip('cam', 'camera', { shot: { size, move }, ...extra })
const scene = (...clips: Clip[]): TimelineScene => ({ id: 's', beatId: 'b', tail: 0, framed: true, clips: [clip('line', 'voice', { speaker: 'a' }), clip('nen', 'background'), ...clips], removed: [], locked: [], kept: [] })

const sprites = new Map<string, Sprite>()
beforeAll(async () => {
  const paint = async (w: number, h: number, draw: (c: ReturnType<ReturnType<typeof createCanvas>['getContext']>) => void, cut = false) => {
    const canvas = createCanvas(w, h)
    draw(canvas.getContext('2d') as never)
    return loadSprite(await canvas.encode('png'), cut)
  }
  const body = await paint(260, 460, (c: any) => { c.fillStyle = '#ff0000'; c.fillRect(30, 30, 200, 400) }, true)
  for (const who of ['a', 'b', 'c']) for (const mouth of ['closed', 'open']) sprites.set(`actor:${who}:so:${mouth}`, body)
  // Nền xanh lá, mép trái có vạch lam.
  sprites.set('bg:nen', await paint(640, 360, (c: any) => { c.fillStyle = '#00aa00'; c.fillRect(0, 0, 640, 360); c.fillStyle = '#0000ff'; c.fillRect(0, 0, 40, 360) }))
})
const wide = { images: sprites, width: 640, height: 360 }
const tall = { images: sprites, width: 360, height: 640 }
const onScreen = (s: TimelineScene, id: string, t = 0, size = wide) => {
  const b = screenBox(boundsOf(s.clips.find((c) => c.id === id)!, s, size, t), cameraAt(s, size, t), size)
  return { x: (b.x + b.w / 2) / size.width, top: b.y / size.height, foot: (b.y + b.h) / size.height, h: b.h / size.height }
}
function render(s: TimelineScene, t: number, size = wide, extra: Partial<FrameInput> = {}) {
  const canvas = newCanvas(size.width, size.height)
  drawFrame(canvas.getContext('2d') as any, { timeline: { rev: 1, basis: '', pause: 0, scenes: [s] }, mouths: { line: '0'.repeat(40) }, names: {}, draft: false, layer: layers(), ...size, ...extra }, t)
  const data = Buffer.from(canvas.data())
  return { data, at: (x: number, y: number) => [...data.subarray((y * size.width + x) * 4, (y * size.width + x) * 4 + 3)] }
}

describe('cỡ cảnh', () => {
  test('trung cảnh: người lớn cao 72% khung, chân ở 95%, đứng đúng chỗ như trước', () => {
    const s = scene(actor('a', 0.5 - 0.28 / 1.44), actor('b', 0.5), camera('trung'))
    expect(onScreen(s, 'a')).toEqual({ x: expect.closeTo(0.22), top: expect.closeTo(0.23), foot: expect.closeTo(0.95), h: expect.closeTo(0.72) })
    expect(onScreen(s, 'b').x).toBeCloseTo(0.5)
  })
  test('toàn cảnh thấy hết nền; người cao hơn khung thì trung cảnh lùi ra cho vừa', () => {
    expect(cameraAt(scene(actor('a', 0.3), camera('toan')), wide, 1)).toEqual({ x: 0.5, y: 0.5, zoom: 1 })
    const giant = onScreen(scene(actor('a', 0.5, 0.8), camera('trung')), 'a')
    expect(giant.h).toBeCloseTo(0.9)
    expect(giant.top).toBeGreaterThan(0)
  })
  test('cận cảnh: thấy trọn đầu, chân ra ngoài khung, người ở giữa; không chỉ rõ thì nhìn người đang nói', () => {
    const s = scene(actor('b', 0.6), actor('a', 0.31), camera('can'))
    const seen = onScreen(s, 'a')
    expect([seen.x, seen.top]).toEqual([expect.closeTo(0.5), expect.closeTo(0.08)])
    expect(seen.foot).toBeGreaterThan(1.2)
    expect(onScreen(scene(actor('b', 0.6), actor('a', 0.31), camera('can', 'yen', { who: 'b' })), 'b').x).toBeCloseTo(0.5)
  })
  test('người được nhìn không còn trong cảnh: về khung thường, không lỗi', () => {
    const s = scene(actor('a', 0.31), camera('can', 'theo', { who: 'da-bo' }))
    expect(cameraAt(s, wide, 1).zoom).toBeLessThanOrEqual(1.44)
    expect(cameraAt(scene(camera('can', 'theo')), wide, 1).x).toBeCloseTo(0.5)
  })
  test('cảnh dựng từ bản cũ, và cảnh không có khối camera: thấy nguyên khung', () => {
    const s = scene(actor('a', 0.31), camera('can'))
    expect(cameraAt({ ...s, framed: undefined }, wide, 1).zoom).toBe(1)
    expect(cameraAt({ ...s, clips: s.clips.filter((c) => c.track !== 'camera') }, wide, 1).zoom).toBe(1)
  })
})

describe('camera di chuyển', () => {
  const s = (move: Shot['move'], extra: Partial<Clip> = {}) => scene(actor('a', 0.31, 0.5, extra), camera('toan', move))
  test('mọi kiểu ở mọi lúc: không lộ mép nền, cùng giây cho cùng khung', () => {
    for (const size of ['toan', 'trung', 'can'] as const) for (const move of ['yen', 'day-vao', 'lui-ra', 'lia-trai', 'lia-phai'] as const) for (const frame of [wide, tall]) for (let t = 0; t <= 4; t += 0.5) {
      const x = scene(actor('a', 0.1), camera(size, move))
      const v = cameraAt(x, frame, t)
      expect(cameraAt(x, frame, t)).toEqual(v)
      const half = frame === wide ? 0.5 : 1.6
      expect(Math.abs(v.x - 0.5) + 0.5 / v.zoom).toBeLessThanOrEqual(half + 1e-6)
      expect(Math.abs(v.y - 0.5) + 0.5 / v.zoom).toBeLessThanOrEqual(0.5 + 1e-6)
    }
  })
  test('tiến vào, lùi ra, lia đúng chiều; đứng yên thì đứng yên', () => {
    const [first, last] = [(m: Shot['move']) => cameraAt(s(m), wide, 0), (m: Shot['move']) => cameraAt(s(m), wide, 4)]
    expect(last('day-vao').zoom).toBeGreaterThan(first('day-vao').zoom)
    expect(last('lui-ra').zoom).toBeLessThan(first('lui-ra').zoom)
    expect(last('lia-phai').x).toBeGreaterThan(first('lia-phai').x + 0.1)
    expect(last('lia-trai').x).toBeLessThan(first('lia-trai').x - 0.1)
    expect(last('yen')).toEqual(first('yen'))
  })
  test('chạy theo: người chạy xa một màn hình mà vẫn ở gần giữa khung, và nền không hở', () => {
    const run = s('theo', { path: { x: 1.4, start: 0, duration: 4 } })
    for (const t of [0, 1, 2, 3, 3.9]) for (const size of [wide, tall]) expect(Math.abs(onScreen(run, 'a', t, size).x - 0.5)).toBeLessThan(0.2)
    const frame = render(run, 3.5)
    for (const x of [1, 320, 638]) expect(frame.at(x, 5)[2]! > 150 || frame.at(x, 5)[1]! > 150).toBe(true)
    // Chỗ nối lật gương: vạch lam ở mép trái chỉ thấy khi nhìn sang trái.
    const back = render(scene(actor('a', 0.6, 0.5, { path: { x: -0.4, start: 0, duration: 4 } }), camera('toan', 'theo')), 2.6)
    expect(Array.from({ length: 640 }, (_, x) => back.at(x, 5)).some(([, , b]) => b! > 150)).toBe(true)
  })
  test('đường đi: chưa tới giờ thì đứng, tới nơi thì dừng, khối bị cắt đôi vẫn đi tiếp', () => {
    const c = { place: at(0.3), duration: 4, path: { x: 0.7, start: 1, duration: 2 } }
    expect(pathAt(c, 0.5).dx).toBe(0)
    expect(pathAt(c, 2).dx).toBeCloseTo(0.2)
    expect(pathAt(c, 3.5)).toEqual({ dx: expect.closeTo(0.4), dy: 0, rotate: 0 })
    expect(pathAt({ ...c, path: { ...c.path, start: -0.5 } }, 0.5).dx).toBeCloseTo(0.2)
    expect(pathAt({ ...c, path: { x: 0.7, start: 0, duration: 0 } }, 4).dx).toBeCloseTo(0.4)
  })
  test('khung đầu và khung cuối tự đặt', () => {
    const v = scene(actor('a', 0.5), camera('toan', 'yen', { place: { ...at(0.4, 2), y: 0.6 }, to: { x: 0.7, y: 0.6, scale: 2.5 } }))
    expect(cameraAt(v, wide, 0)).toEqual({ x: 0.4, y: 0.6, zoom: 2 })
    expect(cameraAt(v, wide, 4)).toEqual({ x: 0.7, y: 0.6, zoom: 2.5 })
  })
})

describe('khung dọc', () => {
  test('trẻ con thấp hơn mẹ đúng tỉ lệ, kể cả khi có đạo cụ', () => {
    for (const more of [[], [clip('ga', 'prop', { place: at(0.6, 0.125) })]]) {
      const s = scene(actor('a', 0.31), actor('b', 0.69, 0.275), camera('trung'), ...more)
      expect(onScreen(s, 'b', 0, tall).h / onScreen(s, 'a', 0, tall).h).toBeCloseTo(0.55)
    }
  })
  test('cận cảnh phóng vào đúng người, đầu dưới vùng bị giao diện che', () => {
    const seen = onScreen(scene(actor('a', 0.31), actor('b', 0.69), camera('can', 'yen', { who: 'b' })), 'b', 0, tall)
    expect(seen.x).toBeCloseTo(0.5)
    expect(seen.top).toBeGreaterThanOrEqual(0.12)
  })
})

test('đổi qua lại giữa màn hình và cảnh', () => {
  const view = { x: 0.4, y: 0.6, zoom: 1.7 }
  expect(toScreen(toWorld(at(0.3), view), view)).toEqual({ ...at(0.3), x: expect.closeTo(0.3), y: expect.closeTo(0.95), scale: expect.closeTo(0.5) })
})
test('dấu "!?" ở cận cảnh vẫn nằm trong khung', () => {
  const s = scene(actor('a', 0.31), camera('can'), clip('f', 'fx', { ref: 'cham-hoi', who: 'a' }))
  const { x, y, scale } = toScreen(placeOf(s.clips.at(-1)!, s, wide), cameraAt(s, wide, 0))
  expect([x, y - scale]).toEqual([expect.toSatisfy((v: number) => v > 0 && v < 1), expect.toSatisfy((v: number) => v >= 0)])
  expect(y).toBeLessThan(1)
})
test('phụ đề không phóng theo camera', () => {
  const words = (size: Shot['size']) => render(scene(clip('t', 'caption', { text: 'Nước rút rồi' }), camera(size)), 1)
  const white = ({ data }: { data: Buffer }) => { let n = 0; for (let i = 0; i < data.length; i += 4) if (data[i]! > 240 && data[i + 1]! > 240 && data[i + 2]! > 240) n++; return n }
  expect(white(words('can'))).toBe(white(words('toan')))
})

describe('lúc chỉnh khung camera', () => {
  test('hiện cả cảnh, và màn chuyển cảnh không che lên hình', () => {
    const s = scene(actor('a', 0.5), camera('can'), clip('fx', 'fx', { ref: 'man-giay', duration: 1 }))
    expect(render(s, 0).at(5, 180)).not.toEqual([0, 0, 255])
    expect(render(s, 0, wide, { whole: 's' }).at(5, 180)).toEqual([0, 0, 255])
  })
})

test('khung đầu đặt bằng tay hiện ra đúng như đã đặt, dù camera đang lùi ra hay đẩy vào', () => {
  const place = { x: 0.5, y: 0.5, scale: 1.5, rotate: 0, flip: false }
  for (const move of ['yen', 'day-vao', 'lui-ra'] as const) {
    const s = scene(actor('a', 0.5), camera('trung', move, { place }))
    expect(cameraAt(s, wide, 0), move).toEqual({ x: 0.5, y: 0.5, zoom: expect.closeTo(1.5) })
    expect(Math.sign(Math.round((cameraAt(s, wide, 3.99).zoom - 1.5) * 100)), move).toBe({ yen: 0, 'day-vao': 1, 'lui-ra': -1 }[move])
    const t = scene(actor('a', 0.5), camera('trung', move, { tall: { scale: 1.5 } }))
    expect(cameraAt(t, tall, 0).zoom, move).toBeCloseTo(1.5)
  }
})

test('cận cảnh em bé nằm trong cũi: cả cái đầu to nằm trong khung', () => {
  const place = (scale: number) => ({ x: 0.5, y: 0.95, scale, rotate: 0, flip: false })
  const base = { start: 0, duration: 4, effects: [], fades: { in: 0, out: 0 }, locked: false, hidden: false, volume: 1 }
  const at = (size: string) => cameraAt({
    id: 's', beatId: 'b', shotId: 'h', duration: 4, framed: true, clips: [
      { ...base, id: 'p', track: 'prop', layer: 5, ref: 'cũi tre', place: place(0.225) },
      { ...base, id: 'g', track: 'actor', layer: 10, ref: 'giong', place: place(0.275), on: { prop: 'cũi tre' }, poses: [{ start: 0, pose: 'nam' }] },
      { ...base, id: 'c', track: 'camera', layer: 0, who: 'giong', shot: { size, move: 'yen' } },
    ],
  } as unknown as Parameters<typeof cameraAt>[0], { images: { get: () => undefined }, width: 1280, height: 720 }, 1)
  // Đo trên khung hình thật: đầu nằm từ 0,45 tới 0,53 bề ngang, từ 0,635 tới 0,76 bề cao.
  for (const size of ['can', 'dac-ta']) {
    const { x, y, zoom } = at(size)
    expect(x - 0.5 / zoom).toBeLessThan(0.44)
    expect(x + 0.5 / zoom).toBeGreaterThan(0.54)
    expect(y - 0.5 / zoom).toBeLessThan(0.635)
    expect(y + 0.5 / zoom).toBeGreaterThan(0.77)
  }
})

describe('cận cảnh người không đứng thẳng', () => {
  const looking = (pose?: string, extra: Partial<Clip> = {}) => cameraAt(scene(actor('a', 0.5, 0.5, { ...(pose && { poses: [{ start: 0, pose }] as Clip['poses'] }), ...extra }), camera('can', 'yen', { who: 'a' })), wide, 1)
  const standing = looking()
  test('ngồi bệt, quỳ, xuống tấn: camera hạ theo cái đầu', () => {
    for (const pose of ['ngoi', 'quy', 'tan']) {
      const drop = (looking(pose).y - standing.y) / 0.5
      expect(drop, pose).toBeGreaterThan(pose === 'tan' ? 0.03 : 0.1)
      expect(drop, pose).toBeLessThan(0.4)
    }
  })
  test('cúi chào, bò: đầu chúi về phía đang nhìn', () => {
    for (const pose of ['cui', 'bo']) {
      expect(looking(pose, { turn: 'cheo', face: 'phai' }).x, pose).toBeGreaterThan(standing.x + 0.03)
      expect(looking(pose, { turn: 'cheo', face: 'trai' }).x, pose).toBeLessThan(standing.x - 0.03)
      expect(looking(pose, { turn: 'cheo', face: 'phai' }).y, pose).toBeGreaterThan(standing.y)
    }
  })
  test('bò: khuôn mặt nằm giữa khung, không phải chóp đầu', () => {
    // Mặt cao 0,76 người, hông 0,33, nên cách nhau 0,43; thân chúi 58 độ, người cao nửa khung.
    const middle = 0.5 + (0.43 * Math.sin((58 * Math.PI) / 180) * 0.5 * 9) / 16
    expect(looking('bo', { turn: 'cheo', face: 'phai' }).x).toBeCloseTo(middle, 2)
  })
  test('đứng, hay ngồi trên đồ vật, thì y như trước', () => {
    expect(looking('dung')).toEqual(standing)
    const seat = clip('ghế', 'prop', { place: at(0.5, 0.3) })
    const on = (pose: string) => cameraAt(scene(seat, actor('a', 0.5, 0.5, { on: { prop: 'ghế' }, poses: [{ start: 0, pose }] as Clip['poses'] }), camera('can', 'yen', { who: 'a' })), wide, 1)
    expect(on('ngoi')).toEqual(on('dung'))
  })
})
