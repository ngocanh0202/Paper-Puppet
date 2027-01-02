import { z } from 'zod'
import { blinks } from './motion.ts'
import { poseNow } from './paper/stance.ts'
import { BEHIND } from './paper/turn.ts'
import type { Clip, TimelineScene } from './timeline.ts'

/** Người nghe phản ứng sau khi một câu dứt. `seconds` là mất bao lâu. */
export const REACTS = {
  gat: { name: 'Gật đầu', seconds: 0.8 },
  lac: { name: 'Lắc đầu', seconds: 0.9 },
  'giat-minh': { name: 'Giật mình', seconds: 0.5 },
  liec: { name: 'Liếc sang người vừa nói', seconds: 0.9 },
  sung: { name: 'Sững người rồi chớp mắt', seconds: 1.5 },
} as const
export type ReactKind = keyof typeof REACTS
export const ReactKindSchema = z.enum(Object.keys(REACTS) as [ReactKind, ...ReactKind[]])
/** Phản ứng với câu nào; `part` là khi đọc được bấy nhiêu phần câu, bỏ trống là sau khi dứt câu một nhịp. */
export const ReactSchema = z.object({ lineId: z.string(), kind: ReactKindSchema, part: z.number().min(0).max(1).optional() })
export type React = z.infer<typeof ReactSchema>
/** Đã biết giờ: `start` tính từ đầu khối, `dir` là phía tránh ra xa người vừa nói. */
export const ReactionSchema = z.object({ lineId: z.string(), kind: ReactKindSchema, start: z.number(), dir: z.number() })
export type Reaction = z.infer<typeof ReactionSchema>
/** Dứt câu rồi, chậm một nhịp mới phản ứng. */
export const LATE = 0.25
/** Phản ứng xong còn nghỉ thêm chút rồi mới hết cảnh. */
export const AFTER = 0.15

/** Dãy số cố định theo tên: lần nào tính cũng ra như nhau, mỗi người một dãy. */
function dice(seed: string): () => number {
  let n = [...seed].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0
  return () => {
    n = (n + 0x6d2b79f5) >>> 0
    let x = Math.imul(n ^ (n >>> 15), 1 | n)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}
const BLINK = { shut: 0.15, least: 2.5, spread: 2.5, twice: 0.18, again: 0.3 }
export function autoBlink(seed: string, t: number): boolean {
  const roll = dice(seed)
  const shut = (at: number) => t >= at && t < at + BLINK.shut
  for (let at = 0.6 + roll() * 3; at <= t;) {
    const again = roll() < BLINK.twice ? BLINK.again : 0
    if (shut(at) || (again && shut(at + again))) return true
    at += again + BLINK.least + roll() * BLINK.spread
  }
  return false
}
const BREATH = { high: 0.007, seconds: 3.5 }
/** Cao gấp mấy lần cỡ thật: luôn từ 1 trở lên. */
export const breathAt = (seed: string, t: number) => 1 + (BREATH.high * (1 - Math.cos((t / BREATH.seconds + dice(seed)()) * Math.PI * 2))) / 2

const STOP = { seconds: 0.35, walk: 3, run: 5.5, runs: 0.5 }
/** Vừa dừng bước: chúi theo hướng đi rồi bật lại. Số độ, dương là ngả sang phải. `t` tính từ đầu khối. */
export function settleAt({ from, path, place }: Pick<Clip, 'from' | 'path' | 'place'>, t: number): number {
  const home = place?.x ?? 0.5
  let out = 0
  for (const [way, far] of [[from, home - (from?.x ?? home)], [path, (path?.x ?? home) - home]] as const) {
    const p = way?.duration && Math.abs(far) > 0.001 ? (t - way.start - way.duration) / STOP.seconds : 0
    if (way && p > 0 && p < 1) out += Math.sign(far) * (Math.abs(far) / way.duration >= STOP.runs ? STOP.run : STOP.walk) * Math.sin(p * Math.PI * 1.5) * (1 - p) * 1.4
  }
  return out
}

/** Đầu dời (theo đơn vị của bộ khung) và nghiêng bao nhiêu độ quanh cổ. */
export interface Nod { dx: number; dy: number; turn: number }
export interface Life { breath: number; shut: boolean; dx: number; dy: number; rotate: number; head?: Nod }
const bump = (p: number) => Math.sin(Math.min(1, Math.max(0, p)) * Math.PI)
/** Những cử động nhỏ của một người ở giây `sceneT` của cảnh. Dời tính theo chiều cao khung, cho người lớn đứng hàng thường. */
export function lifeAt(clip: Clip, scene: TimelineScene, sceneT: number): Life {
  const life: Life = { breath: 1, shut: false, dx: 0, dy: 0, rotate: 0 }
  const t = sceneT - clip.start
  if (clip.track !== 'actor' || poseNow(clip.poses, t) === 'nga') return life
  let stunned = false
  for (const { kind, start, dir } of clip.reactions ?? []) {
    const x = t - start
    const { seconds } = REACTS[kind]
    if (x <= 0 || x >= seconds) continue
    const p = x / seconds
    if (kind === 'gat') {
      const down = Math.sin(p * Math.PI * 2) ** 2 * (p < 0.5 ? 1 : 0.7)
      life.head = { dx: 0, dy: 20 * down, turn: 7 * down }
    } else if (kind === 'lac') {
      const swing = Math.sin(p * Math.PI * 4) * bump(p) ** 0.5
      life.head = { dx: 13 * swing, dy: 0, turn: 6 * swing }
    } else if (kind === 'giat-minh') {
      life.dx = dir * 0.022 * bump(p ** 0.6)
      life.dy = -0.028 * bump(p / 0.55)
      life.rotate = dir * 5 * bump(p ** 0.6)
    } else if (kind === 'sung') {
      stunned = true
      life.shut = [1, 1.3].some((at) => x >= at && x < at + BLINK.shut)
      // Nín thở chứ không khựng lại đột ngột.
      if (clip.alive) life.breath = 1 + (breathAt(scene.id + clip.ref, sceneT) - 1) * Math.max(0, 1 - x / 0.15, (x - 1.3) / 0.2)
    }
  }
  if (!clip.alive) return life
  life.rotate += settleAt(clip, t)
  if (stunned) return life
  life.breath = breathAt(scene.id + clip.ref, sceneT)
  life.shut = clip.turn !== BEHIND && !blinks(clip.effects) && autoBlink(scene.id + clip.ref, sceneT)
  return life
}
