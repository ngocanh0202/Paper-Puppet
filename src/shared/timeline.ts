import { z } from 'zod'
import { LightSchema } from './light.ts'
import { AFTER, LATE, REACTS, ReactSchema, ReactionSchema, type Reaction } from './alive.ts'
import { shouldersIn } from './camera.ts'
import { boutsOf, fightFaces } from './fight.ts'
import { voices as voicesOf } from './names.ts'
import { FX, isFx, isStrike, isTransition, lastsScene } from './fx.ts'
import { EFFECT_NAMES } from './motion.ts'
import { MusicCueSchema, keepMusic } from './music.ts'
import { ShotSchema } from './shot.ts'
import { STANCE_NAMES, type PoseUse, type StanceName } from './paper/stance.ts'
import { seatOf } from './seats.ts'
import { BEHIND, DEFAULT_TURN, HeadTurnSchema } from './paper/turn.ts'
import { GESTURES, REACH, STILL, TALK, type Gesture, type GestureUse } from './paper/gesture.ts'

export const FPS = 30
export const FRAME = 1 / FPS
/** Cảnh không có câu nào dài bấy nhiêu giây. */
const SILENT_SECONDS = 2
/** Tiếng dài hơn mức này là tiếng nền: dừng ở cuối cảnh thay vì tràn sang cảnh sau. */
export const BED_SECONDS = 6
const FADE = 0.5
const EPSILON = 0.005
/** Hiệu ứng đặt ở cuối cảnh thì lùi lại để còn hiện ít nhất bấy nhiêu giây. */
const LEAST_FX = 0.8
/** Đòn đánh cần đủ giờ để thấy trúng và ngã. */
const LEAST_STRIKE = 1.7

/** x, y tính theo khung (0-1), điểm tựa là chân hình. `scale` là chiều cao so với khung. */
export const PlaceSchema = z.object({
  x: z.number().min(-1).max(2), y: z.number().min(-1).max(2), scale: z.number().min(0.02).max(4), rotate: z.number().min(-360).max(360), flip: z.boolean(),
})
export type Place = z.infer<typeof PlaceSchema>
/** `start` tính từ đầu khối; số âm là hiệu ứng đã chạy từ trước, ở nửa sau của khối bị cắt đôi. `duration` 0 nghĩa là tới hết khối. */
export const EffectSchema = z.object({ name: z.enum(EFFECT_NAMES), start: z.number().min(-3600), duration: z.number().min(0) })
export type Effect = z.infer<typeof EffectSchema>

/** Cử chỉ của tay: `id` ở danh sách cử chỉ. `duration` 0 là theo độ dài vốn có, hoặc tới hết khối nếu là cử chỉ lặp. */
export const GestureUseSchema = z.object({ id: z.string(), start: z.number().min(-3600), duration: z.number().min(0) })

/** `turn` của người nhìn thẳng ra khán giả. */
export const FRONT = 'thang'

/** Đi ngang tới `x`. `start` tính từ đầu khối, âm là đã đi từ trước; `duration` 0 là đi tới hết khối. */
export const PathSchema = z.object({ x: z.number().min(-1).max(2), start: z.number().min(-3600), duration: z.number().min(0) })
export type Path = z.infer<typeof PathSchema>
/** Từ `start` (tính từ đầu khối) người đó đổi sang dáng này, giữ tới lần đổi sau. */
export const PoseUseSchema = z.object({ start: z.number().min(-3600), pose: z.enum(STANCE_NAMES) })
/** Ở trên đồ vật nào của cảnh. `prop` trống là không ở trên gì, dù cảnh có ghi. `x`, `y`, `rim` thay cho chỗ ngồi app tự đoán (xem `Seat`). */
export const OnSchema = z.strictObject({ prop: z.string(), x: z.number().min(-1).max(1).optional(), y: z.number().min(-0.5).max(1.5).optional(), rim: z.number().min(0).max(1).optional() })
/** Từ giây `start` của khối thì đổi sang hướng này, giữ tới lần đổi sau. */
export const FacingSchema = z.object({ start: z.number().min(-3600), turn: z.string(), face: z.enum(['trai', 'phai']).optional(), /** Chỉ quay cái đầu, thân giữ nguyên. */ head: z.literal(true).optional() })
export type Facing = z.infer<typeof FacingSchema>
/** Khung nhìn: tâm và độ phóng (`scale` 1 là thấy hết nền). */
export const LensSchema = z.object({ x: z.number().min(-1).max(2), y: z.number().min(0).max(1), scale: z.number().min(1).max(6) })

