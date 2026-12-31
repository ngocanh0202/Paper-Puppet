import { FOOT, cameraAt, pathAt } from './camera.ts'
import { easeBoth, easeOut, part } from './cut.ts'
import { FX, isFx, isStrike, type StrikeName } from './fx.ts'
import { isShown, isTall, mountOf, standOf, type Sizes } from './layout.ts'
import { DEFAULT_TURN } from './paper/turn.ts'
import type { PoseUse, Stride } from './paper/stance.ts'
import type { GestureUse } from './paper/gesture.ts'
import { clipEnd, sceneSeconds, type Clip, type Facing, type TimelineScene } from './timeline.ts'

/** Một đòn: lấy đà, lao tới, trúng, bật ra. Mọi thứ tính từ khối đòn, nên dời hay bỏ khối là đủ. */
interface Move {
  /** Giây trúng đòn, và bắt đầu lao tới. */
  hit: number; dash: number
  /** Lúc trúng hai người cách nhau bấy nhiêu lần chiều cao trung bình của họ. */
  gap: number
  /** Cử chỉ của người đánh; mốc trúng của nó ở giây thứ 0,8. */
  gesture: string; guard: string
  falls: boolean; push: number; arc: number
  /** Tiếng vung và tiếng va, id trong bộ tiếng có sẵn. */
  swing: string
}
const MOVES: Record<StrikeName, Move> = {
  'don-chem': { hit: 0.8, dash: 0.52, gap: 0.64, gesture: 'chem', guard: 'trung-don', falls: false, push: 0.05, arc: 0.05, swing: 'vung-kiem' },
  'don-dam': { hit: 0.8, dash: 0.52, gap: 0.5, gesture: 'dam', guard: 'trung-don', falls: false, push: 0.07, arc: 0.06, swing: 'vut-qua' },
  'don-do': { hit: 0.8, dash: 0.52, gap: 0.68, gesture: 'chem', guard: 'do-don', falls: false, push: 0.02, arc: 0, swing: 'vung-kiem' },
  'don-huc': { hit: 1.1, dash: 0.35, gap: 0.6, gesture: 'ho-xung-phong', guard: 'trung-don', falls: true, push: 0.17, arc: 0.2, swing: 'vut-qua' },
  'don-quet': { hit: 0.8, dash: 0.5, gap: 0.62, gesture: 'chem', guard: 'trung-don', falls: true, push: 0.13, arc: 0.14, swing: 'vung-kiem' },
}
/** Trúng thì cả hai khựng lại bấy nhiêu giây, để mắt kịp thấy. */
const FREEZE = 0.13
const UP = 0.45
/** Đòn quét chạm người sau trễ hơn người trước. */
const LATER = 0.07
export const moveOf = (clip: Clip): Move => MOVES[clip.ref as StrikeName]

const homeX = (c: Clip) => c.place?.x ?? 0.5
const actorsAt = (scene: Pick<TimelineScene, 'clips'>, t: number) => scene.clips.filter((c) => c.track === 'actor' && isShown(c, t))
export interface Bout { strike: Clip; by: Clip; /** Người bị đánh, gần trước. */ foes: Clip[]; dir: 1 | -1; move: Move; falls: boolean }
/** Ai đánh ai. Quét thì hạ mọi người ở phía trước. */
export function boutOf(strike: Clip, scene: Pick<TimelineScene, 'clips'>): Bout | undefined {
  if (strike.track !== 'fx' || !isStrike(strike.ref)) return undefined
  const all = actorsAt(scene, strike.start)
  const by = all.find((c) => c.ref === strike.who)
  if (!by) return undefined
  const others = all.filter((c) => c !== by && c.ref !== by.ref)
  const first = others.find((c) => c.ref === strike.foe) ?? (strike.ref === 'don-quet' ? others.toSorted((a, b) => Math.abs(homeX(a) - homeX(by)) - Math.abs(homeX(b) - homeX(by)))[0] : undefined)
  if (!first) return undefined
  const dir = homeX(first) >= homeX(by) ? 1 : -1
  const foes = strike.ref === 'don-quet' ? others.filter((c) => c === first || (homeX(c) - homeX(by)) * dir > 0).toSorted((a, b) => (homeX(a) - homeX(b)) * dir) : [first]
  const move = moveOf(strike)
  return { strike, by, foes, dir, move, falls: strike.fall ?? move.falls }
}
export const boutsOf = (scene: Pick<TimelineScene, 'clips'>): Bout[] => scene.clips.filter((c) => c.track === 'fx').flatMap((c) => boutOf(c, scene) ?? []).toSorted((a, b) => a.strike.start - b.strike.start)

/** Từ lúc vào đòn, người đó nhìn về phía đối thủ. */
export const fightFaces = (clip: Clip, bouts: Bout[]): Facing[] => bouts.flatMap((b): Facing[] => {
  const way = b.by === clip ? b.dir : b.foes.includes(clip) ? -b.dir : 0
  return way ? [{ start: Math.max(0, b.strike.start - clip.start), turn: DEFAULT_TURN, face: way > 0 ? 'phai' : 'trai' }] : []
})

