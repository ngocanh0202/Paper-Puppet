import { nameKey } from './names.ts'
import { flameKeys } from './flame.ts'
import { gaitKeys } from './gait.ts'
import { blinks } from './motion.ts'
import { poseNow } from './paper/stance.ts'
import { BEHIND, DEFAULT_TURN } from './paper/turn.ts'
import { sameProp, seatOf, type Seat } from './seats.ts'
import type { Puppet } from './puppet.ts'
import type { Sprite } from './sprite.ts'
import { FRONT, clipEnd, type Clip, type Place, type Timeline, type TimelineScene } from './timeline.ts'

/** Phần khung luôn nhìn thấy: khung dọc bị giao diện Shorts và TikTok che trên và dưới. */
export const SAFE = { wide: { side: 0.05, top: 0.05, bottom: 0.95 }, tall: { side: 0.05, top: 0.12, bottom: 0.8 } }
/** Khung dọc: lời nằm ở dải trên đầu người, trên mức này; người và đồ vật đứng từ đó xuống tới chân. Nút của Shorts che mép phải và đáy, còn dải này thì trống. */
export const TALL_CAPTION = 0.3
/** Người cao nhất ở khung dọc: từ chân tới sát dưới lời. */
export const TALL_STAGE = SAFE.tall.bottom - TALL_CAPTION

export interface Images { get(key: string): Sprite | undefined }
/** Những gì cần để biết hình nằm ở đâu trong khung. */
/** `faces`: khung lông mày, mắt, miệng của từng nhân vật, theo điểm ảnh của hình gốc. */
export interface Sizes { images: Images; puppets?: Record<string, Puppet>; width: number; height: number; faces?: Record<string, { x: number; y: number; w: number; h: number }> }

export const isTurned = ({ track, turn }: Pick<Clip, 'track' | 'turn'>) => track === 'actor' && turn !== undefined && turn !== FRONT
export function imageKey(clip: Pick<Clip, 'track' | 'ref' | 'expression' | 'turn'>, mouth: 'open' | 'closed' = 'closed'): string | null {
  if (clip.track === 'background') return `bg:${nameKey(clip.ref ?? '')}`
  if (clip.track === 'prop') return `prop:${nameKey(clip.ref ?? '')}`
  return clip.track === 'actor' ? `actor:${clip.ref}:${clip.expression}${isTurned(clip) ? `@${clip.turn}` : ''}:${mouth}` : null
}
/** Đổi hướng thì như lật một tờ giấy: mỏng dần tới lúc đổi rồi mở ra, mỗi nửa bấy nhiêu giây. */
const FLIP = 0.12
/** Riêng cái đầu thì lật nhanh hơn. */
const HEAD_FLIP = 0.08
/** Cưỡi, bò, cúi chào thì phải nhìn sang bên: không có hình nhìn thẳng ra. */
const sideways = <C extends Pick<Clip, 'turn' | 'face' | 'poses'>>(clip: C): C => (clip.poses?.some((p) => p.pose === 'cuoi' || p.pose === 'bo' || p.pose === 'cui') && (clip.turn ?? FRONT) === FRONT ? { ...clip, turn: DEFAULT_TURN } : clip)
/** Hướng của người đó ở giây `t` của khối; `spin` là bề ngang lúc đang lật. */
export function facingAt(clip: Pick<Clip, 'turn' | 'face' | 'faces' | 'poses'>, t: number): Pick<Clip, 'turn' | 'face'> & { spin: number; head?: Pick<Clip, 'turn' | 'face'> & { spin: number } } {
  let now: Pick<Clip, 'turn' | 'face'> = { turn: clip.turn, face: clip.face }
  let spin = 1
  let head: (Pick<Clip, 'turn' | 'face'> & { spin: number }) | undefined
  for (const { start, turn, face, head: only } of clip.faces ?? []) {
    if (only) {
      if (now.turn === BEHIND) continue
      const was = head ?? now
      const flips = (turn !== (was.turn ?? FRONT) || face !== was.face) && start > 0.001
      const thin = flips ? Math.max(0.05, Math.sin((Math.min(1, Math.abs(t - start) / HEAD_FLIP) * Math.PI) / 2)) : 1
      if (start > t) { if (thin < 1) head = { ...was, spin: thin }; break }
      head = { turn, face, spin: thin }
      continue
    }
    const changes = (turn !== (now.turn ?? FRONT) || face !== now.face) && start > 0.001
    if (changes) spin = Math.min(spin, Math.max(0.05, Math.sin((Math.min(1, Math.abs(t - start) / FLIP) * Math.PI) / 2)))
    if (start > t) break
    now = { turn, face }
    head = undefined
  }
  const { turn, face } = sideways({ ...now, poses: clip.poses })
  return { turn, face, spin, ...(head && { head: { ...sideways({ turn: head.turn, face: head.face, poses: clip.poses }), spin: head.spin } }) }
}
/** Khối này lần lượt ở từng hướng, để biết cần những hình nào. */
export const posesOf = (clip: Clip): Clip[] => [clip, ...(clip.faces ?? []).map(({ turn, face }) => ({ ...clip, turn, face }))].map(sideways).concat(clip.shoulder ? [{ ...clip, turn: BEHIND }] : [])
/** Đổi dáng hoặc đi lại thì cần bộ rối có chân gập được. */
export const needsLegs = ({ poses, path, from, fighting }: Pick<Clip, 'poses' | 'path' | 'from' | 'fighting'>) => Boolean(fighting || path || from || poses?.some((p) => p.pose !== 'dung'))
/** Có lúc nhắm mắt, hoặc nhúc nhích riêng cái đầu: cần bộ rối có hình nhắm mắt. */
export const shuts = ({ effects, alive, reactions, turn }: { effects?: Clip['effects']; alive?: boolean; reactions?: Clip['reactions']; turn?: string }) => blinks(effects) || (turn !== BEHIND && Boolean(alive || reactions?.length))
/** Khóa của bộ rối tay rời, chỉ có ở người đang có cử chỉ, đổi dáng hoặc đi lại. */
export const puppetKey = (clip: Pick<Clip, 'track' | 'ref' | 'expression' | 'turn' | 'gestures' | 'poses' | 'path' | 'from' | 'fighting' | 'faces'> & { effects?: Clip['effects']; alive?: boolean; reactions?: Clip['reactions'] }): string | null =>
  (clip.track === 'actor' && (shuts(clip) || clip.gestures?.length || clip.faces?.some((f) => f.head) || needsLegs(clip)) ? `puppet:${clip.ref}:${clip.expression}${isTurned(clip) ? `@${clip.turn}` : ''}${needsLegs(clip) ? '+chan' : ''}${shuts(clip) ? '+mat' : ''}` : null)
