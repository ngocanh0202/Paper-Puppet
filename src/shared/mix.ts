import { effectAt } from './draw.ts'
import { layoutTimes, type Timeline } from './timeline.ts'

/** Một mẩu tiếng đặt lên video. Giờ tính bằng giây; `gain` là độ to theo giờ tính từ đầu mẩu. */
export interface SoundPart { file: string; at: number; offset: number; duration: number; gain: (t: number) => number }

/** Hai timeline có cùng chuỗi này thì nghe giống hệt nhau. */
export function soundKey(timeline: Timeline, files: Parameters<typeof soundParts>[1]): string {
  const times = layoutTimes(timeline)
  return JSON.stringify(timeline.scenes.flatMap((scene, i) => scene.clips.filter((c) => c.track === 'voice' || c.track === 'sound').map((c) =>
    [files.voices[c.ref ?? ''] ?? files.sounds[c.ref ?? ''], times[i]!.start + c.start, c.duration, c.offset ?? 0, c.volume ?? 1, c.effects])))
}

/** Mọi mẩu tiếng của timeline, theo giờ của cả video. Dùng chung cho nghe thử và xuất file. */
export function soundParts(timeline: Timeline, files: { voices: Record<string, string>; sounds: Record<string, string> }): SoundPart[] {
  const times = layoutTimes(timeline)
  return timeline.scenes.flatMap((scene, i) => scene.clips.flatMap((clip): SoundPart[] => {
    const file = clip.track === 'voice' ? files.voices[clip.ref ?? ''] : clip.track === 'sound' ? files.sounds[clip.ref ?? ''] : undefined
    if (!file) return []
    const volume = clip.volume ?? 1
    return [{ file, at: times[i]!.start + clip.start, offset: clip.offset ?? 0, duration: clip.duration, gain: (t) => volume * effectAt(clip.effects, t, clip.duration).alpha }]
  }))
}
