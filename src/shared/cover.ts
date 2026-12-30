import { z } from 'zod'
import { FONT, isShown, wrapCaption, type Box } from './draw.ts'
import { isTransition } from './fx.ts'
import { DEFAULT_TURN } from './paper/turn.ts'
import type { Context2D } from './sprite.ts'
import { FRONT, LensSchema, TimelineSceneSchema, type Clip, type TimelineScene } from './timeline.ts'
import type { View } from './camera.ts'

export const COVER = { width: 1280, height: 720 }
/** Khóa khung miệng của người được bảo há miệng. */
export const MOUTH = 'anh-bia'

export const COVER_COLORS = {
  vang: { name: 'Vàng', fill: '#ffd23f', edge: '#1b1712' },
  trang: { name: 'Trắng', fill: '#ffffff', edge: '#1b1712' },
  do: { name: 'Đỏ', fill: '#d92f23', edge: '#ffffff' },
  den: { name: 'Đen', fill: '#1b1712', edge: '#ffffff' },
} as const
export type CoverColor = keyof typeof COVER_COLORS
export const COVER_LOOKS = { vien: 'Chữ có viền', giay: 'Chữ trên dải giấy' } as const
export type CoverLook = keyof typeof COVER_LOOKS

/** `x`, `y` là tâm khối chữ, tính theo khung (0-1). `size` là cỡ chữ so với chiều cao khung. */
export const CoverTextSchema = z.object({
  text: z.string().trim().min(1).max(120), x: z.number().min(0).max(1).default(0.5), y: z.number().min(0).max(1).default(0.2), size: z.number().min(0.04).max(0.5).default(0.17),
  color: z.enum(Object.keys(COVER_COLORS) as [CoverColor, ...CoverColor[]]).default('vang'), look: z.enum(Object.keys(COVER_LOOKS) as [CoverLook, ...CoverLook[]]).default('vien'), rotate: z.number().min(-45).max(45).default(0),
})
export type CoverText = z.infer<typeof CoverTextSchema>
/** Chỗ đứng theo tọa độ của toàn cảnh, như `place` ở timeline: người lớn cao 0,5, chân ở 0,95. */
export const CoverPartSchema = z.strictObject({
  expression: z.string().optional(), talking: z.boolean().optional(), face: z.enum(['trai', 'thang', 'phai']).optional(),
  x: z.number().min(-1).max(2).optional(), y: z.number().min(-1).max(2).optional(), scale: z.number().min(0.02).max(4).optional(), rotate: z.number().min(-360).max(360).optional(), hidden: z.boolean().optional(),
})
export type CoverPart = z.infer<typeof CoverPartSchema>
export const CoverSchema = z.object({
  id: z.string(), name: z.string(),
  /** Lấy ở giây nào của video dài, lúc lấy. */
  at: z.number(),
  /** Bản chụp cảnh lúc lấy, và giây trong cảnh đó. */
  scene: TimelineSceneSchema, local: z.number(),
  view: LensSchema, parts: z.record(z.string(), CoverPartSchema), texts: z.array(CoverTextSchema),
  by: z.enum(['owner', 'agent']), /** Chủ kênh đã chỉnh hoặc chọn mẫu này: agent không đổi được. */ touched: z.boolean().optional(),
})
export type Cover = z.infer<typeof CoverSchema>
/** Một người, đồ vật hay hiệu ứng trong ảnh bìa. `box` tính theo khung (0-1). */
export interface CoverPartView { id: string; track: 'actor' | 'prop' | 'fx'; ref: string; name: string; expression?: string; talking: boolean; hidden: boolean; place?: { x: number; y: number; scale: number; rotate: number }; /** Đang ở trên đồ vật có id này: muốn dời thì dời đồ vật. */ on?: string; box?: Box }
export interface CoverView extends Pick<Cover, 'id' | 'name' | 'at' | 'view' | 'texts' | 'by'> { rev: number; version: string; owner: boolean; parts: CoverPartView[]; boxes: Box[]; missing: string[]; issues: string[] }

