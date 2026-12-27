import { NARRATOR } from './episode.ts'
import { SAFE, imageKey, isShown, isTall, standOf, type Sizes } from './layout.ts'
import type { Shot } from './shot.ts'
import { clipEnd, type Clip, type Place, type TimelineScene } from './timeline.ts'

/** Khung nhìn: tâm (theo bề rộng và chiều cao khung) và độ phóng; 1 là thấy hết nền. */
export interface View { x: number; y: number; zoom: number }
export const WHOLE: View = { x: 0.5, y: 0.5, zoom: 1 }

/** Trong tọa độ của cảnh toàn: người lớn cao bấy nhiêu, chân ở `FOOT`; trung cảnh phóng lên thì ra đúng cỡ 0,72. */
export const ADULT = 0.5
export const FOOT = 0.95
export const MEDIUM = 1.44
/** Cận cảnh: thấy bấy nhiêu phần trên của người. */
const BUST = 0.55
/** Người lớn phóng tối đa 3 lần; trẻ con nhỏ hơn nên phóng thêm, miễn hình trên màn hình không to hơn người lớn lúc cận cảnh. */
const CLOSE = { min: 1.2, tallest: 1.5, max: 4.5, tall: 2.2 }
const PUSH = 1.15
const PAN = 0.12
/** Camera chạy theo trễ bấy nhiêu giây. */
const LAG = 0.25
export const DEFAULT_SHOT: Shot = { size: 'toan', move: 'yen' }

const clamp = (v: number, low = 0, high = 1) => Math.min(high, Math.max(low, v))
const lerp = (a: number, b: number, p: number) => a + (b - a) * p
const smooth = (p: number) => p * p * (3 - 2 * p)

/** Lấy đà và dừng lại trong bấy nhiêu giây, ở giữa thì đi đều. */
const RAMP = 0.3
const travelled = (t: number, length: number) => {
  const r = Math.min(RAMP, length / 2)
  const top = 1 / (length - r)
  if (t < r) return (top * t * t) / (2 * r)
  return t > length - r ? 1 - (top * (length - t) ** 2) / (2 * r) : top * (t - r / 2)
}
/** Một chặng đi: `p` là đã đi được mấy phần, kèm nhịp nhún và nghiêng. */
function leg(x: number, length: number): { p: number; dy: number; rotate: number } {
  if (x <= 0) return { p: 0, dy: 0, rotate: 0 }
  if (x >= length) return { p: 1, dy: 0, rotate: 0 }
  const active = Math.min(1, x / 0.15, (length - x) / 0.15)
  const step = x * Math.PI * 2.6
  return { p: travelled(x, length), dy: -Math.abs(Math.sin(step)) * 0.012 * active, rotate: Math.sin(step) * 2.5 * active }
}
/** Người đi ngang đã dời bao nhiêu ở giây `t` của khối, kèm nhịp nhún và nghiêng. Khung dọc hẹp nên quãng đi trong khung ngắn lại. */
export function pathAt(clip: Pick<Clip, 'path' | 'from' | 'place' | 'duration'>, t: number, tall = false): { dx: number; dy: number; rotate: number } {
  const home = clip.place?.x ?? 0.5
  const out = { dx: 0, dy: 0, rotate: 0 }
  for (const [way, coming] of [[clip.from, true], [clip.path, false]] as const) {
    if (!way || Math.abs(way.x - home) < 0.001) continue
    const { p, dy, rotate } = leg(t - way.start, Math.max(0.001, way.duration || clip.duration - way.start))
    const share = coming ? 1 - p : p
    if (share) out.dx += (way.x - home) * (tall && way.x >= 0 && way.x <= 1 ? 0.6 : 1) * share
    out.dy += dy
    out.rotate += rotate
  }
  return out
}

/** Người mà camera nhìn vào. Không nói rõ thì là người nói câu đầu, không có thì người đứng gần giữa nhất. */
function subjectOf(who: string | undefined, scene: TimelineScene, near: number): string | undefined {
  const actors = scene.clips.filter((c) => c.track === 'actor')
  if (who) return actors.find((c) => c.ref === who)?.ref
  const voices = scene.clips.filter((c) => c.track === 'voice' && c.speaker !== NARRATOR && actors.some((a) => a.ref === c.speaker))
  if (voices.length) return voices.reduce((a, b) => (b.start < a.start ? b : a)).speaker
  const here = actors.filter((c) => isShown(c, near))
  const off = (c: Clip) => Math.abs((c.place?.x ?? 0.5) - 0.5)
  return (here.length ? here : actors).toSorted((a, b) => off(a) - off(b))[0]?.ref
}
/** Khối của người đó lúc `t`; đang khuất thì lấy khối gần nhất. */
function clipOf(who: string, scene: TimelineScene, t: number): Clip {
  const away = (c: Clip) => Math.max(0, c.start - t, t - clipEnd(c))
  return scene.clips.filter((c) => c.track === 'actor' && c.ref === who).reduce((a, b) => (away(b) < away(a) ? b : a))
}

