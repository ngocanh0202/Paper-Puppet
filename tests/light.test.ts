import { expect, test } from 'vitest'
import { contextOf, layers, newCanvas } from '../src/server/canvas.ts'
import { drawFrame, type FrameInput } from '../src/shared/draw.ts'
import { moodOf, type Mood } from '../src/shared/light.ts'
import { arrange, type Clip, type TimelineScene } from '../src/shared/timeline.ts'
import type { Sprite } from '../src/shared/sprite.ts'

const [W, H] = [320, 180]
const plain = (w: number, h: number, color: string): Sprite => { const c = newCanvas(w, h); const x = c.getContext('2d'); x.fillStyle = color; x.fillRect(0, 0, w, h); return { source: c as never, width: w, height: h, box: { x: 0, y: 0, w, h } } }
const images = new Map([['bg:nen', plain(320, 180, '#c0c0c0')], ['actor:a:vui:closed', plain(30, 100, '#ffffff')], ['actor:a:vui:open', plain(30, 100, '#ffffff')], ['prop:hop', plain(60, 60, '#808080')]])
const clip = (id: string, track: Clip['track'], more: Partial<Clip> = {}): Clip => ({ id, track, ref: id, start: 0, duration: 3, effects: [], auto: true, locked: [], kept: [], ...more })
const actor = (more: Partial<Clip> = {}) => clip('a', 'actor', { expression: 'vui', place: { x: 0.5, y: 0.9, scale: 0.5, rotate: 0, flip: false }, frozen: true, ...more })
const scene = (clips: Clip[], more: Partial<TimelineScene> = {}) => arrange({ id: 's', beatId: 'b', tail: 3, framed: true, lively: true, clips: [clip('nen', 'background'), ...clips], removed: [], locked: [], kept: [], ...more }, 0)
const draw = (s: TimelineScene, mood?: Mood, t = 1) => {
  const canvas = newCanvas(W, H)
  const input: FrameInput = { timeline: { rev: 1, basis: '', pause: 0, scenes: [s] }, images, mouths: {}, names: {}, ...(mood && { moods: { 'bg:nen': mood } }), width: W, height: H, draft: false, layer: layers() }
  drawFrame(contextOf(canvas), input, t)
  const data = canvas.getContext('2d').getImageData(0, 0, W, H).data
  return { data, at: (x: number, y: number) => [...data.slice((Math.round(y) * W + Math.round(x)) * 4, (Math.round(y) * W + Math.round(x)) * 4 + 3)] as [number, number, number] }
}
const same = (a: { data: Uint8ClampedArray }, b: { data: Uint8ClampedArray }) => Buffer.compare(Buffer.from(a.data), Buffer.from(b.data)) === 0
const sum = (c: number[]) => c.reduce((a, b) => a + b, 0)

test('không khí lấy theo trời của nền; trong nhà thì theo căn phòng', () => {
  expect([{ sky: 'ban-ngay' }, { sky: 'suong' }, { sky: 'hoang-hon' }, { sky: 'dem' }, { sky: 'bao' }, { sky: 'do' }, { sky: 'dem', room: 'nha-tranh' }, { sky: 'dem', room: 'khong' }].map(moodOf)).toEqual(['ngay', 'ngay', 'chieu', 'dem', 'bao', 'lua', 'nha', 'dem'])
})

test('tập không bật thì vẽ ra y như trước, kể cả khi có không khí và cảnh đặt ánh sáng', () => {
  const old = scene([actor()], { lively: undefined })
  expect(same(draw({ ...old, light: 'dem' }, 'dem'), draw(old))).toBe(true)
})

test('đêm thì xanh và tối hơn ngày, góc tối hơn giữa; nhuộm cả người', () => {
  const s = scene([actor()])
  const [day, night] = [draw(s, 'ngay'), draw(s, 'dem')]
  expect(sum(night.at(60, 60))).toBeLessThan(sum(day.at(60, 60)))
  const [r, , b] = night.at(60, 60)
  expect(b).toBeGreaterThan(r)
  expect(sum(night.at(2, 2))).toBeLessThan(sum(night.at(110, 60)) - 40)
  expect(sum(night.at(160, 120))).toBeLessThan(sum(day.at(160, 120)))
})

test('cảnh đặt riêng thì theo cảnh; khong là tắt; đang hồi tưởng thì bỏ; nền không có công thức thì chỉ có bóng', () => {
  const s = scene([actor()])
  expect(same(draw({ ...s, light: 'dem' }, 'ngay'), draw(s, 'dem'))).toBe(true)
  expect(same(draw({ ...s, light: 'khong' }, 'dem'), draw(s))).toBe(true)
  const past = scene([actor(), clip('giay-o', 'fx')])
  expect(same(draw(past, 'dem'), draw(past))).toBe(true)
})

test('bóng dưới chân: có ở người và đồ vật đứng trên đất, nhạt đi khi nhảy lên, không có khi bay khuất', () => {
  const dark = (s: TimelineScene, x: number, t = 1) => 192 * 3 - sum(draw(s, undefined, t).at(x, 0.9 * H + 1))
  const stand = dark(scene([actor()]), 160)
  expect(stand).toBeGreaterThan(40)
  expect(dark(scene([actor()], { lively: undefined }), 160)).toBe(0)
  expect(dark(scene([clip('hop', 'prop', { place: { x: 0.5, y: 0.9, scale: 0.3, rotate: 0, flip: false } })]), 160)).toBeGreaterThan(40)
  expect(dark(scene([actor({ kept: ['effects'], effects: [{ name: 'slide-up', start: 0, duration: 2 }] })]), 160, 0.3)).toBe(0)
  const jump = scene([actor({ kept: ['effects'], effects: [{ name: 'nhay-cang', start: 0, duration: 3 }] })])
  const all = Array.from({ length: 20 }, (_, i) => dark(jump, 160, 0.5 + i * 0.05))
  expect(Math.min(...all)).toBeLessThan(Math.max(...all) - 8)
  expect(Math.min(...all)).toBeGreaterThan(0)
})