const newClip = (id: string, track: Clip['track'], start: number, more: Partial<Clip>): Clip => ({ id, track, start, duration: 1, auto: false, locked: [], kept: [], effects: [], ...more })

/** Giữ lại những gì đang thấy ở giây `local`; chữ, tiếng, camera và chuyển cảnh thì bỏ. */
export const freeze = (scene: TimelineScene, local: number): TimelineScene => ({
  ...structuredClone(scene), framed: true, removed: [], locked: [], kept: [],
  clips: structuredClone(scene.clips.filter((c) => isShown(c, local) && (c.track === 'background' || c.track === 'actor' || c.track === 'prop' || (c.track === 'fx' && !isTransition(c.ref))))),
})
export const lensOf = ({ x, y, zoom }: View) => ({ x, y, scale: zoom })

function changed(clip: Clip, { expression, face, x, y, scale, rotate }: CoverPart): Clip {
  const next = { ...clip }
  if (expression) next.expression = expression
  if (face) {
    delete next.faces
    delete next.attends
    if (face === 'thang') next.turn = FRONT
    else Object.assign(next, { turn: clip.turn && clip.turn !== FRONT ? clip.turn : DEFAULT_TURN, face })
  }
  if (x === undefined && y === undefined && scale === undefined && rotate === undefined) return next
  const from = clip.place ?? { x: 0.5, y: 0.95, scale: 0.5, rotate: 0, flip: false }
  next.place = { ...from, ...(x !== undefined && { x }), ...(y !== undefined && { y }), ...(scale !== undefined && { scale }), ...(rotate !== undefined && { rotate }) }
  // Đang đi thì dời cả quãng đường, để dáng bước vẫn y nguyên.
  const dx = next.place.x - from.x
  if (dx && clip.path) next.path = { ...clip.path, x: clip.path.x + dx }
  if (dx && clip.from) next.from = { ...clip.from, x: clip.from.x + dx }
  return next
}

/** Cảnh để vẽ: bản chụp cộng những gì đã chỉnh. */
export function sceneOf({ scene, local, view, parts }: Pick<Cover, 'scene' | 'local' | 'view' | 'parts'>): TimelineScene {
  const clips = scene.clips.filter((c) => !parts[c.id]?.hidden).map((c) => (parts[c.id] ? changed(c, parts[c.id]!) : c))
  const loud = clips.filter((c) => c.track === 'actor' && parts[c.id]?.talking)
  return {
    ...scene, tail: 0, clips: [
      newClip('camera', 'camera', 0, { duration: local + 1, shot: { size: 'toan', move: 'yen' }, place: { ...view, rotate: 0, flip: false } }), ...clips,
      // Luôn có một khối giọng, để cảnh đủ dài tới giây đang vẽ.
      newClip('im-lang', 'voice', local, {}), ...loud.map((c) => newClip(`mieng-${c.id}`, 'voice', local, { ref: MOUTH, speaker: c.ref })),
    ],
  }
}

