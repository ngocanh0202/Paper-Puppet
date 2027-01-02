import { NARRATOR } from './episode.ts'
import { nameKey } from './names.ts'
import { HIP, SAFE, TALL_CAPTION, TALL_STAGE, aspect, facingAt, imageKey, isShown, isTall, lieAt, mountOf, puppetKey, seatFor, standOf, type Sizes } from './layout.ts'
import { FACE_HEIGHT, headShift, poseNow, type Stride } from './paper/stance.ts'
import type { Shot } from './shot.ts'
import { clipEnd, type Clip, type Place, type TimelineScene } from './timeline.ts'

/** Khung nhìn: tâm (theo bề rộng và chiều cao khung) và độ phóng; 1 là thấy hết nền. */
export interface View { x: number; y: number; zoom: number; /** Máy nghiêng bao nhiêu độ. */ tilt?: number }
export const WHOLE: View = { x: 0.5, y: 0.5, zoom: 1 }

/** Trong tọa độ của cảnh toàn: người lớn cao bấy nhiêu, chân ở `FOOT`; trung cảnh phóng lên thì ra đúng cỡ 0,72. */
export const ADULT = 0.5
export const FOOT = 0.95
export const MEDIUM = 1.44
/** Cận cảnh: thấy bấy nhiêu phần trên của người. */
const BUST = 0.55
/** Người lớn phóng tối đa 3 lần; trẻ con nhỏ hơn nên phóng thêm, miễn hình trên màn hình không to hơn người lớn lúc cận cảnh. */
const CLOSE = { min: 1.2, tallest: 1.5, max: 4.5 }
/** Khung dọc: người lớn hay trẻ con thì lên hình cũng cao chừng này, và không rộng quá khung. */
const TALL = { can: 0.85, 'dac-ta': 1.25, 'qua-vai': 0.65, wide: 0.96, max: 4.5 }
/** Đặc tả: thấy bấy nhiêu phần chiều cao của người. */
const FACE = { part: 0.3, middle: FACE_HEIGHT, max: 5 }
/** Qua vai: thấy bấy nhiêu phần trên của người, và dời họ khỏi giữa khung. */
const OVER = { part: 0.8, aside: 0.13 }
/** Phóng nhanh: đứng yên rồi lao vào trong bấy nhiêu giây. */
const CRASH = { wait: 0.45, seconds: 0.22 }
/** Kéo ra để lộ: mất bấy nhiêu giây; ở đầu cảnh thì giữ cận mặt `hold` giây trước đã. */
export const PULL = { hold: 1, seconds: 0.5 }
/** Lia sang: mất bấy nhiêu giây, rồi đứng yên. */
export const SWEEP = 0.9
const TILT = { degrees: 5, zoom: 1.17 }
const PUSH = 1.15
const PAN = 0.12
/** Camera chạy theo trễ bấy nhiêu giây. */
const LAG = 0.06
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

/** Từ mức này trở lên (bề ngang khung mỗi giây) là chạy. */
const RUNS = 0.5
/** Người đang đi thì đã bước mấy bước, để chân khớp với quãng đường. */
export function strideAt(clip: Pick<Clip, 'path' | 'from' | 'place' | 'duration'>, t: number): Stride | undefined {
  const home = clip.place?.x ?? 0.5
  for (const way of [clip.from, clip.path]) {
    if (!way || Math.abs(way.x - home) < 0.001) continue
    const [x, length] = [t - way.start, Math.max(0.001, way.duration || clip.duration - way.start)]
    if (x <= 0 || x >= length) continue
    const speed = Math.abs(way.x - home) / length
    const run = speed >= RUNS
    const heights = (speed * 16) / 9 / (clip.place?.scale ?? ADULT)
    return { steps: x * clamp(heights / (run ? 0.62 : 0.4), 1.8, run ? 5 : 3.6), run, level: Math.min(1, x / 0.15, (length - x) / 0.15) }
  }
  return undefined
}

/** Người mà camera nhìn vào. Không nói rõ thì là người nói câu đầu, không có thì người đứng gần giữa nhất. */
function subjectOf(who: string | undefined, scene: Pick<TimelineScene, 'clips'>, near: number): string | undefined {
  const actors = scene.clips.filter((c) => c.track === 'actor')
  const thing = who && scene.clips.find((c) => c.track === 'prop' && nameKey(c.ref ?? '') === nameKey(who))
  if (thing && !actors.some((c) => c.ref === who)) return thing.ref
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
  return scene.clips.filter((c) => (c.track === 'actor' || c.track === 'prop') && c.ref === who).reduce((a, b) => (away(b) < away(a) ? b : a))
}

