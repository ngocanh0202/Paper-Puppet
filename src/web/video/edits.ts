import { mountOf } from '../../shared/layout.ts'
import { BEHIND, DEFAULT_TURN } from '../../shared/paper/turn.ts'
import type { Gesture } from '../../shared/paper/gesture.ts'
import { isTurned } from '../../shared/draw.ts'
import { ADULT } from '../../shared/camera.ts'
import { comesFrom, isAct, isStrike, isTaking, FX, type ActName, isTransition, lastsScene, type FxName } from '../../shared/fx.ts'
import type { Sound } from '../../shared/sound.ts'
import { BED_SECONDS, FRAME, FRONT, arrange, clipEnd, fillsScene, isFree, isLoop, layoutTimes, sceneSeconds, type Clip, type ClipFields, type ClipPatch, type Effect, type Place, type Timeline, type TimelineScene, type Track, withFill } from '../../shared/timeline.ts'

const SNAP_PX = 8
/** Dời khối hình sát cuối cảnh thì vẫn chừa lại bấy nhiêu giây để còn nhìn thấy. */
const LEAST = 0.1
/** Giọng dời ra sau thì cảnh dài thêm; tối đa bấy nhiêu giây một lần. */
const STRETCH = 10
const ENTERING = ['slide-left', 'slide-right', 'slide-up', 'fade-in']
const NEW_PLACE: Place = { x: 0.5, y: 0.95, scale: 0.5, rotate: 0, flip: false }

export type Make = (t: Timeline) => ClipPatch[]
export const isSounding = ({ track }: Pick<Clip, 'track'>) => track === 'voice' || track === 'sound'

export function findClip(t: Timeline, id: string): { scene: TimelineScene; clip: Clip } | null {
  for (const scene of t.scenes) {
    const clip = scene.clips.find((c) => c.id === id)
    if (clip) return { scene, clip }
  }
  return null
}
function need(t: Timeline, id: string) {
  const found = findClip(t, id)
  if (!found) throw new Error('Khối này không còn trong timeline. Có thể nó vừa bị xóa hoặc cảnh vừa đổi')
  return found
}
const fieldsOf = ({ id, track, auto, locked, kept, take, anchor, acting, going, entering, ...fields }: Clip): ClipFields => structuredClone(fields)
const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v))

/** Dời khối tới giây `start` của cảnh chứa nó. Khối tự thêm kéo quá mép cảnh thì sang cảnh bên cạnh. */
export function moveClip(t: Timeline, id: string, start: number): ClipPatch[] {
  const { scene, clip } = need(t, id)
  const seconds = sceneSeconds(scene)
  if (!clip.auto && (start < 0 || start >= seconds)) {
    const times = layoutTimes(t)
    const at = Math.max(0, times[t.scenes.indexOf(scene)]!.start + start)
    const to = Math.max(0, times.findLastIndex((x) => x.start <= at + 1e-6))
    const target = t.scenes[to]!
    if (target !== scene) {
      return [{ sceneId: scene.id, id, remove: true }, { sceneId: target.id, track: clip.track, set: { ...fieldsOf(clip), start: at - times[to]!.start } }]
    }
  }
  if (clip.track === 'fx' && isTransition(clip.ref)) return [{ sceneId: scene.id, id, set: { start: 0 } }]
  if (isSounding(clip)) return [{ sceneId: scene.id, id, set: { start: clamp(start, 0, seconds + (clip.track === 'voice' ? STRETCH : 0)) } }]
  const to = clamp(start, 0, Math.max(0, seconds - LEAST))
  // Hình đang kéo dài hết cảnh thì vẫn hết cảnh; chữ và khối đã chỉnh độ dài thì giữ độ dài.
  return [{ sceneId: scene.id, id, set: { start: to, ...(!fillsScene(clip) && { duration: Math.max(FRAME, Math.min(clip.duration, seconds - to)) }) } }]
}

