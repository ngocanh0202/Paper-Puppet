import { drawBehind, drawCover, drawMark, drawTurn, joltAt } from './drawFx.ts'
import { drawPast, drawSign, yearPages } from './drawPast.ts'
import { NARRATOR } from './episode.ts'
import { FX, SIGN_TEXT, isFx, isPast, isPlaced, isTransition, type FxName } from './fx.ts'
import { nameKey } from './names.ts'
import type { Context2D, Layers, Sprite } from './sprite.ts'
import type { Gesture } from './paper/gesture.ts'
import { armsAt, drawPuppet as drawRig, type Puppet } from './puppet.ts'
import { FRONT, clipEnd, layoutTimes, type Clip, type Effect, type Place, type Timeline, type TimelineScene } from './timeline.ts'
import { MOUTH_FPS } from './voice.ts'

export const FONT = 'Be Vietnam Pro'
const PAPER = '#d9cdb4'
/** Phần khung luôn nhìn thấy: khung dọc bị giao diện Shorts và TikTok che trên và dưới. */
const SAFE = { wide: { side: 0.05, top: 0.05, bottom: 0.95 }, tall: { side: 0.05, top: 0.12, bottom: 0.8 } }

export interface Images { get(key: string): Sprite | undefined }
export interface FrameInput {
  timeline: Timeline
  images: Images
  /** Bộ rối theo `puppetKey`. Chưa có thì người đó dùng hình liền, tay đứng yên. */
  puppets?: Record<string, Puppet>
  /** Cử chỉ tự tạo, theo id. */
  gestures?: Record<string, Gesture>
  /** Khung miệng của bản thu đang dùng, theo id câu. */
  mouths: Record<string, string>
  /** Tên hiển thị của nhân vật, theo slug. */
  names: Record<string, string>
  width: number
  height: number
  draft: boolean
  /** Tờ phụ cho những hiệu ứng cần ghép nhiều lớp. */
  layer: Layers
}

export const isTurned = ({ track, turn }: Pick<Clip, 'track' | 'turn'>) => track === 'actor' && turn !== undefined && turn !== FRONT
export function imageKey(clip: Pick<Clip, 'track' | 'ref' | 'expression' | 'turn'>, mouth: 'open' | 'closed' = 'closed'): string | null {
  if (clip.track === 'background') return `bg:${nameKey(clip.ref ?? '')}`
  if (clip.track === 'prop') return `prop:${nameKey(clip.ref ?? '')}`
  return clip.track === 'actor' ? `actor:${clip.ref}:${clip.expression}${isTurned(clip) ? `@${clip.turn}` : ''}:${mouth}` : null
}
/** Khóa của bộ rối tay rời, chỉ có ở người đang có cử chỉ. */
export const puppetKey = (clip: Pick<Clip, 'track' | 'ref' | 'expression' | 'turn' | 'gestures'>): string | null =>
  (clip.track === 'actor' && clip.gestures?.length ? `puppet:${clip.ref}:${clip.expression}${isTurned(clip) ? `@${clip.turn}` : ''}` : null)
/** Nền và tờ mảnh rối thì dán nguyên; người và đạo cụ thì cắt viền, thêm bóng. */
export const isCutout = (key: string) => !key.startsWith('bg:') && !key.startsWith('puppet:')
/** Hình có bị lật ngang không. Người đang quay mặt thì theo hướng nhìn, còn lại theo nút lật. */
export const isFlipped = (clip: Pick<Clip, 'track' | 'turn' | 'face'>, { flip }: Pick<Place, 'flip'>) => (isTurned(clip) ? clip.face === 'trai' : flip)
/** Hình nhìn thẳng của cùng biểu cảm, dùng tạm khi hình quay chưa có. */
export const frontKey = (key: string) => (key.startsWith('actor:') ? key.replace(/@[^:]*/, '') : key)
export const imageKeys = ({ scenes }: Pick<Timeline, 'scenes'>): string[] => [...new Set(scenes.flatMap((s) =>
  s.clips.flatMap((c) => (c.track === 'actor' ? [imageKey(c)!, imageKey(c, 'open')!, ...(puppetKey(c) ? [puppetKey(c)!] : [])] : imageKey(c) ?? []))))]