/** Người nằm, ngồi, cúi thì đầu không ở chỗ như lúc đứng: dời chỗ đứng sao cho camera vẫn nhìn đúng mặt. */
function headOf(clip: Clip, scene: TimelineScene, t: number, place: Place, input: Sizes): Pick<Place, 'x' | 'y' | 'scale'> {
  const pose = poseNow(clip.poses, t - clip.start)
  if (!['nam', 'nga'].includes(pose)) {
    // Ngồi trên đồ vật thì chỗ đứng đã tính theo cái ghế.
    if (pose === 'dung' || clip.track !== 'actor' || mountOf(clip, scene)) return place
    const facing = facingAt(clip, t - clip.start)
    const { x, y } = headShift(pose, input.puppets?.[puppetKey({ ...clip, ...facing }) ?? '']?.body.legs)
    return { x: place.x + ((facing.face === 'trai' ? -1 : 1) * x * place.scale * input.height) / input.width, y: place.y + y * place.scale, scale: place.scale }
  }
  const { face } = facingAt(clip, t - clip.start)
  const away = face === 'trai' ? 1 : -1
  const wide = (away * place.scale * input.height) / input.width
  const mount = mountOf(clip, scene)
  if (mount) {
    const under = standOf(mount, scene, input)
    // Trẻ con đầu to, người ngắn: mặt gần giữa đồ vật hơn và nhô cao hơn người lớn.
    const child = clamp((ADULT - place.scale) / (ADULT - 0.275))
    return { x: under.x + lerp(0.28, 0.08, child) * wide, y: under.y - lieAt(seatFor(clip)) * under.scale + lerp(0.68, 0.5, child) * place.scale, scale: place.scale }
  }
  return { x: place.x + 0.42 * wide, y: place.y + 0.6 * place.scale, scale: place.scale }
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

/** Khối camera đang dùng ở giây `t`. */
export const cameraClip = (scene: Pick<TimelineScene, 'clips'>, t: number): Clip | undefined => {
  const cameras = scene.clips.filter((c) => c.track === 'camera').toSorted((a, b) => a.start - b.start)
  return cameras.findLast((c) => isShown(c, t)) ?? cameras.findLast((c) => c.start <= t) ?? cameras[0]
}
/** Khối camera qua vai đang nhìn ai, và ai là người quay lưng ở mép khung: người đứng gần người kia nhất. `side` là mép trái (-1) hay phải (1). */
function shoulderFor(camera: Clip, scene: Pick<TimelineScene, 'clips'>): { clip: Clip; side: -1 | 1 } | undefined {
  if (camera.shot?.size !== 'qua-vai') return undefined
  const who = subjectOf(camera.who, scene, camera.start)
  const target = scene.clips.find((c) => c.track === 'actor' && c.ref === who)
  if (!target) return undefined
  const x = (c: Clip) => c.place?.x ?? 0.5
  const clip = scene.clips.filter((c) => c.track === 'actor' && c.ref !== who && c.start < clipEnd(camera) && clipEnd(c) > camera.start).toSorted((a, b) => Math.abs(x(a) - x(target)) - Math.abs(x(b) - x(target)))[0]
  return clip && { clip, side: x(clip) <= x(target) ? -1 : 1 }
}
export const shoulderOf = (scene: Pick<TimelineScene, 'clips'>, t: number) => { const camera = cameraClip(scene, t); return camera && shoulderFor(camera, scene) }
/** Những khối người có lúc làm cái vai ở mép khung, nên cần hình quay lưng. */
export const shouldersIn = (scene: Pick<TimelineScene, 'clips'>): Set<Clip> => new Set(scene.clips.filter((c) => c.track === 'camera').flatMap((c) => shoulderFor(c, scene)?.clip ?? []))

/** Khung nhìn của cảnh ở giây `t`. Chỉ phụ thuộc `t`, nên tua tới đâu cũng ra đúng khung đó. */
export function cameraAt(scene: TimelineScene, input: Sizes, t: number): View {
  if (!scene.framed) return WHOLE
  const clip = cameraClip(scene, t)
  return clip ? viewOf(clip, scene, input, t) : WHOLE
}

/** Khung nhìn của riêng một khối camera ở giây `t` của cảnh. */
export function viewOf(clip: Clip, scene: TimelineScene, input: Sizes, t: number): View {
  const tall = isTall(input)
  const { size, move } = clip.shot ?? DEFAULT_SHOT
  if (move === 'phong-nhanh') {
    const still = { ...clip, shot: { size: size === 'can' || size === 'dac-ta' ? 'trung' as const : size, move: 'yen' as const } }
    const p = smooth(clamp((t - clip.start - CRASH.wait) / CRASH.seconds))
    const from = viewOf(still, scene, input, t)
    if (!p) return from
    const to = viewOf({ ...clip, place: undefined, to: undefined, shot: { size: size === 'dac-ta' ? 'dac-ta' : 'can', move: 'yen' } }, scene, input, t)
    return { x: lerp(from.x, to.x, p), y: lerp(from.y, to.y, p), zoom: lerp(from.zoom, to.zoom, p) }
  }
  if (move === 'lo-ra' || move === 'lia-sang') {
    const last = scene.clips.filter((c) => c.track === 'camera' && c !== clip && c.start < clip.start - 1e-6).toSorted((a, b) => a.start - b.start).at(-1)
    const sweep = move === 'lia-sang'
    const p = sweep ? (last ? clamp((t - clip.start) / SWEEP) : 1) : clamp((t - clip.start - (last ? 0 : PULL.hold)) / PULL.seconds)
    const to = viewOf({ ...clip, shot: { size, move: 'yen' } }, scene, input, t)
    if (p === 1) return to
    const from = last ? viewOf(last, scene, input, clip.start) : viewOf({ ...clip, place: undefined, to: undefined, shot: { size: 'can', move: 'yen' } }, scene, input, t)
    // Kéo ra thì vọt rồi hãm; lia thì êm cả hai đầu. Độ phóng đi theo tỉ lệ thì mắt thấy đều.
    const q = sweep ? smooth(p) : 1 - (1 - p) ** 3
    const zoom = from.zoom * (to.zoom / from.zoom) ** q
    // Tâm đi cùng nhịp với bề rộng khung, nên mép khung không lúc nào ra ngoài nền.
    const k = Math.abs(from.zoom - to.zoom) < 1e-6 ? q : (1 / from.zoom - 1 / zoom) / (1 / from.zoom - 1 / to.zoom)
    const tilt = (from.tilt ?? 0) * (1 - q)
    return { x: lerp(from.x, to.x, k), y: lerp(from.y, to.y, k), zoom, ...(tilt && { tilt }) }
  }
  if (move === 'nghieng') {
    const flat = viewOf({ ...clip, shot: { size, move: 'yen' } }, scene, input, t)
    const p = smooth(clamp((t - clip.start) / clip.duration))
    const tilt = TILT.degrees * lerp(0.7, 1, p) * (flat.x > 0.5 ? -1 : 1)
    const zoom = Math.min(6, flat.zoom * TILT.zoom)
    // Nghiêng thì góc khung thò ra ngoài hơn, nên phải lùi khỏi mép nền.
    const a = (Math.abs(tilt) * Math.PI) / 180
    const room = Math.max(0, 0.5 - (0.5 / zoom) * (Math.cos(a) + (input.width / input.height) * Math.sin(a)))
    return { x: flat.x, y: clamp(flat.y, 0.5 - room, 0.5 + room), zoom, tilt }
  }
  const foot = tall ? SAFE.tall.bottom : FOOT
  const p = smooth(clamp((t - clip.start) / clip.duration))
  const who = subjectOf(clip.who, scene, clip.start)
  const stand = (at: number) => {
    const actor = clipOf(who!, scene, at)
    const place = standOf(actor, scene, input)
    const { x, y, scale } = headOf(actor, scene, at, place, input)
    // Người đặt nghiêng (em bé dựa trong nôi) thì mặt lệch khỏi chân. Khung dọc hẹp nên phải nhìn đúng mặt.
    const lean = tall && place.rotate && !['nam', 'nga'].includes(poseNow(actor.poses, at - actor.start)) ? (place.rotate * Math.PI) / 180 : 0
    const aside = (Math.sin(lean) * (FACE.middle - (mountOf(actor, scene) ? HIP : 0)) * scale * input.height) / input.width
    // Camera không chạy theo thì đợi sẵn ở chỗ người đó sẽ đứng.
    return { x: x + aside + pathAt(move === 'theo' ? actor : { ...actor, from: undefined }, at - actor.start, tall).dx, y, scale }
  }
  const start = who === undefined ? undefined : stand(clip.start)
  const close = (size === 'can' || size === 'dac-ta' || size === 'qua-vai') && start
  const thing = scene.clips.find((c) => c.track === 'prop' && c.ref === who)
  const over = size === 'qua-vai' ? shoulderFor(clip, scene) : undefined
  const roams = move === 'theo' || move === 'lia-trai' || move === 'lia-phai'
  const grow = move === 'day-vao' ? lerp(1, PUSH, p) : move === 'lui-ra' ? lerp(PUSH, 1, p) : 1
  /** Độ phóng đặt bằng tay là của khung đầu, nên lúc bắt đầu chưa nhân gì. */
  const since = move === 'lui-ra' ? grow / PUSH : grow

  /** Trung cảnh khung dọc: người được nhìn và người đứng gần họ nhất, phóng vừa khít. */
  const pair = () => {
    const near = scene.clips.filter((c) => c.track === 'actor' && (isShown(c, clip.start) || c.ref === who)).map((c) => ({ c, at: standOf(c, scene, input) }))
    const main = near.find(({ c }) => c.ref === who) ?? near[0]
    if (!main) return undefined
    const other = near.filter(({ c }) => c.ref !== main.c.ref).toSorted((a, b) => Math.abs(a.at.x - main.at.x) - Math.abs(b.at.x - main.at.x))[0]
    const both = [main, ...(other ? [other] : [])].map(({ c, at }) => ({ ...at, half: (at.scale * input.height * aspect(c, input.images)) / input.width / 2 }))
    const [left, right] = [Math.min(...both.map((b) => b.x - b.half)), Math.max(...both.map((b) => b.x + b.half))]
    return { x: (left + right) / 2, zoom: clamp(Math.min(TALL.wide / (right - left), TALL_STAGE / Math.max(...both.map((b) => b.scale))), 1, TALL.max) }
  }
  const two = tall && size === 'trung' && !roams ? pair() : undefined
  const fills = (c: Clip | undefined, scale: number, want: number) => clamp(Math.min(want / scale, c ? (TALL.wide * input.width) / (scale * input.height * aspect(c, input.images)) : Infinity), 1, TALL.max)
  const zoomOf = () => {
    if (two) return two.zoom
    if (close && thing) {
      const [high, wide] = [start.scale, (start.scale * input.height * aspect(thing, input.images)) / input.width]
      return clamp((size === 'can' ? 0.6 : 0.85) / Math.max(high, wide), 1, tall ? 3 : FACE.max)
    }
    if (close && tall) return fills(size === 'dac-ta' ? undefined : clipOf(who!, scene, clip.start), start.scale, TALL[size as 'can'])
    if (close && size === 'dac-ta') return clamp(1 / (FACE.part * start.scale), CLOSE.min, FACE.max)
    if (close && size === 'qua-vai') return clamp(1 / (OVER.part * start.scale), CLOSE.min, 3)
    if (close) return clamp(1 / (BUST * start.scale), CLOSE.min, Math.min(CLOSE.max, CLOSE.tallest / start.scale))
    if (tall) return roams ? 1.15 : 1
    if (size === 'toan') return roams ? 1.25 : 1
    const tallest = Math.max(0, ...scene.clips.filter((c) => c.track === 'actor').map((c) => standOf(c, scene, input).scale))
    return Math.max(roams ? 1.1 : 1, Math.min(MEDIUM, 0.9 / Math.max(0.01, tallest)))
  }
  const placed = tall ? undefined : clip.place
  const zoom = placed ? placed.scale * since : zoomOf() * grow
  const top = tall ? TALL_CAPTION + 0.01 : 0.08
  let view: View = placed ? { x: placed.x, y: placed.y, zoom }
    : close && thing ? { x: start.x, y: start.y - start.scale / 2 - (tall ? 0.06 / zoom : 0), zoom }
    : close && size === 'dac-ta' ? { x: start.x, y: start.y - start.scale * FACE.middle - (tall ? 0.04 / zoom : 0), zoom }
    : close ? { x: start.x + ((over?.side ?? 0) * OVER.aside) / zoom, y: start.y - start.scale + (0.5 - top) / zoom, zoom }
      // Chân đứng yên một chỗ trong khung dù phóng bao nhiêu.
      : { x: two?.x ?? 0.5, y: foot - (foot - 0.5) / zoom, zoom }
  if (!placed && !close && !two && start && clip.who) {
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