export const TRACKS = ['camera', 'background', 'prop', 'actor', 'fx', 'caption', 'voice', 'sound'] as const
export type Track = (typeof TRACKS)[number]
/** Những trường chỉnh được của một khối. Giờ tính bằng giây, từ đầu cảnh. */
export const ClipFieldsSchema = z.strictObject({
  start: z.number().min(0),
  duration: z.number().min(FRAME * 0.99),
  /** Tên nền hoặc đạo cụ, slug nhân vật, tên hiệu ứng (FX), id câu, hoặc id âm thanh. */
  ref: z.string().optional(),
  /** Ai đang nói, với khối giọng và chữ thoại. */
  speaker: z.string().optional(),
  /** Nhân vật được hiệu ứng nhấn vào, hoặc được camera nhìn vào. */
  who: z.string().optional(),
  /** Đòn đánh: ai bị đánh, và có ngã không (bỏ trống là theo từng đòn). */
  foe: z.string().optional(),
  fall: z.boolean().optional(),
  expression: z.string().optional(),
  /** Kiểu quay mặt. Không có, hoặc `thang`, là nhìn thẳng. */
  turn: z.string().optional(),
  /** Đang quay mặt thì nhìn sang đâu, tính theo người xem; bỏ trống là phải. Khi đó `place.flip` không có tác dụng. */
  face: z.enum(['trai', 'phai']).optional(),
  text: z.string().optional(),
  place: PlaceSchema.optional(),
  /** Đè lên `place` khi xem ở khung dọc. */
  tall: PlaceSchema.partial().optional(),
  layer: z.number().optional(),
  /** Cỡ cảnh và cách di chuyển của khối camera. Có `place` (scale là độ phóng) thì khung đầu theo `place`; có `to` thì khung cuối theo `to`. */
  shot: ShotSchema.optional(),
  to: LensSchema.optional(),
  /** Người đi ngang trong cảnh. */
  path: PathSchema.optional(),
  /** Người từ `x` đi tới chỗ đứng của mình, xong trước khi đi tiếp theo `path`. */
  from: PathSchema.optional(),
  /** Những lần đổi hướng giữa khối, theo thứ tự giờ. Trước lần đầu tiên thì theo `turn` và `face`. */
  faces: z.array(FacingSchema).max(20).optional(),
  /** Dáng cả người, theo thứ tự giờ; trước lần đầu là đứng. */
  poses: z.array(PoseUseSchema).max(30).optional(),
  on: OnSchema.optional(),
  /** Cỡ chữ so với mặc định. */
  size: z.number().min(0.3).max(3).optional(),
  volume: z.number().min(0).max(2).optional(),
  /** Bỏ qua bấy nhiêu giây đầu của file tiếng. */
  offset: z.number().min(0).optional(),
  effects: z.array(EffectSchema),
  gestures: z.array(GestureUseSchema).optional(),
  /** Khối tự thêm nhưng luôn kéo tới hết cảnh, ví dụ nửa sau của người bị cắt đôi. Đổi `duration` thì tự tắt. */
  fill: z.boolean().optional(),
})
export type ClipFields = z.infer<typeof ClipFieldsSchema>
export const ClipSchema = z.object({
  ...ClipFieldsSchema.shape,
  id: z.string(),
  track: z.enum(TRACKS),
  /** Khối do máy dựng từ storyboard; id của nó không đổi giữa các lần dựng. */
  auto: z.boolean(),
  /** Trường chủ kênh đã tự chỉnh: agent không đổi được, dựng lại không đè. */
  locked: z.array(z.string()),
  /** Trường agent đã chỉnh: dựng lại không đè. */
  kept: z.array(z.string()),
  /** Bản thu lúc khối giọng được dựng hoặc cắt. Khác bản đang dùng nghĩa là chỗ cắt có thể không còn đúng. */
  take: z.string().optional(),
  /** Cử chỉ mà cảnh chọn cho người này; `khong` là đứng yên tay. */
  acting: z.object({ id: z.string(), loop: z.boolean(), /** Bắt đầu cùng câu này, của ai cũng được. */ lineId: z.string().optional() }).optional(),
  /** Cảnh bảo người này đi tới `x`: từ câu nào (không có là đầu cảnh); `run` là chạy tới hết cảnh. */
  going: z.object({ x: z.number(), lineId: z.string().optional(), run: z.boolean(), fast: z.boolean().optional(), turns: z.boolean().optional() }).optional(),
  /** Có lúc làm cái vai ở mép khung (camera qua vai), nên cần hình quay lưng. Tự tính khi xếp lại cảnh. */
  shoulder: z.boolean().optional(),
  /** Người này tự chớp mắt, thở. Tự tính khi xếp lại cảnh, theo `lively` của cảnh và `frozen`. */
  alive: z.boolean().optional(),
  /** Cảnh bảo người này đứng im phăng phắc. */
  frozen: z.boolean().optional(),
  /** Phản ứng mà cảnh chọn, và giờ của chúng tính ra theo giọng. */
  reacting: z.array(ReactSchema).optional(),
  reactions: z.array(ReactionSchema).optional(),
  /** Có đòn đánh trong lúc này, nên cần bộ rối có chân. Tự tính khi xếp lại cảnh. */
  fighting: z.boolean().optional(),
  /** App đã dời khối này từ `from` sang `to` cho khỏi đè lên thứ khác. Cảnh đổi chỗ đứng thì thôi hiệu lực. */
  nudge: z.object({ from: z.number(), to: z.number() }).optional(),
  /** Dáng cảnh chọn cho người này. */
  posing: z.enum(STANCE_NAMES).optional(),
  /** Đầu tự quay theo người đang nói. `last` là người nói câu cuối của cảnh liền trước; có `heads` thì chỉ quay đúng những chỗ đó. */
  attends: z.object({ last: z.string().optional(), heads: z.array(HeadTurnSchema).optional() }).optional(),
  /** Cảnh bảo người này vào từ ngoài khung, ở `x`. */
  entering: z.object({ x: z.number(), fast: z.boolean().optional() }).optional(),
  /** Khối tiếng hoặc hiệu ứng do cảnh đặt: đi theo câu nào (không có là đầu cảnh), và tự nó dài bao nhiêu giây. */
  anchor: z.object({ lineId: z.string().optional(), at: z.enum(['start', 'end']), /** Giữa câu: đọc được bấy nhiêu phần. */ part: z.number().optional(), seconds: z.number(), /** Tiếng bước chân: dừng khi người dừng. */ steps: z.boolean().optional() }).optional(),
})
export type Clip = z.infer<typeof ClipSchema>
export const TimelineSceneSchema = z.object({
  id: z.string(),
  beatId: z.string(),
  /** Khoảng nghỉ cuối cảnh. */
  tail: z.number().min(0),
  /** Tọa độ là của toàn cảnh và có camera. Không có là cảnh dựng từ bản cũ, vẽ như trước. */
  framed: z.boolean().optional(),
  /** Chép từ dấu cùng tên của cả timeline. */
  lively: z.boolean().optional(),
  /** Ánh sáng cảnh chọn riêng; bỏ trống là theo trời của nền. Chỉ có tác dụng khi `lively`. */
  light: LightSchema.optional(),
  clips: z.array(ClipSchema),
  /** Khối do máy dựng mà đã bị xóa; không dựng lại nữa. */
  removed: z.array(z.string()),
  locked: z.array(z.string()),
  kept: z.array(z.string()),
})
export type TimelineScene = z.infer<typeof TimelineSceneSchema>
export const TimelineSchema = z.object({ rev: z.number(), basis: z.string(), pause: z.number(), scenes: z.array(TimelineSceneSchema), music: z.array(MusicCueSchema).optional(),
  /** Người tự chớp mắt, thở; có ánh sáng và bóng. Chỉ tự đặt khi dựng lần đầu, để video cũ giữ nguyên hình. */
  lively: z.boolean().optional() })