const clamp = (v: number) => Math.min(1, Math.max(0, v))
const easeOut = (p: number) => 1 - (1 - p) ** 3

/** Ngả người bao nhiêu độ, và mất mấy giây để ngả ra hoặc đứng lại. */
const LEAN = { degrees: 12, seconds: 0.35 }
/** Ngả quá tay một chút rồi mới dừng, như tờ giấy bật. */
const overshoot = (p: number) => 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2
/** Ngả ra, giữ dáng, rồi đứng thẳng lại. Không đặt độ dài thì giữ tới hết khối. */
function leanAt(x: number, duration: number): number {
  const ramp = duration ? Math.min(LEAN.seconds, duration / 2) : LEAN.seconds
  const back = duration ? clamp((duration - x) / ramp) : 1
  return LEAN.degrees * overshoot(clamp(x / ramp)) * easeOut(back)
}

/** Dời (theo bề rộng và chiều cao khung), phóng, xoay (độ), độ rõ và bề ngang khi quay phắt (1 tới -1) của một khối ở giây `t` tính từ đầu khối. */
export function effectAt(effects: Effect[], t: number, clipSeconds: number): { dx: number; dy: number; scale: number; rotate: number; alpha: number; spin: number } {
  const out = { dx: 0, dy: 0, scale: 1, rotate: 0, alpha: 1, spin: 1 }
  for (const { name, start, duration } of effects) {
    const length = duration || Math.max(0.001, clipSeconds - start)
    const x = t - start
    const p = clamp(x / length)
    // Lên dần rồi xuống dần ở hai đầu để không giật.
    const active = x > 0 && x < length ? Math.min(1, x / 0.1, (length - x) / 0.1) : 0
    if (name === 'slide-left') out.dx -= (1 - easeOut(p)) * 0.8
    else if (name === 'slide-right') out.dx += (1 - easeOut(p)) * 0.8
    else if (name === 'slide-up') out.dy += 1 - easeOut(p)
    else if (name === 'fade-in') out.alpha *= p
    else if (name === 'fade-out') out.alpha *= 1 - p
    else if (name === 'lean-left') out.rotate -= leanAt(x, duration)
    else if (name === 'lean-right') out.rotate += leanAt(x, duration)
    // Như lật một tờ giấy; xong rồi thì giữ phía ngược lại.
    else if (name === 'spin') out.spin *= Math.cos(Math.PI * p)
    else if (name === 'zoom-in') out.scale *= 1 + 0.08 * p
    else if (name === 'zoom-out') out.scale *= 1.08 - 0.08 * p
    else if (name === 'bob') {
      out.dy -= Math.abs(Math.sin(x * Math.PI * 2.4)) * 0.014 * active
      out.rotate += Math.sin(x * Math.PI * 2.4) * 1.2 * active
    } else if (name === 'shake') {
      out.dx += Math.sin(x * 47) * 0.006 * active
      out.dy += Math.sin(x * 61) * 0.006 * active
    } else if (name === 'tilt') out.rotate += Math.sin((x * Math.PI * 2) / 1.6) * 4 * active
  }
  // Cộng trừ số thực để lại sai số cực nhỏ, và -0.
  out.dx ||= 0
  out.dy ||= 0
  out.rotate ||= 0
  return out
}

const isTall = ({ width, height }: { width: number; height: number }) => height > width
const TALL_SPLIT = { actor: 0.46, prop: 0.18, propY: 0.33 }
const PLACEHOLDER = { actor: 0.48, prop: 1 }
const aspect = (clip: Clip, images: Images) => {
  const box = images.get(imageKey(clip)!)?.box
  return box ? box.w / box.h : PLACEHOLDER[clip.track as 'actor'] ?? 1
}

