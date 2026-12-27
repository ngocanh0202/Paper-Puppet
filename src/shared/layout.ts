import { nameKey } from './names.ts'
import type { Sprite } from './sprite.ts'
import { FRONT, clipEnd, type Clip, type Place, type Timeline, type TimelineScene } from './timeline.ts'

/** Phần khung luôn nhìn thấy: khung dọc bị giao diện Shorts và TikTok che trên và dưới. */
export const SAFE = { wide: { side: 0.05, top: 0.05, bottom: 0.95 }, tall: { side: 0.05, top: 0.12, bottom: 0.8 } }

export interface Images { get(key: string): Sprite | undefined }
/** Những gì cần để biết hình nằm ở đâu trong khung. */
export interface Sizes { images: Images; width: number; height: number }

export const isTurned = ({ track, turn }: Pick<Clip, 'track' | 'turn'>) => track === 'actor' && turn !== undefined && turn !== FRONT
export function imageKey(clip: Pick<Clip, 'track' | 'ref' | 'expression' | 'turn'>, mouth: 'open' | 'closed' = 'closed'): string | null {
  if (clip.track === 'background') return `bg:${nameKey(clip.ref ?? '')}`
  if (clip.track === 'prop') return `prop:${nameKey(clip.ref ?? '')}`
  return clip.track === 'actor' ? `actor:${clip.ref}:${clip.expression}${isTurned(clip) ? `@${clip.turn}` : ''}:${mouth}` : null
}
/** Đổi hướng thì như lật một tờ giấy: mỏng dần tới lúc đổi rồi mở ra, mỗi nửa bấy nhiêu giây. */
const FLIP = 0.12
/** Hướng của người đó ở giây `t` của khối; `spin` là bề ngang lúc đang lật. */
export function facingAt(clip: Pick<Clip, 'turn' | 'face' | 'faces'>, t: number): Pick<Clip, 'turn' | 'face'> & { spin: number } {
  let now: Pick<Clip, 'turn' | 'face'> = { turn: clip.turn, face: clip.face }
  let spin = 1
  for (const { start, turn, face } of clip.faces ?? []) {
    const changes = (turn !== (now.turn ?? FRONT) || face !== now.face) && start > 0.001
    if (changes) spin = Math.min(spin, Math.max(0.05, Math.sin((Math.min(1, Math.abs(t - start) / FLIP) * Math.PI) / 2)))
    if (start > t) break
    now = { turn, face }
  }
  return { ...now, spin }
}
/** Khối này lần lượt ở từng hướng, để biết cần những hình nào. */
export const posesOf = (clip: Clip): Clip[] => [clip, ...(clip.faces ?? []).map(({ turn, face }) => ({ ...clip, turn, face }))]
/** Khóa của bộ rối tay rời, chỉ có ở người đang có cử chỉ. */
export const puppetKey = (clip: Pick<Clip, 'track' | 'ref' | 'expression' | 'turn' | 'gestures'>): string | null =>
  (clip.track === 'actor' && clip.gestures?.length ? `puppet:${clip.ref}:${clip.expression}${isTurned(clip) ? `@${clip.turn}` : ''}` : null)
/** Nền và tờ mảnh rối thì dán nguyên; người và đạo cụ thì cắt viền, thêm bóng. */
export const isCutout = (key: string) => !key.startsWith('bg:') && !key.startsWith('puppet:')
/** Hình có bị lật ngang không. Người đang quay mặt thì theo hướng nhìn, còn lại theo nút lật. */
export const isFlipped = (clip: Pick<Clip, 'track' | 'turn' | 'face'>, { flip }: Pick<Place, 'flip'>) => (isTurned(clip) ? clip.face === 'trai' : flip)
/** Hình nhìn thẳng của cùng biểu cảm, dùng tạm khi hình quay chưa có. */
export const frontKey = (key: string) => (key.startsWith('actor:') ? key.replace(/@[^:]*/, '') : key)
/** Các tờ vẽ to của nền làm từ bộ khung giấy: tờ xa và tờ gần, hoặc một tờ liền. Chưa có thì dùng hình đã duyệt. */
export const sheetKeys = (clip: Pick<Clip, 'ref'>) => { const key = `bg:${nameKey(clip.ref ?? '')}`; return { far: `${key}#xa`, near: `${key}#gan`, side: `${key}#ben`, whole: `${key}#lien` } }
export const imageKeys = ({ scenes }: Pick<Timeline, 'scenes'>): string[] => [...new Set(scenes.flatMap((s) =>
  s.clips.flatMap((c) => (c.track === 'background' && s.framed ? [imageKey(c)!, ...Object.values(sheetKeys(c))] : c.track === 'actor' ? posesOf(c).flatMap((p) => [imageKey(p)!, imageKey(p, 'open')!, ...(puppetKey(p) ? [puppetKey(p)!] : [])]) : imageKey(c) ?? []))))]