export type Timeline = z.infer<typeof TimelineSchema>

/** Không có `id` là thêm khối mới, khi đó cần `track` và đủ `set`. `unlock` trả trường về tự động. `tail` sửa khoảng nghỉ của cảnh. */
export const ClipPatchSchema = z.strictObject({
  sceneId: z.string(),
  id: z.string().optional(),
  track: z.enum(TRACKS).optional(),
  // Chặn ở đây chứ không ở bản lưu: người nói nhiều câu tự có nhiều lần khua tay.
  set: ClipFieldsSchema.extend({ gestures: z.array(GestureUseSchema).max(500) }).partial().optional(),
  /** Đặt khối mới ngay sau khối này. */
  after: z.string().optional(),
  remove: z.boolean().optional(),
  unlock: z.array(z.string()).optional(),
  tail: z.number().min(0).max(30).optional(),
})
export type ClipPatch = z.infer<typeof ClipPatchSchema>
/** Một lần sửa cho mọi cảnh có cùng đạo cụ, người, tiếng... `place` ghi thiếu được. Bỏ `sceneIds` là cả tập. */
export const ManyPatchSchema = z.strictObject({
  track: z.enum(['prop', 'actor', 'background', 'fx', 'sound']),
  ref: z.string().min(1),
  sceneIds: z.array(z.string()).min(1).optional(),
  set: ClipFieldsSchema.omit({ ref: true, gestures: true, place: true }).extend({ place: PlaceSchema.partial() }).partial().optional(),
  remove: z.boolean().optional(),
})
export type ManyPatch = z.infer<typeof ManyPatchSchema>
export interface Overlap { sceneId: string; clipIds: string[]; message: string }
/** Một khối app vừa dời cho khỏi đè. `who` là tên để hiện. */
export interface Moved { sceneId: string; who: string; from: number; to: number }
export interface TimelineView {
  /** Chỉ có ngay sau khi dựng: app đã dời những gì. */
  moved?: Moved[]
  timeline: Timeline
  /** Giọng, lời hoặc cảnh đã đổi từ lần dựng gần nhất. */
  stale: boolean
  overlaps: Overlap[]
  /** Số câu của kịch bản chưa nằm trong cảnh nào. */
  unplaced: number
  seconds: number
  canUndo: boolean
  canRedo: boolean
}

export const clipEnd = ({ start, duration }: Pick<Clip, 'start' | 'duration'>) => start + duration
const onTrack = (scene: TimelineScene, track: Track) => scene.clips.filter((c) => c.track === track)

/** Câu cuối đọc xong cộng khoảng nghỉ. */
export function sceneSeconds(scene: TimelineScene): number {
  const voices = onTrack(scene, 'voice')
  return (voices.length ? Math.max(...voices.map(clipEnd)) : SILENT_SECONDS) + scene.tail
}

export function layoutTimes({ scenes }: Timeline): { sceneId: string; start: number; seconds: number }[] {
  let start = 0
  return scenes.map((scene) => {
    const seconds = sceneSeconds(scene)
    const at = { sceneId: scene.id, start, seconds }
    start += seconds
    return at
  })
}
export const totalSeconds = (t: Timeline) => t.scenes.reduce((sum, s) => sum + sceneSeconds(s), 0)

