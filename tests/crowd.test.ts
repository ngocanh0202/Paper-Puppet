import { expect, test } from 'vitest'
import { crowded, spotsOf } from '../src/shared/crowd.ts'
import { arrange, type Clip, type Timeline } from '../src/shared/timeline.ts'

const input = { images: { get: () => undefined }, width: 1600, height: 900 }
const base = { start: 0, duration: 4, effects: [], auto: true, locked: [], kept: [] }
const place = (x: number, scale = 0.5, y = 0.95) => ({ x, y, scale, rotate: 0, flip: false })
const actor = (ref: string, x: number, more: Partial<Clip> = {}): Clip => ({ ...base, id: ref, track: 'actor', ref, expression: 'vui', place: place(x), ...more })
const prop = (ref: string, x: number, more: Partial<Clip> = {}): Clip => ({ ...base, id: ref, track: 'prop', ref, place: place(x, 0.3), ...more })
const film = (...clips: Clip[]) => ({ rev: 1, basis: '', pause: 0, scenes: [arrange({ id: 's', beatId: 'b', tail: 0, framed: true, clips: [{ ...base, id: 'nen', track: 'background', ref: 'nhà' }, ...clips, { ...base, id: 'v', track: 'voice', ref: 'l' }] } as never, 0)] }) as Timeline
const jar = spotsOf([{ what: 'vai-ruou', x: 22, y: 80, size: 1, flip: false }])
const look = (clips: Clip[], things = jar) => crowded(film(...clips), input, () => things)

test('người đứng đè lên đồ vẽ sẵn trong nền: báo và chỉ chỗ trống gần nhất', () => {
  const [c] = look([actor('me', 0.24)])
  expect(c).toMatchObject({ sceneId: 's', who: 'me', what: 'Vại rượu', kind: 'backdrop' })
  expect(look([actor('me', c!.to!)])).toEqual([])
  expect(look([actor('me', 0.6)])).toEqual([])
})

test('nhà cửa, cây cối ở phía sau thì đứng trước là thường', () => {
  expect(look([actor('me', 0.5)], spotsOf([{ what: 'nha-tranh', x: 50, y: 72, size: 1, flip: false }, { what: 'cay-tron', x: 50, y: 72, size: 1, flip: false }]))).toEqual([])
})

test('món nhỏ bị che kín thì không ai thấy, khỏi báo', () => {
  expect(look([actor('me', 0.5)], spotsOf([{ what: 'ga', x: 50, y: 80, size: 0.3, flip: false }]))).toEqual([])
})

test('người với đạo cụ: đè thì báo; đang ngồi trên, đang cầm, hay chỉ đi ngang qua thì thôi', () => {
  expect(look([actor('a', 0.6), prop('rương', 0.62)], [])).toMatchObject([{ who: 'a', what: 'rương', kind: 'prop' }])
  expect(look([actor('a', 0.6, { on: { prop: 'ngựa' } }), prop('ngựa', 0.6)], [])).toEqual([])
  expect(look([actor('a', 0.6), prop('quạt', 0.65, { place: place(0.65, 0.12, 0.75) })], [])).toEqual([])
  expect(look([actor('a', 0.1, { path: { x: 1.3, start: 0, duration: 4 } }), prop('rương', 0.6)], [])).toEqual([])
})

test('người che mặt người khác thì báo; đứng thấp hơn ở phía trước, mặt vẫn thấy, thì không', () => {
  expect(look([actor('a', 0.5, { layer: 5 }), actor('b', 0.52, { layer: 20 })], [])).toMatchObject([{ who: 'b', what: 'a', kind: 'face' }])
  expect(look([actor('a', 0.5, { layer: 5 }), actor('be', 0.52, { layer: 20, place: place(0.52, 0.22) })], [])).toEqual([])
})

test('người ngã nằm đè lên đống lửa cũng báo; đồ nằm ngoài khung hình thì không tính', () => {
  const fire = spotsOf([{ what: 'lua-trai', x: 48, y: 92, size: 1, flip: false }])
  expect(look([actor('a', 0.6, { poses: [{ start: 0, pose: 'nga' }] })], fire)).toMatchObject([{ what: 'Lửa trại' }])
  expect(look([actor('me', 0.24), { ...base, id: 'cam', track: 'camera', shot: { size: 'can', move: 'yen' }, who: 'ai', place: undefined } as never, actor('ai', 0.8)])).toEqual([])
})

test('đứng che một góc cũng báo; ngồi thò đầu ra khỏi nôi thì là đang ở trong nôi', () => {
  expect(look([actor('me', 0.3)])).toMatchObject([{ what: 'Vại rượu' }])
  expect(look([actor('giong', 0.5, { layer: 5, place: place(0.5, 0.3, 0.88) }), prop('cũi tre', 0.5, { layer: 20 })], [])).toEqual([])
})

test('món nhỏ đặt trên bàn thì không phải đè nhau; để dưới chân bàn, hay người đứng chắn bàn, thì vẫn báo', () => {
  const table = spotsOf([{ what: 'ban-thap', x: 50, y: 80, size: 1, flip: false }])
  const { x, y, w, h } = table[0]!.box
  const plate = (foot: number) => prop('Đĩa trầu', x + w / 2, { place: place(x + w / 2, 0.08, foot) })
  expect(look([plate(y + h * 0.3)], table)).toEqual([])
  expect(look([plate(y + h)], table)).toMatchObject([{ who: 'Đĩa trầu', what: 'Bàn thấp' }])
  expect(look([actor('me', x + w / 2)], table)).toMatchObject([{ who: 'me', what: 'Bàn thấp' }])
  // Bàn là đạo cụ thì cũng vậy.
  expect(look([prop('bàn', 0.5), prop('Đĩa trầu', 0.5, { place: place(0.5, 0.08, 0.95 - 0.25) })], [])).toEqual([])
})
