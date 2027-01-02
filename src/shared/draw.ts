import { drawBehind, drawCover, drawFire, drawStrike, drawMark, drawTurn, joltAt } from './drawFx.ts'
import { drawPast, drawSign, yearPages } from './drawPast.ts'
import { lifeAt } from './alive.ts'
import { NARRATOR } from './episode.ts'
import { FX, SIGN_TEXT, isAct, isFx, isPast, isPlaced, isStrike, isTransition, type FxName } from './fx.ts'
import { blowAt, boutOf, brokenAt, hitSpot, moveOf } from './fight.ts'
import { actAt, fireAt, topLayer } from './acts.ts'
import { burning } from './flame.ts'
import { drawGait, gaitKey } from './gait.ts'
import { AIR, MOODS, footShadow, paintLight, type Mood } from './light.ts'
import { isBlinking } from './motion.ts'
import { BEHIND } from './paper/turn.ts'
import { GROUND } from './paper/legs.ts'
import { poseNow, stanceAt } from './paper/stance.ts'
import { ADULT, WHOLE, backdropWidth, cameraAt, pathAt, shoulderOf, strideAt, toScreen, toWorld, type View } from './camera.ts'
import { PLACEHOLDER, SAFE, TALL_CAPTION, aspect, facingAt, imageKey, isFlipped, isShown, isTall, isTurned, layerOf, lieAt, mountFlip, mountOf, puppetKey, riderOf, seatFor, sheetKeys, standOf, type Images, type Sizes } from './layout.ts'
import { sameProp } from './seats.ts'
import type { Context2D, Layers, Sprite } from './sprite.ts'
import { TALK, type Gesture } from './paper/gesture.ts'
import { armsAt, drawPuppet as drawRig, drawShards, type Puppet } from './puppet.ts'
import { clipEnd, layoutTimes, type Clip, type Effect, type Place, type Timeline, type TimelineScene } from './timeline.ts'
import { MOUTH_FPS } from './voice.ts'

export * from './layout.ts'

export const FONT = 'Be Vietnam Pro'
const PAPER = '#d9cdb4'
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
  faces?: Sizes['faces']
  /** Không khí của từng nền, theo khóa hình. Nền không lắp từ bộ khung thì không có. */
  moods?: Record<string, Mood>
  width: number
  height: number
  draft: boolean
  /** Cảnh đang chỉnh camera: vẽ nguyên cảnh, không qua camera. */
  whole?: string
  /** Chỉ vẽ những khối này trên tờ trong suốt (`chosen`), hoặc mọi thứ trừ chúng. Ảnh bìa dùng để đặt ánh sáng riêng cho từng lớp. */
  only?: { ids: ReadonlySet<string>; chosen: boolean }
  /** Tờ phụ cho những hiệu ứng cần ghép nhiều lớp. */
  layer: Layers
}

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
    } else if (name === 'nhay-cang') {
      out.dy -= Math.abs(Math.sin(x * Math.PI * 2.2)) * 0.07 * active
      out.rotate += Math.sin(x * Math.PI * 2.2) * 6 * active
    } else if (name === 'shake') {
      out.dx += Math.sin(x * 47) * 0.006 * active
      out.dy += Math.sin(x * 61) * 0.006 * active
    } else if (name === 'bap-bung' && x >= 0 && x < length) {
      const beat = Math.floor(x * 8)
      out.scale *= 1 + Math.sin(beat * 2.4) * 0.07
      out.rotate += Math.sin(beat * 3.7 + 1) * 4
    } else if (name === 'tilt') out.rotate += Math.sin((x * Math.PI * 2) / 1.6) * 4 * active
  }
  // Cộng trừ số thực để lại sai số cực nhỏ, và -0.
  out.dx ||= 0
  out.dy ||= 0
  out.rotate ||= 0
  return out
}

/** Vị trí của một khối trong cảnh, chưa qua camera. */
export const placeOf = (clip: Clip, scene: TimelineScene, input: Sizes, t = clip.start): Place => (clip.track === 'fx' ? fxPlace(clip, scene, input, t) : standOf(clip, scene, input))
/** Đã dời bao nhiêu ở giây `t` của cảnh. Đồ vật thì trượt đều, không nhún theo bước chân. */
export const movedAt = (clip: Clip, t: number, tall = false) => {
  if (clip.track !== 'actor' && clip.track !== 'prop') return { dx: 0, dy: 0, rotate: 0 }
  const way = pathAt(clip, t - clip.start, tall)
  return clip.track === 'actor' ? way : { dx: way.dx, dy: 0, rotate: 0 }
}
const moved = (clip: Clip, t: number, input: Sizes) => movedAt(clip, t, isTall(input))

/** Người mà hiệu ứng nhấn vào lúc `t`: đúng người được chỉ, không có thì người đứng trước nhất. */
function targetOf(who: string | undefined, scene: TimelineScene, t: number): Clip | undefined {
  const actors = scene.clips.filter((c) => c.track === 'actor' && isShown(c, t)).sort((a, b) => layerOf(b) - layerOf(a))
  return actors.find((c) => c.ref === who) ?? actors[0]
}
/** Thứ bị nước bắn vào: người hoặc đạo cụ. */
const splashed = (clip: Clip, scene: TimelineScene, t: number): Clip | undefined =>
  scene.clips.find((c) => c.track === 'prop' && isShown(c, t) && sameProp(c.ref, clip.who)) ?? (clip.who ? targetOf(clip.who, scene, t) : undefined)
