import { describe, expect, test } from 'vitest'
import { cameraAt, toScreen } from '../src/shared/camera.ts'
import { SAFE, TALL_CAPTION, standOf } from '../src/shared/layout.ts'
import type { Clip, Place, TimelineScene } from '../src/shared/timeline.ts'

const tall = { images: { get: () => undefined }, width: 360, height: 640 }
const at = (x: number, scale = 0.5, y = 0.95): Place => ({ x, y, scale, rotate: 0, flip: false })
const clip = (id: string, track: Clip['track'], place: Place, extra: Partial<Clip> = {}): Clip => ({ id, track, ref: id, start: 0, duration: 4, effects: [], auto: true, locked: [], kept: [], place, ...extra })
const scene = (clips: Clip[], framed = true): TimelineScene => ({ id: 's', beatId: 'b', tail: 0, ...(framed && { framed }), clips, removed: [], locked: [], kept: [] })
const people = [clip('a', 'actor', at(0.31)), clip('b', 'actor', at(0.69))]
const stand = (prop: Clip, others = people) => standOf(prop, scene([...others, prop]), tall)
/** Đạo cụ chưa có hình thì coi như vuông. */
const sides = ({ x, scale }: Place) => [x - (scale * 640) / 360 / 2, x + (scale * 640) / 360 / 2]

describe('đạo cụ ở khung dọc, trong cảnh có người', () => {
  test('món nhỏ đứng trên đất, ở giữa hai người như khung ngang', () => {
    const p = stand(clip('lồng', 'prop', at(0.5, 0.12)))
    expect(p.y).toBeGreaterThanOrEqual(0.8)
    expect(p.y).toBeLessThanOrEqual(0.92)
    expect(p.x).toBeCloseTo(0.5)
  })
  test('món cao đứng ngang chân người, ngọn không lên quá vùng bị che', () => {
    const p = stand(clip('cây thị', 'prop', at(0.1, 0.9)))
    expect(p.y).toBeCloseTo(0.8)
    expect(p.y - p.scale).toBeGreaterThanOrEqual(0.12 - 1e-6)
    expect(p.scale).toBeGreaterThan(stand(clip('rổ', 'prop', at(0.1, 0.12))).scale * 2)
  })
  test('món đặt trên cao mà không ai cầm thì hạ xuống đất', () => {
    expect(stand(clip('giày', 'prop', at(0.9, 0.08, 0.4))).y).toBeGreaterThanOrEqual(0.8)
  })
  test('món đang được cầm thì đi theo người cầm', () => {
    const p = stand(clip('gươm', 'prop', at(0.35, 0.12, 0.75)))
    expect(p.y).toBeLessThan(0.7)
    expect(Math.abs(p.x - 0.25)).toBeLessThan(0.2)
    expect(p.x).toBeGreaterThan(0.25)
  })
  test('nhiều món to vẫn nằm trọn trong khung', () => {
    const props = [0.05, 0.5, 0.95].map((x, i) => clip(`p${i}`, 'prop', at(x, 0.6)))
    for (const p of props) {
      const [left, right] = sides(standOf(p, scene([...people, ...props]), tall))
      expect(left).toBeGreaterThanOrEqual(-1e-6)
      expect(right).toBeLessThanOrEqual(1 + 1e-6)
    }
  })
  test('chỉnh tay cho khung dọc vẫn thắng; cảnh dựng từ bản cũ giữ như trước', () => {
    expect(stand(clip('p', 'prop', at(0.5, 0.12), { tall: { y: 0.5 } })).y).toBe(0.5)
    const p = clip('p', 'prop', at(0.5, 0.12))
    expect(standOf(p, scene([...people, p], false), tall).y).toBe(0.33)
  })
})

describe('khung dọc: người đầy khung, lời không đè lên ai', () => {
  const cam = (size: 'toan' | 'trung' | 'can', who?: string): Clip => ({ ...clip('cam', 'camera', at(0.5)), place: undefined, ref: undefined, shot: { size, move: 'yen' }, ...(who && { who }) })
  const seen = (s: TimelineScene, id: string) => {
    const c = s.clips.find((o) => o.id === id)!
    return toScreen(standOf(c, s, tall), cameraAt(s, tall, 1))
  }
  const crowd = [clip('a', 'actor', at(0.2)), clip('b', 'actor', at(0.4, 0.35)), clip('c', 'actor', at(0.6)), clip('d', 'actor', at(0.8))]
  const head = (p: Place) => p.y - p.scale

  test('toàn cảnh và trung cảnh: chân trên vùng bị che, đầu dưới dải lời', () => {
    for (const size of ['toan', 'trung'] as const) for (const group of [[people[0]!], people, crowd]) {
      const s = scene([...group, cam(size, 'a')])
      for (const c of group) expect(head(seen(s, c.id)), `${size} ${group.length} ${c.id}`).toBeGreaterThanOrEqual(TALL_CAPTION - 1e-6)
      expect(seen(s, 'a').y).toBeCloseTo(SAFE.tall.bottom)
    }
  })
  test('trung cảnh giữa đám đông chỉ lấy người được nhìn và người đứng cạnh, nên to hơn toàn cảnh', () => {
    const [whole, pair] = [scene([...crowd, cam('toan')]), scene([...crowd, cam('trung', 'c')])]
    expect(seen(pair, 'c').scale).toBeGreaterThan(seen(whole, 'c').scale * 1.4)
    expect(seen(pair, 'c').x).toBeGreaterThan(0.1)
    expect(seen(pair, 'c').x).toBeLessThan(0.9)
  })
  test('cận cảnh: người lùn lên hình to bằng người cao, đầu ngay dưới lời', () => {
    const s = (who: string) => scene([...crowd, cam('can', who)])
    expect(seen(s('b'), 'b').scale).toBeCloseTo(seen(s('a'), 'a').scale)
    expect(head(seen(s('b'), 'b'))).toBeCloseTo(TALL_CAPTION + 0.01)
    expect(seen(s('a'), 'a').scale).toBeGreaterThan(0.8)
  })
  test('cỡ người này so với người kia giống khung ngang', () => {
    const s = scene([...crowd, cam('toan')])
    expect(seen(s, 'b').scale / seen(s, 'a').scale).toBeCloseTo(0.7)
  })
  test('người đặt nghiêng thì khung cận vẫn nhìn đúng mặt', () => {
    const leaning = clip('e', 'actor', { ...at(0.5), rotate: -35 })
    const view = (c: Clip) => cameraAt(scene([c, cam('can', 'e')]), tall, 1)
    expect(view(leaning).x).toBeLessThan(view(clip('e', 'actor', at(0.5))).x - 0.1)
  })
})
