import { expect, test } from 'vitest'
import type { Clip, Timeline, TimelineScene } from '../src/shared/timeline.ts'
import { marksOf, moveTime, momentOf } from '../src/shared/moment.ts'
import { oversized } from '../src/shared/paper/scene.ts'
import { lostPeople, stillParts } from '../src/shared/watch.ts'

const clip = (id: string, track: Clip['track'], extra: Partial<Clip> = {}): Clip => ({ id, track, start: 0, duration: 6, effects: [], auto: true, locked: [], kept: [], ref: id, ...extra })
const actor = (ref: string, extra: Partial<Clip> = {}) => clip(`a-${ref}`, 'actor', { ref, expression: 'so', place: { x: 0.5, y: 0.95, scale: 0.5, rotate: 0, flip: false }, ...extra })
const voice = (ref: string, start: number, duration: number, speaker = 'me') => clip(`v-${ref}`, 'voice', { ref, start, duration, speaker })
const camera = (size: 'toan' | 'can' = 'toan', move: 'yen' | 'day-vao' = 'yen') => clip('cam', 'camera', { ref: undefined, shot: { size, move } })
const scene = (id: string, clips: Clip[], extra: Partial<TimelineScene> = {}): TimelineScene =>
  ({ id, beatId: 'b', tail: 0, framed: true, clips: [clip('nen', 'background', { ref: 'Sân nhà' }), ...clips], removed: [], locked: [], kept: [], ...extra })
const cut = (...scenes: TimelineScene[]): Timeline => ({ rev: 1, scenes, removed: [] }) as unknown as Timeline
const narrated = [voice('l1', 0, 6, 'nguoi-dan-chuyen')]

test('hình đứng yên: chỉ có người dẫn chuyện đọc, không ai cử động', () => {
  expect(stillParts(cut(scene('s', [actor('giong'), ...narrated, clip('chu', 'caption', { text: 'Ngày xưa' })])))).toEqual([{ sceneId: 's', start: 0, seconds: 6 }])
})

test('có gì đó động thì không tính là đứng yên', () => {
  const moving: Clip[][] = [
    [camera('toan', 'day-vao')],
    [clip('mua', 'fx', { ref: 'mua' })],
    [actor('me', { effects: [{ name: 'bob', start: 0, duration: 0 }] })],
    [actor('me', { gestures: [{ id: 'vo', start: 0, duration: 0 }] })],
    [actor('nguoi-dan-chuyen')],
    [actor('me', { path: { x: 0.9, start: 0, duration: 5 } })],
  ]
  for (const clips of moving) expect(stillParts(cut(scene('s', [...clips, ...narrated]))), JSON.stringify(clips)).toEqual([])
})

test('động một lúc rồi đứng: báo đúng khoảng đứng, tính theo giờ của video', () => {
  const t = cut(scene('s0', [camera('toan', 'day-vao'), ...narrated]), scene('s', [actor('me', { effects: [{ name: 'shake', start: 0, duration: 1 }, { name: 'lean-left', start: 1, duration: 0 }] }), ...narrated]))
  const [part] = stillParts(t)
  expect(part).toMatchObject({ sceneId: 's' })
  expect(part!.start).toBeGreaterThan(7)
  expect(part!.start + part!.seconds).toBeCloseTo(12)
  // Màu giấy ố của hồi tưởng phủ cả cảnh nhưng không tự động đậy.
  expect(stillParts(cut(scene('s', [clip('o', 'fx', { ref: 'giay-o' }), ...narrated])))).toHaveLength(1)
})

test('người biến mất giữa hai cảnh liền nhau cùng một chỗ', () => {
  const both = scene('s1', [actor('giong'), actor('me'), ...narrated])
  const alone = scene('s2', [actor('giong'), camera(), ...narrated])
  const later = scene('s3', [actor('giong'), actor('me'), ...narrated])
  expect(lostPeople(cut(both, alone, later))).toEqual([{ sceneId: 's2', start: 6, who: 'me' }])
  // Vắng hẳn từ đó: đoạn khác, không phải lỗi. Còn nói mà không thấy mặt thì là lỗi.
  expect(lostPeople(cut(both, alone))).toEqual([])
  expect(lostPeople(cut(both, scene('s2', [actor('giong'), voice('l2', 0, 6, 'me')])))).toHaveLength(1)
  const left = scene('s1', [actor('giong'), actor('me', { path: { x: 1.25, start: 3, duration: 2 } }), ...narrated])
  expect(lostPeople(cut(left, alone, later))).toEqual([])
  expect(lostPeople(cut(both, scene('s2', [actor('giong'), camera('can'), ...narrated]), later))).toEqual([])
  expect(lostPeople(cut(both, scene('s2', [actor('giong'), clip('lat', 'fx', { ref: 'lat-trang', duration: 0.9 }), ...narrated]), later))).toEqual([])
  expect(lostPeople(cut(both, { ...alone, clips: alone.clips.map((c) => (c.track === 'background' ? { ...c, ref: 'Ngoài đồng' } : c)) }, later))).toEqual([])
})

