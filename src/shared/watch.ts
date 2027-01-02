import { PULL, SWEEP } from './camera.ts'
import { boutsOf } from './fight.ts'
import { isPast, isTransition } from './fx.ts'
import { facingAt } from './layout.ts'
import { BEHIND } from './paper/turn.ts'
import { poseNow } from './paper/stance.ts'
import { GESTURES, gestureSeconds, type Gesture } from './paper/gesture.ts'
import { FRONT, clipEnd, isLoop, layoutTimes, type Clip, type Timeline, type TimelineScene } from './timeline.ts'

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
  // Cắt khung giữa cảnh: hình đổi ngay lúc đó.
  if (clip.track === 'camera' && clip.start > 0 && !clip.to && (clip.shot?.move ?? 'yen') === 'yen') return [at(0, 0)]
  if (clip.track === 'camera' && clip.shot?.move === 'lo-ra') return [at(0, (clip.start > 0 ? 0 : PULL.hold) + PULL.seconds)]
  if (clip.track === 'camera' && clip.shot?.move === 'lia-sang') return [at(0, clip.start > 0 ? SWEEP : 0)]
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
    ...(clip.faces ?? []).map(({ start }) => at(start, 0)), ...(clip.poses ?? []).map(({ start }) => at(start, SNAP)),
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

/** Từ bấy nhiêu cảnh liền nhau trở lên mà khung hình như nhau thì mắt bắt đầu mỏi. */
const SAME = 4
/** Cỡ cảnh, cách camera chạy, nền, và chỗ đứng của mọi người. Ai đi lại, đánh nhau thì khung hình đã khác. */
function lookOf(scene: TimelineScene): string {
  const camera = scene.clips.filter((c) => c.track === 'camera').map((c) => [c.shot?.size, c.shot?.move, c.shot?.size === 'can' || c.shot?.size === 'dac-ta' ? c.who : undefined, c.place])
  const people = scene.clips.filter((c) => c.track === 'actor')
  const busy = people.some((c) => c.from || c.path || c.fighting) ? scene.id : ''
  return JSON.stringify([backOf(scene), camera, busy, people.map((c) => Math.round((c.place?.x ?? 0.5) * 10)).sort((a, b) => a - b)])
}
export interface SameRun { sceneId: string; start: number; count: number }
/** Những đoạn nhiều cảnh liền nhau nhìn y như nhau. */
export function sameLooking(timeline: Timeline): SameRun[] {
  const times = layoutTimes(timeline)
  const looks = timeline.scenes.map(lookOf)
  const runs: SameRun[] = []
  for (let i = 0; i < looks.length;) {
    let count = 1
    while (looks[i + count] === looks[i]) count++
    if (count >= SAME) runs.push({ sceneId: timeline.scenes[i]!.id, start: times[i]!.start, count })
    i += count
  }
  return runs
}

/** Đối đáp mà giữ nguyên một khung hình từ bấy nhiêu giây trở lên thì chùng. */
const LONG_TAKE = 5
export interface LongTake { sceneId: string; start: number; seconds: number }
/** Những đoạn hai người trở lên nói qua lại mà khung hình không đổi lần nào. */
export function longTakes(timeline: Timeline): LongTake[] {
  const times = layoutTimes(timeline)
  return timeline.scenes.flatMap((scene, i) => {
    const { start, seconds } = times[i]!
    const cameras = scene.clips.filter((c) => c.track === 'camera')
    if (cameras.some((c) => c.to || (c.shot && !['yen', 'lo-ra', 'lia-sang'].includes(c.shot.move))) || scene.clips.some((c) => c.path || c.from || c.fighting)) return []
    const cuts = [0, ...cameras.map((c) => c.start).filter((t) => t > 0 && t < seconds).sort((a, b) => a - b), seconds]
    return cuts.slice(1).flatMap((to, k) => {
      const from = cuts[k]!
      const speakers = new Set(scene.clips.filter((c) => c.track === 'voice' && c.start < to - 0.1 && clipEnd(c) > from + 0.1).map((c) => c.speaker))
      return to - from >= LONG_TAKE && speakers.size > 1 ? [{ sceneId: scene.id, start: start + from, seconds: to - from }] : []
    })
  })
}

const backOf = (s: TimelineScene) => s.clips.find((c) => c.track === 'background')?.ref
const isOut = (x: number) => x < 0 || x > 1
/** Người còn đứng đó khi cảnh kết thúc: chưa đi ra, chưa mờ đi. */
const staysToEnd = (clip: Clip, seconds: number) =>
  clipEnd(clip) >= seconds - 0.3 && !isOut(clip.path?.x ?? clip.place?.x ?? 0.5) && !clip.effects.some((e) => e.name === 'fade-out')