/** Nền và tờ mảnh rối thì dán nguyên; người và đạo cụ thì cắt viền, thêm bóng. */
export const isCutout = (key: string) => !key.startsWith('bg:') && !key.startsWith('puppet:')
/** Hình có bị lật ngang không. Người đang quay mặt thì theo hướng nhìn, còn lại theo nút lật. */
export const isFlipped = (clip: Pick<Clip, 'track' | 'turn' | 'face'>, { flip }: Pick<Place, 'flip'>) => (isTurned(clip) ? clip.face === 'trai' : flip)
/** Hình nhìn thẳng của cùng biểu cảm, dùng tạm khi hình quay chưa có. */
export const frontKey = (key: string) => (key.startsWith('actor:') ? key.replace(/@[^:]*/, '') : key)
/** Các tờ vẽ to của nền làm từ bộ khung giấy: tờ xa và tờ gần, hoặc một tờ liền. Chưa có thì dùng hình đã duyệt. */
export const sheetKeys = (clip: Pick<Clip, 'ref'>) => { const key = `bg:${nameKey(clip.ref ?? '')}`; return { far: `${key}#xa`, near: `${key}#gan`, side: `${key}#ben`, whole: `${key}#lien` } }
/** Mọi tờ của một nền, kèm các dáng lửa của tờ có đồ vật. */
const backdropKeys = (clip: Pick<Clip, 'ref'>) => { const { far, near, side, whole } = sheetKeys(clip); return [far, side, ...flameKeys(near), ...flameKeys(whole)] }
export const imageKeys = ({ scenes }: Pick<Timeline, 'scenes'>): string[] => [...new Set(scenes.flatMap((s) =>
  s.clips.flatMap((c) => (c.track === 'background' && s.framed ? [imageKey(c)!, ...backdropKeys(c)] : c.track === 'actor' ? posesOf(c).flatMap((p) => [imageKey(p)!, imageKey(p, 'open')!, ...(puppetKey(p) ? [puppetKey(p)!] : [])]) : c.track === 'prop' && gallops(c, s) ? [imageKey(c)!, ...gaitKeys(imageKey(c)!)] : c.track === 'prop' && c.ref ? flameKeys(imageKey(c)!) : imageKey(c) ?? []))))]

export const isTall = ({ width, height }: { width: number; height: number }) => height > width
/** `propY` chỉ còn cho cảnh dựng từ bản cũ, đạo cụ treo phía trên người. */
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
  // Đồ vật đang có người ngồi thì chiếm một chỗ trong hàng người, người ngồi thì không.
  const x = (c: Clip) => c.place?.x ?? 0.5
  const row: Clip[][] = []
  for (const c of scene.clips.filter((o) => (track === 'actor' ? (o.track === 'actor' && !mountOf(o, scene)) || ridden(o, scene) : o.track === track && !ridden(o, scene))).sort((a, b) => x(a) - x(b) || (a.id < b.id ? -1 : 1))) {
    const same = row.find((spot) => spot[0]!.ref === c.ref && spot.every((o) => clipEnd(o) <= c.start + 0.001 || clipEnd(c) <= o.start + 0.001))
    if (same) same.push(c)
    else row.push([c])
  }
  return row
}