/** Cử chỉ này có lặp tới hết khối không. Cử chỉ tự tạo thì cần `own`; không có thì coi như làm một lần. */
export const isLoop = (clip: Clip, id: string, own?: Record<string, Gesture>) =>
  Boolean((Object.hasOwn(GESTURES, id) ? GESTURES[id]!.gesture : own?.[id])?.loop ?? (clip.acting?.id === id && clip.acting.loop))
export const isFree = (clip: Clip, field: string) => clip.auto && !clip.locked.includes(field) && !clip.kept.includes(field)

/** Hình tự kéo dài tới hết cảnh, chưa bị ai đặt độ dài. */
export const fillsScene = (clip: Clip) => !['voice', 'sound', 'caption'].includes(clip.track) && (Boolean(clip.fill) || (isFree(clip, 'duration') && (clip.track !== 'fx' || lastsScene(clip.ref) || Boolean(clip.fall))))
/** Những gì thay đổi khi đặt `set` lên một khối đã có. */
export const withFill = (set: Partial<ClipFields>): Partial<ClipFields> => (set.duration !== undefined && set.fill === undefined ? { ...set, fill: undefined } : set)

/** Người vừa trượt vào thì đứng yên một chút rồi mới làm cử chỉ. */
const SETTLE = 0.4
/** Người nói thì khua tay; cử chỉ cảnh đã chọn bắt đầu cùng câu đầu của họ, hoặc đúng câu cảnh đã ghi. */
function gesturesFor({ acting, start, ref }: Clip, voices: Clip[]): GestureUse[] {
  if (acting?.id === STILL) return []
  const talk = voices.filter((v) => v.speaker === ref).map((v): GestureUse => ({ id: TALK, start: Math.max(0, v.start - start), duration: v.duration }))
  if (acting?.lineId) {
    const cue = voices.find((v) => v.ref === acting.lineId)
    return cue ? [...talk, { id: acting.id, start: Math.max(0, cue.start - start) || SETTLE, duration: acting.loop ? cue.duration : 0 }] : talk
  }
  return acting ? [...talk, { id: acting.id, start: talk[0]?.start || SETTLE, duration: acting.loop ? talk[0]?.duration ?? 0 : 0 }] : talk
}

/** Đi bộ bấy nhiêu bề ngang mỗi giây. */
const WALK = 0.3
const RUN = 0.75
/** Đi hoặc chạy một quãng hết bao lâu. */
const strideOf = (distance: number, fast?: boolean) => Math.max(fast ? 0.4 : 0.6, Math.abs(distance) / (fast ? RUN : WALK))
const comeIn = ({ x, fast }: NonNullable<Clip['entering']>, { place, duration }: Clip): Path =>
  ({ x, start: 0, duration: Math.max(FRAME, Math.min(duration * 0.6, strideOf((place?.x ?? 0.5) - x, fast))) })
