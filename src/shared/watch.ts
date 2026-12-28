import { isPast, isTransition } from './fx.ts'
import { GESTURES, gestureSeconds, type Gesture } from './paper/gesture.ts'
import { clipEnd, isLoop, layoutTimes, type Clip, type Timeline, type TimelineScene } from './timeline.ts'

/** Đứng yên từ bấy nhiêu giây trở lên thì người xem tưởng video bị treo. */
export const STILL_SECONDS = 2.5
/** Nghiêng, quay, hiện ra: động trong bấy nhiêu giây rồi giữ nguyên. */
const SNAP = 0.4
const HOLDS = ['lean-left', 'lean-right']

type Span = [from: number, to: number]
/** Những khoảng một khối tự chuyển động, giờ tính từ đầu cảnh. */
function motionOf(clip: Clip, scene: TimelineScene, own: Record<string, Gesture>): Span[] {
  const at = (start: number, length: number): Span => [clip.start + start, clip.start + Math.min(clip.duration, start + length)]
  if (clip.track === 'fx') return isPast(clip.ref) ? [] : [at(0, clip.duration)]
  if (clip.track === 'camera') return clip.to || (clip.shot && clip.shot.move !== 'yen' && clip.shot.move !== 'theo') ? [at(0, clip.duration)] : []
  if (!['actor', 'prop', 'background'].includes(clip.track)) return []
  return [
    // Hiện ra và biến mất giữa cảnh cũng là một thay đổi.
    at(0, 0), at(clip.duration, 0),
    ...clip.effects.flatMap(({ name, start, duration }) => (HOLDS.includes(name) ? [at(start, SNAP), ...(duration ? [at(start + duration - SNAP, SNAP)] : [])] : [at(start, duration || clip.duration)])),
    ...(clip.gestures ?? []).flatMap(({ id, start, duration }) => {
      const gesture = GESTURES[id]?.gesture ?? own[id]
      return [at(start, duration || (isLoop(clip, id, own) || !gesture ? clip.duration : gestureSeconds(gesture)))]
    }),
    ...[clip.from, clip.path].flatMap((way) => (way ? [at(way.start, way.duration || clip.duration)] : [])),
    ...(clip.faces ?? []).map(({ start }) => at(start, 0)),
    // Người đang nói thì miệng mấp máy.
    ...(clip.track === 'actor' ? scene.clips.filter((v) => v.track === 'voice' && v.speaker === clip.ref).map((v): Span => [Math.max(v.start, clip.start), Math.min(clipEnd(v), clipEnd(clip))]) : []),
  ].filter(([from, to]) => to >= from) as Span[]
}

export interface StillPart { sceneId: string; start: number; seconds: number }
/** Khoảng đứng yên dài nhất của mỗi cảnh, nếu đủ dài để người xem để ý. Chữ đổi không tính là chuyển động. */
export function stillParts(timeline: Timeline, own: Record<string, Gesture> = {}): StillPart[] {
  const times = layoutTimes(timeline)
  return timeline.scenes.flatMap((scene, i) => {
    const { start, seconds } = times[i]!
    const spans = scene.clips.flatMap((c) => motionOf(c, scene, own)).sort((a, b) => a[0] - b[0])
    let [last, best, from] = [0, 0, 0]
    for (const [begin, end] of [...spans, [seconds, seconds] as Span]) {
      const gap = Math.min(begin, seconds) - last
      if (gap > best) [best, from] = [gap, last]
      last = Math.max(last, end)
    }
    return best >= STILL_SECONDS ? [{ sceneId: scene.id, start: start + from, seconds: best }] : []
  })
}

const backOf = (s: TimelineScene) => s.clips.find((c) => c.track === 'background')?.ref
const isOut = (x: number) => x < 0 || x > 1
/** Người còn đứng đó khi cảnh kết thúc: chưa đi ra, chưa mờ đi. */
const staysToEnd = (clip: Clip, seconds: number) =>
  clipEnd(clip) >= seconds - 0.3 && !isOut(clip.path?.x ?? clip.place?.x ?? 0.5) && !clip.effects.some((e) => e.name === 'fade-out')

export interface LostPerson { sceneId: string; start: number; who: string }
/** Người đang ở cảnh trước, cảnh này vẫn chỗ đó mà không thấy đâu, cũng không đi ra, trong khi họ còn nói ở cảnh này hoặc lát sau lại hiện ra. Cận cảnh thì người khác khuất là thường. Người vắng hẳn từ đó thì coi như chuyện đã sang đoạn khác. */
export function lostPeople(timeline: Timeline): LostPerson[] {
  const times = layoutTimes(timeline)
  return timeline.scenes.flatMap((scene, i) => {
    const before = timeline.scenes[i - 1]
    if (!before || backOf(before) !== backOf(scene) || scene.clips.some((c) => (c.track === 'fx' && isTransition(c.ref)) || (c.track === 'camera' && c.shot?.size === 'can'))) return []
    const people = (s: TimelineScene) => s.clips.filter((c) => c.track === 'actor').map((c) => c.ref)
    const here = new Set(people(scene))
    const rest = timeline.scenes.slice(i + 1)
    const away = rest.findIndex((s) => backOf(s) !== backOf(scene))
    const due = new Set([...scene.clips.filter((c) => c.track === 'voice').map((c) => c.speaker), ...(away < 0 ? rest : rest.slice(0, away)).flatMap(people)])
    const there = before.clips.filter((c) => c.track === 'actor' && staysToEnd(c, times[i - 1]!.seconds)).map((c) => c.ref!)
    return [...new Set(there)].filter((who) => !here.has(who) && due.has(who)).map((who) => ({ sceneId: scene.id, start: times[i]!.start, who }))
  })
}