/** Vị trí thật của một hình trong khung đang vẽ. Khung dọc tự xếp lại cho vừa bề ngang, trừ những gì đã chỉnh trong `tall`. */
export function placeOf(clip: Clip, scene: TimelineScene, input: Pick<FrameInput, 'images' | 'width' | 'height'>): Place {
  if (clip.track === 'fx') return fxPlace(clip, scene, input)
  const base = clip.place ?? (clip.track === 'background' || clip.track === 'caption'
    ? { x: 0.5, y: 0.5, scale: 1, rotate: 0, flip: false } : { x: 0.5, y: 0.95, scale: 0.5, rotate: 0, flip: false })
  if (!isTall(input)) return base
  if (clip.track !== 'actor' && clip.track !== 'prop') return { ...base, ...clip.tall }
  const x = (c: Clip) => c.place?.x ?? 0.5
  // Một người bị cắt thành nhiều khối nối nhau vẫn chỉ chiếm một chỗ.
  const row: Clip[][] = []
  for (const c of scene.clips.filter((o) => o.track === clip.track).sort((a, b) => x(a) - x(b) || (a.id < b.id ? -1 : 1))) {
    const same = row.find((spot) => spot[0]!.ref === c.ref && spot.every((o) => clipEnd(o) <= c.start + 0.001 || clipEnd(c) <= o.start + 0.001))
    if (same) same.push(c)
    else row.push([c])
  }
  const has = (track: Clip['track']) => scene.clips.some((c) => c.track === track)
  const slot = 1 / row.length
  // Có cả người lẫn đạo cụ thì đạo cụ nằm phía trên, người thấp lại, để không che nhau.
  const mixed = clip.track === 'prop' ? has('actor') : has('prop')
  const want = clip.track === 'actor' ? Math.min(base.scale * 0.92, mixed ? TALL_SPLIT.actor : 1) : Math.min(base.scale * 0.6, TALL_SPLIT.prop)
  const widest = (slot * 0.9 * input.width) / (aspect(clip, input.images) * input.height)
  return { ...base, x: (row.findIndex((spot) => spot.includes(clip)) + 0.5) * slot, y: mixed && clip.track === 'prop' ? TALL_SPLIT.propY : SAFE.tall.bottom, scale: Math.min(want, widest), ...clip.tall }
}

type Sizes = Pick<FrameInput, 'images' | 'width' | 'height'>
const layerOf = (c: Clip) => c.layer ?? (c.track === 'actor' ? 20 : 10)
const isShown = (c: Clip, t: number) => t >= c.start - 1e-6 && t < clipEnd(c)
/** Người mà hiệu ứng nhấn vào lúc `t`: đúng người được chỉ, không có thì người đứng trước nhất. */
function targetOf(who: string | undefined, scene: TimelineScene, t: number): Clip | undefined {
  const actors = scene.clips.filter((c) => c.track === 'actor' && isShown(c, t)).sort((a, b) => layerOf(b) - layerOf(a))
  return actors.find((c) => c.ref === who) ?? actors[0]
}
/** Chỗ mặc định của hiệu ứng, tính theo người nó nhấn vào. */
function fxPlace(clip: Clip, scene: TimelineScene, input: Sizes): Place {
  const { width, height } = input
  const safe = isTall(input) ? SAFE.tall : SAFE.wide
  const target = targetOf(clip.who, scene, clip.start)
  const body = target ? boundsOf(target, scene, input) : { x: width * 0.4, y: height * 0.35, w: width * 0.2, h: height * 0.6 }
  const h = body.h / height
  const top = body.y / height
  const x = (body.x + body.w / 2) / width
  const auto = { x, y: 0.5, scale: 1, rotate: 0, flip: false }
  if (clip.ref === 'cham-hoi' || clip.ref === 'bong-den') {
    auto.scale = Math.max(0.12, Math.min(0.42 * h, 0.36, (0.34 * width) / height))
    const half = (auto.scale * height) / width / 2
    const aside = (0.4 * body.h) / width
    const room = top + 0.02 - safe.top
    auto.y = Math.max(safe.top + auto.scale, top + 0.2 * h)
    const others = scene.clips.filter((c) => c.track === 'actor' && c.ref !== target?.ref && isShown(c, clip.start)).map((c) => placeOf(c, scene, input).x)
    if (x + aside + half <= 1 - safe.side && !others.some((o) => o > x && o - x < aside * 2.8)) auto.x = x + aside
    else if (room >= 0.12) {
      // Bên cạnh hết chỗ hoặc sát người khác thì nằm ngay trên đầu, để khỏi lẫn sang người kia.
      auto.scale = Math.min(auto.scale, room)
      auto.y = top + 0.02
    } else auto.x = x - aside
    const edge = (auto.scale * height) / width / 2 + safe.side
    auto.x = Math.max(edge, Math.min(1 - edge, auto.x))
  } else if (clip.ref === 'sao-choang') Object.assign(auto, { scale: 0.84 * h, y: top + 0.52 * h })
  else if (clip.ref === 'tia-sang') auto.y = top + 0.35 * h + 0.5
  else Object.assign(auto, { x: clip.who && target ? x : 0.5, y: safe.bottom, scale: (0.45 * Math.min(width, height)) / height })
  return { ...auto, ...(isTall(input) ? clip.tall : clip.place) }
}