/** Kéo một mép tới giây `to` của cảnh. `fileSeconds` là độ dài file tiếng, để không kéo quá. */
export function trimClip(t: Timeline, id: string, edge: 'start' | 'end', to: number, fileSeconds = Infinity): ClipPatch[] {
  const { scene, clip } = need(t, id)
  const offset = clip.offset ?? 0
  if (edge === 'end') {
    const most = isSounding(clip) ? Math.max(FRAME, fileSeconds - offset) : Infinity
    return [{ sceneId: scene.id, id, set: { duration: clamp(to - clip.start, FRAME, most) } }]
  }
  const end = clipEnd(clip)
  const start = clamp(to, isSounding(clip) ? Math.max(0, clip.start - offset) : 0, Math.max(0, end - FRAME))
  // Cử chỉ đã đặt giờ thì đứng yên một chỗ so với lời; cử chỉ tự động thì tự xếp lại.
  const gestures = clip.gestures && !isFree(clip, 'gestures') && clip.gestures.map((g) => ({ ...g, start: g.start - (start - clip.start) }))
  return [{ sceneId: scene.id, id, set: { start, duration: end - start, ...(gestures && { gestures }), ...(clip.fill && { fill: true }), ...(isSounding(clip) && { offset: Math.max(0, offset + start - clip.start) }) } }]
}

/** Phần hiệu ứng nằm trong đoạn [from, to] của khối, tính lại giờ theo đầu đoạn. */
function effectsIn(effects: Effect[], from: number, to: number, end: number): Effect[] {
  return effects.flatMap((e): Effect[] => {
    const stop = e.duration ? e.start + e.duration : end
    if (e.start >= to || stop <= from) return []
    // Đang nghiêng dở thì giữ nguyên nhịp ở cả hai nửa, để không bật thẳng dậy ở chỗ cắt.
    if (e.name.startsWith('lean')) return [{ ...e, start: e.start - from }]
    if ((ENTERING.includes(e.name) || e.name === 'spin') && e.start < from) return []
    if (e.name === 'fade-out' && to < stop) return []
    const start = Math.max(e.start, from)
    return [{ ...e, start: start - from, duration: e.duration && Math.min(stop, to) - start }]
  })
}

/** Cử chỉ còn dính tới đoạn [from, to]. Giữ nguyên độ dài, nên đang làm dở thì nửa sau làm tiếp đúng nhịp; cử chỉ lặp tới hết khối thì ghi rõ hết ở đâu, để không khựng ở chỗ cắt. */
const gesturesIn = (clip: Clip, from: number, to: number, own?: Record<string, Gesture>) =>
  clip.gestures!.map((g) => (!g.duration && isLoop(clip, g.id, own) ? { ...g, duration: Math.max(FRAME, clip.duration - g.start) } : g)).filter((g) => g.start < to && (!g.duration || g.start + g.duration > from)).map((g) => ({ ...g, start: g.start - from }))

/** Cắt đôi ở giây `at` của cảnh. `own` là cử chỉ tự tạo đang dùng trong tập. */
export function splitClip(t: Timeline, id: string, at: number, own?: Record<string, Gesture>): ClipPatch[] {
  const { scene, clip } = need(t, id)
  if (clip.track === 'fx' && !lastsScene(clip.ref)) throw new Error('Hiệu ứng này không cắt đôi được. Kéo mép khối để đổi độ dài')
  const cut = at - clip.start
  if (cut < FRAME || cut > clip.duration - FRAME) throw new Error('Đưa đầu phát vào giữa khối rồi mới cắt được')
  const fields = fieldsOf(clip)
  // Ghi rõ đi hết bao lâu, để cả hai nửa cùng nhịp với lúc chưa cắt.
  const path = clip.path && { ...clip.path, duration: clip.path.duration || Math.max(FRAME, clip.duration - clip.path.start) }
  const faces = { ...(clip.faces && { faces: clip.faces.filter((f) => f.start < cut) }), ...(clip.poses && { poses: clip.poses.filter((p) => p.start < cut) }) }
  const later = { ...(clip.from && { from: { ...clip.from, start: clip.from.start - cut } }), ...(clip.faces && { faces: clip.faces.map((f) => ({ ...f, start: f.start - cut })) }), ...(clip.poses && { poses: clip.poses.map((p) => ({ ...p, start: p.start - cut })) }) }
  const half = (from: number, to: number) => effectsIn(clip.effects, from, to, clip.duration)
  // Đã quay phắt ở nửa đầu thì nửa sau bắt đầu từ phía mới.
  if (clip.effects.filter((e) => e.name === 'spin' && e.start < cut).length % 2) {
    if (isTurned(clip)) fields.face = opposite(clip.face)
    else {
      fields.place = { ...(clip.place ?? NEW_PLACE), flip: !clip.place?.flip }
      if (clip.tall?.flip !== undefined) fields.tall = { ...clip.tall, flip: !clip.tall.flip }
    }
  }
  return [
    { sceneId: scene.id, id, set: { duration: cut, ...(path && { path }), ...(clip.from && { from: clip.from }), ...faces, ...(clip.effects.length > 0 && { effects: half(0, cut) }), ...(clip.gestures && { gestures: gesturesIn(clip, 0, cut, own) }) } },
    { sceneId: scene.id, track: clip.track, after: id, set: {
      ...fields, start: at, duration: clip.duration - cut, ...(path && { path: { ...path, start: path.start - cut } }), ...later, effects: half(cut, clip.duration), ...(clip.gestures && { gestures: gesturesIn(clip, cut, clip.duration, own) }), ...(fillsScene(clip) && { fill: true }), ...(isSounding(clip) && { offset: (clip.offset ?? 0) + cut }) } },
  ]
}

