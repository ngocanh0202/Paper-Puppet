import { easeBoth, easeOut, part } from './cut.ts'
import { appears, isAct, isTaking, type ActName } from './fx.ts'
import { REAR, REAR_HIP, gaitKey, type Rear } from './gait.ts'
import { aspect, facingAt, imageKey, isShown, isTall, layerOf, mountFlip, mountOf, riderOf, standOf, type Sizes } from './layout.ts'
import { nameKey } from './names.ts'
import { BEHIND } from './paper/turn.ts'
import { CHANGE, headShift, type StanceName } from './paper/stance.ts'
import { pathAt } from './camera.ts'
import { clipEnd, type Clip, type TimelineScene } from './timeline.ts'

interface Shift { dx: number; dy: number; rotate: number }
/** Hiệu ứng đồ vật đang làm gì với một hình: dời theo phần của khung, xoay theo độ. */
export interface Act extends Shift {
  /** Chưa tới lúc hiện ra. */
  hidden?: boolean
  /** Đã gãy: hai nửa của hình, nửa trái (hoặc trên) trước. */
  halves?: [Shift, Shift]
  /** Đang chồm hai chân trước. */
  rear?: Rear
}
/** Miệng con vật, theo bề ngang và chiều cao của hình, tính từ giữa đáy. Vật cưỡi vẽ đầu hướng sang phải. */
const MOUTH_AT = { x: 0.45, y: -0.74 }
const headsLeft = (beast: Clip, scene: TimelineScene, input: Sizes, t: number) => mountFlip(beast, standOf(beast, scene, input), riderOf(beast, scene, t), t)
/** Hình có chân rời thì chân sau đứng yên và thân xoay quanh hông; hình liền thì cả khối xoay quanh móng sau. */
function rearing(beast: Clip, scene: TimelineScene, input: Sizes, t: number, x: number, seconds: number): Act {
  const up = easeOut(part(x, 0, 0.4)) * (1 - easeBoth(part(x, seconds - 0.35, seconds)))
  const tilt = REAR * up
  const dir = headsLeft(beast, scene, input, t) ? -1 : 1
  const tall = standOf(beast, scene, input).scale * input.height
  const jointed = Boolean(input.images.get(gaitKey(imageKey(beast)!, 'than')))
  const [px, py] = [dir * REAR_HIP.x * aspect(beast, input.images) * tall, jointed ? REAR_HIP.y * tall : 0]
  const a = (-dir * tilt * Math.PI) / 180
  return { dx: (px - (px * Math.cos(a) - py * Math.sin(a))) / input.width, dy: (py - (px * Math.sin(a) + py * Math.cos(a))) / input.height, rotate: -dir * tilt, rear: { tilt, t: x } }
}
/** Lửa phun ra từ đâu ở giây `t` của cảnh, theo phần của khung; `size` là chiều dài ngọn lửa so với chiều cao khung. */
export function fireAt(fx: Clip, scene: TimelineScene, input: Sizes, t: number): { x: number; y: number; dir: 1 | -1; size: number } | undefined {
  const all = scene.clips.filter((c) => c.track === 'prop' && same(c, fx.who))
  const beast = all.find((c) => isShown(c, t)) ?? all[0]
  if (!beast) return undefined
  const stand = standOf(beast, scene, input)
  const act = actAt(beast, scene, input, t)
  const walk = walkOf(riderOf(beast, scene, t) ?? beast, input, t)
  const dir = headsLeft(beast, scene, input, t) ? -1 : 1
  const tall = stand.scale * input.height
  const [mx, my] = [dir * MOUTH_AT.x * aspect(beast, input.images) * tall, MOUTH_AT.y * tall]
  const a = ((stand.rotate + (act?.rotate ?? 0)) * Math.PI) / 180
  return { x: stand.x + walk.dx + (act?.dx ?? 0) + (mx * Math.cos(a) - my * Math.sin(a)) / input.width, y: stand.y + (act?.dy ?? 0) + (mx * Math.sin(a) + my * Math.cos(a)) / input.height, dir, size: stand.scale * 0.92 }
}
/** Gãy ở giây thứ mấy của khối; trước đó đồ vật rung lên. */
export const SNAP_AT = 0.3
const FALL = 0.55
/** Nhổ: rung, bật lên, rồi về tay. */
const PULL = { shake: 0.55, grab: 1.15 }
/** Tay người ở bấy nhiêu phần chiều cao, và ra trước người bấy nhiêu. */
const HAND = { y: 0.34, x: 0.2 }
const LEAN = 24
/** Cầm lấy: món đồ tới tay sau bấy nhiêu giây. */
const GRAB = 0.5
/** Ôm bằng hai tay nên nằm gần giữa thân hơn đồ vừa nhổ. */
const HUG = 0.1
/** Món cao hơn bấy nhiêu phần người mà ôm trước ngực thì che mặt: nắm một tay, đưa ra cạnh người. */
const LONG = 0.6
/** Nhảy ra: ở trên không bấy nhiêu giây, cao nhất bấy nhiêu phần của khung. */
const LEAP = { fly: 0.7, high: 0.26 }
/** Giữa thân người ở bấy nhiêu phần chiều cao. */
const BODY = 0.32

