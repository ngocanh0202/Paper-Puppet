import { expect, test } from 'vitest'
import { effectAt, imageKeys } from '../src/shared/draw.ts'
import { FLAME_SHAPES, burning, flameAt, flameKey, hasFlame, withFlame } from '../src/shared/flame.ts'
import { propSvg } from '../src/shared/paper/prop.ts'
import { readScene, sceneSvg, suggestScene } from '../src/shared/paper/scene.ts'
import type { Timeline } from '../src/shared/timeline.ts'
import { drawProp, drawSheets, propBurns, sceneBurns } from '../src/server/paper.ts'

const base = suggestScene('field')
const camp = readScene({ room: 'khong', sky: 'do', far: 'doi', ground: 'dong-co', things: [{ what: 'lua-trai', x: 20, y: 80, size: 1.2 }] }, base)
const plain = readScene({ room: 'khong', sky: 'do', far: 'doi', ground: 'dong-co', things: [{ what: 'da-tang', x: 20, y: 80, size: 1.2 }] }, base)

test('lửa trong nền và đạo cụ đổi dáng, những thứ khác đứng yên', async () => {
  expect([sceneBurns(camp), sceneBurns(plain), propBurns({ thing: 'noi-lau' }), propBurns({ thing: 'trong-tran' })]).toEqual([true, false, true, false])
  const art = propSvg({ thing: 'lua-trai' }, 100)
  expect(new Set([0, ...FLAME_SHAPES].map((n) => withFlame(art, n))).size).toBe(3)
  expect(hasFlame(withFlame(art, 1))).toBe(false)
  expect(withFlame(sceneSvg(plain, 100, 100), 1)).toBe(sceneSvg(plain, 100, 100))
  const sheets = await drawSheets(camp)
  expect(Object.keys(sheets).sort()).toEqual(['far', 'near', 'near~lua1', 'near~lua2', 'side'])
  expect(sheets['near~lua1']!.equals(sheets.near!)).toBe(false)
  expect(Object.keys(await drawSheets(plain)).sort()).toEqual(['far', 'near', 'side'])
  expect((await drawProp({ thing: 'gia-nen' }, 1)).picture.cutout.equals((await drawProp({ thing: 'gia-nen' })).picture.cutout)).toBe(false)
}, 60000)

test('đổi tờ lửa nhiều lần mỗi giây; thiếu tờ thì dùng hình gốc', () => {
  const shapes = Array.from({ length: 30 }, (_, i) => flameAt(i / 30))
  expect(new Set(shapes).size).toBe(3)
  expect(shapes.filter((s, i) => i && s !== shapes[i - 1]).length).toBeGreaterThan(4)
  const at = Array.from({ length: 30 }, (_, i) => i / 30).find((t) => flameAt(t) === 1)!
  expect(burning(new Map([['a', 0], [flameKey('a', 1), 1]]), 'a', at)).toBe(1)
  expect(burning(new Map([['a', 0]]), 'a', at)).toBe(0)
  const clip = { id: 'x', start: 0, duration: 1, effects: [], auto: true, locked: [], kept: [], place: { x: 0, y: 0, scale: 1, rotate: 0, flip: false } }
  const keys = imageKeys({ scenes: [{ id: 's', beatId: 'b', tail: 0, framed: true, removed: [], locked: [], kept: [], clips: [{ ...clip, track: 'background', ref: 'đêm' }] }] } as unknown as Timeline)
  expect(keys.filter((k) => k.includes('~lua')).length).toBeGreaterThanOrEqual(2)
})

test('bập bùng: hình phồng xẹp và lắc theo nhịp giật', () => {
  const at = (t: number) => effectAt([{ name: 'bap-bung', start: 0, duration: 0 }], t, 4)
  expect(at(0.05).scale).toBe(at(0.1).scale)
  expect(new Set(Array.from({ length: 16 }, (_, i) => at(i / 8 + 0.01).scale.toFixed(3))).size).toBeGreaterThan(6)
})