/** Đồ vật thấp hơn chừng này của một người lớn thì nước bắn lên từ miệng nó, như cái bát. */
const LOW = 0.45
/** Dấu dán trên mặt: khuôn mặt chiếm bấy nhiêu bề ngang khung bao của dấu, lông mày cách đáy khung bao bấy nhiêu. */
const FACE_SHARE = 0.85
const BROW = 0.96
/** Khung mặt trên màn hình. `body` là khung của cả người trên màn hình. Quay sang bên thì mặt lệch theo. */
function faceOn(clip: Clip, body: Box, scene: TimelineScene, input: Sizes, t: number): Box | undefined {
  const face = input.faces?.[clip.ref ?? '']
  const sprite = face && input.images.get(imageKey(clip)!)
  if (!face || !sprite) return undefined
  // Hình đã nạp có viền trống 3% quanh hình gốc.
  const pad = (sprite.height * 0.03) / 1.06
  const { box } = sprite
  const [kx, ky] = [body.w / box.w, body.h / box.h]
  const facing = facingAt(clip, t - clip.start)
  const now = { ...clip, ...facing, ...facing.head }
  const left = (face.x + pad - box.x) * kx
  const x = isFlipped(now, standOf(clip, scene, input)) ? body.w - left - face.w * kx : left
  const lean = isTurned(now) ? (now.face === 'trai' ? -1 : 1) * 0.03 * face.w * kx : 0
  return { x: body.x + x + lean, y: body.y + (face.y + pad - box.y) * ky, w: face.w * kx, h: face.h * ky }
}
/** Người cúi, ngã thì đầu quay quanh hông bao nhiêu độ, và hông ở đâu trên màn hình trước và sau khi hạ xuống. */
function tiltOf(clip: Clip, body: Box, scene: TimelineScene, input: Sizes, t: number): { angle: number; x: number; from: number; to: number } | undefined {
  const now = { ...clip, ...facingAt(clip, t - clip.start) }
  const puppet = input.puppets?.[puppetKey(now) ?? '']
  const sprite = input.images.get(imageKey(now)!)
  if (!puppet?.body.legs || !sprite || mountOf(clip, scene)) return undefined
  const { legs, turned } = puppet.body
  const { tilt, lift } = stanceAt(legs, clip.poses, t - clip.start, turned, false)
  const unit = (puppet.scale * body.h) / sprite.box.h
  const bottom = body.y + body.h
  return { angle: tilt * (isFlipped(now, standOf(clip, scene, input)) ? -1 : 1), x: body.x + body.w / 2, from: bottom - (GROUND - legs.y) * unit, to: bottom - lift * unit }
}
/** Chỗ mặc định của hiệu ứng, tính theo người nó nhấn vào. `t` là lúc đang vẽ: dấu dán trên mặt thì đi theo cái đầu. */
function fxPlace(clip: Clip, scene: TimelineScene, input: Sizes, t: number): Place {
  const { width, height } = input
  if (clip.ref === 'nuoc-ban') {
    const hit = splashed(clip, scene, clip.start)
    const b = hit && boundsOf(hit, scene, input, clip.start)
    // So bằng cỡ ở khung ngang: khung dọc ép vật to nhỏ lại cho vừa bề ngang, nhưng núi vẫn là núi.
    const low = hit?.track === 'prop' && (hit.place?.scale ?? 1) < LOW * ADULT
    const auto = b ? { x: (b.x + b.w / 2) / width, y: (b.y + b.h * (low ? 0.1 : 1)) / height, scale: (low ? Math.max(b.h, b.w * 0.5) : Math.min(b.h, b.w) * 0.6) / height } : { x: 0.5, y: 0.95, scale: 0.25 }
    return { ...auto, rotate: 0, flip: false, ...(isTall(input) ? clip.tall : clip.place) }
  }
  const safe = isTall(input) ? SAFE.tall : SAFE.wide
  const target = targetOf(clip.who, scene, clip.start)
  // Tính trên khung hình đã qua camera, để dấu không bị đẩy ra ngoài khung.
  const view = cameraAt(scene, input, clip.start)
  const body = target ? screenBox(boundsOf(target, scene, input, clip.start), view, input) : { x: width * 0.4, y: height * 0.35, w: width * 0.2, h: height * 0.6 }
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
    const others = scene.clips.filter((c) => c.track === 'actor' && c.ref !== target?.ref && isShown(c, clip.start)).map((c) => toScreen(standOf(c, scene, input), view).x)
    if (x + aside + half <= 1 - safe.side && !others.some((o) => o > x && o - x < aside * 2.8)) auto.x = x + aside
    else if (room >= 0.12) {
      // Bên cạnh hết chỗ hoặc sát người khác thì nằm ngay trên đầu, để khỏi lẫn sang người kia.
      auto.scale = Math.min(auto.scale, room)
      auto.y = top + 0.02
    } else auto.x = x - aside
    const edge = (auto.scale * height) / width / 2 + safe.side
    auto.x = Math.max(edge, Math.min(1 - edge, auto.x))
  } else if (clip.ref === 'sao-choang') {
    Object.assign(auto, { scale: 0.84 * h, y: top + 0.52 * h })
    // Vòng sao nằm ở mép trên khung của dấu. Người nằm, ngã thì vòng sao theo cái đầu đã đổi chỗ, mà vẫn nằm ngang.
    const lean = target && tiltOf(target, body, scene, input, t)
    if (lean?.angle) {
      const a = (lean.angle * Math.PI) / 180
      const [dx, dy] = [auto.x * width - lean.x, (top + 0.1 * h) * height - lean.from]
      Object.assign(auto, { x: (lean.x + dx * Math.cos(a) - dy * Math.sin(a)) / width, y: (lean.to + dx * Math.sin(a) + dy * Math.cos(a)) / height + 0.42 * h })
    }
  }
  // Những dấu này dán lên trán, nên đi theo khuôn mặt chứ không né sang bên.
  else if (clip.ref === 'mo-hoi' || clip.ref === 'toi-mat' || clip.ref === 'bang-gac' || clip.ref === 'xi-khoi') {
    const face = target && faceOn(target, body, scene, input, t)
    const wide = face ? face.w : 0.4 * body.h
    auto.scale = wide / FACE_SHARE / height
    auto.x = (face ? face.x + face.w / 2 : body.x + body.w / 2) / width
    auto.y = (face ? face.y : body.y + 0.14 * body.h) / height + auto.scale * BROW
    const lean = target && tiltOf(target, body, scene, input, t)
    if (lean) {
      const a = (lean.angle * Math.PI) / 180
      const [dx, dy] = [auto.x * width - lean.x, auto.y * height - lean.from]
      Object.assign(auto, { x: (lean.x + dx * Math.cos(a) - dy * Math.sin(a)) / width, y: (lean.to + dx * Math.sin(a) + dy * Math.cos(a)) / height, rotate: lean.angle })
    }
  }
  else if (clip.ref === 'tia-sang') auto.y = top + 0.35 * h + 0.5
  else Object.assign(auto, { x: clip.who && target ? x : 0.5, y: safe.bottom, scale: (0.45 * Math.min(width, height)) / height })
  return { ...toWorld(auto, view), ...(isTall(input) ? clip.tall : clip.place) }
}