/** Đòn đang làm gì với một người: dời, nghiêng, dáng, cử chỉ. `t` của dáng và cử chỉ tính từ đầu khối đòn. */
export interface Blow { dx: number; dy: number; rotate: number; t: number; poses?: PoseUse[]; stride?: Stride; gesture?: GestureUse; /** Đã nằm xuống bao nhiêu phần, cho nhân vật không gập được người. */ fallen: number; dir: 1 | -1 }

/** Lúc trúng thì đứng hình, sau đó chạy tiếp từ chỗ đã dừng. */
const frozen = (t: number, hit: number) => (t < hit ? t : t < hit + FREEZE ? hit : t - FREEZE)
const walking = (t: number, from: number, to: number, run: boolean): Stride | undefined =>
  (t > from && t < to ? { steps: (t - from) * (run ? 5 : 3.6), run, level: Math.min(1, (t - from) / 0.08, (to - t) / 0.08) } : undefined)

const xOf = (clip: Clip, scene: TimelineScene, input: Sizes, t: number) => standOf(clip, scene, input).x + pathAt(clip, t - clip.start, isTall(input)).dx
/** Người đánh phải tới gần thêm bao nhiêu bề ngang khung thì trúng. */
function reachOf({ by, foes, dir, move, strike }: Bout, scene: TimelineScene, input: Sizes): number {
  const [a, b] = [by, foes[0]!].map((c) => standOf(c, scene, input))
  const riding = [by, foes[0]!].filter((c) => mountOf(c, scene)).length
  const gap = ((move.gap + riding * 0.5) * (a!.scale + b!.scale) * input.height) / (2 * input.width)
  return Math.max(0, (xOf(foes[0]!, scene, input, strike.start) - xOf(by, scene, input, strike.start)) * dir - gap) * dir
}

/** Người ngã văng ra bao xa: nằm sát mép thì văng ít lại, thậm chí lùi vào, để cả người còn trong khung. */
function thrown(clip: Clip, { dir, move, strike }: Bout, scene: TimelineScene, input: Sizes): number {
  const view = cameraAt(scene, input, strike.start)
  const x = xOf(clip, scene, input, strike.start)
  const long = (0.95 * standOf(clip, scene, input).scale * input.height) / input.width
  const edge = view.x + (dir * 0.49) / view.zoom
  // Đang đứng ngoài khung sẵn thì cứ để ngoài.
  if ((edge - x) * dir < 0) return move.push
  return Math.max(-long, Math.min(move.push, (edge - x) * dir - long))
}

export function blowAt(clip: Clip, scene: TimelineScene, input: Sizes, sceneT: number): Blow | undefined {
  if (clip.track !== 'actor' || !clip.fighting) return undefined
  const bout = boutsOf(scene).findLast((b) => isShown(b.strike, sceneT) && (b.by === clip || b.foes.includes(clip)))
  if (!bout) return undefined
  const { strike, by, foes, dir, move, falls } = bout
  const raw = sceneT - strike.start
  const [t, end] = [frozen(raw, move.hit), strike.duration - FREEZE]
  const riding = Boolean(mountOf(clip, scene))
  // Đòn kéo tới hết cảnh thì khỏi về chỗ cũ.
  const lasts = clipEnd(strike) >= sceneSeconds(scene) - 0.05
  const back = move.hit + 0.35
  const home = Math.max(back + 0.2, Math.min(end, back + 0.5))
  if (by === clip) {
    const reach = reachOf(bout, scene, input)
    const go = part(t, move.dash, move.hit) ** 1.6
    const stays = strike.ref === 'don-huc' && lasts
    const dx = reach * go * (stays ? 1 : 1 - easeBoth(part(t, back, home))) - dir * 0.02 * Math.sin(Math.PI * part(t, 0.1, move.dash + 0.1))
    const lean = 9 * dir * go * (1 - part(t, move.hit, back)) - 7 * dir * Math.sin(Math.PI * part(t, 0.05, move.dash + 0.1))
    const poses: PoseUse[] = [{ start: 0, pose: 'dung' }, { start: 0.05, pose: 'tan' }, { start: move.dash, pose: 'dung' }, { start: move.hit - 0.06, pose: 'tan' }, { start: back, pose: 'dung' }]
    const stride = walking(t, move.dash, move.hit, true) ?? (stays ? undefined : walking(t, back, home, false))
    const dy = riding && t > move.dash && t < move.hit ? -Math.abs(Math.sin((t - move.dash) * 14)) * 0.02 : 0
    return { dx, dy, rotate: riding ? lean * 0.6 : lean, t, ...(!riding && { poses, ...(stride && { stride }) }), gesture: { id: move.gesture, start: move.hit - 0.8, duration: 0 }, fallen: 0, dir }
  }
  const after = t - move.hit - foes.indexOf(clip) * LATER
  const gesture = { id: move.guard, start: move.hit - 0.8, duration: 0 }
  const down = falls && !riding
  if (!down) {
    const p = easeOut(part(after, 0, 0.22)) * (1 - easeBoth(part(after, 0.4, home - move.hit)))
    const block = strike.ref === 'don-do'
    const stride = walking(t, move.hit + 0.4, home, false)
    const poses: PoseUse[] = block ? [{ start: 0, pose: 'dung' }, { start: 0.4, pose: 'tan' }, { start: back, pose: 'dung' }] : [{ start: 0, pose: 'dung' }]
    return { dx: dir * move.push * p, dy: 0, rotate: dir * (block ? 4 : 15) * p, t, ...(!riding && { poses, ...(stride && { stride }) }), ...((block || after >= 0) && { gesture }), fallen: 0, dir }
  }
  const up = lasts ? 0 : easeBoth(part(t, end - UP, end))
  const fly = part(after, 0, 0.45)
  const poses: PoseUse[] = [{ start: 0, pose: 'dung' }, { start: move.hit + foes.indexOf(clip) * LATER, pose: 'nga' }, ...(lasts ? [] : [{ start: end - UP, pose: 'dung' as const }])]
  // Chạm đất thì nảy lên một lần.
  const dy = -move.arc * 4 * fly * (1 - fly) - 0.018 * Math.sin(Math.PI * part(after, 0.45, 0.62))
  return { dx: dir * thrown(clip, bout, scene, input) * easeOut(fly) * (1 - up), dy, rotate: 0, t, poses, ...(after >= 0 && after < 1 && { gesture }), fallen: easeOut(part(after, 0, 0.25)) * (1 - up), dir }
}

