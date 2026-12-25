// Vẽ lại icon của app từ assets/icon.svg: node scripts/icon.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'

const svg = readFileSync(new URL('../assets/icon.svg', import.meta.url))
const SIZES = [16, 20, 24, 32, 48, 64, 256]

/** Cỡ nhỏ ghi dạng BMP, vì vài chỗ của Windows không đọc PNG trong .ico. */
function bmp(rgba, size) {
  const mask = Math.ceil(size / 32) * 4
  const out = Buffer.alloc(40 + size * size * 4 + mask * size)
  out.writeUInt32LE(40, 0)
  out.writeInt32LE(size, 4)
  out.writeInt32LE(size * 2, 8)
  out.writeUInt16LE(1, 12)
  out.writeUInt16LE(32, 14)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const from = (y * size + x) * 4
    const to = 40 + ((size - 1 - y) * size + x) * 4
    ;[out[to], out[to + 1], out[to + 2], out[to + 3]] = [rgba[from + 2], rgba[from + 1], rgba[from], rgba[from + 3]]
  }
  return out
}

const images = await Promise.all(SIZES.map(async (size) => {
  const image = sharp(svg, { density: (72 * size * 4) / 256 }).resize(size, size).ensureAlpha()
  return size === 256 ? image.png().toBuffer() : bmp(await image.raw().toBuffer(), size)
}))
const head = Buffer.alloc(6 + 16 * SIZES.length)
head.writeUInt16LE(1, 2)
head.writeUInt16LE(SIZES.length, 4)
let offset = head.length
images.forEach((data, i) => {
  const at = 6 + 16 * i
  head[at] = head[at + 1] = SIZES[i] % 256
  head.writeUInt16LE(1, at + 4)
  head.writeUInt16LE(32, at + 6)
  head.writeUInt32LE(data.length, at + 8)
  head.writeUInt32LE(offset, at + 12)
  offset += data.length
})
writeFileSync(new URL('../desktop/PaperPuppet/Assets/app.ico', import.meta.url), Buffer.concat([head, ...images]))
// Cho thanh tiêu đề và thông báo Windows.
writeFileSync(new URL('../desktop/PaperPuppet/Assets/icon.png', import.meta.url), images.at(-1))