/** Chân người lớn trong toàn cảnh; cao hơn mức này bấy nhiêu thì là không đặt dưới đất. */
const LAND = { y: 0.95, off: 0.06 }
/** Món thấp hơn nửa người thì đứng gần ống kính hơn chân người bấy nhiêu, để không khuất sau họ. */
const NEARER = 0.08
/** Khung dọc: chỗ của đạo cụ trong cảnh có người. `k` là hệ số co của mọi người. */
function tallProp(clip: Clip, base: Place, people: { place: Place; x: number }[], k: number, spots: number, input: Sizes): Place {
  const shape = (aspect(clip, input.images) * input.height) / input.width
  const scale = Math.min(base.scale * k, TALL_TOP, 0.9 / (spots * shape))
  const inside = (x: number) => { const half = Math.min(0.5, (scale * shape) / 2); return Math.min(1 - half, Math.max(half, x)) }
  // Một phần bề ngang của khung ngang bằng bấy nhiêu phần bề ngang của khung dọc, khi hình to như nhau.
  const stretch = (16 / 9) * (input.height / input.width)
  const raised = LAND.y - base.y
  const away = (p: Place) => Math.abs(base.x - p.x)
  const holder = people.toSorted((a, b) => away(a.place) - away(b.place))[0]!
  const reach = ((PLACEHOLDER.actor * holder.place.scale + aspect(clip, input.images) * base.scale) / 2) * (9 / 16)
  if (raised > LAND.off && raised < holder.place.scale && away(holder.place) <= reach) {
    return { ...base, x: inside(holder.x + (base.x - holder.place.x) * k * stretch), y: SAFE.tall.bottom + (base.y - holder.place.y) * k, scale }
  }
  const marks = [{ from: 0, to: 0 }, ...people.map(({ place, x }) => ({ from: place.x, to: x })).filter(({ from }) => from > 0 && from < 1).sort((a, b) => a.from - b.from), { from: 1, to: 1 }]
  const next = Math.max(1, marks.findIndex((m) => m.from >= Math.min(1, Math.max(0, base.x))))
  const [a, b] = [marks[next - 1]!, marks[next]!]
  const x = a.to + ((Math.min(1, Math.max(0, base.x)) - a.from) / Math.max(1e-6, b.from - a.from)) * (b.to - a.to)
  const tallest = Math.max(...people.map(({ place }) => place.scale)) * k
  return { ...base, x: inside(x), y: SAFE.tall.bottom + (scale < tallest / 2 ? NEARER : 0), scale }
}

/** Đồ vật mà người này đang ở trên. */
export const mountOf = (clip: Clip, { clips }: Pick<TimelineScene, 'clips'>): Clip | undefined => {
  if (clip.track !== 'actor' || !clip.on) return undefined
  const same = clips.filter((c) => c.track === 'prop' && sameProp(c.ref, clip.on!.prop))
  return same.find((c) => isShown(c, clip.start)) ?? same[0]
}
/** Người đang ở trên đồ vật này, lúc `t` nếu có. */
export const riderOf = (prop: Clip, scene: Pick<TimelineScene, 'clips'>, t?: number): Clip | undefined => (prop.track === 'prop' ? scene.clips.find((c) => c.on && (t === undefined || isShown(c, t)) && mountOf(c, scene) === prop) : undefined)
/** Con vật này có lúc tự đi, hoặc chở người đi, nên cần chân rời. */
export const gallops = (prop: Clip, scene: Pick<TimelineScene, 'clips'>): boolean => prop.track === 'prop' && [prop, ...scene.clips.filter((c) => mountOf(c, scene) === prop)].some((c) => c.path || c.from || scene.clips.some((x) => x.track === 'fx' && x.ref === 'chom-len' && (c.track === 'prop' ? sameProp(c.ref, x.who ?? '') : x.who === c.ref)))
const ridden = (clip: Clip, scene: TimelineScene) => riderOf(clip, scene) !== undefined
/** Chỗ ngồi, theo khung đồ vật: `x`, `y` là bao nhiêu phần bề ngang và chiều cao. */
export const seatFor = ({ on }: Clip): Seat => { const { x, y, rim } = on!; const seat = seatOf(on!.prop); return { ...seat, ...(x !== undefined && { x }), ...(y !== undefined && { y }), ...(rim !== undefined && { rim }) } }
/** Vật cưỡi vẽ đầu hướng sang phải, nên quay theo người cưỡi. */
export const mountFlip = (prop: Clip, place: Pick<Place, 'flip'>, rider: Clip | undefined, t: number): boolean =>
  (rider && poseNow(rider.poses, t - rider.start) === 'cuoi' ? place.flip !== (facingAt(rider, t - rider.start).face === 'trai') : place.flip)