const SPACE = { vien: 1.22, giay: 1.42 }
const MAX_WIDTH = 0.94
function layoutOf(ctx: Context2D, { text, size, look }: CoverText, width: number, height: number) {
  const px = size * height
  ctx.font = `700 ${px}px "${FONT}", sans-serif`
  const measure = (s: string) => ctx.measureText(s).width
  const lines = text.split('\n').flatMap((l) => wrapCaption(measure, l, width * MAX_WIDTH))
  const wide = lines.map(measure)
  const pad = px * (look === 'giay' ? 0.34 : 0.12)
  return { px, lines, wide, pad, step: px * SPACE[look], w: Math.max(0, ...wide) + pad * 2, h: lines.length * px * SPACE[look] }
}
/** Khung bao của khối chữ, theo khung hình (0-1), đã tính nghiêng. */
export function textBox(ctx: Context2D, t: CoverText, width: number, height: number): Box {
  const { w, h } = layoutOf(ctx, t, width, height)
  const a = (Math.abs(t.rotate) * Math.PI) / 180
  const [bw, bh] = [(w * Math.cos(a) + h * Math.sin(a)) / width, (w * Math.sin(a) + h * Math.cos(a)) / height]
  return { x: t.x - bw / 2, y: t.y - bh / 2, w: bw, h: bh }
}
export function drawCoverText(ctx: Context2D, t: CoverText, width: number, height: number): void {
  const { px, lines, wide, pad, step, h } = layoutOf(ctx, t, width, height)
  const { fill, edge } = COVER_COLORS[t.color]
  ctx.save()
  ctx.translate(t.x * width, t.y * height)
  ctx.rotate((t.rotate * Math.PI) / 180)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.lineJoin = 'round'
  const shade = (on: boolean) => {
    ctx.shadowColor = on ? 'rgba(0,0,0,0.5)' : 'rgba(0,0,0,0)'
    ctx.shadowBlur = on ? px * 0.08 : 0
    ctx.shadowOffsetY = on ? px * 0.05 : 0
  }
  lines.forEach((line, i) => {
    const middle = -h / 2 + (i + 0.5) * step
    const base = middle + px * 0.34
    if (t.look === 'giay') {
      const [half, tall, cut] = [wide[i]! / 2 + pad, step * 0.47, px * 0.07]
      shade(true)
      ctx.fillStyle = fill
      ctx.beginPath()
      // Cắt tay nên bốn góc không vuông hẳn; dòng chẵn lệch ngược dòng lẻ.
      const s = i % 2 ? -1 : 1
      for (const [x, y] of [[-half, -tall + s * cut], [half, -tall - s * cut], [half + cut, tall - s * cut * 0.5], [-half - cut, tall + s * cut * 0.5]] as const) ctx.lineTo(x, y)
      ctx.closePath()
      ctx.fill()
      shade(false)
      ctx.fillStyle = edge
      ctx.fillText(line, 0, base)
      return
    }
    ctx.strokeStyle = edge
    ctx.lineWidth = px * 0.24
    shade(true)
    ctx.strokeText(line, 0, base)
    shade(false)
    ctx.fillStyle = fill
    ctx.fillText(line, 0, base)
  })
  ctx.restore()
}

/** YouTube dán thời lượng video vào góc này. */
const BADGE = { x: 0.86, y: 0.88 }
/** Mặt nằm ở khoảng này của người, tính từ đỉnh mũ xuống; che ngần ấy phần là nhắc. */
const FACE = { top: 0.12, bottom: 0.42, hidden: 0.3 }

export function checkCover(texts: CoverText[], boxes: Box[], people: { name: string; box: Box }[] = []): string[] {
  const issues: string[] = []
  const words = texts.flatMap((t) => t.text.split(/\s+/)).length
  if (words > 7) issues.push(`Ảnh bìa đang có ${words} chữ. Lướt trên điện thoại chỉ kịp đọc chừng 3-5 chữ`)
  for (const [i, t] of texts.entries()) {
    const b = boxes[i]!
    if (t.size < 0.1) issues.push(`Chữ "${t.text}" nhỏ, thu xuống cỡ điện thoại sẽ khó đọc`)
    if (b.x + b.w > BADGE.x && b.y + b.h > BADGE.y) issues.push(`Chữ "${t.text}" nằm ở góc phải dưới, sẽ bị ô thời lượng của YouTube che`)
    if (b.x < -0.005 || b.y < -0.005 || b.x + b.w > 1.005 || b.y + b.h > 1.005) issues.push(`Chữ "${t.text}" bị tràn ra ngoài khung`)
    for (const { name, box } of people) {
      const [top, bottom] = [box.y + box.h * FACE.top, box.y + box.h * FACE.bottom]
      const w = Math.min(b.x + b.w, box.x + box.w) - Math.max(b.x, box.x)
      const h = Math.min(b.y + b.h, bottom) - Math.max(b.y, top)
      if (w > 0 && h > 0 && w * h > box.w * (bottom - top) * FACE.hidden) issues.push(`Chữ "${t.text}" che mặt ${name}`)
    }
  }
  return issues
}
