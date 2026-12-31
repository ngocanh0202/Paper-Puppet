import { describe, expect, test } from 'vitest'
import { standOf } from '../src/shared/layout.ts'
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