/** Không có đòn nào thì đồ cầm gãy sau bấy nhiêu giây của khối. */
const SNAP = 0.3
/** Giây của cảnh mà món đồ người đó đang cầm bị gãy: đúng lúc đòn của họ trúng, nếu hai khối đi cùng nhau. */
export function brokenAt(clip: Clip, scene: Pick<TimelineScene, 'clips'>): number | undefined {
  const fx = clip.track === 'actor' && scene.clips.find((c) => c.track === 'fx' && c.ref === 'gay-tren-tay' && c.who === clip.ref && c.start < clipEnd(clip) && clipEnd(c) > clip.start)
  if (!fx) return undefined
  const hits = boutsOf(scene).filter((b) => b.by.ref === clip.ref).map((b) => b.strike.start + b.move.hit)
  return hits.find((hit) => hit >= fx.start - 0.05 && hit <= fx.start + 1.2) ?? fx.start + SNAP
}

/** Chỗ trúng đòn, theo khung của cảnh, và chỗ người ngã rơi xuống. */
export function hitSpot(bout: Bout, scene: TimelineScene, input: Sizes): { x: number; y: number; from: number; size: number; landings: { x: number; y: number; at: number }[] } {
  const { by, foes, dir, move, strike, falls } = bout
  const [a, b] = [standOf(by, scene, input), standOf(foes[0]!, scene, input)]
  const x = xOf(foes[0]!, scene, input, strike.start)
  const from = xOf(by, scene, input, strike.start) + reachOf(bout, scene, input)
  return {
    x: x - (dir * 0.16 * b.scale * input.height) / input.width, y: b.y - 0.46 * b.scale, from, size: Math.min((a.scale + b.scale) / 2, b.scale * 1.1),
    landings: falls ? foes.filter((c) => !mountOf(c, scene)).map((c) => ({ x: xOf(c, scene, input, strike.start) + dir * (thrown(c, bout, scene, input) + 0.05), y: standOf(c, scene, input).y ?? FOOT, at: move.hit + FREEZE + foes.indexOf(c) * LATER + 0.45 })) : [],
  }
}

const LOUD = 0.6
/** Tiếng vung và tiếng va của các đòn trong cảnh, như những khối tiếng bình thường. `volume` 0 là tắt. */
export const hitSounds = (scene: TimelineScene): Clip[] => boutsOf(scene).flatMap(({ strike, move }) => {
  const volume = strike.volume ?? LOUD
  if (!volume || !isFx(strike.ref)) return []
  const one = (sound: string, at: number, k: number, name: string): Clip => ({ id: `${strike.id}#${name}`, track: 'sound', ref: sound, start: strike.start + at, duration: 1.2, volume: volume * k, effects: [], auto: true, locked: [], kept: [] })
  return [one(`pack-${move.swing}`, Math.max(0, move.hit - 0.25), 0.7, 'vung'), one(FX[strike.ref].sound, move.hit, 1, 'va')]
})
/** Mọi khối có tiếng của cảnh, gồm cả tiếng của các đòn đánh. */
export const heardIn = (scene: TimelineScene): Clip[] => [...scene.clips.filter((c) => c.track === 'voice' || c.track === 'sound'), ...hitSounds(scene)]