export interface LostPerson { sceneId: string; start: number; who: string }
/** Người đang ở cảnh trước, cảnh này vẫn chỗ đó mà không thấy đâu, cũng không đi ra, trong khi họ còn nói ở cảnh này hoặc lát sau lại hiện ra. Cận cảnh thì người khác khuất là thường. Người vắng hẳn từ đó thì coi như chuyện đã sang đoạn khác. */
export function lostPeople(timeline: Timeline, person = (slug: string) => slug): LostPerson[] {
  const times = layoutTimes(timeline)
  return timeline.scenes.flatMap((scene, i) => {
    const before = timeline.scenes[i - 1]
    if (!before || backOf(before) !== backOf(scene) || scene.clips.some((c) => (c.track === 'fx' && isTransition(c.ref)) || (c.track === 'camera' && ['can', 'dac-ta', 'qua-vai'].includes(c.shot?.size ?? '')))) return []
    const people = (s: TimelineScene) => s.clips.filter((c) => c.track === 'actor').map((c) => person(c.ref!))
    const here = new Set(people(scene))
    const rest = timeline.scenes.slice(i + 1)
    const away = rest.findIndex((s) => backOf(s) !== backOf(scene))
    const due = new Set([...scene.clips.filter((c) => c.track === 'voice').map((c) => person(c.speaker!)), ...(away < 0 ? rest : rest.slice(0, away)).flatMap(people)])
    const there = before.clips.filter((c) => c.track === 'actor' && staysToEnd(c, times[i - 1]!.seconds)).map((c) => person(c.ref!))
    return [...new Set(there)].filter((who) => !here.has(who) && due.has(who)).map((who) => ({ sceneId: scene.id, start: times[i]!.start, who }))
  })
}

export interface Backward { sceneId: string; start: number; who: string }
/** Người đi về một phía mà thân quay phía kia. Đi ngang, quay lưng thì không tính; bị đánh văng ra là chuyện khác. */
export function backward(timeline: Timeline): Backward[] {
  const times = layoutTimes(timeline)
  return timeline.scenes.flatMap((scene, i) => scene.clips.flatMap((c): Backward[] => {
    if (c.track !== 'actor' || c.fighting) return []
    const home = c.place?.x ?? 0.5
    const ways = [c.from && { way: c.from, side: home - c.from.x }, c.path && { way: c.path, side: c.path.x - home }]
    const bad = ways.find((w) => {
      if (!w || Math.abs(w.side) < 0.05) return false
      // Đầu quãng đi còn đang quay người, nên xem ở giữa quãng.
      const { turn, face } = facingAt(c, w.way.start + (w.way.duration || c.duration - w.way.start) / 2)
      return turn !== undefined && turn !== FRONT && turn !== BEHIND && (face === 'trai') !== w.side < 0
    })
    return bad ? [{ sceneId: scene.id, start: times[i]!.start + c.start + bad.way.start, who: c.ref! }] : []
  }))
}

const changes = (s: TimelineScene) => s.clips.some((c) => c.track === 'fx' && (isTransition(c.ref) || isPast(c.ref) || c.ref === 'bang-gio'))
/** Người đang nằm vì ngã hay trúng đòn khi cảnh kết thúc. */
const lying = (clip: Clip, scene: TimelineScene, seconds: number) =>
  poseNow(clip.poses, seconds - clip.start) === 'nga' || boutsOf(scene).some((b) => b.falls && b.foes.includes(clip) && clipEnd(b.strike) >= seconds - 0.05)

export type Jump = { sceneId: string; start: number; who: string[] } & ({ kind: 'place'; from: string; to: string } | { kind: 'stood' })
/** Chỗ hai cảnh liền nhau không nối được với nhau: người đang ở nơi này bỗng ở nơi khác mà không có chuyển cảnh, hoặc đang nằm bỗng đứng. */
export function brokenLinks(timeline: Timeline, person = (slug: string) => slug): Jump[] {
  const times = layoutTimes(timeline)
  return timeline.scenes.flatMap((scene, i): Jump[] => {
    const before = timeline.scenes[i - 1]
    if (!before || changes(scene)) return []
    const { start } = times[i]!
    const end = times[i - 1]!.seconds
    const here = scene.clips.filter((c) => c.track === 'actor' && c.start < 0.1)
    const both = before.clips.flatMap((was) => { const now = was.track === 'actor' && staysToEnd(was, end) && here.find((c) => person(c.ref!) === person(was.ref!)); return now ? [{ was, now }] : [] })
    const [from, to] = [backOf(before), backOf(scene)]
    if (from !== to) return from && to && before.beatId === scene.beatId && both.length ? [{ kind: 'place', sceneId: scene.id, start, from, to, who: both.map(({ now }) => now.ref!) }] : []
    const stood = both.filter(({ was, now }) => lying(was, before, end) && !now.from && !['nga', 'nam', 'bo', 'quy'].includes(poseNow(now.poses, 0)))
    return stood.length ? [{ kind: 'stood', sceneId: scene.id, start, who: stood.map(({ now }) => now.ref!) }] : []
  })
}
