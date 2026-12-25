import sharp from 'sharp'
import { expect, test } from 'vitest'
import { BadBackgroundError, compositeFace, cutout, dominantColors, validateFaceBox } from '../src/server/images.ts'
import { H, W, pixels, puppet } from './drawing.ts'

const box = { x: 50, y: 40, w: 90, h: 80 }

test('nền và lỗ kín trong suốt, thân giữ nguyên màu kể cả áo trắng', async () => {
  const p = await pixels(await cutout(await puppet()))
  expect([p.width, p.height]).toEqual([W, H])
  expect(p.at(5, 5)[3]).toBe(0)
  expect(p.at(145, 170)[3]).toBe(0)
  expect(p.at(95, 200)).toEqual([255, 255, 255, 255])
  expect(p.at(95, 80)).toEqual([251, 231, 207, 255])
})

test('áo tím không bị thủng hay phai màu', async () => {
  const p = await pixels(await cutout(await puppet({ body: '#6a4c7d' })))
  expect(p.at(95, 200)).toEqual([0x6a, 0x4c, 0x7d, 255])
})

test('viền không còn ám hồng', async () => {
  const p = await pixels(await cutout(await puppet()))
  let tinted = 0
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const [r, g, b, a] = p.at(x, y)
    if (a > 60 && Math.min(r, b) - g > 40) tinted++
  }
  expect(tinted).toBe(0)
})

test('nền hơi lệch màu hồng vẫn tách được', async () => {
  const p = await pixels(await cutout(await puppet({ background: '#f218ea' })))
  expect(p.at(5, 5)[3]).toBe(0)
})

test('nền sai màu hoặc loang thì báo BadBackgroundError', async () => {
  await expect(cutout(await puppet({ background: '#ffffff' }))).rejects.toBeInstanceOf(BadBackgroundError)
  const patchy = await puppet({ extra: '<rect x="0" y="0" width="60" height="300" fill="#88ccff"/>' })
  await expect(cutout(patchy)).rejects.toBeInstanceOf(BadBackgroundError)
})

test('ngoài khung mặt giống hình gốc từng byte, giữa khung lấy từ hình sửa', async () => {
  const base = await puppet()
  const edited = await puppet({ background: '#00ff00', body: '#123456', face: '#ff0000' })
  const [before, after] = [await pixels(base), await pixels((await compositeFace(base, edited, box)).image)]
  let changedOutside = 0
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const inside = x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h
    if (!inside && String(before.at(x, y)) !== String(after.at(x, y))) changedOutside++
  }
  expect(changedOutside).toBe(0)
  expect(after.at(95, 80)).toEqual([255, 0, 0, 255])
})

test('hình sửa bị lệch vị trí cho seamDiff lớn hơn', async () => {
  const base = await puppet()
  const aligned = await compositeFace(base, await puppet({ face: '#ffcccc' }), box)
  const shifted = await compositeFace(base, await puppet({ face: '#ffcccc', dx: 10 }), box)
  expect(aligned.seamDiff).toBeLessThan(1)
  expect(shifted.seamDiff).toBeGreaterThan(aligned.seamDiff + 5)
})

test('hình sửa khác kích thước thì báo lỗi', async () => {
  const small = await sharp(await puppet()).resize(100, 150).png().toBuffer()
  await expect(compositeFace(await puppet(), small, box)).rejects.toThrow('khác kích thước')
})

test.each([
  ['âm', { x: -1, y: 0, w: 50, h: 50 }],
  ['rỗng', { x: 0, y: 0, w: 0, h: 50 }],
  ['tràn mép', { x: 180, y: 0, w: 50, h: 50 }],
  ['không phải số', { x: NaN, y: 0, w: 50, h: 50 }],
])('khung mặt %s bị từ chối', (_name, bad) => {
  expect(() => validateFaceBox(bad, W, H)).toThrow('Khung mặt')
})

test('khung mặt sát mép vẫn hợp lệ', () => {
  expect(() => validateFaceBox({ x: 0, y: 0, w: W, h: H }, W, H)).not.toThrow()
})

test.each([
  ['bóng đổ dưới chân', '<ellipse cx="95" cy="266" rx="60" ry="14" fill="#b400b4"/>'],
  ['quầng sáng', '<circle cx="165" cy="60" r="28" fill="#ff78ff"/>'],
])('nền không phẳng ở giữa hình (%s) thì báo lỗi, không cho ra hình hỏng', async (_name, extra) => {
  await expect(cutout(await puppet({ extra }))).rejects.toBeInstanceOf(BadBackgroundError)
})

test('hình chỉ có nền, không có nhân vật thì báo lỗi', async () => {
  const empty = await sharp({ create: { width: W, height: H, channels: 3, background: '#ff00ff' } }).png().toBuffer()
  await expect(cutout(empty)).rejects.toThrow('không thấy nhân vật')
})

test('dominantColors lấy màu chính của nhân vật, bỏ phần trong suốt', async () => {
  const colors = await dominantColors([await cutout(await puppet({ body: '#a8463a' }))], 2)
  expect(colors[0]).toBe('#a8463a')
  expect(colors).toHaveLength(2)
})