/** Tiếng và chữ thì nối phía sau; hình thì nằm lệch sang bên cho dễ thấy. */
export function duplicateClip(t: Timeline, id: string): ClipPatch[] {
  const { scene, clip } = need(t, id)
  if (clip.track === 'fx' && isTransition(clip.ref)) throw new Error('Mỗi cảnh chỉ có một hiệu ứng chuyển cảnh')
  if (clip.track === 'camera') throw new Error('Muốn đổi cỡ cảnh giữa chừng thì bấm Cắt đôi khối camera')
  const fields = fieldsOf(clip)
  if (clip.track === 'fx') {
    const rest = sceneSeconds(scene) - clipEnd(clip)
    if (rest < LEAST) throw new Error('Sau khối này không còn chỗ trong cảnh. Rút ngắn hoặc kéo nó sang trái trước')
    return [{ sceneId: scene.id, track: 'fx', after: id, set: { ...fields, start: clipEnd(clip), duration: Math.min(clip.duration, rest) } }]
  }
  const change = isSounding(clip) || clip.track === 'caption' ? { start: clipEnd(clip) }
    : clip.place ? { place: { ...clip.place, x: clip.place.x + 0.08 } } : {}
  return [{ sceneId: scene.id, track: clip.track, after: id, set: { ...fields, ...change } }]
}

export const removeClip = (t: Timeline, id: string): ClipPatch[] => [{ sceneId: need(t, id).scene.id, id, remove: true }]
export const setClip = (t: Timeline, id: string, set: Partial<ClipFields>): ClipPatch[] => [{ sceneId: need(t, id).scene.id, id, set }]
export const unlockClip = (t: Timeline, id: string, field: string): ClipPatch[] => [{ sceneId: need(t, id).scene.id, id, unlock: [field] }]

/** Đổi vị trí. Đang xem khung dọc thì chỉ ghi vào `tall`, khung ngang giữ nguyên. */
export function placeClip(t: Timeline, id: string, change: Partial<Place>, tall: boolean, base: Place = NEW_PLACE): ClipPatch[] {
  const { clip, scene } = need(t, id)
  // Kéo người đang cưỡi thì cả đồ vật đi theo.
  const mount = tall ? undefined : mountOf(clip, scene)
  if (mount && (change.x !== undefined || change.y !== undefined)) {
    const under = mount.place ?? NEW_PLACE
    return placeClip(t, mount.id, { ...(change.x !== undefined && { x: under.x + change.x - base.x }), ...(change.y !== undefined && { y: under.y + change.y - base.y }) }, false)
  }
  return setClip(t, id, tall ? { tall: { ...clip.tall, ...change } } : { place: { ...(clip.place ?? base), ...change } })
}

export type LookTo = 'trai' | 'thang' | 'phai' | 'lung'
export const lookOf = (clip: Pick<Clip, 'track' | 'turn' | 'face'>): LookTo => (clip.turn === BEHIND ? 'lung' : isTurned(clip) ? clip.face ?? 'phai' : 'thang')
export const opposite = (face: Clip['face']) => (face === 'trai' ? 'phai' as const : 'trai' as const)
/** Nhìn sang trái, thẳng hay phải. Bỏ `style` thì giữ kiểu quay đang dùng. */
export function turnPatches(t: Timeline, id: string, look: LookTo, style?: string): ClipPatch[] {
  const { clip } = need(t, id)
  if (look === 'thang') return setClip(t, id, { turn: FRONT })
  if (look === 'lung') return setClip(t, id, { turn: BEHIND })
  const now = clip.turn === FRONT || clip.turn === BEHIND ? undefined : clip.turn
  return setClip(t, id, { turn: style ?? now ?? DEFAULT_TURN, face: look })
}