const same = (clip: Clip, name: string | undefined) => name !== undefined && (clip.track === 'actor' ? clip.ref === name : clip.track === 'prop' && nameKey(clip.ref ?? '') === nameKey(name))
/** Khung dọc đi quãng ngắn hơn khung ngang, nên món đồ phải đi cùng cách tính với người. */
const walkOf = (clip: Clip, input: Sizes, t: number) => pathAt(clip, t - clip.start, isTall(input))
const personAt = (scene: TimelineScene, who: string | undefined, t: number) => {
  const all = scene.clips.filter((c) => c.track === 'actor' && c.ref === who)
  return all.find((c) => isShown(c, t)) ?? all[0]
}

/** Khối hiệu ứng này có điều khiển hình đó không. Bay lên thì người và vật cưỡi đi cùng nhau. */
function moves(fx: Clip, name: ActName, clip: Clip, scene: TimelineScene): boolean {
  if (isTaking(name)) return clip.track === 'prop' && same(clip, fx.foe)
  if (name === 'phun-lua' || name === 'gay-tren-tay') return false
  if (name === 'chom-len' && clip.track === 'actor') return same(mountOf(clip, scene) ?? clip, fx.who)
  if (name !== 'bay-len') return clip.track === 'prop' && same(clip, fx.who)
  const mount = mountOf(clip, scene)
  return same(clip, fx.who) || (mount !== undefined && same(mount, fx.who)) || scene.clips.some((c) => c.track === 'actor' && same(c, fx.who) && mountOf(c, scene) === clip)
}

const actsOn = (clip: Clip, scene: TimelineScene) => scene.clips.filter((c) => c.track === 'fx' && isAct(c.ref) && moves(c, c.ref, clip, scene)).toSorted((a, b) => a.start - b.start)

/** Món đồ đang trong tay ai thì vẽ ngay trước người đó; còn lại theo lớp của khối. */
export function topLayer(clip: Clip, scene: TimelineScene, t: number): number {
  if (clip.track !== 'prop') return layerOf(clip)
  const last = actsOn(clip, scene).findLast((c) => c.start <= t)
  const by = last?.ref === 'cam-lay' && isShown(last, t) ? personAt(scene, last.who, t) : undefined
  if (!by) return layerOf(clip)
  // Quay lưng thì món ôm trước ngực bị thân che.
  return layerOf(by) + (facingAt(by, t - by.start).turn === BEHIND ? -0.5 : 0.5)
}

/** Ngồi, quỳ, cúi thì tay hạ theo thân bấy nhiêu phần chiều cao người; đổi dáng thì hạ dần. Trên đồ vật thì chỗ ngồi đã tính rồi. */
function handDrop(by: Clip, scene: TimelineScene, t: number): number {
  if (!by.poses || mountOf(by, scene)) return 0
  const down = (pose: StanceName | undefined) => (!pose || pose === 'nam' || pose === 'nga' ? 0 : headShift(pose).y)
  const i = by.poses.findLastIndex((p) => p.start <= t - by.start + 1e-6)
  const now = by.poses[i]
  if (!now) return 0
  const was = i > 0 ? down(by.poses[i - 1]!.pose) : now.start > 0.001 ? 0 : down(now.pose)
  return was + (down(now.pose) - was) * easeOut(part(t - by.start, now.start, now.start + CHANGE))
}

