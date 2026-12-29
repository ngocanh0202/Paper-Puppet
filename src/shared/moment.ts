import { z } from 'zod'
import { cameraAt, pathAt } from './camera.ts'
import { moveOf } from './fight.ts'
import { FX, isFx, isStrike } from './fx.ts'
import { STANCES, poseNow } from './paper/stance.ts'
import { facingAt, isShown, mountOf, standOf } from './layout.ts'
import { GESTURES, gestureSeconds, type Gesture } from './paper/gesture.ts'
import { CAMERA_MOVES, SHOT_SIZES } from './shot.ts'
import { FRONT, clipEnd, isLoop, layoutTimes, type Clip, type Timeline } from './timeline.ts'

const round = (n: number) => Math.round(n * 100) / 100
/** Giờ để người đọc: 1:48.3. */
export const clock = (seconds: number) => { const t = Math.round(seconds * 10); return `${Math.floor(t / 600)}:${String(Math.floor(t / 10) % 60).padStart(2, '0')}.${t % 10}` }

/** Mốc cảnh và câu của một bản đã xuất, để giờ người xem đưa ra vẫn tìm được chỗ sau khi timeline đã đổi. */
export const MarkSchema = z.object({
  sceneId: z.string(), start: z.number(), seconds: z.number(),
  lines: z.array(z.object({ id: z.string(), start: z.number(), seconds: z.number(), speaker: z.string().optional(), text: z.string().optional() })),
})
export type Mark = z.infer<typeof MarkSchema>
export interface Said { text: string; speaker: string }

const voicesOf = (clips: Clip[]) => clips.filter((c) => c.track === 'voice' && c.ref).sort((a, b) => a.start - b.start)
export function marksOf(timeline: Timeline, said: Record<string, Said>): Mark[] {
  return layoutTimes(timeline).map(({ sceneId, start, seconds }, i) => ({
    sceneId, start: round(start), seconds: round(seconds),
    lines: voicesOf(timeline.scenes[i]!.clips).map((c) => ({ id: c.ref!, start: round(start + c.start), seconds: round(c.duration), ...said[c.ref!] })),
  }))
}

/** Giây `at` của bản đã xuất nằm ở đâu trong timeline bây giờ. `line`: theo đúng câu đang đọc; `scene`: câu đã bỏ, chỉ đúng cảnh. */
export function moveTime(marks: Mark[], timeline: Timeline, at: number): { at: number; how: 'line' | 'scene' } | null {
  const old = marks.findLast((m) => m.start <= at + 1e-6) ?? marks[0]
  if (!old) return null
  const times = layoutTimes(timeline)
  const line = old.lines.findLast((l) => l.start <= at + 1e-6)
  if (line) {
    // Một câu có thể bị cắt làm nhiều khối; lấy khối ở cùng cảnh trước.
    const spots = timeline.scenes.flatMap((s, i) => voicesOf(s.clips).filter((c) => c.ref === line.id).map((c) => ({ own: s.id === old.sceneId, at: times[i]!.start + c.start, end: times[i]!.start + times[i]!.seconds })))
    const spot = spots.find((s) => s.own) ?? spots[0]
    if (spot) return { at: round(Math.min(spot.at + at - line.start, spot.end - 0.05)), how: 'line' }
  }
  const scene = times.find((t) => t.sceneId === old.sceneId)
  return scene ? { at: round(scene.start + Math.max(0, Math.min(at - old.start, scene.seconds - 0.05))), how: line ? 'scene' : 'line' } : null
}

