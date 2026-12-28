import { easeBoth, easeOut, part } from './cut.ts'
import { isAct, isTaking, type ActName } from './fx.ts'
import { imageKey, isShown, mountOf, standOf, type Sizes } from './layout.ts'
import { nameKey } from './names.ts'
import { pathAt } from './camera.ts'
import { clipEnd, type Clip, type TimelineScene } from './timeline.ts'

interface Shift { dx: number; dy: number; rotate: number }
/** Hiệu ứng đồ vật đang làm gì với một hình: dời theo phần của khung, xoay theo độ. */
export interface Act extends Shift {
  /** Chưa tới lúc hiện ra. */
  hidden?: boolean
  /** Đã gãy: hai nửa của hình, nửa trái (hoặc trên) trước. */
  halves?: [Shift, Shift]
}
/** Gãy ở giây thứ mấy của khối; trước đó đồ vật rung lên. */
export const SNAP_AT = 0.3
const FALL = 0.55
/** Nhổ: rung, bật lên, rồi về tay. */
const PULL = { shake: 0.55, grab: 1.15 }
/** Tay người ở bấy nhiêu phần chiều cao, và ra trước người bấy nhiêu. */
const HAND = { y: 0.34, x: 0.2 }
const LEAN = 24
/** Giữa thân người ở bấy nhiêu phần chiều cao. */
const BODY = 0.32

const same = (clip: Clip, name: string | undefined) => name !== undefined && (clip.track === 'actor' ? clip.ref === name : clip.track === 'prop' && nameKey(clip.ref ?? '') === nameKey(name))
const personAt = (scene: TimelineScene, who: string | undefined, t: number) => {
  const all = scene.clips.filter((c) => c.track === 'actor' && c.ref === who)
  return all.find((c) => isShown(c, t)) ?? all[0]
}

/** Khối hiệu ứng này có điều khiển hình đó không. Bay lên thì người và vật cưỡi đi cùng nhau. */
function moves(fx: Clip, name: ActName, clip: Clip, scene: TimelineScene): boolean {
  if (isTaking(name)) return clip.track === 'prop' && same(clip, fx.foe)
  if (name !== 'bay-len') return clip.track === 'prop' && same(clip, fx.who)
  const mount = mountOf(clip, scene)
  return same(clip, fx.who) || (mount !== undefined && same(mount, fx.who)) || scene.clips.some((c) => c.track === 'actor' && same(c, fx.who) && mountOf(c, scene) === clip)
}

/** `t` là giây của cảnh. Không bị hiệu ứng nào đụng tới thì trả về `undefined`. */
export function actAt(clip: Clip, scene: TimelineScene, input: Sizes, t: number): Act | undefined {
  if (clip.track !== 'actor' && clip.track !== 'prop') return undefined
  const mine = scene.clips.filter((c) => c.track === 'fx' && isAct(c.ref) && moves(c, c.ref, clip, scene)).toSorted((a, b) => a.start - b.start)
  const waiting = mine[0]?.ref === 'roi-xuong' && t < mine[0].start
  if (waiting) return { dx: 0, dy: 0, rotate: 0, hidden: true }
  const fx = mine.findLast((c) => isShown(c, t))
  // Đã bay khuất, đã mặc vào người thì không quay lại, dù cảnh còn chạy tiếp.
  if (!fx) return mine.some((c) => (c.ref === 'bay-len' || c.ref === 'mac-vao') && t >= clipEnd(c) - 1e-6) ? { dx: 0, dy: 0, rotate: 0, hidden: true } : undefined
  const x = t - fx.start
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
    const walk = pathAt(by, t - by.start)
    const goal = { x: stand.x + walk.dx + (dir * HAND.x * stand.scale * input.height) / input.width, y: stand.y - HAND.y * stand.scale + 0.3 * at.scale }
    return { dx: (goal.x - at.x) * p, dy: -0.02 + (goal.y - at.y + 0.02) * p - 0.5 * p * (1 - p), rotate: dir * LEAN * p }
  }
  if (fx.ref === 'mac-vao') {
    const by = personAt(scene, fx.who, t)
    if (!by) return undefined
    const p = easeBoth(part(x, 0, fx.duration))
    const stand = standOf(by, scene, input)
    // Giữa món đồ tới giữa thân người, bay vòng lên một chút.
    const goal = { x: stand.x + pathAt(by, t - by.start).dx, y: stand.y - BODY * stand.scale + 0.5 * at.scale }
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
    const start = stand ? { dx: stand.x + pathAt(from, t - from.start).dx - at.x, dy: stand.y - 0.3 * stand.scale - at.y } : { dx: 0, dy: -at.y }
    return { dx: start.dx * (1 - easeOut(p)), dy: start.dy * (1 - p * p), rotate: Math.sin(p * Math.PI) * 14 }
  }
  // Bay lên: từ từ rời đất rồi nhanh dần, hết khối thì ra khỏi mép trên.
  const p = part(x, 0, fx.duration)
  return { dx: 0.08 * p * p, dy: -1.25 * p ** 1.8 + Math.sin(x * 2.6) * 0.008 * Math.min(1, p * 5), rotate: -4 * Math.sin(Math.PI * Math.min(1, p * 1.5) / 2) }
}