/** Khung chữ nhật (điểm ảnh) mà hình chiếm, chưa tính xoay. Trang dùng để bắt chuột. */
export function boundsOf(clip: Clip, scene: TimelineScene, input: Pick<FrameInput, 'images' | 'width' | 'height'>) {
  const place = placeOf(clip, scene, input)
  const h = place.scale * input.height
  const w = h * aspect(clip, input.images)
  return { x: place.x * input.width - w / 2, y: place.y * input.height - h, w, h }
}

function isSpeaking(clip: Clip, scene: TimelineScene, mouths: FrameInput['mouths'], t: number): boolean {
  return scene.clips.some((v) => {
    if (v.track !== 'voice' || v.speaker !== clip.ref || t < v.start || t >= v.start + v.duration) return false
    const frame = Math.floor((t - v.start + (v.offset ?? 0)) * MOUTH_FPS)
    const mouth = mouths[v.ref ?? '']
    // Chưa có giọng: mấp máy đều để xem nháp.
    return mouth === undefined ? frame % 4 < 2 : mouth[frame] === '1'
  })
}

export function wrapCaption(measure: (s: string) => number, text: string, maxWidth: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line && measure(`${line} ${word}`) <= maxWidth) {
      line += ` ${word}`
      continue
    }
    if (line) lines.push(line)
    line = word
    while (measure(line) > maxWidth && line.length > 1) {
      let fit = line.length - 1
      while (fit > 1 && measure(line.slice(0, fit)) > maxWidth) fit--
      lines.push(line.slice(0, fit))
      line = line.slice(fit)
    }
  }
  return line ? [...lines, line] : lines
}

const captionSize = (clip: Clip, width: number, height: number) => Math.round((height > width ? width * 0.066 : height * 0.052) * (clip.size ?? 1))
const captionFont = (px: number) => `700 ${px}px "${FONT}", sans-serif`

/** Chia chữ thành các lượt tối đa 2 dòng; mỗi lượt hiện lâu theo số chữ của nó. Giờ tính từ đầu khối. */
export function captionPages(ctx: Context2D, clip: Clip, width: number, height: number): { lines: string[]; start: number; end: number }[] {
  ctx.font = captionFont(captionSize(clip, width, height))
  const lines = wrapCaption((s) => ctx.measureText(s).width, clip.text ?? '', width * (height > width ? 0.84 : 0.78))
  const pages = Array.from({ length: Math.ceil(lines.length / 2) }, (_, i) => lines.slice(i * 2, i * 2 + 2))
  const words = (page: string[]) => page.join(' ').split(' ').length
  const total = pages.reduce((n, p) => n + words(p), 0)
  let seen = 0
  return pages.map((page) => {
    const start = (seen / total) * clip.duration
    seen += words(page)
    return { lines: page, start, end: (seen / total) * clip.duration }
  })
}