export const isTall = ({ width, height }: { width: number; height: number }) => height > width
const TALL_SPLIT = { actor: 0.46, prop: 0.18, propY: 0.33 }
export const PLACEHOLDER = { actor: 0.48, prop: 1 }
export const aspect = (clip: Clip, images: Images) => {
  const box = images.get(imageKey(clip)!)?.box
  return box ? box.w / box.h : PLACEHOLDER[clip.track as 'actor'] ?? 1
}

/** Cảnh có camera ghi cỡ theo toàn cảnh; ra khung dọc thì to bằng trung cảnh. */
const TALL_GROW = 1.44 * 0.92
const TALL_TOP = 0.68
/** Các chỗ đứng từ trái sang phải. Một người bị cắt thành nhiều khối nối nhau vẫn chỉ chiếm một chỗ. */
function rowOf(track: Clip['track'], scene: TimelineScene): Clip[][] {
  const x = (c: Clip) => c.place?.x ?? 0.5
  const row: Clip[][] = []
  for (const c of scene.clips.filter((o) => o.track === track).sort((a, b) => x(a) - x(b) || (a.id < b.id ? -1 : 1))) {
    const same = row.find((spot) => spot[0]!.ref === c.ref && spot.every((o) => clipEnd(o) <= c.start + 0.001 || clipEnd(c) <= o.start + 0.001))
    if (same) same.push(c)
    else row.push([c])
  }
  return row
}

/** Chỗ đứng của nền, người, đạo cụ trong cảnh, chưa qua camera. Khung dọc tự xếp lại cho vừa bề ngang, trừ những gì đã chỉnh trong `tall`. */
export function standOf(clip: Clip, scene: TimelineScene, input: Sizes): Place {
  const base = clip.place ?? (clip.track === 'background' || clip.track === 'caption'
    ? { x: 0.5, y: 0.5, scale: 1, rotate: 0, flip: false } : { x: 0.5, y: 0.95, scale: 0.5, rotate: 0, flip: false })
  if (!isTall(input)) return base
  if (clip.track !== 'actor' && clip.track !== 'prop') return { ...base, ...clip.tall }
  const row = rowOf(clip.track, scene)
  const has = (track: Clip['track']) => scene.clips.some((c) => c.track === track)
  const slot = 1 / row.length
  // Có cả người lẫn đạo cụ thì đạo cụ nằm phía trên, người thấp lại, để không che nhau.
  const mixed = clip.track === 'prop' ? has('actor') : has('prop')
  const widest = (c: Clip, spots: number) => (((1 / spots) * 0.9 * input.width) / (aspect(c, input.images) * input.height))
  const fit = () => {
    if (!scene.framed) return Math.min(clip.track === 'actor' ? Math.min(base.scale * 0.92, mixed ? TALL_SPLIT.actor : 1) : Math.min(base.scale * 0.6, TALL_SPLIT.prop), widest(clip, row.length))
    // Mọi người co theo cùng một hệ số, để trẻ con vẫn thấp hơn người lớn; đạo cụ co theo người.
    const people = rowOf('actor', scene)
    const want = (c: Clip) => (c.place?.scale ?? 0.5) * TALL_GROW
    const shrink = Math.min(1, ...people.flat().map((c) => Math.min(has('prop') ? TALL_SPLIT.actor : TALL_TOP, widest(c, people.length)) / want(c)))
    return clip.track === 'actor' ? want(clip) * shrink : Math.min(want(clip) * shrink, TALL_SPLIT.prop, widest(clip, row.length))
  }
  return { ...base, x: (row.findIndex((spot) => spot.includes(clip)) + 0.5) * slot, y: mixed && clip.track === 'prop' ? TALL_SPLIT.propY : SAFE.tall.bottom, scale: fit(), ...clip.tall }
}

export const layerOf = (c: Clip) => c.layer ?? (c.track === 'actor' ? 20 : 10)
export const isShown = (c: Clip, t: number) => t >= c.start - 1e-6 && t < clipEnd(c)
