import { effectAt } from './draw.ts'
import { heardIn } from './fight.ts'
import type { MusicCue } from './music.ts'
import { clipEnd, layoutTimes, totalSeconds, type Timeline } from './timeline.ts'

/** Một mẩu tiếng đặt lên video. Giờ tính bằng giây; `gain` là độ to theo giờ tính từ đầu mẩu. */
export interface SoundPart { file: string; at: number; offset: number; duration: number; gain: (t: number) => number }
export interface SoundFiles { voices: Record<string, string>; sounds: Record<string, string>; soundSeconds?: Record<string, number>; soundLevels?: Record<string, number> }

/** Hai timeline có cùng chuỗi này thì nghe giống hệt nhau. */
export function soundKey(timeline: Timeline, files: SoundFiles): string {
  const times = layoutTimes(timeline)
  const clips = timeline.scenes.flatMap((scene, i) => heardIn(scene).map((c) =>
    [files.voices[c.ref ?? ''] ?? files.sounds[c.ref ?? ''], times[i]!.start + c.start, c.duration, c.offset ?? 0, c.volume ?? 1, c.effects]))
  return JSON.stringify([clips, musicSpans(timeline).map(({ cue, from, to }) => [files.sounds[cue.sound], from, to, cue.volume, files.soundLevels?.[cue.sound]]), totalSeconds(timeline)])
}

/** Các đoạn nhạc theo giờ của video, lần lượt. Đoạn sau bắt đầu thì đoạn trước nhường. */
export function musicSpans(timeline: Timeline): { cue: MusicCue; from: number; to: number }[] {
  const times = new Map(layoutTimes(timeline).map((x) => [x.sceneId, x]))
  const spans = (timeline.music ?? []).flatMap((cue) => {
    const [first, last] = [times.get(cue.from), times.get(cue.to)]
    return first && last && last.start >= first.start ? [{ cue, from: first.start, to: last.start + last.seconds }] : []
  }).sort((a, b) => a.from - b.from)
  return spans.map((s, i) => ({ ...s, to: Math.min(s.to, spans[i + 1]?.from ?? Infinity) })).filter((s) => s.to - s.from > 0.05)
}

/** Có người nói thì nhạc còn bấy nhiêu phần, nhỏ dần trước khi nói và to lại từ từ sau đó. */
const DUCK = { level: 0.45, before: 0.25, after: 0.8 }
/** Nghỉ giữa hai câu ngắn hơn mức này thì nhạc không kịp to lên, để khỏi nhấp nhô. */
const PAUSE = 1.6
const EDGE = 1.2
/** Bài lặp lại thì lượt sau chồng lên cuối lượt trước. */
const OVERLAP = 2
const clamp = (v: number) => Math.min(1, Math.max(0, v))

/** Độ to của nhạc ở giây `t` của video, 1 là không ai nói. */
export function duckOf(timeline: Timeline): (t: number) => number {
  const times = layoutTimes(timeline)
  const said: [number, number][] = []
  const voices = timeline.scenes.flatMap((s, i) => s.clips.filter((c) => c.track === 'voice' && (c.volume ?? 1) > 0).map((c): [number, number] => [times[i]!.start + c.start, times[i]!.start + clipEnd(c)]))
  for (const [from, to] of voices.sort((a, b) => a[0] - b[0])) {
    const last = said.at(-1)
    if (last && from - last[1] < PAUSE) last[1] = Math.max(last[1], to)
    else said.push([from, to])
  }
  return (t) => {
    // Khoảng nói gần nhất đã bắt đầu, và khoảng kế tiếp.
    let [low, high] = [0, said.length]
    while (low < high) { const mid = (low + high) >> 1; if (said[mid]![0] <= t) low = mid + 1; else high = mid }
    const down = Math.max(low ? 1 - clamp((t - said[low - 1]![1]) / DUCK.after) : 0, said[low] ? 1 - clamp((said[low]![0] - t) / DUCK.before) : 0)
    return 1 - (1 - DUCK.level) * down
  }
}

function musicParts(timeline: Timeline, { sounds, soundSeconds, soundLevels }: SoundFiles): SoundPart[] {
  const spans = musicSpans(timeline)
  if (!spans.length) return []
  const duck = duckOf(timeline)
  return spans.flatMap(({ cue, from, to }): SoundPart[] => {
    const file = sounds[cue.sound]
    if (!file) return []
    const length = to - from
    const edge = Math.min(EDGE, length / 2)
    const seconds = soundSeconds?.[cue.sound] ?? Infinity
    const cross = Math.min(OVERLAP, seconds / 4)
    const volume = cue.volume * (soundLevels?.[cue.sound] ?? 1)
    const parts: SoundPart[] = []
    for (let at = 0; at < length - 0.05; at += seconds - cross) {
      const duration = Math.min(seconds, length - at)
      const start = at
      const repeats = at + seconds < length
      parts.push({ file, at: from + at, offset: 0, duration, gain: (t) => {
        const now = start + t
        const loop = Math.min(start ? clamp(t / cross) : 1, repeats ? clamp((seconds - t) / cross) : 1)
        return volume * loop * Math.min(1, clamp(now / edge), clamp((length - now) / edge)) * duck(from + now)
      } })
      if (!repeats) break
    }
    return parts
  })
}

/** Mọi mẩu tiếng của timeline, theo giờ của cả video. Dùng chung cho nghe thử và xuất file. */
export function soundParts(timeline: Timeline, files: SoundFiles): SoundPart[] {
  const times = layoutTimes(timeline)
  return [...timeline.scenes.flatMap((scene, i) => heardIn(scene).flatMap((clip): SoundPart[] => {
    const file = clip.track === 'voice' ? files.voices[clip.ref ?? ''] : clip.track === 'sound' ? files.sounds[clip.ref ?? ''] : undefined
    if (!file) return []
    const volume = clip.volume ?? 1
    return [{ file, at: times[i]!.start + clip.start, offset: clip.offset ?? 0, duration: clip.duration, gain: (t) => volume * effectAt(clip.effects, t, clip.duration).alpha }]
  })), ...musicParts(timeline, files)]
}
