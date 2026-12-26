import { expect, test } from 'vitest'
import { cleanArt, countSheets } from '../src/shared/paper/art.ts'
import { addPiece, artOf, sheetsOf, type Point } from '../src/web/paper/pieces.ts'

const FRAME = { w: 840, h: 1200 }
const loop: Point[] = [[100, 100], [200, 100], [300, 100], [300, 300], [100, 300]]

test('một vòng thành một mảnh giấy khép kín; nét bút nằm trên mảnh vừa cắt nên không tốn thêm tờ', () => {
  const cut = addPiece([], { tool: 'cut', color: 'main', points: loop })
  const both = addPiece(cut, { tool: 'pen', color: '#2b2628', points: [[120, 120], [200, 200]] })
  const two = addPiece(both, { tool: 'cut', color: 'trim', points: loop })
  expect(sheetsOf(two)).toBe(2)
  expect(cut[0]!.d).toMatch(/^M.*Z$/)
  const art = artOf(two)
  expect(art).toContain('fill="main"')
  expect(countSheets(cleanArt(art.replace(/main|trim/g, '#123456'), FRAME))).toBe(2)
})

test('chấm một cái hoặc rê quá ngắn thì không thành mảnh', () => {
  expect(addPiece([], { tool: 'cut', color: 'main', points: [[5, 5]] })).toEqual([])
  expect(addPiece([], { tool: 'cut', color: 'main', points: [[5, 5], [6, 6], [7, 5]] })).toEqual([])
  expect(addPiece([], { tool: 'pen', color: 'main', points: [[5, 5], [6, 6]] })).toEqual([])
})

test('đối xứng: nửa kia được soi qua trục giữa', () => {
  const half: Point[] = [[420, 100], [500, 200], [420, 300]]
  const xs = (d: string) => [...d.matchAll(/(-?\d+) (-?\d+)/g)].map((m) => Number(m[1]))
  const [piece] = addPiece([], { tool: 'cut', color: 'main', points: half, mirror: 420 })
  expect(Math.max(...xs(piece!.d)) - 420).toBe(420 - Math.min(...xs(piece!.d)))
  expect(addPiece([], { tool: 'pen', color: 'main', points: half, mirror: 420 })).toHaveLength(2)
})

test('nét rê rất dài được rút gọn để không vượt giới hạn của hình', () => {
  const long = Array.from({ length: 5000 }, (_, i): Point => [Math.round(400 + 200 * Math.cos(i / 800)), Math.round(400 + 200 * Math.sin(i / 800))])
  expect(addPiece([], { tool: 'cut', color: 'main', points: long })[0]!.d.length).toBeLessThan(3000)
})
