import sharp from 'sharp'
import { GRAIN, WOBBLE, type View } from '../shared/paper/paint.ts'

interface Texture { wobble: Buffer; grain: Buffer }
const made = new Map<string, Promise<Texture>>()

/** Hai lớp nhiễu của một khung hình. Tính tốn cả giây nên giữ lại; tool chỉ có ba cỡ hình. */
function textureOf(view: View, width: number, height: number): Promise<Texture> {
  const key = [view.x, view.y, view.w, view.h, width, height].join()
  const known = made.get(key)
  if (known) return known
  const noise = (source: string) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${view.x} ${view.y} ${view.w} ${view.h}"><defs><filter id="n" filterUnits="userSpaceOnUse" x="${view.x}" y="${view.y}" width="${view.w}" height="${view.h}" color-interpolation-filters="sRGB">${source}/></filter></defs><rect x="${view.x}" y="${view.y}" width="${view.w}" height="${view.h}" filter="url(#n)"/></svg>`))
    .ensureAlpha().raw().toBuffer()
  const texture = Promise.all([noise(WOBBLE.noise), noise(GRAIN.noise)]).then(([wobble, grain]) => ({ wobble, grain }))
  made.set(key, texture)
  texture.catch(() => made.delete(key))
  return texture
}

/** Làm gợn mép và rắc hạt giấy lên hình RGBA, giống bộ lọc `paper` trong SVG mà trang xem thử dùng. */
export async function paperGrain(source: Buffer, view: View, width: number, height: number, strength: number): Promise<Buffer> {
  const { wobble, grain } = await textureOf(view, width, height)
  const out = Buffer.alloc(source.length)
  const reach = (WOBBLE.scale * width) / view.w / 255
  const [r, g, b] = GRAIN.color
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      // Lấy mẫu giữa bốn điểm ảnh, nếu không mép giấy bị răng cưa.
      const u = Math.min(width - 1.001, Math.max(0, x + (wobble[i]! - 127.5) * reach))
      const v = Math.min(height - 1.001, Math.max(0, y + (wobble[i + 1]! - 127.5) * reach))
      const fx = u % 1
      const fy = v % 1
      const p = (Math.floor(v) * width + Math.floor(u)) * 4
      const q = p + width * 4
      const w0 = (1 - fx) * (1 - fy) * source[p + 3]!
      const w1 = fx * (1 - fy) * source[p + 7]!
      const w2 = (1 - fx) * fy * source[q + 3]!
      const w3 = fx * fy * source[q + 7]!
      const alpha = w0 + w1 + w2 + w3
      if (alpha < 0.5) continue
      const k = Math.min(1, Math.max(0, (GRAIN.red * grain[i]! + GRAIN.green * grain[i + 1]!) / 255 - strength))
      const keep = (1 - k) / alpha
      out[i] = Math.round((source[p]! * w0 + source[p + 4]! * w1 + source[q]! * w2 + source[q + 4]! * w3) * keep + r * k)
      out[i + 1] = Math.round((source[p + 1]! * w0 + source[p + 5]! * w1 + source[q + 1]! * w2 + source[q + 5]! * w3) * keep + g * k)
      out[i + 2] = Math.round((source[p + 2]! * w0 + source[p + 6]! * w1 + source[q + 2]! * w2 + source[q + 6]! * w3) * keep + b * k)
      out[i + 3] = Math.round(alpha)
    }
  }
  return out
}