/** Giữ khung nhìn trong nền. `half` là nửa bề ngang nền dùng được, tính theo khung. */
function within({ x, y, zoom }: View, half: number): View {
  const z = clamp(zoom, 1, 6)
  const [mx, my] = [Math.max(0, half - 0.5 / z), 0.5 - 0.5 / z]
  return { x: clamp(x, 0.5 - mx, 0.5 + mx), y: clamp(y, 0.5 - my, 0.5 + my), zoom: z }
}
/** Nền phủ kín khung, nên ở khung dọc nó rộng hơn khung nhiều. */
export function backdropWidth(scene: TimelineScene, { images, width, height }: Sizes): number {
  const back = scene.clips.find((c) => c.track === 'background')
  const sprite = back && images.get(imageKey(back)!)
  return Math.max(1, ((sprite ? sprite.width / sprite.height : 16 / 9) * height) / width)
}

/** Khung nhìn của cảnh ở giây `t`. Chỉ phụ thuộc `t`, nên tua tới đâu cũng ra đúng khung đó. */
export function cameraAt(scene: TimelineScene, input: Sizes, t: number): View {
  if (!scene.framed) return WHOLE
  const cameras = scene.clips.filter((c) => c.track === 'camera').toSorted((a, b) => a.start - b.start)
  const clip = cameras.findLast((c) => isShown(c, t)) ?? cameras.findLast((c) => c.start <= t) ?? cameras[0]
  return clip ? viewOf(clip, scene, input, t) : WHOLE
}

/** Khung nhìn của riêng một khối camera ở giây `t` của cảnh. */
export function viewOf(clip: Clip, scene: TimelineScene, input: Sizes, t: number): View {
  const tall = isTall(input)
  const { size, move } = clip.shot ?? DEFAULT_SHOT
  const foot = tall ? SAFE.tall.bottom : FOOT
  const p = smooth(clamp((t - clip.start) / clip.duration))
  const who = subjectOf(clip.who, scene, clip.start)
  const stand = (at: number) => {
    const actor = clipOf(who!, scene, at)
    const { x, y, scale } = standOf(actor, scene, input)
    // Camera không chạy theo thì đợi sẵn ở chỗ người đó sẽ đứng.
    return { x: x + pathAt(move === 'theo' ? actor : { ...actor, from: undefined }, at - actor.start, tall).dx, y, scale }
  }
  const start = who === undefined ? undefined : stand(clip.start)
  const close = size === 'can' && start
  const roams = move === 'theo' || move === 'lia-trai' || move === 'lia-phai'
  const grow = move === 'day-vao' ? lerp(1, PUSH, p) : move === 'lui-ra' ? lerp(PUSH, 1, p) : 1
  /** Độ phóng đặt bằng tay là của khung đầu, nên lúc bắt đầu chưa nhân gì. */
  const since = move === 'lui-ra' ? grow / PUSH : grow

  const zoomOf = () => {
    if (close) return clamp(1 / (BUST * start.scale), CLOSE.min, tall ? CLOSE.tall : Math.min(CLOSE.max, CLOSE.tallest / start.scale))
    if (tall) return roams ? 1.15 : 1
    if (size === 'toan') return roams ? 1.25 : 1
    const tallest = Math.max(0, ...scene.clips.filter((c) => c.track === 'actor').map((c) => standOf(c, scene, input).scale))
    return Math.max(roams ? 1.1 : 1, Math.min(MEDIUM, 0.9 / Math.max(0.01, tallest)))
  }
  const placed = tall ? undefined : clip.place
  const zoom = placed ? placed.scale * since : zoomOf() * grow
  const top = tall ? 0.16 : 0.08
  let view: View = placed ? { x: placed.x, y: placed.y, zoom }
    : close ? { x: start.x, y: start.y - start.scale + (0.5 - top) / zoom, zoom }
      // Chân đứng yên một chỗ trong khung dù phóng bao nhiêu.
      : { x: 0.5, y: foot - (foot - 0.5) / zoom, zoom }
  if (!placed && !close && start && clip.who) {
    const lean = move === 'day-vao' ? lerp(0.35, 0.6, p) : move === 'lui-ra' ? lerp(0.6, 0.35, p) : 0.35
    view.x = lerp(0.5, start.x, lean)
  }
  if (tall && clip.tall) view = { x: clip.tall.x ?? view.x, y: clip.tall.y ?? view.y, zoom: clip.tall.scale === undefined ? view.zoom : clip.tall.scale * since }
  const half = backdropWidth(scene, input) / 2
  if (move === 'theo' && who !== undefined) return within({ ...view, x: stand(Math.max(clip.start, t - LAG)).x }, Math.max(half, 1.5))
  const still = within(view, half)
  if (clip.to && !tall) {
    const end = within({ x: clip.to.x, y: clip.to.y, zoom: clip.to.scale }, half)
    return { x: lerp(still.x, end.x, p), y: lerp(still.y, end.y, p), zoom: lerp(still.zoom, end.zoom, p) }
  }
  if (move === 'lia-trai' || move === 'lia-phai') return within({ ...still, x: still.x + (move === 'lia-phai' ? 1 : -1) * PAN * (2 * p - 1) }, half)
  return still
}

/** Đổi một chỗ trên khung hình sang tọa độ của cảnh, và ngược lại. */
export const toWorld = <P extends Pick<Place, 'x' | 'y' | 'scale'>>(p: P, { x, y, zoom }: View): P => ({ ...p, x: x + (p.x - 0.5) / zoom, y: y + (p.y - 0.5) / zoom, scale: p.scale / zoom })
export const toScreen = <P extends Pick<Place, 'x' | 'y' | 'scale'>>(p: P, { x, y, zoom }: View): P => ({ ...p, x: (p.x - x) * zoom + 0.5, y: (p.y - y) * zoom + 0.5, scale: p.scale * zoom })