/** Vào thì nhìn theo hướng đi, tới nơi thì quay về dáng đứng của cảnh, lúc đi tiếp thì quay theo hướng đi. */
function facesFor({ from, path, going, turn, face, place, posing }: Clip): Facing[] {
  const x = place?.x ?? 0.5
  const toward = (start: number, goal: number, here: number): Facing => ({ start, turn: DEFAULT_TURN, face: goal > here ? 'phai' : 'trai' })
  return [
    ...(from ? [toward(from.start, x, from.x), { start: from.start + from.duration, turn: turn ?? (posing === 'cuoi' ? DEFAULT_TURN : FRONT), ...(face && { face }) }] : []),
    ...(path && going?.turns ? [toward(path.start, path.x, x)] : []),
  ]
}
/** Nghe tiếng rồi mới quay đầu, mỗi người chậm hơn người trước một chút cho khỏi đều tăm tắp. */
const NOTICE = { wait: 0.12, each: 0.07 }
/** Câu `lineId` đọc từ giây nào tới giây nào của cảnh. */
function spokenAt(voices: Clip[], lineId: string): Span | undefined {
  const spoken = voices.filter((v) => v.ref === lineId)
  return spoken.length ? [Math.min(...spoken.map((v) => v.start)), Math.max(...spoken.map(clipEnd))] : undefined
}
function reactionsFor(clip: Clip, clips: Clip[], voices: Clip[]): Reaction[] {
  return (clip.reacting ?? []).flatMap(({ lineId, kind, part }) => {
    const span = spokenAt(voices, lineId)
    if (!span) return []
    const speaker = voices.find((v) => v.ref === lineId)!.speaker
    const other = clips.find((c) => c.track === 'actor' && c.ref === speaker && c !== clip)
    const dir = other ? Math.sign((clip.place?.x ?? 0.5) - (other.place?.x ?? 0.5)) || 1 : clip.face === 'phai' ? -1 : 1
    return [{ lineId, kind, start: Math.max(0, (part === undefined ? span[1] + LATE : span[0] + (span[1] - span[0]) * part) - clip.start), dir }]
  }).sort((a, b) => a.start - b.start)
}
/** Giây mà phản ứng cuối cùng của cảnh đã xong. */
const reactedBy = (clips: Clip[]) => Math.max(0, ...clips.flatMap((c) => (c.reactions ?? []).map((r) => c.start + r.start + REACTS[r.kind].seconds + AFTER)))
const LYING = new Set<string | undefined>(['nam', 'nga', 'bo', 'cui'])
/** Những lần riêng cái đầu quay sang người đang nói, tính theo giờ của khối. */
function headsFor(clip: Clip, order: number, clips: Clip[], voices: Clip[]): Facing[] {
  if (!clip.attends || clip.turn === BEHIND || clip.from || clip.path || LYING.has(heldBy(clip))) return []
  type Side = 'trai' | 'thang' | 'phai'
  const front = (clip.turn ?? FRONT) === FRONT
  const body: Side = front ? 'thang' : clip.face ?? 'phai'
  const toward = (who: string | undefined): Side | undefined => {
    const other = clips.find((c) => c.track === 'actor' && c.ref === who && c !== clip)
    const gap = (other?.place?.x ?? 0.5) - (clip.place?.x ?? 0.5)
    return other && Math.abs(gap) > 0.01 ? (gap > 0 ? 'phai' : 'trai') : undefined
  }
  const { last, heads } = clip.attends
  const told = (v: Clip) => clips.some((c) => c.track === 'caption' && c.ref === v.ref && !c.speaker)
  let side: Side = body
  const out: Facing[] = []
  const turn = (start: number, next: Side | undefined) => {
    if (!next || next === side) return
    side = next
    out.push(next === 'thang' ? { start, turn: FRONT, head: true } : { start, turn: front ? DEFAULT_TURN : clip.turn!, face: next, head: true })
  }
  if (!heads) turn(0, toward(last))
  let heard = last
  /** Đang liếc thì liếc xong mới quay theo người khác. */
  let free = 0
  for (const v of voices.toSorted((a, b) => a.start - b.start)) {
    const start = Math.max(free, Math.max(0, v.start - clip.start) + NOTICE.wait + (heads ? 0 : NOTICE.each * order))
    const glance = clip.reactions?.find((r) => r.kind === 'liec' && r.lineId === v.ref)
    const target = glance && toward(v.speaker)
    if (glance && target) {
      // Liếc chỉ thấy được khi trước đó đang không nhìn người ấy.
      if (side === target) turn(Math.min(start, glance.start), body === target ? 'thang' : body)
      const away = side
      turn(glance.start, target)
      free = glance.start + REACTS.liec.seconds
      turn(free, away)
    } else if (heads) turn(start, heads.find((h) => h.lineId === v.ref)?.look)
    else if (told(v)) { if (front) turn(start, 'thang') }
    // Đang nói thì nhìn người vừa nói với mình.
    else if (v.speaker === clip.ref) turn(start, toward(heard) ?? (front ? toward(clips.find((c) => c.track === 'actor' && c !== clip)?.ref) : undefined))
    else turn(start, toward(v.speaker))
    if (!told(v) && v.speaker !== clip.ref) heard = v.speaker
  }
  return out
}
/** Tới nơi mới vào dáng, lúc đi tiếp thì đứng dậy. Cưỡi và bò thì giữ suốt. */
/** Dáng của người này: theo cảnh, không thì theo chỗ ngồi của đồ vật họ ở trên. Đã xuống khỏi đồ vật thì không cưỡi nữa. */
const heldBy = ({ posing, on }: Clip): StanceName | undefined => (on?.prop === '' && posing === 'cuoi' ? undefined : posing ?? (on?.prop ? seatOf(on.prop).pose : undefined))
function posesFor({ from, path }: Clip, held: StanceName): PoseUse[] {
  const stand: StanceName = 'dung'
  if (held === 'cuoi' || held === 'bo') return [{ start: 0, pose: held }]
  return [...(from ? [{ start: 0, pose: stand }] : []), { start: from ? from.start + from.duration : 0, pose: held }, ...(path ? [{ start: path.start, pose: stand }] : [])]
}
function pathFor({ going, start, duration, place, from }: Clip, voices: Clip[]): Path | undefined {
  if (!going) return undefined
  const spoken = voices.filter((v) => v.ref === going.lineId)
  const begin = Math.max(from ? from.start + from.duration : 0, spoken.length ? Math.min(Math.max(0, Math.min(...spoken.map((v) => v.start)) - start), Math.max(0, duration - 0.5)) : 0)
  if (going.run) return { x: going.x, start: begin, duration: 0 }
  return { x: going.x, start: begin, duration: Math.max(FRAME, Math.min(duration - begin, strideOf(going.x - (place?.x ?? 0.5), going.fast))) }
}

/** Tiếng chân bắt đầu ở `start` thì kêu tới lúc nào: khi những người đang đi lúc đó dừng lại, không ai đi thì tới hết cảnh. */
function stepsUntil(clips: Clip[], start: number, seconds: number): number {
  const spans = clips.filter((c) => c.track === 'actor').flatMap((c) => [c.from, c.path].flatMap((way): Span[] => (way ? [[c.start + way.start, way.duration ? c.start + way.start + way.duration : clipEnd(c)]] : [])))
    .filter(([, to]) => to > start + 0.1).sort((a, b) => a[0] - b[0])
  let end = spans[0]?.[1] ?? seconds
  for (const [from, to] of spans) if (from <= end + 0.2) end = Math.max(end, to)
  return Math.min(end, seconds)
}