/** Món đồ đang được cầm ở đâu ngay trước khi khối này bắt đầu; không ai cầm thì không có. */
function heldAt(clip: Clip, fx: Clip, scene: TimelineScene, input: Sizes): Shift | undefined {
  if (actsOn(clip, scene).findLast((c) => c !== fx && c.start <= fx.start)?.ref !== 'cam-lay') return undefined
  const act = actAt(clip, before(fx, scene), input, fx.start)
  return act && !act.hidden ? act : undefined
}
const before = (fx: Clip, scene: TimelineScene): TimelineScene => ({ ...scene, clips: scene.clips.filter((c) => c.track !== 'fx' || (c !== fx && c.start <= fx.start)) })

/** `t` là giây của cảnh. Không bị hiệu ứng nào đụng tới thì trả về `undefined`. */
export function actAt(clip: Clip, scene: TimelineScene, input: Sizes, t: number): Act | undefined {
  if (clip.track !== 'actor' && clip.track !== 'prop') return undefined
  const mine = actsOn(clip, scene)
  const waiting = appears(mine[0]?.ref) && t < mine[0]!.start
  if (waiting) return { dx: 0, dy: 0, rotate: 0, hidden: true }
  const fx = mine.findLast((c) => isShown(c, t))
  // Đã bay khuất, đã mặc vào người thì không quay lại, dù cảnh còn chạy tiếp.
  if (!fx) return mine.some((c) => (c.ref === 'bay-len' || c.ref === 'mac-vao') && t >= clipEnd(c) - 1e-6) ? { dx: 0, dy: 0, rotate: 0, hidden: true } : undefined
  // Cầm rồi mà sau đó đã rơi, đã gãy thì thôi, không quay lại tay.
  if (fx.ref === 'cam-lay' && mine.some((c) => c !== fx && c.start > fx.start && c.start <= t)) return undefined
  const x = t - fx.start
  if (fx.ref === 'chom-len') return rearing(mountOf(clip, scene) ?? clip, scene, input, t, x, fx.duration)
  const at = standOf(clip, scene, input)
  if (fx.ref === 'gay-doi') {
    const shiver = x < SNAP_AT ? Math.sin(x * 60) * 0.004 : 0
    if (x < SNAP_AT) return { dx: shiver, dy: 0, rotate: shiver * 400 }
    const p = part(x, SNAP_AT, SNAP_AT + FALL)
    const hop = -0.32 * at.scale * p * (1 - p)
    const box = input.images.get(imageKey(clip)!)?.box
    const upright = box !== undefined && box.h >= box.w
    // Nửa trên ở cao hơn nên rơi xa hơn; nằm xuống rồi thì giữa của mỗi nửa cách đất một chút.
    const down = (side: -1 | 1) => (Math.max(0, 0.95 - at.y) + (upright ? (side < 0 ? 0.68 : 0.18) * at.scale : 0)) * p * p
    const half = (side: -1 | 1): Shift => ({ dx: (side * 0.34 * at.scale * easeOut(p) * input.height) / input.width, dy: hop + down(side), rotate: side * 74 * easeOut(p) })
    return { dx: 0, dy: 0, rotate: 0, halves: [half(-1), half(1)] }
  }
  if (fx.ref === 'nho-len') {
    if (x < PULL.shake) return { dx: Math.sin(x * 45) * 0.005, dy: -0.02 * easeBoth(x / PULL.shake), rotate: Math.sin(x * 32) * 3 }
    const by = personAt(scene, fx.who, t)
    if (!by) return undefined
    const p = easeBoth(part(x, PULL.shake, PULL.grab))
    const stand = standOf(by, scene, input)
    const dir = at.x >= stand.x ? 1 : -1
    const walk = walkOf(by, input, t)
    const goal = { x: stand.x + walk.dx + (dir * HAND.x * stand.scale * input.height) / input.width, y: stand.y - (HAND.y - handDrop(by, scene, t)) * stand.scale + 0.3 * at.scale }
    return { dx: (goal.x - at.x) * p, dy: -0.02 + (goal.y - at.y + 0.02) * p - 0.5 * p * (1 - p), rotate: dir * LEAN * p }
  }
  if (fx.ref === 'cam-lay') {
    const by = personAt(scene, fx.who, t)
    if (!by) return undefined
    // Đang ở tay người khác, hay vừa rơi xuống, thì đi tiếp từ đúng chỗ đó.
    const was = actAt(clip, before(fx, scene), input, fx.start)
    const from = was && !was.hidden ? was : { dx: 0, dy: 0, rotate: 0 }
    const p = easeBoth(part(x, 0, GRAB))
    const stand = standOf(by, scene, input)
    const dir = at.x + from.dx >= stand.x ? 1 : -1
    const reach = at.scale > LONG * stand.scale ? HAND.x : HUG
    const goal = { x: stand.x + walkOf(by, input, t).dx + (dir * reach * stand.scale * input.height) / input.width, y: Math.min(stand.y, stand.y - (HAND.y - handDrop(by, scene, t)) * stand.scale + 0.5 * at.scale) }
    return { dx: from.dx + (goal.x - at.x - from.dx) * p, dy: from.dy + (goal.y - at.y - from.dy) * p - 0.2 * p * (1 - p), rotate: from.rotate * (1 - p) }
  }
  if (fx.ref === 'moc-len') {
    const left = 1 - easeOut(part(x, 0, fx.duration))
    return { dx: Math.sin(x * 40) * 0.004 * left, dy: (1 - at.y + at.scale) * left, rotate: 0 }
  }
  if (fx.ref === 'nhay-ra') {
    const by = personAt(scene, fx.foe, t)
    const stand = by && standOf(by, scene, input)
    const p = part(x, 0, LEAP.fly)
    if (p >= 1) return { dx: 0, dy: -Math.sin(Math.PI * part(x, LEAP.fly, LEAP.fly + 0.25)) * 0.03, rotate: 0 }
    const start = stand ? { dx: stand.x + walkOf(by, input, t).dx - at.x, dy: stand.y - at.y } : { dx: 0, dy: 0 }
    return { dx: start.dx * (1 - p), dy: start.dy * (1 - p) - LEAP.high * 4 * p * (1 - p), rotate: -300 * (1 - p) }
  }
  if (fx.ref === 'mac-vao') {
    const by = personAt(scene, fx.who, t)
    if (!by) return undefined
    const p = easeBoth(part(x, 0, fx.duration))
    const stand = standOf(by, scene, input)
    // Giữa món đồ tới giữa thân người, bay vòng lên một chút.
    const goal = { x: stand.x + walkOf(by, input, t).dx, y: stand.y - BODY * stand.scale + 0.5 * at.scale }
    return { dx: (goal.x - at.x) * p, dy: (goal.y - at.y) * p - 0.5 * p * (1 - p), rotate: 16 * Math.sin(Math.PI * p) }
  }
  if (fx.ref === 'roi-xuong') {
    const from = personAt(scene, fx.foe, t)
    const stand = from && standOf(from, scene, input)
    const p = part(x, 0, FALL)
    if (p >= 1) {
      const bounce = Math.sin(Math.PI * part(x, FALL, FALL + 0.2)) * 0.02
      return bounce > 1e-6 ? { dx: 0, dy: -bounce, rotate: 0 } : undefined
    }
    const held = heldAt(clip, fx, scene, input)
    const start = held ?? (stand ? { dx: stand.x + walkOf(from, input, t).dx - at.x, dy: stand.y - 0.3 * stand.scale - at.y } : { dx: 0, dy: -at.y })
    return { dx: start.dx * (1 - easeOut(p)), dy: start.dy * (1 - p * p), rotate: Math.sin(p * Math.PI) * 14 }
  }
  // Bay lên: từ từ rời đất rồi nhanh dần, hết khối thì ra khỏi mép trên.
  const p = part(x, 0, fx.duration)
  return { dx: 0.08 * p * p, dy: -1.25 * p ** 1.8 + Math.sin(x * 2.6) * 0.008 * Math.min(1, p * 5), rotate: -4 * Math.sin(Math.PI * Math.min(1, p * 1.5) / 2) }
}