/** Nằm trong đồ vật có thành thì nằm cao gần bằng thành, không thì chỉ thấy cái búi tóc. */
export const lieAt = ({ y, rim }: Seat) => (rim === undefined ? y : Math.max(y, rim * 0.93))
/** Lúc ngồi, bàn chân ở dưới mông bấy nhiêu phần chiều cao người. */
export const HIP = 0.27

/** Chỗ đứng của nền, người, đạo cụ trong cảnh, chưa qua camera. Khung dọc tự xếp lại cho vừa bề ngang, trừ những gì đã chỉnh trong `tall`. */
export function standOf(clip: Clip, scene: TimelineScene, input: Sizes): Place {
  const base = clip.place ?? (clip.track === 'background' || clip.track === 'caption'
    ? { x: 0.5, y: 0.5, scale: 1, rotate: 0, flip: false } : { x: 0.5, y: 0.95, scale: 0.5, rotate: 0, flip: false })
  const mount = mountOf(clip, scene)
  if (mount) {
    const under = standOf(mount, scene, input)
    const scale = clip.place && mount.place ? (base.scale * under.scale) / mount.place.scale : base.scale
    const seat = seatFor(clip)
    const flip = mountFlip(mount, under, clip, clip.start) ? -1 : 1
    return { ...base, x: under.x + (flip * seat.x * under.scale * input.height * aspect(mount, input.images)) / input.width, y: under.y - seat.y * under.scale + HIP * scale, scale }
  }
  if (!isTall(input)) return base
  if (clip.track !== 'actor' && clip.track !== 'prop') return { ...base, ...clip.tall }
  const track = ridden(clip, scene) ? 'actor' : clip.track
  const row = rowOf(track, scene)
  const has = (kind: Clip['track']) => rowOf(kind, scene).length > 0
  const slot = 1 / row.length
  // Có cả người lẫn đạo cụ thì đạo cụ nằm phía trên, người thấp lại, để không che nhau.
  const mixed = track === 'prop' ? has('actor') : has('prop')
  const widest = (c: Clip, spots: number) => (((1 / spots) * 0.9 * input.width) / (aspect(c, input.images) * input.height))
  const want = (c: Clip) => (c.place?.scale ?? 0.5) * TALL_GROW
  // Mọi người co theo cùng một hệ số, để trẻ con vẫn thấp hơn người lớn; đạo cụ co theo người.
  const people = rowOf('actor', scene)
  // Ai to ngang thì được nhiều chỗ hơn, để cả hàng người cùng to lên được.
  const broad = people.map((spot) => Math.max(...spot.map((c) => (want(c) * aspect(c, input.images) * input.height) / input.width)))
  const total = broad.reduce((n, w) => n + w, 0)
  const middle = (i: number) => (scene.framed ? (broad.slice(0, i).reduce((n, w) => n + w, 0) + broad[i]! / 2) / total : (i + 0.5) / people.length)
  const shrink = scene.framed ? Math.min(1, ...people.flat().map((c) => TALL_STAGE / want(c)), 0.94 / total)
    : Math.min(1, ...people.flat().map((c) => Math.min(has('prop') ? TALL_SPLIT.actor : TALL_TOP, widest(c, people.length)) / want(c)))
  if (scene.framed && track === 'prop' && mixed) {
    const stands = people.map((spot, i) => ({ place: spot[0]!.place ?? { ...base, x: 0.5, y: LAND.y, scale: 0.5 }, x: spot[0]!.tall?.x ?? middle(i) }))
    return { ...tallProp(clip, base, stands, TALL_GROW * shrink, row.length, input), ...clip.tall }
  }
  const fit = () => {
    if (!scene.framed) return Math.min(track === 'actor' ? Math.min(base.scale * 0.92, mixed ? TALL_SPLIT.actor : 1) : Math.min(base.scale * 0.6, TALL_SPLIT.prop), widest(clip, row.length))
    return track === 'actor' ? want(clip) * shrink : Math.min(want(clip) * shrink, TALL_SPLIT.prop, widest(clip, row.length))
  }
  const spot = row.findIndex((s) => s.includes(clip))
  return { ...base, x: track === 'actor' ? middle(spot) : (spot + 0.5) * slot, y: mixed && track === 'prop' ? TALL_SPLIT.propY : SAFE.tall.bottom, scale: fit(), ...clip.tall }
}

export const layerOf = (c: Clip) => c.layer ?? (c.track === 'actor' ? 20 : 10)
export const isShown = (c: Clip, t: number) => t >= c.start - 1e-6 && t < clipEnd(c) - 1e-6