function drawCaption(ctx: Context2D, clip: Clip, input: FrameInput, t: number, alpha: number): void {
  const { width, height, names } = input
  const page = captionPages(ctx, clip, width, height).find((p) => t < p.end + 1e-6)
  if (!page) return
  const px = captionSize(clip, width, height)
  const safe = isTall(input) ? SAFE.tall : SAFE.wide
  // Vị trí của khung ngang không dùng được cho khung dọc: nó có thể rơi vào chỗ bị giao diện Shorts che.
  const place = isTall(input) ? clip.tall : clip.place
  const lineHeight = px * 1.28
  const x = (place?.x ?? 0.5) * width
  // Chừa chỗ cho đuôi chữ và viền, để không chạm mép vùng an toàn.
  const bottom = (place?.y ?? safe.bottom) * height - px * 0.42
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.lineJoin = 'round'
  const write = (text: string, y: number, color: string) => {
    ctx.strokeStyle = '#1b1712'
    ctx.strokeText(text, x, y)
    ctx.fillStyle = color
    ctx.fillText(text, x, y)
  }
  ctx.lineWidth = px * 0.2
  page.lines.forEach((line, i) => write(line, bottom - (page.lines.length - 1 - i) * lineHeight, '#ffffff'))
  const name = clip.speaker && clip.speaker !== NARRATOR ? names[clip.speaker] ?? clip.speaker : ''
  if (name) {
    ctx.font = captionFont(Math.round(px * 0.62))
    ctx.lineWidth = px * 0.14
    write(name, bottom - page.lines.length * lineHeight, '#ffd76a')
  }
  ctx.restore()
}

const TINTS = ['#8a9a8c', '#a08a78', '#7f8ea3', '#a3917f', '#8d8399', '#94996f']
const tint = (name: string) => TINTS[[...name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7) % TINTS.length]!