/** Xếp lại những gì đi theo nhau: câu nối câu, chữ theo giọng, người đang nói thì nhún, hình phủ hết cảnh. Trường đã chỉnh tay giữ nguyên. */
export function arrange(scene: TimelineScene, pause: number): TimelineScene {
  const clips = scene.clips.map((c) => ({ ...c }))
  let cursor = 0
  for (const voice of clips.filter((c) => c.track === 'voice')) {
    if (isFree(voice, 'start')) voice.start = cursor
    cursor = Math.max(cursor, clipEnd(voice) + pause)
  }
  const next = { ...scene, clips }
  const voices = clips.filter((c) => c.track === 'voice')
  for (const clip of clips) if (clip.track === 'actor') {
    const reactions = reactionsFor(clip, clips, voices)
    if (reactions.length) clip.reactions = reactions
    else delete clip.reactions
    if (scene.lively && !clip.frozen) clip.alive = true
    else delete clip.alive
  }
  if (voices.length && clips.some((c) => c.reactions?.length) && ![...scene.locked, ...scene.kept].includes('tail')) next.tail = Math.max(scene.tail, reactedBy(clips) - Math.max(...voices.map(clipEnd)))
  const seconds = sceneSeconds(next)
  // Con gà, khung cửi biết nói: người nói không có mặt, chỉ có đạo cụ mang tên họ.
  const speaksAs = (prop: Clip, who: string | undefined) => Boolean(who && prop.ref && !clips.some((c) => c.track === 'actor' && c.ref === who) && voicesOf(prop.ref, who))
  for (const clip of clips) {
    if (clip.track === 'caption') {
      const spoken = voices.filter((v) => v.ref === clip.ref)
      if (!spoken.length) continue
      if (isFree(clip, 'start')) clip.start = Math.min(...spoken.map((v) => v.start))
      if (isFree(clip, 'duration')) clip.duration = Math.max(FRAME, Math.max(...spoken.map(clipEnd)) - clip.start)
    } else if (clip.track === 'sound') {
      if (!clip.anchor) continue
      const { lineId, at, seconds: file } = clip.anchor
      const spoken = voices.filter((v) => v.ref === lineId)
      if (isFree(clip, 'start') && spoken.length) clip.start = at === 'end' ? Math.max(...spoken.map(clipEnd)) : Math.min(...spoken.map((v) => v.start))
      if (file <= BED_SECONDS) continue
      if (isFree(clip, 'duration')) clip.duration = Math.max(FRAME, Math.min(file, seconds - clip.start))
      if (isFree(clip, 'effects')) {
        const fade = Math.min(FADE, clip.duration / 2)
        clip.effects = [{ name: 'fade-in', start: 0, duration: fade }, { name: 'fade-out', start: clip.duration - fade, duration: fade }]
      }
    } else if (clip.track === 'fx') {
      const spoken = voices.filter((v) => v.ref === clip.anchor?.lineId)
      if (isTransition(clip.ref)) clip.start = 0
      else if (isFree(clip, 'start') && clip.anchor && spoken.length) {
        const start = clip.anchor.at === 'end' ? Math.max(...spoken.map(clipEnd)) : Math.min(...spoken.map((v) => v.start))
        clip.start = Math.max(0, Math.min(start, seconds - (isStrike(clip.ref) ? LEAST_STRIKE : LEAST_FX)))
      }
      if (fillsScene(clip)) clip.duration = Math.max(FRAME, seconds - clip.start)
      else if (isFree(clip, 'duration') && isFx(clip.ref)) clip.duration = Math.max(FRAME, Math.min(FX[clip.ref].seconds, seconds - clip.start))
    } else if (clip.track !== 'voice') {
      if (clip.track === 'camera' && clip.anchor && isFree(clip, 'start')) {
        const spoken = voices.filter((v) => v.ref === clip.anchor!.lineId)
        if (spoken.length) {
          const [from, to] = [Math.min(...spoken.map((v) => v.start)), Math.max(...spoken.map(clipEnd))]
          clip.start = clip.anchor.part !== undefined ? from + (to - from) * clip.anchor.part : clip.anchor.at === 'end' ? to : from
        }
      }
      if (clip.fill || isFree(clip, 'duration')) clip.duration = Math.max(FRAME, seconds - clip.start)
      if ((clip.track === 'actor' || clip.track === 'prop') && isFree(clip, 'effects')) {
        clip.effects = [
          ...clip.effects.filter((e) => e.name !== 'bob'),
          ...voices.filter((v) => (clip.track === 'actor' ? v.speaker === clip.ref : speaksAs(clip, v.speaker))).map((v): Effect => ({ name: 'bob', start: Math.max(0, v.start - clip.start), duration: v.duration })),
        ]
      }
      if (clip.entering && isFree(clip, 'from')) clip.from = comeIn(clip.entering, clip)
      if (clip.going && isFree(clip, 'path')) clip.path = pathFor(clip, voices)
      if (clip.track === 'actor' && isFree(clip, 'poses')) {
        const held = heldBy(clip)
        if (held) clip.poses = posesFor(clip, held)
        else if (clip.on) delete clip.poses
      }
      if (clip.track === 'actor' && isFree(clip, 'gestures')) {
        const gestures = gesturesFor(clip, voices)
        if (gestures.length) clip.gestures = gestures
        else delete clip.gestures
      }
    }
  }
  for (const clip of clips) if (clip.track === 'sound' && clip.anchor?.steps && isFree(clip, 'duration')) {
    const full = clip.anchor.seconds
    clip.duration = Math.max(FRAME, Math.min(full, stepsUntil(clips, clip.start, seconds) - clip.start))
    if (isFree(clip, 'effects')) clip.effects = clip.duration < full - EPSILON ? [{ name: 'fade-out', start: Math.max(0, clip.duration - 0.25), duration: Math.min(0.25, clip.duration) }] : []
  }
  // Đợi mọi khối có giờ rồi mới biết ai cầm lấy món đồ lúc nào.
  for (const { who, start } of clips.filter((c) => c.track === 'fx' && c.ref === 'cam-lay')) {
    const by = clips.find((c) => c.track === 'actor' && c.ref === who && start >= c.start - EPSILON && start < clipEnd(c))
    if (by && isFree(by, 'gestures') && by.acting?.id !== STILL) by.gestures = [...(by.gestures ?? []), { id: REACH, start: Math.max(0, start - by.start), duration: 0 }]
  }
  // Đợi mọi khối có giờ rồi mới biết ai đang đánh ai.
  const bouts = boutsOf(next)
  const shoulders = shouldersIn(next)
  for (const [order, clip] of clips.filter((c) => c.track === 'actor').entries()) {
    const fights = fightFaces(clip, bouts)
    if (shoulders.has(clip)) clip.shoulder = true
    else delete clip.shoulder
    if (fights.length) clip.fighting = true
    else delete clip.fighting
    if (!isFree(clip, 'faces')) continue
    const faces = [...(clip.entering || clip.going?.turns ? facesFor(clip) : []), ...fights, ...(fights.length ? [] : headsFor(clip, order, clips, voices))].sort((a, b) => a.start - b.start)
    if (faces.length) clip.faces = faces
    else delete clip.faces
  }
  return next
}