export interface Box { x: number; y: number; w: number; h: number }
/** Khung chữ nhật của cảnh ra khung chữ nhật trên màn hình. */
export const screenBox = ({ x, y, w, h }: Box, view: View, { width, height }: Pick<Sizes, 'width' | 'height'>): Box =>
  ({ x: (x - view.x * width) * view.zoom + width / 2, y: (y - view.y * height) * view.zoom + height / 2, w: w * view.zoom, h: h * view.zoom })

/** Khung chữ nhật (điểm ảnh, chưa qua camera) mà hình chiếm, chưa tính xoay. Có `t` thì tính cả quãng người đó đã đi. Trang dùng để bắt chuột. */
export function boundsOf(clip: Clip, scene: TimelineScene, input: Sizes, t = clip.start): Box {
  const at = placeOf(clip, scene, input)
  const place = { ...at, x: at.x + moved(clip, t, input).dx }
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

/** Khung dọc hẹp nên một câu hay phải chia lượt: ngắt ở dấu câu, đừng để chữ đầu của câu sau dính vào lượt trước. */
function byClause(text: string, wrap: (text: string) => string[], inTwos: (lines: string[]) => string[][]): string[][] {
  const pages: string[][] = []
  let held = ''
  const fits = (more: string) => wrap(held + more).length <= 2
  const turn = () => { if (held.trim()) pages.push(wrap(held)); held = '' }
  for (const sentence of text.match(/[^.!?…]+[.!?…"”’)]*\s*|[.!?…]+\s*/g) ?? []) {
    if (fits(sentence)) { held += sentence; continue }
    turn()
    for (const clause of sentence.match(/[^,;:]+[,;:]*\s*|[,;:]+\s*/g)!) {
      if (fits(clause)) { held += clause; continue }
      turn()
      const own = inTwos(wrap(clause))
      pages.push(...own.slice(0, -1))
      held = `${own.at(-1)!.join(' ')} `
    }
  }
  turn()
  return pages
}

/** Chia chữ thành các lượt tối đa 2 dòng; mỗi lượt hiện lâu theo số chữ của nó. Giờ tính từ đầu khối. */
export function captionPages(ctx: Context2D, clip: Clip, width: number, height: number): { lines: string[]; start: number; end: number }[] {
  ctx.font = captionFont(captionSize(clip, width, height))
  const wrap = (text: string) => wrapCaption((s) => ctx.measureText(s).width, text, width * (height > width ? 0.84 : 0.78))
  const inTwos = (lines: string[]) => Array.from({ length: Math.ceil(lines.length / 2) }, (_, i) => lines.slice(i * 2, i * 2 + 2))
  const pages = height > width ? byClause(clip.text ?? '', wrap, inTwos) : inTwos(wrap(clip.text ?? ''))
  const words = (page: string[]) => page.join(' ').split(' ').length
  const total = pages.reduce((n, p) => n + words(p), 0)
  let seen = 0
  return pages.map((page) => {
    const start = (seen / total) * clip.duration
    seen += words(page)
    return { lines: page, start, end: (seen / total) * clip.duration }
  })
}

function drawCaption(ctx: Context2D, clip: Clip, input: FrameInput, t: number, alpha: number, framed?: boolean): void {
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
  const bottom = (place?.y ?? (isTall(input) && framed ? TALL_CAPTION - 0.01 : safe.bottom)) * height - px * 0.42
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

/** Tờ xa trôi bằng bấy nhiêu phần tờ gần. */
const FAR = 0.4
/** Ánh sáng đang có trên cảnh: cảnh đặt riêng thì theo cảnh, không thì theo trời của nền. */
function lightOf(scene: TimelineScene, { moods }: FrameInput): Mood | undefined {
  if (!scene.lively || scene.light === 'khong') return undefined
  const back = scene.clips.find((c) => c.track === 'background')
  return scene.light ?? (back && moods?.[imageKey(back)!])
}
/** Chân nhấc khỏi đất, hay còn chìm dưới đất, bấy nhiêu phần khung thì hết bóng. */
const LIFT = { up: 0.22, down: 0.05 }
/** Món treo cao hơn mức này thì không đứng trên đất. */
const SKYLINE = 0.72
/** Bóng dưới chân của một người hay đồ vật đứng trên đất. */
function drawFootShadow(ctx: Context2D, clip: Clip, scene: TimelineScene, input: FrameInput, sceneT: number): void {
  const { width, height } = input
  const place = placeOf(clip, scene, input)
  if (place.y < SKYLINE || mountOf(clip, scene) || topLayer(clip, scene, sceneT) !== layerOf(clip)) return
  const act = actAt(clip, scene, input, sceneT)
  const t = sceneT - clip.start
  const { dx, dy, alpha, scale } = effectAt(clip.effects, t, clip.duration)
  if (act?.hidden || act?.halves || alpha <= 0) return
  const rider = riderOf(clip, scene, sceneT)
  const walk = moved(rider ?? clip, sceneT, input)
  const blow = blowAt(rider ?? clip, scene, input, sceneT)
  const life = blow ? undefined : lifeAt(clip, scene, sceneT)
  const off = dy + walk.dy + (blow?.dy ?? 0) + (act?.rear ? 0 : act?.dy ?? 0) + (life?.dy ?? 0)
  const tall = place.scale * scale * height
  const flat = clip.track === 'actor' && (blow?.fallen || LAID.has(poseNow(clip.poses, t)))
  const half = clip.track === 'prop' ? (tall * aspect(clip, input.images)) / 2 : tall * (flat ? 0.42 : 0.2)
  footShadow(ctx, (place.x + dx + walk.dx + (blow?.dx ?? 0) + (act?.rear ? 0 : act?.dx ?? 0) + (life?.dx ?? 0)) * width, place.y * height, half, off < 0 ? -off / LIFT.up : off / LIFT.down, alpha)
}
const LAID = new Set(['nam', 'nga', 'bo'])
/** Dán nền, và nối thêm bản lật gương ở hai bên khi camera nhìn quá mép. Gốc tọa độ là tâm nền. */
function drawSheet(ctx: Context2D, sprite: Sprite, seen: [number, number], beside = sprite): void {
  const { source, width, height } = sprite
  for (const side of [-1, 1, 0]) {
    if (side && (side < 0 ? seen[0] >= -width / 2 : seen[1] <= width / 2)) continue
    ctx.save()
    // Chồng lên nhau một chút để không hở đường nối.
    ctx.translate(side * (width - 1), 0)
    if (side) ctx.scale(-1, 1)
    ctx.drawImage(side ? beside.source : source, -width / 2, -height / 2, width, height)
    ctx.restore()
  }
}

function drawBackground(ctx: Context2D, clip: Clip, scene: TimelineScene, input: FrameInput, t: number, view: View): void {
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
    if (!scene.framed) {
      ctx.scale(place.flip ? -zoom : zoom, zoom)
      ctx.drawImage(sprite.source, -sprite.width / 2, -sprite.height / 2)
    } else {
      const keys = sheetKeys(clip)
      const [far, near] = [images.get(keys.far), burning(images, keys.near, t)]
      const paste = (sheet: Sprite, drift: number, beside?: Sprite) => {
        const k = (zoom * sprite.width) / sheet.width
        ctx.save()
        ctx.translate(drift * width, 0)
        const middle = view.x - place.x - drift
        const half = (view.tilt ? 0.56 : 0.5) / view.zoom
        const seen = [middle - half, middle + half].map((x) => ((place.flip ? -x : x) * width) / k).sort((a, b) => a - b)
        ctx.scale(place.flip ? -k : k, k)
        drawSheet(ctx, sheet, seen as [number, number], beside)
        ctx.restore()
      }
      if (far && near) {
        paste(far, (view.x - 0.5) * (1 - FAR), images.get(keys.side))
        const mood = lightOf(scene, input)
        if (mood) {
          // Xa thì nhạt đi, để người và tờ gần nổi lên.
          ctx.save()
          ctx.globalAlpha = alpha * AIR
          ctx.fillStyle = MOODS[mood].air
          ctx.fillRect(-4 * width, -4 * height, 8 * width, 8 * height)
          ctx.restore()
        }
        paste(near, 0)
      } else paste(burning(images, keys.whole, t) ?? sprite, 0)
    }
  } else {
    ctx.fillStyle = tint(clip.ref ?? '')
    ctx.globalAlpha = alpha * 0.55
    const room = Math.max(1, backdropWidth(scene, input))
    ctx.fillRect(-width * room, 0, width * (1 + 2 * room), height)
    ctx.globalAlpha = alpha
    ctx.fillStyle = '#2b2620'
    const at = toWorld({ x: 0.5, y: isTall(input) ? 0.17 : 0.1, scale: 1 }, view)
    label(ctx, `Nền: ${clip.ref}`, width * at.x, height * at.y, (width * 0.8) / view.zoom, (Math.min(width, height) * 0.04) / view.zoom)
  }
  ctx.restore()
}

/** Đồ vật đã gãy: mỗi nửa xoay quanh giữa nó, mép gãy răng cưa. Gốc tọa độ là chân hình, đã phóng `k`. */
function drawHalves(ctx: Context2D, sprite: Sprite, halves: NonNullable<ReturnType<typeof actAt>>['halves'] & {}, k: number, width: number, height: number): void {
  const { box } = sprite
  const upright = box.h >= box.w
  const [long, wide] = upright ? [box.h, box.w] : [box.w, box.h]
  // Chừa phần viền và bóng nằm ngoài khung bao.
  const pad = Math.max(sprite.width, sprite.height)
  const teeth = Array.from({ length: 7 }, (_, i): [number, number] => [(i % 2 ? 1 : -1) * Math.min(wide * 0.22, long * 0.05), -wide * 0.75 + (i / 6) * wide * 1.5])
  halves.forEach(({ dx, dy, rotate }, i) => {
    const side = i ? 1 : -1
    ctx.save()
    ctx.translate((dx * width) / k, (dy * height) / k)
    // Xoay quanh giữa của nửa đó, tính từ giữa hình.
    const middle = (side * long) / 4
    ctx.translate(upright ? 0 : middle, -box.h / 2 + (upright ? middle : 0))
    ctx.rotate((rotate * Math.PI) / 180)
    ctx.translate(upright ? 0 : -middle, upright ? -middle : 0)
    ctx.beginPath()
    for (const [a, b] of [[side * pad, -pad], ...[[teeth[0]![0], -pad]], ...teeth, [teeth[6]![0], pad], [side * pad, pad]] as [number, number][]) ctx.lineTo(upright ? b : a, upright ? a : b)
    ctx.clip()
    ctx.drawImage(sprite.source, -(box.x + box.w / 2), -(box.y + box.h / 2))
    ctx.restore()
  })
}

/** Đang bò thì hai tay chống đất, trừ khi được đặt cử chỉ khác. */
const crawls = (clip: Clip, t: number) => poseNow(clip.poses, t) === 'bo' && !clip.gestures?.some((g) => g.id !== TALK && t >= g.start && (!g.duration || t < g.start + g.duration))
const handsOf = (clip: Clip, t: number) => (crawls(clip, t) ? [{ id: 'bo', start: -10, duration: 1000 }] : clip.gestures ?? [])
/** Bò tại chỗ thì tay đứng yên. */
const handsTime = (clip: Clip, t: number) => (crawls(clip, t) && !strideAt(clip, t) ? 0 : t)
const PUPPET_PAGE = 40
/** `from`: chỉ vẽ phần từ mức này (theo chiều cao, tính từ chân) trở xuống, là phần đồ vật che trước người ngồi trong nó. */
function drawPuppet(ctx: Context2D, whole: Clip, scene: TimelineScene, input: FrameInput, t: number, sceneT: number, from?: number, shards?: number): void {
  const { width, height, images, draft, names } = input
  const { scale, alpha, spin: flick, ...push } = effectAt(whole.effects, t, whole.duration)
  const { spin: turning, head: gaze, ...facing } = facingAt(whole, t)
  const [clip, spin] = [whole.track === 'actor' ? { ...whole, ...facing } : whole, flick * turning]
  // Đồ vật có người ngồi thì đi theo người đó.
  const rider = riderOf(whole, scene, sceneT)
  // Khúc vừa gãy rơi từ chỗ người đó đứng lúc gãy, không đi theo họ nữa.
  const snapped = shards === undefined ? brokenAt(whole, scene) : undefined
  if (snapped !== undefined && sceneT >= snapped) drawPuppet(ctx, whole, scene, input, snapped - whole.start, snapped, undefined, sceneT - snapped)
  const steps = moved(rider ?? clip, sceneT, input)
  const blow = blowAt(rider ?? whole, scene, input, sceneT)
  const act = actAt(whole, scene, input, sceneT)
  // Đang đánh nhau thì thôi thở, chớp mắt.
  const life = blow ? undefined : lifeAt(whole, scene, sceneT)
  if (life) {
    const k = standOf(whole, scene, input).scale / 0.5
    push.dx += life.dx * k
    push.dy += life.dy * k
    push.rotate += life.rotate
  }
  const walk = { dx: steps.dx + (blow?.dx ?? 0) + (act?.dx ?? 0), dy: steps.dy + (blow?.dy ?? 0) + (act?.dy ?? 0), rotate: steps.rotate + (blow?.rotate ?? 0) + (act?.rotate ?? 0) }
  const [dx, dy, rotate] = [push.dx + walk.dx, push.dy + walk.dy, push.rotate + walk.rotate]
  if (alpha <= 0 || act?.hidden) return
  // Đang nói mà chớp mắt thì mắt nhắm trọn cái, không nháy theo miệng.
  const open = clip.track === 'actor' && !life?.shut && isSpeaking(clip, scene, input.mouths, sceneT)
  const breath = life?.breath ?? 1
  const still = images.get(imageKey(clip, open ? 'open' : 'closed')!)
  // Lửa cao thấp thì khung bao đổi theo: giữ khung của hình gốc để món đồ không phập phồng.
  const sprite = still && clip.track === 'prop' ? { ...still, source: burning(images, imageKey(clip)!, sceneT)!.source } : still
  if (!sprite && !draft) throw missing(clip, names)
  const place = placeOf(whole, scene, input)
  const h = place.scale * scale * height
  const mount = mountOf(whole, scene)
  const under = mount && placeOf(mount, scene, input)
  const stand = (on: Context2D) => {
    on.save()
    if (mount && under) {
      // Ngồi trên đồ vật thì nhún, nghiêng cùng nó, quanh chân của nó.
      const jolt = effectAt(mount.effects, sceneT - mount.start, mount.duration)
      const seat = seatFor(whole)
      const tallness = under.scale * height
      on.translate((under.x + jolt.dx + walk.dx) * width, (under.y + jolt.dy + walk.dy) * height)
      on.rotate(((under.rotate + jolt.rotate + walk.rotate) * Math.PI) / 180)
      if (seat.rim !== undefined) {
        // Ngồi trong nôi thì chân không thò ra dưới đáy nôi.
        const far = 4 * Math.max(width, height)
        const floor = -seat.rim * 0.5 * tallness
        on.beginPath()
        for (const [x, y] of [[-far, -far], [far, -far], [far, floor], [-far, floor]] as const) on.lineTo(x, y)
        on.clip()
      }
      on.translate((mountFlip(mount, under, whole, sceneT) ? -1 : 1) * seat.x * tallness * aspect(mount, images) + push.dx * width, -seat.y * tallness + push.dy * height)
      on.rotate(((place.rotate + push.rotate) * Math.PI) / 180)
      return
    }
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
    if (page) {
      on.save()
      on.setTransform(ctx.getTransform())
    }
    const { legs, turned } = puppet.body
    const looking = gaze && { ...clip, turn: gaze.turn, face: gaze.face }
    const headKey = looking && puppetKey(looking)
    const [other, otherSheet] = headKey ? [input.puppets?.[headKey], images.get(headKey)] : []
    const head = looking && other && otherSheet ? { sheet: otherSheet, puppet: other, spin: gaze.spin, mirror: isFlipped(looking, place) !== isFlipped(clip, place) } : undefined
    const stance = legs && (blow?.poses && !mount ? stanceAt(legs, blow.poses, blow.t, turned, false, blow.stride) : stanceAt(legs, clip.poses, t, turned, Boolean(mount), mount ? undefined : strideAt(clip, t)))
    stand(on)
    if (mount && stance && under) on.translate(0, -(lieAt(seatFor(whole)) - seatFor(whole).y) * Math.min(1, Math.abs(stance.tilt) / 90) * under.scale * height)
    on.scale((isFlipped(clip, place) ? -k : k) * spin, k * breath)
    // Đặt trùng khít với hình liền, nên cỡ và chỗ đứng không đổi.
    on.translate(pad - (box.x + box.w / 2) - puppet.view.x * puppet.scale, pad - (box.y + box.h) - puppet.view.y * puppet.scale)
    on.scale(puppet.scale, puppet.scale)
    const arms = blow?.gesture ? armsAt(puppet, [blow.gesture], input.gestures, blow.t, 60) : armsAt(puppet, handsOf(clip, t), input.gestures, handsTime(clip, t), clip.duration)
    if (shards !== undefined) drawShards(on, sheet, puppet, arms, shards, mount && under ? (seatFor(whole).y * under.scale * height) / (k * puppet.scale) : 0)
    else drawRig(on, sheet, puppet, arms, open, stance, Boolean(life?.shut) || isBlinking(whole.effects, t, whole.duration), head, snapped !== undefined && sceneT >= snapped, life?.head)
    on.restore()
    if (page) {
      on.restore()
      ctx.save()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.globalAlpha = alpha
      ctx.drawImage(page as unknown as CanvasImageSource, 0, 0, width, height)
      ctx.restore()
    }
    return
  }
  if (shards !== undefined) return
  stand(ctx)
  // Hình liền một khối thì cả người đổ xuống.
  if (blow?.fallen && !rider) ctx.rotate((blow.dir * 82 * blow.fallen * Math.PI) / 180)
  ctx.globalAlpha = alpha
  // Đầu dính liền thân thì gật, lắc bằng cả người, rất nhẹ.
  if (life?.head) ctx.rotate((life.head.turn * 0.3 * Math.PI) / 180)
  if (sprite) {
    const { box } = sprite
    const k = h / box.h
    ctx.scale(((rider ? mountFlip(whole, place, rider, sceneT) : isFlipped(clip, place)) ? -k : k) * spin, k * breath)
    if (from !== undefined) {
      ctx.beginPath()
      for (const [x, y] of [[-1, -from], [1, -from], [1, 1], [-1, 1]] as const) ctx.lineTo(x * sprite.width, y * box.h)
      ctx.clip()
    }
    // Con vật đang đi, hoặc chở người đi, thì chân tự bước.
    const mover = rider ?? whole
    const stride = whole.track === 'prop' && from === undefined ? act?.rear ?? strideAt(mover, sceneT - mover.start) : undefined
    if (act?.halves) drawHalves(ctx, sprite, act.halves, k, width, height)
    else if (!stride || !drawGait(ctx, (name) => images.get(gaitKey(imageKey(whole)!, name)), sprite, stride)) ctx.drawImage(sprite.source, -(box.x + box.w / 2), -(box.y + box.h))
  } else {
    ctx.scale(Math.abs(spin), 1)
    placeholder(ctx, clip, names[clip.ref ?? ''] ?? clip.ref ?? '', h * PLACEHOLDER[clip.track as 'actor'], h, open)
  }
  ctx.restore()
}

/** Cái vai ở mép khung: dính vào khung chứ không theo camera, to và bị cắt ở dưới. */
function drawShoulder(ctx: Context2D, { clip, side }: { clip: Clip; side: -1 | 1 }, scene: TimelineScene, input: FrameInput, local: number): void {
  const { width, height, images } = input
  const back: Clip = { ...clip, turn: BEHIND, face: side < 0 ? 'phai' : 'trai' }
  const sprite = images.get(imageKey(back)!) ?? images.get(imageKey({ ...back, turn: undefined })!)
  if (!sprite) return
  const tall = isTall(input)
  const ratio = Math.min(1.2, Math.max(0.75, standOf(clip, scene, input).scale / (tall ? 0.62 : 0.5)))
  const h = height * (tall ? 0.72 : 1.3) * ratio
  const { box } = sprite
  const k = h / box.h
  const { dy, rotate } = effectAt(clip.effects.filter((e) => e.name === 'bob' || e.name === 'shake'), local - clip.start, clip.duration)
  // Đầu ngang ngực người kia; người thấp thì đầu thấp hơn.
  const top = tall ? 0.44 : 0.26 + (1.2 - ratio) * 0.25
  ctx.save()
  ctx.translate(width * (0.5 + side * (tall ? 0.36 : 0.37)), (top + dy) * height + h)
  ctx.rotate(((rotate - side * 3) * Math.PI) / 180)
  ctx.scale(side > 0 ? -k : k, k)
  ctx.drawImage(sprite.source, -(box.x + box.w / 2), -(box.y + box.h))
  ctx.restore()
}

type FxPass = 'behind' | 'cover' | 'mark'
function drawFx(ctx: Context2D, clip: Clip, scene: TimelineScene, input: FrameInput, local: number, pass: FxPass): void {
  const { width, height } = input
  const name = clip.ref as FxName
  const t = local - clip.start
  if (name === 'phun-lua') {
    const fire = pass === 'mark' ? fireAt(clip, scene, input, local) : undefined
    if (fire) drawFire(ctx, t, clip.duration, { x: fire.x * width, y: fire.y * height, dir: fire.dir, size: fire.size * height })
    return
  }
  if (FX[name].group === 'past' || isAct(name)) return
  if (isStrike(name)) {
    const bout = pass === 'mark' ? boutOf(clip, scene) : undefined
    if (!bout) return
    const { x, y, from, size, landings } = hitSpot(bout, scene, input)
    drawStrike(ctx, name, t, { x: x * width, y: y * height, from: from * width, size: size * height, dir: bout.dir, hit: bout.move.hit, landings: landings.map((l) => ({ x: l.x * width, y: l.y * height, at: l.at })) })
    return
  }
  if (!isPlaced(name)) {
    if (pass === 'cover') drawCover(ctx, name, FX[name].seconds || name === 'khep-man' ? t : local, width, height)
    return
  }
  if (pass === 'cover') return
  const place = placeOf(clip, scene, input, local)
  const size = place.scale * height
  // Nước đã bắn lên thì rơi tại chỗ, không chạy theo ai.
  const target = name === 'nuoc-ban' ? undefined : targetOf(clip.who, scene, local)
  // Chưa ai đặt chỗ thì đi theo người đó khi họ trượt hoặc nhún.
  const follow = { dx: 0, dy: 0 }
  if (target && !(isTall(input) ? clip.tall : clip.place) && (name !== 'khoi' || clip.who)) {
    const [push, walk, from] = [effectAt(target.effects, local - target.start, target.duration), moved(target, local, input), moved(target, clip.start, input)]
    const blow = blowAt(target, scene, input, local)
    const life = blow ? undefined : lifeAt(target, scene, local)
    const k = standOf(target, scene, input).scale
    const feet = standOf(target, scene, input).y
    Object.assign(follow, {
      dx: push.dx + walk.dx - from.dx + (blow?.dx ?? 0) + (life ? (life.dx * k) / 0.5 : 0),
      dy: push.dy + walk.dy + (blow?.dy ?? 0) + (life ? (life.dy * k) / 0.5 + ((life.head?.dy ?? 0) * k) / GROUND - Math.max(0, feet - place.y) * (life.breath - 1) : 0),
    })
  }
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
  const { width, height, only } = input
  const shown = scene.clips.filter((c) => isShown(c, local))
  const marked = shown.filter((c) => c.track === 'fx' && isFx(c.ref) && !isTransition(c.ref))
  const mine = (c: Clip) => !only || only.ids.has(c.id) === only.chosen
  const [clips, fx] = [shown.filter(mine), marked.filter(mine)]
  ctx.save()
  ctx.globalAlpha = 1
  if (!only?.chosen) {
    ctx.fillStyle = PAPER
    ctx.fillRect(0, 0, width, height)
  }
  const jolt = marked.reduce((sum, c) => sum + (c.ref === 'khoi' ? joltAt(local - c.start) : isStrike(c.ref) && boutOf(c, scene) ? joltAt(local - c.start - moveOf(c).hit) * 0.8 : 0), 0)
  if (jolt) {
    // Rung thì phóng thêm một chút để không lộ mép.
    const zoom = 1 + 2.2 * Math.abs(jolt)
    ctx.translate((0.5 + jolt) * width, 0.5 * height)
    ctx.scale(zoom, zoom)
    ctx.translate(-0.5 * width, -0.5 * height)
  }
  const view = input.whole === scene.id ? WHOLE : cameraAt(scene, input, local)
  /** Những gì thuộc về cảnh thì nhìn qua camera; phụ đề, mưa, chuyển cảnh thì dính vào khung. */
  const through = (draw: (on: Context2D) => void) => (on: Context2D) => {
    if (view === WHOLE) return draw(on)
    on.save()
    on.translate(width / 2, height / 2)
    if (view.tilt) on.rotate((view.tilt * Math.PI) / 180)
    on.scale(view.zoom, view.zoom)
    on.translate(-view.x * width, -view.y * height)
    draw(on)
    on.restore()
  }
  const pass = (on: Context2D, name: FxPass) => { for (const c of fx) drawFx(on, c, scene, input, local, name) }
  const back = through((on) => {
    for (const c of clips) if (c.track === 'background') drawBackground(on, c, scene, input, local - c.start, view)
    pass(on, 'behind')
  })
  const shoulder = view === WHOLE ? undefined : shoulderOf(scene, local)
  const people = through((on) => {
    const seen = clips.filter((x) => x.track === 'actor' || x.track === 'prop').sort((a, b) => topLayer(a, scene, local) - topLayer(b, scene, local))
    if (scene.lively) for (const c of seen) if (c !== shoulder?.clip) drawFootShadow(on, c, scene, input, local)
    const one = (c: Clip, from?: number) => drawPuppet(on, c, scene, input, local - c.start, local, from)
    for (const c of seen) {
      if (c === shoulder?.clip) continue
      const mount = mountOf(c, scene)
      if (mount && seen.includes(mount)) continue
      one(c)
      // Người ngồi trong nôi, trong thuyền thì thành nôi, mạn thuyền che phía trước.
      const inside = seen.filter((x) => mountOf(x, scene) === c)
      inside.forEach((x) => one(x))
      const rim = inside.map((x) => seatFor(x).rim).find((r) => r !== undefined)
      if (rim !== undefined) one(c, rim)
    }
  })
  const puppets = (on: Context2D) => {
    people(on)
    if (shoulder && isShown(shoulder.clip, local)) drawShoulder(on, shoulder, scene, input, local)
  }
  const marks = through((on) => pass(on, 'mark'))
  const front = (on: Context2D) => {
    pass(on, 'cover')
    marks(on)
  }
  const past = only?.chosen ? undefined : pastOf(scene, local)
  if (past) drawPast(ctx, past.ref as FxName, local, width, height, { back, puppets, front }, input.layer)
  else {
    back(ctx)
    puppets(ctx)
    // Mưa, dấu nhấn, chữ thì không bị nhuộm.
    const mood = only ? undefined : lightOf(scene, input)
    if (mood) paintLight(ctx, mood, width, height, input.layer)
    front(ctx)
  }
  ctx.restore()
  // Bảng nằm trên cùng nên không bị ố theo hình.
  const sign = fx.find((c) => c.ref === 'bang-gio')
  if (sign) drawSign(ctx, sign.text?.trim() || SIGN_TEXT, local - sign.start, sign.duration, width, height, isTall(input) ? (scene.framed ? TALL_CAPTION + 0.01 : SAFE.tall.top) : 0, FONT)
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
  if (!input.only?.chosen) {
    ctx.fillStyle = PAPER
    ctx.fillRect(0, 0, width, height)
  }
  const times = layoutTimes(timeline)
  const index = Math.max(0, times.findLastIndex((x) => x.start <= t + 1e-6))
  const scene = timeline.scenes[index]
  if (scene) {
    const { start, seconds } = times[index]!
    const local = Math.max(0, Math.min(t - start, seconds - 0.001))
    drawScene(ctx, scene, input, local)
    const turn = turnOf(scene)
    if (turn && isShown(turn, local) && input.whole !== scene.id) {
      const last = timeline.scenes[index - 1]
      const end = last && times[index - 1]!.seconds - 0.001
      // Cảnh trước là quá khứ mà cảnh này thì không: đang trở về.
      const back = Boolean(last && pastOf(last, end!) && !pastOf(scene, local))
      const went = back ? timeline.scenes.slice(0, index).flatMap((s) => s.clips).findLast((c) => c.track === 'fx' && c.ref === 'lat-nam')?.text : undefined
      const face = last && targetOf(undefined, last, end!)
      const body = face && screenBox(boundsOf(face, last, input, end!), cameraAt(last, input, end!), input)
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
    for (const c of scene.clips) if (c.track === 'caption' && isShown(c, local)) drawCaption(ctx, c, input, local - c.start, effectAt(c.effects, local - c.start, c.duration).alpha, Boolean(scene.framed))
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