export interface MomentNames {
  names: Record<string, string>; lines: Record<string, Said>; sounds: Record<string, string>
  gestures: Record<string, Gesture>; gestureNames?: Record<string, string>; expressions: Record<string, string>; turns: Record<string, string>; tall: boolean
}
/** Mọi thứ đang diễn ra ở giây `at`: đủ để biết phải sửa khối nào. */
export function momentOf(timeline: Timeline, at: number, known: MomentNames) {
  const times = layoutTimes(timeline)
  const index = Math.max(0, times.findLastIndex((t) => t.start <= at + 1e-6))
  const [scene, { start, seconds }] = [timeline.scenes[index]!, times[index]!]
  const t = Math.max(0, Math.min(at - start, seconds - 0.001))
  const input = { images: new Map(), ...(known.tall ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 }) }
  const view = cameraAt(scene, input, t)
  const shown = scene.clips.filter((c) => isShown(c, t))
  const nameOf = (slug = '') => known.names[slug] ?? slug
  const speaking = voicesOf(shown).map((c) => c.speaker)
  const shot = shown.findLast((c) => c.track === 'camera')?.shot
  const doing = (c: Clip) => (c.gestures ?? []).filter(({ id, start: from, duration }) => {
    const gesture = GESTURES[id]?.gesture ?? known.gestures[id]
    const length = duration || (isLoop(c, id, known.gestures) || !gesture ? Infinity : gestureSeconds(gesture))
    return t - c.start >= from && t - c.start < from + length
  }).map(({ id }) => GESTURES[id]?.name ?? known.gestureNames?.[id] ?? id)
  return {
    at: round(at), clock: clock(at),
    scene: { number: index + 1, of: timeline.scenes.length, id: scene.id, beatId: scene.beatId, start: round(start), seconds: round(seconds), into: round(t), background: scene.clips.find((c) => c.track === 'background')?.ref ?? '' },
    camera: { size: SHOT_SIZES[shot?.size ?? 'toan'], move: CAMERA_MOVES[shot?.move ?? 'yen'] },
    /** Mọi câu của cảnh, `now` là câu đang đọc. */
    lines: voicesOf(scene.clips).map((c) => {
      const said = known.lines[c.ref!]
      return {
        id: c.ref!, clipId: c.id, who: nameOf(said?.speaker ?? c.speaker), text: said?.text ?? '', from: round(start + c.start), to: round(start + clipEnd(c)), now: isShown(c, t),
        wordsPerSecond: Math.round(((said?.text.trim().split(/\s+/).filter(Boolean).length ?? 0) / c.duration) * 10) / 10,
      }
    }),
    people: shown.filter((c) => c.track === 'actor').map((c) => {
      const local = t - c.start
      const { turn, face, head } = facingAt(c, local)
      const x = (standOf(c, scene, input).x + pathAt(c, local, known.tall).dx - view.x) * view.zoom + 0.5
      const ways = [c.from, c.path].filter((w) => w && local >= w.start && local < w.start + (w.duration || c.duration))
      return {
        slug: c.ref!, name: nameOf(c.ref), clipId: c.id, expression: known.expressions[c.expression ?? ''] ?? c.expression ?? '', speaking: speaking.includes(c.ref), gestures: doing(c), pose: STANCES[poseNow(c.poses, local)].name, ...(mountOf(c, scene) && { on: mountOf(c, scene)!.ref }),
        effects: c.effects.filter((e) => local >= e.start && local < e.start + (e.duration || Infinity)).map((e) => e.name), moving: ways.length > 0,
        turn: turn ?? FRONT, ...(turn && known.turns[turn] && { turnName: known.turns[turn] }), ...(face && { face }), ...(head && { head: { turn: head.turn ?? FRONT, ...(head.face && { face: head.face }) } }),
        /** Chỗ đứng trên màn hình, 0 là mép trái, 1 là mép phải. */
        x: round(x), inFrame: x > -0.05 && x < 1.05,
      }
    }),
    props: shown.filter((c) => c.track === 'prop').map((c) => ({ name: c.ref ?? '', clipId: c.id })),
    sounds: shown.filter((c) => c.track === 'sound').map((c) => ({ name: known.sounds[c.ref ?? ''] ?? c.ref ?? '', clipId: c.id, volume: c.volume ?? 1 })),
    effects: shown.filter((c) => c.track === 'fx').map((c) => ({ id: c.ref ?? '', name: isFx(c.ref) ? FX[c.ref].name : c.ref ?? '', clipId: c.id, ...(isStrike(c.ref) && { who: nameOf(c.who), foe: nameOf(c.foe), hitAt: round(start + c.start + moveOf(c).hit) }) })),
  }
}
export type Moment = ReturnType<typeof momentOf>
