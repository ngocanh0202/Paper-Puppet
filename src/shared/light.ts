import { z } from 'zod'
import type { Context2D, Layers } from './sprite.ts'

/** Ánh sáng của cảnh. `wash` nhuộm cả người lẫn nền (nhân màu, `deep` là đậm nhạt), `edge` là bốn góc tối bao nhiêu, `air` là màu không khí phủ lên tờ nền xa. */
export const MOODS = {
  ngay: { name: 'Ban ngày', wash: '#fff6e0', deep: 0.3, edge: 0.06, air: '#e6efe6' },
  chieu: { name: 'Bình minh, hoàng hôn', wash: '#ffcf96', deep: 0.5, edge: 0.2, air: '#f5cf9c' },
  dem: { name: 'Đêm', wash: '#7f93d6', deep: 0.55, edge: 0.42, air: '#3b5277' },
  bao: { name: 'Giông bão', wash: '#aab6c6', deep: 0.6, edge: 0.28, air: '#8b969f' },
  lua: { name: 'Trời đỏ lửa', wash: '#ff9a6b', deep: 0.5, edge: 0.32, air: '#d2693f' },
  nha: { name: 'Trong nhà', wash: '#ffe2b4', deep: 0.5, edge: 0.3, air: '#e9d9b8' },
} as const
export type Mood = keyof typeof MOODS
export const LightSchema = z.enum(['ngay', 'chieu', 'dem', 'bao', 'lua', 'nha', 'khong'])
export type Light = z.infer<typeof LightSchema>

const SKY_MOOD: Record<string, Mood> = { 'binh-minh': 'chieu', 'hoang-hon': 'chieu', dem: 'dem', bao: 'bao', do: 'lua' }
/** Không khí của một nền làm từ bộ khung giấy. */
export const moodOf = ({ room, sky }: { room?: string; sky?: string }): Mood => (room && room !== 'khong' ? 'nha' : SKY_MOOD[sky ?? ''] ?? 'ngay')

/** Tờ xa nhạt về màu không khí bấy nhiêu. */
export const AIR = 0.13

const mix = (hex: string, deep: number) => [1, 3, 5].map((i) => Math.round(255 - (255 - parseInt(hex.slice(i, i + 2), 16)) * deep))
/** Nhuộm màu và làm tối góc bằng một tờ vẽ sẵn, nên mỗi khung chỉ tốn một lần dán. */
export function paintLight(ctx: Context2D, mood: Mood, width: number, height: number, layer: Layers): void {
  const page = layer(`sang:${mood}`, width, height, (c, w, h) => {
    const { wash, deep, edge } = MOODS[mood]
    c.fillStyle = `rgb(${mix(wash, deep).join(',')})`
    c.fillRect(0, 0, w, h)
    const far = Math.hypot(w, h) / 2
    const dark = c.createRadialGradient(w / 2, h / 2, far * 0.5, w / 2, h / 2, far)
    dark.addColorStop(0, 'rgba(20,14,10,0)')
    dark.addColorStop(1, `rgba(20,14,10,${edge})`)
    c.fillStyle = dark
    c.fillRect(0, 0, w, h)
  })
  ctx.save()
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'multiply'
  ctx.drawImage(page as unknown as CanvasImageSource, 0, 0, width, height)
  ctx.restore()
}

/** Bóng dưới chân: `x`, `y` là chỗ chân chạm đất, `half` là nửa bề ngang, `up` là đang cách đất bao nhiêu phần của mức mất hẳn bóng. */
export function footShadow(ctx: Context2D, x: number, y: number, half: number, up: number, alpha: number): void {
  const near = 1 - Math.min(1, Math.max(0, up))
  if (near * alpha <= 0.01) return
  const r = half * (0.6 + 0.4 * near)
  ctx.save()
  ctx.globalAlpha = alpha * near
  ctx.translate(x, y)
  ctx.scale(1, 0.16)
  const soft = ctx.createRadialGradient(0, 0, r * 0.35, 0, 0, r)
  soft.addColorStop(0, 'rgba(30,20,12,0.52)')
  soft.addColorStop(1, 'rgba(30,20,12,0)')
  ctx.fillStyle = soft
  ctx.fillRect(-r, -r, r * 2, r * 2)
  ctx.restore()
}