export function findOverlaps({ scenes }: Timeline): Overlap[] {
  return scenes.flatMap((scene) => {
    const found: Overlap[] = []
    const voices = onTrack(scene, 'voice').sort((a, b) => a.start - b.start)
    voices.slice(1).forEach((voice, i) => {
      if (clipEnd(voices[i]!) > voice.start + EPSILON) found.push({ sceneId: scene.id, clipIds: [voices[i]!.id, voice.id], message: 'Hai câu đọc chồng lên nhau' })
    })
    const turns = scene.clips.filter((c) => c.track === 'fx' && isTransition(c.ref))
    if (turns.length > 1) found.push({ sceneId: scene.id, clipIds: turns.slice(1).map((c) => c.id), message: 'Một cảnh chỉ dùng được một hiệu ứng chuyển cảnh, nên chỉ cái đầu được vẽ' })
    const seconds = sceneSeconds(scene)
    for (const clip of scene.clips) {
      if (clip.track !== 'sound' && clipEnd(clip) > seconds + EPSILON) {
        found.push({ sceneId: scene.id, clipIds: [clip.id], message: `Khối "${clip.text ?? (clip.track === 'fx' && isFx(clip.ref) ? FX[clip.ref].name : clip.ref) ?? clip.track}" dài hơn cảnh, phần thừa không hiện` })
      }
    }
    return found
  })
}

type Span = [from: number, to: number]
const minus = (spans: Span[], [a, b]: Span): Span[] =>
  spans.flatMap(([from, to]): Span[] => (b <= from || a >= to ? [[from, to]] as Span[] : [[from, a], [b, to]] as Span[]).filter(([x, y]) => y > x))

/** Đoạn đi nằm trọn trong phần bị cắt thì coi như đã đi xong. */
function cutPath({ x, start, duration }: Path, at: (t: number) => number): Path {
  const from = at(start)
  return { x, start: from, duration: duration && Math.max(FRAME, at(start + duration) - from) }
}

