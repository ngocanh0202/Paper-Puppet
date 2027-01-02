import type { Canvas } from '@napi-rs/canvas'
import { COVER_TONES, type CoverLight } from '../shared/cover.ts'
import { drawFrame, type FrameInput } from '../shared/draw.ts'
import { contextOf, newCanvas } from './canvas.ts'

/** Vẽ người và nền thành hai tờ riêng, rồi làm nền tối, mờ và thêm quầng sáng sau lưng người. */
export function drawLit(input: FrameInput, at: number, ids: ReadonlySet<string>, { tone, strength }: CoverLight): { canvas: Canvas; front: Canvas } {
  const { width, height } = input
  const { tint, glow, dark } = COVER_TONES[tone]
  const s = strength
  const page = (chosen: boolean) => { const c = newCanvas(width, height); drawFrame(contextOf(c), { ...input, only: { ids, chosen } }, at); return c }
  const [back, front] = [page(false), page(true)]
  const canvas = newCanvas(width, height)
  const ctx = canvas.getContext('2d')
  // Phóng thêm một chút để mép bị mờ nằm ngoài khung.
  const pad = width * 0.03 * s
  ctx.filter = `blur(${(height / 72) * s}px) brightness(${1 - dark * s}) saturate(${1 - 0.35 * s})`
  ctx.drawImage(back, -pad, -pad * (height / width), width + pad * 2, height + pad * 2 * (height / width))
  ctx.filter = 'none'
  ctx.globalAlpha = (dark ? 0.45 : 0.4) * s
  ctx.fillStyle = tint
  ctx.fillRect(0, 0, width, height)
  ctx.globalAlpha = 1
  const edge = ctx.createRadialGradient(width / 2, height / 2, height * 0.35, width / 2, height / 2, width * 0.62)
  edge.addColorStop(0, 'rgba(0,0,0,0)')
  edge.addColorStop(1, `rgba(0,0,0,${(dark ? 0.75 : 0.22) * s})`)
  ctx.fillStyle = edge
  ctx.fillRect(0, 0, width, height)
  // Bóng của cả nhóm, tô một màu: làm mờ rồi dán nhiều lớp thì thành quầng sáng theo đúng dáng người.
  const shape = newCanvas(width, height)
  const on = shape.getContext('2d')
  on.drawImage(front, 0, 0)
  on.globalCompositeOperation = 'source-in'
  on.fillStyle = glow
  on.fillRect(0, 0, width, height)
  for (const [blur, alpha] of [[height / 9, 0.75], [height / 16, 0.7], [height / 90, 0.9]] as const) {
    ctx.filter = `blur(${blur}px)`
    ctx.globalAlpha = alpha * s
    ctx.drawImage(shape, 0, 0)
  }
  ctx.globalAlpha = 1
  ctx.filter = `saturate(${1 + 0.22 * s}) contrast(${1 + 0.08 * s})`
  ctx.drawImage(front, 0, 0)
  ctx.filter = 'none'
  return { canvas, front }
}

/** Người khác với vùng sát quanh họ bao nhiêu, 0 là giống hệt. `front` là riêng người đó trên tờ trong suốt. */
export function standOut(picture: Canvas, front: Canvas): number {
  const [w, h] = [160, 90]
  const small = (draw: (c: ReturnType<Canvas['getContext']>) => void) => { const c = newCanvas(w, h); const x = c.getContext('2d'); draw(x); return x.getImageData(0, 0, w, h).data }
  const all = small((c) => c.drawImage(picture, 0, 0, w, h))
  const body = small((c) => c.drawImage(front, 0, 0, w, h))
  const wide = small((c) => { c.filter = 'blur(6px)'; c.drawImage(front, 0, 0, w, h) })
  const [inside, around] = [[0, 0, 0, 0], [0, 0, 0, 0]]
  for (let i = 0; i < w * h * 4; i += 4) {
    const to = body[i + 3]! > 200 ? inside : body[i + 3]! < 30 && wide[i + 3]! > 20 ? around : undefined
    if (!to) continue
    for (let k = 0; k < 3; k++) to[k]! += all[i + k]!
    to[3]!++
  }
  if (!inside[3] || !around[3]) return 255
  const [r, g, b] = [0, 1, 2].map((k) => inside[k]! / inside[3]! - around[k]! / around[3]!) as [number, number, number]
  const light = 0.3 * r + 0.59 * g + 0.11 * b
  return Math.hypot(light, 0.5 * Math.hypot(r - light, g - light, b - light))
}
