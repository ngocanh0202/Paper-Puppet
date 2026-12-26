import type { Context2D } from './sprite.ts'

/** Những hàm vẽ miếng giấy, dùng chung cho mọi hiệu ứng. */
export type Shape = (c: Context2D) => void
export type Point = readonly [x: number, y: number]
export const TAU = Math.PI * 2
export const RIM = '#fffaf0'
export const clamp = (v: number) => Math.min(1, Math.max(0, v))
export const part = (t: number, from: number, to: number) => clamp((t - from) / (to - from))
export const easeOut = (p: number) => 1 - (1 - p) ** 3
export const easeBoth = (p: number) => (p < 0.5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2)
/** Bật quá một chút rồi về. */
export const spring = (p: number) => 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2
/** Số "ngẫu nhiên" cố định theo `i`. */
export const chance = (i: number) => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x) }
/** 12 hình một giây, cho giống xê dịch giấy bằng tay. */
export const byHand = (t: number) => Math.floor(t * 12 + 1e-6) / 12

export const poly = (points: readonly Point[]): Shape => (c) => {
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
  c.closePath()
}
export const disc = (x: number, y: number, r: number): Shape => (c) => {
  c.moveTo(x + r, y)
  c.arc(x, y, r, 0, TAU)
}
export const box = (x: number, y: number, w: number, h: number) => poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]])

/** Một miếng giấy: bóng lệch, viền trắng, ruột màu. */
export function cut(c: Context2D, shape: Shape, color: string, rim = 3, shade = 4): void {
  const paint = (fill: string, line: string) => {
    c.beginPath()
    shape(c)
    if (rim) {
      c.strokeStyle = line
      c.stroke()
    }
    c.fillStyle = fill
    c.fill()
  }
  c.save()
  c.lineJoin = 'round'
  c.lineWidth = rim * 2
  if (shade) {
    c.save()
    c.translate(shade * 0.6, shade)
    paint('rgba(0,0,0,0.2)', 'rgba(0,0,0,0.2)')
    c.restore()
  }
  paint(color, RIM)
  c.restore()
}
export function clipped(c: Context2D, shape: Shape, draw: () => void): void {
  c.save()
  c.beginPath()
  shape(c)
  c.clip()
  draw()
  c.restore()
}