function shortScene(scene: TimelineScene, wanted: Set<string>): TimelineScene | null {
  const voices = onTrack(scene, 'voice').sort((a, b) => a.start - b.start)
  const isWanted = (c: Clip) => wanted.has(c.ref ?? '')
  const chosen = voices.filter(isWanted)
  if (!chosen.length) return null
  let cuts = voices.flatMap((v, i): Span[] => (isWanted(v) ? [] : [[v.start, voices[i + 1]?.start ?? clipEnd(v)]]))
  // Câu mở đầu bị bỏ thì khoảng trống trước nó cũng bỏ.
  if (!isWanted(voices[0]!)) cuts.push([0, voices[0]!.start])
  for (const v of chosen) cuts = minus(cuts, [v.start, clipEnd(v)])
  cuts.sort((a, b) => a[0] - b[0])
  // Câu chồng nhau tạo ra khoảng cắt chồng nhau: gộp lại để không trừ hai lần.
  const merged = cuts.reduce<Span[]>((all, [a, b]) => {
    const last = all.at(-1)
    if (last && a <= last[1]) last[1] = Math.max(last[1], b)
    else all.push([a, b])
    return all
  }, [])
  const at = (t: number) => t - merged.reduce((sum, [a, b]) => sum + Math.max(0, Math.min(t, b) - a), 0)
  const spokenUntil = Math.max(...chosen.map(clipEnd))
  const reactionsOf = (clip: Clip) => clip.reactions?.filter((r) => wanted.has(r.lineId)).map((r) => ({ ...r, start: at(clip.start + r.start) - at(clip.start) }))
  const tail = [...scene.locked, ...scene.kept].includes('tail') ? scene.tail
    : Math.max(scene.tail, reactedBy(scene.clips.map((c) => ({ ...c, start: at(c.start), reactions: reactionsOf(c) }))) - at(spokenUntil))
  const end = at(spokenUntil) + tail
  const clips = scene.clips.flatMap((clip): Clip[] => {
    if ((clip.track === 'voice' || clip.track === 'caption') && clip.ref && !isWanted(clip)) return []
    // Tiếng của câu bị bỏ thì bỏ theo, trừ khi đã có người tự đặt lại chỗ của nó.
    if (clip.anchor?.lineId && !wanted.has(clip.anchor.lineId) && isFree(clip, 'start')) return []
    const start = at(clip.start)
    // Hiệu ứng tự đặt nằm gọn trong phần bị cắt thì mất theo. Cái đi theo câu còn giữ, và chuyển cảnh, thì không.
    const follows = isTransition(clip.ref) || (clip.anchor && isFree(clip, 'start'))
    if (clip.track === 'fx' && !follows && at(clipEnd(clip)) - start < FRAME / 2) return []
    // Tiếng ngắn của cảnh phát hết, dù phần lời bên dưới nó bị cắt.
    const whole = clip.anchor && clip.anchor.seconds <= BED_SECONDS && !clip.anchor.steps
    const stop = clip.track === 'fx' && !lastsScene(clip.ref) ? Math.min(end, start + clip.duration) : whole && clip.track === 'sound' ? start + clip.duration : clip.track === 'sound' ? (clip.anchor?.steps ? Math.min(end, start + clip.duration) : at(clipEnd(clip))) : Math.min(end, at(clipEnd(clip)))
    if (stop - start < FRAME / 2) return []
    const effects = clip.effects.flatMap((e): Effect[] => {
      const from = at(clip.start + e.start) - start
      if (!e.duration) return [{ ...e, start: from }]
      const duration = at(clip.start + e.start + e.duration) - start - from
      // Lúc quay nằm trong phần bị cắt thì vẫn phải nhìn sang phía mới.
      if (e.name === 'spin' && duration <= 0 && clip.start + e.start >= spokenUntil) return []
      if (e.name === 'spin' && duration <= 0) return [{ ...e, start: from - FRAME, duration: FRAME }]
      return duration > 0 ? [{ ...e, start: from, duration }] : []
    })
    const gestures = clip.gestures?.flatMap((g): GestureUse[] => {
      const from = at(clip.start + g.start) - start
      if (!isLoop(clip, g.id)) {
        // Làm một lần thì giữ nguyên nhịp, kể cả khi đã làm dở từ trước khối này. Bắt đầu trong phần bị cắt thì mất theo.
        const begins = clip.start + Math.max(0, g.start)
        if (merged.some(([a, b]) => begins >= a - EPSILON && begins < b - EPSILON)) return []
        return [{ ...g, start: at(begins) - start + Math.min(0, g.start) }]
      }
      if (!g.duration) return [{ ...g, start: from }]
      const duration = at(clip.start + g.start + g.duration) - start - from
      return duration > 0 ? [{ ...g, start: from, duration }] : []
    })
    const shift = (t: number) => at(clip.start + t) - start
    const path = clip.path && cutPath(clip.path, shift)
    const from = clip.from && cutPath(clip.from, shift)
    const faces = clip.faces?.map((f) => ({ ...f, start: shift(f.start) }))
    const poses = clip.poses?.map((p) => ({ ...p, start: shift(p.start) }))
    const reactions = reactionsOf(clip)
    return [{ ...clip, start, duration: stop - start, effects, ...(reactions && { reactions }), ...(gestures && { gestures }), ...(path && { path }), ...(from && { from }), ...(faces && { faces }), ...(poses && { poses }) }]
  })
  return { ...scene, tail, clips }
}

/** Timeline chỉ còn các câu được chọn; thời gian của câu khác bị cắt bỏ. */
export function forShort(t: Timeline, lineIds: string[]): Timeline {
  const wanted = new Set(lineIds)
  const scenes = t.scenes.flatMap((s) => shortScene(s, wanted) ?? [])
  // Cảnh mở đầu short không còn cảnh trước để chuyển từ đó sang.
  const [first, ...rest] = scenes
  const music = keepMusic(t.music, t.scenes.map((s) => s.id), scenes.map((s) => s.id))
  const cut = { ...t, scenes, ...(music && { music }) }
  if (!first || first.id === t.scenes[0]!.id) return cut
  return { ...cut, scenes: [{ ...first, clips: first.clips.filter((c) => c.track !== 'fx' || !isTransition(c.ref)) }, ...rest] }
}