/** Khối mới từ kho, đặt vào giây `at` của cả video. `times`: cao bằng bao nhiêu lần người lớn. */
export function addClip(t: Timeline, track: Track, at: number, set: Partial<ClipFields>, times = track === 'prop' ? 0.44 : 1): ClipPatch[] {
  const layout = layoutTimes(t)
  const i = Math.max(0, layout.findLastIndex((x) => x.start <= at + 1e-6))
  const scene = t.scenes[i]
  if (!scene) throw new Error('Timeline đang trống')
  const start = Math.max(0, at - layout[i]!.start)
  const rest = Math.max(LEAST, layout[i]!.seconds - start)
  if (track === 'camera' && !scene.framed) throw new Error('Cảnh này dựng từ bản chưa có camera. Bấm Cập nhật rồi thêm lại')
  const scale = clamp((scene.framed ? ADULT : 0.72) * times, 0.02, 0.95)
  const look = track === 'prop' ? { place: { ...NEW_PLACE, y: 0.7, scale }, layer: 10 } : track === 'actor' ? { place: { ...NEW_PLACE, scale }, layer: 30 }
    : track === 'camera' ? { shot: { size: 'can' as const, move: 'yen' as const }, fill: true } : {}
  return [{ sceneId: scene.id, track, set: { start, duration: rest, effects: [], ...look, ...set } }]
}

/** Tên và độ dài của một hiệu ứng khi mới chọn nó; `rest` là số giây còn lại tới hết cảnh. */
export const fxFields = (name: FxName, rest: number): Partial<ClipFields> =>
  (lastsScene(name) ? { ref: name, duration: Math.max(FRAME, rest), fill: true } : { ref: name, duration: Math.max(FRAME, Math.min(FX[name].seconds, rest)) })

/** Ai đánh ai khi vừa thêm đòn: giữ người đã chọn, không thì hai người đứng trong cảnh. */
export function fighters({ clips }: Pick<TimelineScene, 'clips'>, { who, foe }: Pick<ClipFields, 'who' | 'foe'> = {}): Pick<ClipFields, 'who' | 'foe'> {
  const people = [...new Set(clips.filter((c) => c.track === 'actor').map((c) => c.ref!))]
  if (people.length < 2) throw new Error('Đòn đánh cần hai người trong cảnh')
  const by = who && people.includes(who) ? who : people[0]!
  return { who: by, foe: foe && foe !== by && people.includes(foe) ? foe : people.find((p) => p !== by)! }
}

/** Ai và đồ vật nào khi vừa chọn một hiệu ứng đồ vật: giữ cái đã chọn nếu còn hợp. */
export function actParts(name: ActName, { clips }: Pick<TimelineScene, 'clips'>, { who, foe }: Pick<ClipFields, 'who' | 'foe'> = {}): Pick<ClipFields, 'who' | 'foe'> {
  const [people, things] = (['actor', 'prop'] as const).map((track) => [...new Set(clips.filter((c) => c.track === track).map((c) => c.ref!))])
  const pick = (from: string[], now?: string) => (now !== undefined && from.includes(now) ? now : from[0])
  if (name === 'bay-len') return { who: pick([...people!, ...things!], who), foe: undefined }
  if (name === 'gay-tren-tay') {
    if (!people!.length) throw new Error('Hiệu ứng này cần một người đang cầm đồ trong cảnh')
    return { who: pick(people!, who), foe: undefined }
  }
  if (!things!.length) throw new Error('Hiệu ứng này cần một đạo cụ trong cảnh. Thêm đạo cụ trước')
  if (isTaking(name)) {
    if (!people!.length) throw new Error('Cần một người trong cảnh để cầm, nhổ hoặc mặc món đồ này')
    return { who: pick(people!, who), foe: pick(things!, foe) }
  }
  return { who: pick(things!, who), foe: comesFrom(name) ? pick(people!, foe) : undefined }
}