test('con vật trong nền to như người thì bị chỉ ra', () => {
  const thing = (what: string, size: number) => ({ what, x: 10, y: 88, size, flip: false })
  expect(oversized([thing('ga', 1.24), thing('ga', 0.4), thing('cay-tre', 1)])).toEqual([{ name: 'Gà trống', times: expect.any(Number) }])
  expect(oversized([thing('ga', 1.24)])[0]!.times).toBeGreaterThan(2)
})

test('giờ trong bản cũ đổi sang giờ của bản mới, theo câu đang đọc', () => {
  const words = { l1: { speaker: 'me', text: 'Con ơi' }, l2: { speaker: 'me', text: 'Ăn đi con' } }
  const a = scene('s1', [voice('l1', 0, 2), voice('l2', 3, 2)])
  const marks = marksOf(cut(a, scene('s2', [voice('l3', 0, 2)])), words)
  expect(marks[0]).toEqual({ sceneId: 's1', start: 0, seconds: 5, lines: [{ id: 'l1', start: 0, seconds: 2, speaker: 'me', text: 'Con ơi' }, { id: 'l2', start: 3, seconds: 2, speaker: 'me', text: 'Ăn đi con' }] })
  // Bản mới: thêm một cảnh 6 giây ở đầu, câu 2 lùi một giây.
  const now = cut(scene('s0', [voice('l0', 0, 6)]), scene('s1', [voice('l1', 0, 2), voice('l2', 4, 2)]))
  expect(moveTime(marks, now, 3.5)).toEqual({ at: 10.5, how: 'line' })
  expect(moveTime(marks, now, 0.5)).toEqual({ at: 6.5, how: 'line' })
  // Câu bị chuyển sang cảnh khác vẫn tìm ra.
  expect(moveTime(marks, cut(scene('x', [voice('l2', 1, 2)])), 3.5)).toEqual({ at: 1.5, how: 'line' })
  // Câu đã bỏ nhưng cảnh còn.
  expect(moveTime(marks, cut(scene('s1', [voice('n', 0, 2)])), 3.5)).toEqual({ at: 1.95, how: 'scene' })
  expect(moveTime(marks, cut(scene('zz', [voice('n', 0, 2)])), 3.5)).toBeNull()
})

test('một thời điểm: đang ở cảnh nào, ai nói gì, ai làm gì, camera, tiếng', () => {
  const t = cut(scene('s0', [voice('l0', 0, 2)]), scene('s1', [
    voice('l1', 0, 2), voice('l2', 3, 2, 'giong'), actor('me', { gestures: [{ id: 'vay', start: 0, duration: 1 }] }),
    actor('giong', { gestures: [{ id: 'noi', start: 3, duration: 2 }], faces: [{ start: 2, turn: 'chech', face: 'trai' }], place: { x: 1.6, y: 0.95, scale: 0.25, rotate: 0, flip: false } }),
    clip('bat', 'prop', { ref: 'Bát cơm' }), clip('tieng', 'sound', { ref: 'x1', start: 3, duration: 1, volume: 0.6 }), clip('chop', 'fx', { ref: 'chop', start: 3, duration: 1 }), camera(),
  ]))
  const m = momentOf(t, 5.5, { names: { me: 'Mẹ', giong: 'Gióng' }, lines: { l1: { text: 'Con ơi, ăn đi', speaker: 'me' }, l2: { text: 'Vâng ạ', speaker: 'giong' } }, sounds: { x1: 'Sấm' }, gestures: {}, expressions: { so: 'Sợ' }, turns: {}, tall: false })
  expect(m).toMatchObject({
    at: 5.5, scene: { number: 2, of: 2, id: 's1', start: 2, seconds: 5, into: 3.5, background: 'Sân nhà' },
    camera: { size: 'Toàn cảnh', move: 'Đứng yên' },
    lines: [{ id: 'l1', who: 'Mẹ', text: 'Con ơi, ăn đi', from: 2, to: 4, now: false, wordsPerSecond: 2 }, { id: 'l2', who: 'Gióng', now: true }],
    props: [{ name: 'Bát cơm', clipId: 'bat' }], sounds: [{ name: 'Sấm', volume: 0.6 }], effects: [{ id: 'chop', name: 'Tia chớp' }],
  })
  expect(m.people).toEqual([
    expect.objectContaining({ slug: 'me', name: 'Mẹ', clipId: 'a-me', expression: 'Sợ', speaking: false, inFrame: true, gestures: [], moving: false }),
    expect.objectContaining({ slug: 'giong', speaking: true, inFrame: false, gestures: ['Khua tay khi nói'], turn: 'chech', face: 'trai' }),
  ])
})
