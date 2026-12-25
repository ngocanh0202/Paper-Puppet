import sharp from 'sharp'
import type { FaceBox } from '../shared/schema.ts'

/** Màu nền dành riêng để tách nhân vật, không dùng trong bảng màu của style. */
export const KEY = { r: 255, g: 0, b: 255 }

const BORDER = 8
const MAX_KEY_DISTANCE = 90
const MAX_BORDER_SPREAD = 40
const MAX_BORDER_OUTLIERS = 0.05
const BACKGROUND_DISTANCE = 40
const FRINGE = 3
const FEATHER = 12

export class BadBackgroundError extends Error {
  constructor(reason: string) {
    super(`Không tách được nền: ${reason}`)
  }
}

interface Raw { data: Buffer; width: number; height: number }

async function toRaw(png: Buffer): Promise<Raw> {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return { data, width: info.width, height: info.height }
}

const toPng = ({ data, width, height }: Raw) => sharp(data, { raw: { width, height, channels: 4 } }).png().toBuffer()

const distance = (d: Buffer, i: number, r: number, g: number, b: number) => Math.hypot(d[i]! - r, d[i + 1]! - g, d[i + 2]! - b)

const median = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1]!

function backgroundColor({ data, width, height }: Raw) {
  const border: number[] = []
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (x < BORDER || y < BORDER || x >= width - BORDER || y >= height - BORDER) border.push((y * width + x) * 4)
  }
  const [r, g, b] = [0, 1, 2].map((c) => median(border.map((i) => data[i + c]!))) as [number, number, number]
  if (Math.hypot(r - KEY.r, g - KEY.g, b - KEY.b) > MAX_KEY_DISTANCE) throw new BadBackgroundError('nền không phải màu hồng đã yêu cầu')
  const outliers = border.filter((i) => distance(data, i, r, g, b) > MAX_BORDER_SPREAD).length
  if (outliers > border.length * MAX_BORDER_OUTLIERS) throw new BadBackgroundError('nền bị loang hoặc nhân vật chạm mép hình')
  return { r, g, b }
}

export async function cutout(png: Buffer): Promise<Buffer> {
  const raw = await toRaw(png)
  const { data, width, height } = raw
  const bg = backgroundColor(raw)
  const isBackground = new Uint8Array(width * height)
  for (let p = 0; p < isBackground.length; p++) {
    if (distance(data, p * 4, bg.r, bg.g, bg.b) <= BACKGROUND_DISTANCE) isBackground[p] = 1
  }
  const nearBackground = (x: number, y: number) => {
    for (let v = Math.max(0, y - FRINGE); v <= Math.min(height - 1, y + FRINGE); v++) {
      for (let u = Math.max(0, x - FRINGE); u <= Math.min(width - 1, x + FRINGE); u++) if (isBackground[v * width + u]) return true
    }
    return false
  }
  const bgTint = Math.min(bg.r, bg.b) - bg.g
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4
    if (isBackground[y * width + x]) {
      data.fill(0, i, i + 4)
      continue
    }
    const tint = Math.min(data[i]!, data[i + 2]!) - data[i + 1]!
    if (tint <= 0 || !nearBackground(x, y)) continue
    // Pixel mép là hỗn hợp a*nhân vật + (1-a)*nền. Độ hồng cho biết phần nền lẫn vào.
    const alpha = Math.max(0, 1 - tint / bgTint)
    if (alpha < 0.05) {
      data.fill(0, i, i + 4)
      continue
    }
    const unmix = (value: number, back: number) => Math.min(255, Math.max(0, Math.round((value - (1 - alpha) * back) / alpha)))
    data[i] = unmix(data[i]!, bg.r)
    data[i + 1] = unmix(data[i + 1]!, bg.g)
    data[i + 2] = unmix(data[i + 2]!, bg.b)
    data[i + 3] = Math.round(alpha * 255)
  }
  return toPng(raw)
}

export function validateFaceBox(box: FaceBox, width: number, height: number): void {
  const { x, y, w, h } = box
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) throw new Error('Khung mặt không hợp lệ')
  if (x < 0 || y < 0 || x + w > width || y + h > height) throw new Error('Khung mặt vượt ra ngoài hình')
}

/** Lấy vùng mặt từ hình đã sửa, mọi pixel ngoài khung giữ nguyên từ hình gốc. */
export async function compositeFace(base: Buffer, edited: Buffer, box: FaceBox): Promise<{ image: Buffer; seamDiff: number }> {
  const [out, edit] = await Promise.all([toRaw(base), toRaw(edited)])
  const { width, height } = out
  if (edit.width !== width || edit.height !== height) throw new Error('Hình sửa khác kích thước hình gốc')
  validateFaceBox(box, width, height)
  const [rx, ry] = [box.w / 2, box.h / 2]
  const [cx, cy] = [box.x + rx, box.y + ry]
  let seam = 0
  let seamCount = 0
  for (let y = Math.max(0, Math.floor(box.y - FEATHER)); y < Math.min(height, box.y + box.h + FEATHER); y++) {
    for (let x = Math.max(0, Math.floor(box.x - FEATHER)); x < Math.min(width, box.x + box.w + FEATHER); x++) {
      const i = (y * width + x) * 4
      const outside = x < box.x || y < box.y || x >= box.x + box.w || y >= box.y + box.h
      if (outside) {
        for (let c = 0; c < 3; c++) seam += Math.abs(out.data[i + c]! - edit.data[i + c]!)
        seamCount += 3
        continue
      }
      const radius = Math.hypot((x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry)
      const weight = Math.min(1, Math.max(0, ((1 - radius) * Math.min(rx, ry)) / FEATHER))
      for (let c = 0; c < 3; c++) out.data[i + c] = Math.round(out.data[i + c]! * (1 - weight) + edit.data[i + c]! * weight)
    }
  }
  return { image: await toPng(out), seamDiff: seamCount ? seam / seamCount : 0 }
}