/** Hiệu ứng mới ở giây `at` của cả video, kèm tiếng hợp với nó nếu kho đang có. */
export function addFx(t: Timeline, name: FxName, at: number, sounds: Sound[]): ClipPatch[] {
  const [patch] = addClip(t, 'fx', at, {})
  const { start, duration } = patch!.set as ClipFields
  const from = isTransition(name) ? 0 : start
  // Đòn đánh tự có tiếng vung và tiếng va.
  if (isStrike(name)) return [{ ...patch!, set: { ...patch!.set, ...fxFields(name, start + duration), start, ...fighters(t.scenes.find((s) => s.id === patch!.sceneId)!) } }]
  if (isAct(name)) Object.assign(patch!.set!, JSON.parse(JSON.stringify(actParts(name, t.scenes.find((s) => s.id === patch!.sceneId)!))))
  const sound = sounds.find((s) => s.id === FX[name].sound)
  const bed = lastsScene(name)
  // Tiếng nền dài đi với hiệu ứng ngắn thì tắt dần ngay sau nó.
  const long = !bed && sound && sound.seconds > BED_SECONDS ? Math.min(sound.seconds, FX[name].seconds + 1) : 0
  return [
    { ...patch!, set: { ...patch!.set, ...fxFields(name, start + duration - from), start: from } },
    ...(sound ? [{ sceneId: patch!.sceneId, track: 'sound' as const, set: { ref: sound.id, start: from, duration: bed ? Math.min(sound.seconds, duration) : long || sound.seconds, volume: bed ? 0.2 : 0.6, effects: long ? [{ name: 'fade-out' as const, start: long - 1, duration: 1 }] : [] } }] : []),
  ]
}

/** Trả về điểm gần `t` nhất trong 8 px, không có thì giữ nguyên. */
export function snap(t: number, points: number[], pxPerSecond: number): number {
  const near = points.reduce((best, p) => (Math.abs(p - t) < Math.abs(best - t) ? p : best), Infinity)
  return Math.abs(near - t) * pxPerSecond <= SNAP_PX ? near : t
}

/** Kết quả của một lần chỉnh, tính ngay trên trang để xem trong lúc kéo. Bản lưu thật do server ghi. */
export function previewEdit(t: Timeline, patches: ClipPatch[]): Timeline {
  const touched = new Set(patches.map((p) => p.sceneId))
  return { ...t, scenes: t.scenes.map((old) => {
    if (!touched.has(old.id)) return old
    const scene = { ...old, clips: [...old.clips] }
    for (const [i, { id, sceneId, set = {}, remove, track, after, tail }] of patches.entries()) {
      if (sceneId !== old.id) continue
      if (tail !== undefined) scene.tail = tail
      const at = scene.clips.findIndex((c) => c.id === id)
      if (id === undefined && track) {
        const clip = { effects: [], ...set, id: `mới-${i}`, track, auto: false, locked: [], kept: [] } as unknown as Clip
        const behind = scene.clips.findIndex((c) => c.id === after)
        scene.clips.splice(behind < 0 ? scene.clips.length : behind + 1, 0, clip)
      } else if (at >= 0 && remove) scene.clips.splice(at, 1)
      else if (at >= 0) scene.clips[at] = { ...scene.clips[at]!, ...withFill(set), locked: [...scene.clips[at]!.locked, ...Object.keys(set)] }
    }
    return arrange(scene, t.pause)
  }) }
}

/** Lưu một lần chỉnh. Có người vừa sửa chỗ khác (409) thì tính lại trên bản mới rồi lưu, để không mất việc của bên nào. */
export async function saveEdit<T>(make: Make, first: Timeline, io: { send: (patches: ClipPatch[], rev: number) => Promise<T>; reload: () => Promise<Timeline> }): Promise<T> {
  let t = first
  for (let tries = 0; ; tries++) {
    try {
      return await io.send(make(t), t.rev)
    } catch (e) {
      if ((e as { status?: number }).status !== 409 || tries >= 5) throw e
      t = await io.reload()
    }
  }
}

/** Chọn giữa bản đang giữ và bản vừa nhận. Trang hỏi định kỳ, nên câu trả lời gửi trước một lần sửa có thể về sau nó: bản cũ hơn thì bỏ. */
export function latestView<T extends { timeline: Timeline | null; stale?: boolean; unplaced?: number }>(kept: T | null, next: T): T {
  if (!kept?.timeline || !next.timeline) return next
  if (next.timeline.rev < kept.timeline.rev) return kept
  const about = ({ stale, unplaced }: T) => `${stale} ${unplaced}`
  return kept.timeline.rev === next.timeline.rev && about(kept) === about(next) ? kept : next
}