/** Chữ nhỏ dần tới khi vừa bề ngang. */
function label(ctx: Context2D, text: string, x: number, y: number, maxWidth: number, px: number): void {
  ctx.font = `600 ${px}px "${FONT}", sans-serif`
  const width = ctx.measureText(text).width
  if (width > maxWidth) ctx.font = `600 ${Math.max(6, Math.floor((px * maxWidth) / width))}px "${FONT}", sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, x, y)
}

/** Khung thế chỗ cho hình chưa có, vẽ quanh gốc tọa độ là chân hình. */
function placeholder(ctx: Context2D, clip: Clip, name: string, w: number, h: number, open: boolean): void {
  ctx.fillStyle = tint(clip.ref ?? '')
  ctx.strokeStyle = '#2b2620'
  ctx.lineWidth = Math.max(1, h * 0.008)
  if (clip.track === 'prop') {
    ctx.fillRect(-w / 2, -h, w, h)
    ctx.fillStyle = '#2b2620'
    return label(ctx, name, 0, -h / 2, w * 0.92, h * 0.16)
  }
  const head = w * 0.36
  ctx.beginPath()
  ctx.moveTo(-w * 0.3, -h + head * 1.8)
  ctx.lineTo(w * 0.3, -h + head * 1.8)
  ctx.lineTo(w * 0.42, 0)
  ctx.lineTo(-w * 0.42, 0)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(0, -h + head, head, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#2b2620'
  for (const x of [-0.35, 0.35]) {
    ctx.beginPath()
    ctx.arc(x * head, -h + head * 0.85, head * 0.09, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.beginPath()
  ctx.ellipse(0, -h + head * 1.4, head * 0.24, head * (open ? 0.2 : 0.03), 0, 0, Math.PI * 2)
  ctx.fill()
  label(ctx, name, 0, -h * 0.45, w * 0.6, h * 0.06)
  if (clip.expression) label(ctx, clip.expression, 0, -h * 0.36, w * 0.5, h * 0.045)
}

function missing(clip: Clip, names: FrameInput['names']): Error {
  const what = clip.track === 'background' ? 'nền' : clip.track === 'prop' ? 'đạo cụ' : `biểu cảm "${clip.expression}" của`
  return new Error(`Thiếu hình đã duyệt: ${what} "${names[clip.ref ?? ''] ?? clip.ref}"`)
}

function drawBackground(ctx: Context2D, clip: Clip, scene: TimelineScene, input: FrameInput, t: number): void {
  const { width, height, images, draft } = input
  const { dx, dy, scale, rotate, alpha } = effectAt(clip.effects, t, clip.duration)
  const sprite = images.get(imageKey(clip)!)
  if (!sprite && !draft) throw missing(clip, input.names)
  const place = placeOf(clip, scene, input)
  ctx.save()
  ctx.globalAlpha = alpha
  if (sprite) {
    // Rung thì phóng thêm một chút để không lộ mép.
    const zoom = Math.max(width / sprite.width, height / sprite.height) * scale * place.scale * (1 + 2.2 * Math.max(Math.abs(dx), Math.abs(dy)))
    ctx.translate((place.x + dx) * width, (place.y + dy) * height)
    ctx.rotate(((place.rotate + rotate) * Math.PI) / 180)
    ctx.scale(place.flip ? -zoom : zoom, zoom)
    ctx.drawImage(sprite.source, -sprite.width / 2, -sprite.height / 2)
  } else {
    ctx.fillStyle = tint(clip.ref ?? '')
    ctx.globalAlpha = alpha * 0.55
    ctx.fillRect(0, 0, width, height)
    ctx.globalAlpha = alpha
    ctx.fillStyle = '#2b2620'
    label(ctx, `Nền: ${clip.ref}`, width / 2, height * (isTall(input) ? 0.17 : 0.1), width * 0.8, Math.min(width, height) * 0.04)
  }
  ctx.restore()
}

const PUPPET_PAGE = 40
function drawPuppet(ctx: Context2D, clip: Clip, scene: TimelineScene, input: FrameInput, t: number, sceneT: number): void {
  const { width, height, images, draft, names } = input
  const { dx, dy, scale, rotate, alpha, spin } = effectAt(clip.effects, t, clip.duration)
  if (alpha <= 0) return
  const open = clip.track === 'actor' && isSpeaking(clip, scene, input.mouths, sceneT)
  const sprite = images.get(imageKey(clip, open ? 'open' : 'closed')!)
  if (!sprite && !draft) throw missing(clip, names)
  const place = placeOf(clip, scene, input)
  const h = place.scale * scale * height
  const stand = (on: Context2D) => {
    on.save()
    on.translate((place.x + dx) * width, (place.y + dy) * height)
    on.rotate(((place.rotate + rotate) * Math.PI) / 180)
  }
  const key = puppetKey(clip)
  const puppet = key ? input.puppets?.[key] : undefined
  const sheet = puppet && images.get(key!)
  if (sprite && puppet && sheet) {
    const { box } = sprite
    const k = h / box.h
    const pad = (sprite.width - puppet.width) / 2
    // Đang mờ dần thì ráp xong trên tờ phụ rồi mới dán, để không nhìn xuyên qua các mảnh.
    const page = alpha < 1 ? input.layer(PUPPET_PAGE, width, height) : null
    const on = page ? page.getContext('2d')! : ctx
    stand(on)
    on.scale((isFlipped(clip, place) ? -k : k) * spin, k)
    // Đặt trùng khít với hình liền, nên cỡ và chỗ đứng không đổi.
    on.translate(pad - (box.x + box.w / 2) - puppet.view.x * puppet.scale, pad - (box.y + box.h) - puppet.view.y * puppet.scale)
    on.scale(puppet.scale, puppet.scale)
    drawRig(on, sheet, puppet, armsAt(puppet, clip.gestures!, input.gestures, t, clip.duration), open)
    on.restore()
    if (page) {
      ctx.save()
      ctx.globalAlpha = alpha
      ctx.drawImage(page as unknown as CanvasImageSource, 0, 0, width, height)
      ctx.restore()
    }
    return
  }
  stand(ctx)
  ctx.globalAlpha = alpha
  if (sprite) {
    const { box } = sprite
    const k = h / box.h
    ctx.scale((isFlipped(clip, place) ? -k : k) * spin, k)
    ctx.drawImage(sprite.source, -(box.x + box.w / 2), -(box.y + box.h))
  } else {
    ctx.scale(Math.abs(spin), 1)
    placeholder(ctx, clip, names[clip.ref ?? ''] ?? clip.ref ?? '', h * PLACEHOLDER[clip.track as 'actor'], h, open)
  }
  ctx.restore()
}

type FxPass = 'behind' | 'cover' | 'mark'
function drawFx(ctx: Context2D, clip: Clip, scene: TimelineScene, input: FrameInput, local: number, pass: FxPass): void {
  const { width, height } = input
  const name = clip.ref as FxName
  if (FX[name].group === 'past') return
  const t = local - clip.start
  if (!isPlaced(name)) {
    if (pass === 'cover') drawCover(ctx, name, FX[name].seconds ? t : local, width, height)
    return
  }
  if (pass === 'cover') return
  const place = placeOf(clip, scene, input)
  const size = place.scale * height
  const target = targetOf(clip.who, scene, local)
  // Chưa ai đặt chỗ thì đi theo người đó khi họ trượt hoặc nhún.
  const follow = target && !(isTall(input) ? clip.tall : clip.place) && (name !== 'khoi' || clip.who) ? effectAt(target.effects, local - target.start, target.duration) : { dx: 0, dy: 0 }
  ctx.save()
  ctx.translate((place.x + follow.dx) * width, (place.y + follow.dy) * height)
  ctx.rotate((place.rotate * Math.PI) / 180)
  if (pass === 'behind') drawBehind(ctx, name, t, clip.duration, size, Math.max(width, height) * 1.3 * place.scale)
  else {
    // Dấu "!?" lật ngược thì không đọc được.
    if (place.flip && name !== 'cham-hoi') ctx.scale(-1, 1)
    drawMark(ctx, name, t, clip.duration, size, FONT)
  }
  ctx.restore()
}

const pastOf = (scene: TimelineScene, t: number) => scene.clips.find((c) => c.track === 'fx' && isPast(c.ref) && isShown(c, t))

/** Vẽ một cảnh, chưa có chữ và chưa chuyển cảnh. */
function drawScene(ctx: Context2D, scene: TimelineScene, input: FrameInput, local: number): void {
  const { width, height } = input
  const clips = scene.clips.filter((c) => isShown(c, local))
  const fx = clips.filter((c) => c.track === 'fx' && isFx(c.ref) && !isTransition(c.ref))
  ctx.save()
  ctx.globalAlpha = 1
  ctx.fillStyle = PAPER
  ctx.fillRect(0, 0, width, height)
  const jolt = fx.reduce((sum, c) => sum + (c.ref === 'khoi' ? joltAt(local - c.start) : 0), 0)
  if (jolt) {
    // Rung thì phóng thêm một chút để không lộ mép.
    const zoom = 1 + 2.2 * Math.abs(jolt)
    ctx.translate((0.5 + jolt) * width, 0.5 * height)
    ctx.scale(zoom, zoom)
    ctx.translate(-0.5 * width, -0.5 * height)
  }
  const pass = (on: Context2D, name: FxPass) => { for (const c of fx) drawFx(on, c, scene, input, local, name) }
  const back = (on: Context2D) => {
    for (const c of clips) if (c.track === 'background') drawBackground(on, c, scene, input, local - c.start)
    pass(on, 'behind')
  }
  const puppets = (on: Context2D) => {
    for (const c of clips.filter((x) => x.track === 'actor' || x.track === 'prop').sort((a, b) => layerOf(a) - layerOf(b))) {
      drawPuppet(on, c, scene, input, local - c.start, local)
    }
  }
  const front = (on: Context2D) => {
    pass(on, 'cover')
    pass(on, 'mark')
  }
  const past = pastOf(scene, local)
  if (past) drawPast(ctx, past.ref as FxName, local, width, height, { back, puppets, front }, input.layer)
  else for (const draw of [back, puppets, front]) draw(ctx)
  ctx.restore()
  // Bảng nằm trên cùng nên không bị ố theo hình.
  const sign = fx.find((c) => c.ref === 'bang-gio')
  if (sign) drawSign(ctx, sign.text?.trim() || SIGN_TEXT, local - sign.start, sign.duration, width, height, isTall(input) ? SAFE.tall.top : 0, FONT)
}

const turnOf = (scene: TimelineScene) => scene.clips.find((c) => c.track === 'fx' && isTransition(c.ref))
/** Các cảnh cần có hình để vẽ khoảng từ giây `from` tới `to`: đang chuyển cảnh thì cần cả cảnh trước. */
export function scenesNear(timeline: Timeline, from: number, to: number): TimelineScene[] {
  const times = layoutTimes(timeline)
  const seen = timeline.scenes.map((_, i) => times[i]!.start <= to + 1e-6 && times[i]!.start + times[i]!.seconds > from - 0.01)
  return timeline.scenes.filter((_, i) => {
    const next = timeline.scenes[i + 1]
    const turn = next && seen[i + 1] && turnOf(next)
    return seen[i] || (turn && times[i + 1]!.start + clipEnd(turn) > from - 0.01)
  })
}

/** Vẽ một khung hình ở giây `t`. Cùng đầu vào luôn cho cùng hình: không dùng đồng hồ hay số ngẫu nhiên. */
export function drawFrame(ctx: Context2D, input: FrameInput, t: number): void {
  const { timeline, width, height, draft } = input
  ctx.globalAlpha = 1
  ctx.fillStyle = PAPER
  ctx.fillRect(0, 0, width, height)
  const times = layoutTimes(timeline)
  const index = Math.max(0, times.findLastIndex((x) => x.start <= t + 1e-6))
  const scene = timeline.scenes[index]
  if (scene) {
    const { start, seconds } = times[index]!
    const local = Math.max(0, Math.min(t - start, seconds - 0.001))
    drawScene(ctx, scene, input, local)
    const turn = turnOf(scene)
    if (turn && isShown(turn, local)) {
      const last = timeline.scenes[index - 1]
      const end = last && times[index - 1]!.seconds - 0.001
      // Cảnh trước là quá khứ mà cảnh này thì không: đang trở về.
      const back = Boolean(last && pastOf(last, end!) && !pastOf(scene, local))
      const went = back ? timeline.scenes.slice(0, index).flatMap((s) => s.clips).findLast((c) => c.track === 'fx' && c.ref === 'lat-nam')?.text : undefined
      const face = last && targetOf(undefined, last, end!)
      const body = face && boundsOf(face, last, input)
      drawTurn(ctx, turn.ref as FxName, (local - turn.start) / turn.duration, {
        width, height, focus: body ? { x: body.x + body.w / 2, y: body.y + body.h * 0.22 } : { x: width / 2, y: height / 2 },
        before: (on = ctx) => {
          if (last) return drawScene(on, last, input, end!)
          on.fillStyle = PAPER
          on.fillRect(0, 0, width, height)
        },
        now: (on = ctx) => drawScene(on, scene, input, local),
        back, pages: turn.ref === 'lat-nam' ? yearPages(turn.text ?? went, back && turn.text === undefined) : [],
        layer: input.layer, t: local - turn.start, font: FONT,
      })
    }
    for (const c of scene.clips) if (c.track === 'caption' && isShown(c, local)) drawCaption(ctx, c, input, local - c.start, effectAt(c.effects, local - c.start, c.duration).alpha)
  }
  if (draft) {
    const px = Math.round(Math.min(width, height) * 0.04)
    ctx.save()
    ctx.globalAlpha = 0.75
    ctx.fillStyle = '#b3261e'
    ctx.font = `700 ${px}px "${FONT}", sans-serif`
    ctx.textAlign = 'right'
    ctx.textBaseline = 'top'
    ctx.fillText('NHÁP', width - px, isTall(input) ? height * SAFE.tall.top : px)
    ctx.restore()
  }
}
