import { expect, test } from 'vitest'
import { voices } from '../src/shared/names.ts'
import { arrange, type Clip, type TimelineScene } from '../src/shared/timeline.ts'

test('tên người nói khớp với tên đạo cụ, so theo cả từ', () => {
  for (const [prop, who] of [['Con gà trống', 'con-ga'], ['Chim vàng anh', 'vang-anh'], ['Khung cửi (2)', 'khung-cui'], ['Đàn đá', 'dan-da-2'], ['Gà', 'con-ga']]) expect(voices(prop!, who!), prop).toBe(true)
  for (const [prop, who] of [['Cọc gỗ', 'con-ga'], ['Bàn thấp', 'ba'], ['Lồng gà', 'nguoi-dan-chuyen']]) expect(voices(prop!, who!), prop).toBe(false)
})

const clip = (id: string, track: Clip['track'], extra: Partial<Clip> = {}): Clip => ({ id, track, ref: id, start: 0, duration: 2, effects: [], auto: true, locked: [], kept: [], ...extra })
const made = (...clips: Clip[]) => arrange({ id: 's', beatId: 'b', tail: 0, framed: true, clips: [...clips, clip('l1', 'voice', { speaker: 'linh' }), clip('l2', 'voice', { speaker: 'con-ga', duration: 3 })], removed: [], locked: [], kept: [] } as TimelineScene, 0.5)
const effects = (s: TimelineScene, id: string) => s.clips.find((c) => c.id === id)!.effects

test('đạo cụ biết nói thì nhún đúng lúc câu của nó, món khác đứng yên', () => {
  const s = made(clip('Con gà trống', 'prop'), clip('Chum', 'prop'))
  expect(effects(s, 'Con gà trống')).toEqual([{ name: 'bob', start: 2.5, duration: 3 }])
  expect(effects(s, 'Chum')).toEqual([])
})
test('người đó có mặt thì người nói, đạo cụ thôi; hiệu ứng đã chỉnh tay thì giữ', () => {
  expect(effects(made(clip('Con gà trống', 'prop'), clip('con-ga', 'actor')), 'Con gà trống')).toEqual([])
  const mine = [{ name: 'shake' as const, start: 0, duration: 1 }]
  expect(effects(made(clip('Con gà trống', 'prop', { effects: mine, kept: ['effects'] })), 'Con gà trống')).toEqual(mine)
})
