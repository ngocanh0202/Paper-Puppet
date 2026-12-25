import { effectAt } from './draw.ts'
import { layoutTimes, type Timeline } from './timeline.ts'

/** Một mẩu tiếng đặt lên video. Giờ tính bằng giây; `gain` là độ to theo giờ tính từ đầu mẩu. */
export interface SoundPart { file: string; at: number; offset: number; duration: number; gain: (t: number) => number }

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
