import { expect, test } from 'vitest'
import { cleanArt, countSheets } from '../src/shared/paper/art.ts'
import { warpArt } from '../src/shared/paper/warp.ts'
import { addPiece, artOf, roomFor, sheetsOf, type Piece, type Point } from '../src/web/paper/pieces.ts'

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
  const xs = (d: string) => [...warpArt(cleanArt(`<path d="${d}" fill="red"/>`, FRAME), (x, y) => [x, y]).matchAll(/[ML](-?[\d.]+) /g)].map((m) => Number(m[1]))
  const [piece] = addPiece([], { tool: 'cut', color: 'main', points: half, mirror: 420 })
  expect(Math.max(...xs(piece!.d)) - 420).toBeGreaterThan(30)
  expect(Math.max(...xs(piece!.d)) - 420).toBeCloseTo(420 - Math.min(...xs(piece!.d)), 0)
  expect(addPiece([], { tool: 'pen', color: 'main', points: half, mirror: 420 })).toHaveLength(2)
})

test('nét rê rất dài được rút gọn để không vượt giới hạn của hình', () => {
  const long = Array.from({ length: 5000 }, (_, i): Point => [Math.round(400 + 200 * Math.cos(i / 800)), Math.round(400 + 200 * Math.sin(i / 800))])
  expect(addPiece([], { tool: 'cut', color: 'main', points: long })[0]!.d.length).toBeLessThan(3000)
})

const ring = (r: number): Point[] => Array.from({ length: 400 }, (_, i) => [Math.round(420 + r * Math.cos(i / 63)), Math.round(600 + r * Math.sin(i / 63))])
const draw = (count: number, r: number, tool: Piece['tool']) => Array.from({ length: count }).reduce<Piece[]>((all, _, i) => addPiece(all, { tool: i ? tool : 'cut', color: 'main', points: ring(r), mirror: 420 }), [])

test('vẽ được nhiều nét; gần đầy thì báo trước, và thứ vẽ được luôn cất được', () => {
  expect(roomFor(draw(34, 150, 'pen'), [])).toEqual({ cut: true, pen: true })
  let all: Piece[] = []
  while (roomFor(all, []).pen) all = addPiece(all, { tool: all.length ? 'pen' : 'cut', color: 'main', points: ring(150), mirror: 420 })
  expect(roomFor(all, [])).toEqual({ cut: false, pen: false })
  expect(() => cleanArt(artOf(all).replace(/main/g, '#123456'), FRAME)).not.toThrow()
  let tiny: Piece[] = []
  for (let i = 0; i < 1000 && roomFor(tiny, []).pen; i++) tiny = addPiece(tiny, { tool: i ? 'pen' : 'cut', color: 'main', points: loop.map(([x, y]): Point => [x / 5, y / 5]) })
  expect(() => cleanArt(artOf(tiny).replace(/main/g, '#123456'), FRAME)).not.toThrow()
})

test('hai lớp tóc dùng chung số tờ giấy', () => {
  const [seven, five] = [draw(7, 40, 'cut'), draw(5, 40, 'cut')]
  expect(roomFor(five, [])).toEqual({ cut: true, pen: true })
  expect(roomFor(five, seven)).toEqual({ cut: false, pen: true })
  // Lớp chưa có mảnh nào thì nét bút đầu tiên cũng tốn một tờ.
  expect(roomFor([], draw(12, 40, 'cut'))).toEqual({ cut: false, pen: false })
})
