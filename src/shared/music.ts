import { z } from 'zod'
import type { Sound } from './sound.ts'

/** Một đoạn nhạc nền, từ đầu cảnh `from` tới hết cảnh `to`. */
export const MusicCueSchema = z.object({
  id: z.string(), sound: z.string(), from: z.string(), to: z.string(),
  /** Độ to lúc không ai nói; có người nói thì tự nhỏ lại. */
  volume: z.number().min(0).max(2),
  /** Chủ kênh đặt: agent không đổi, không bỏ. */
  owner: z.boolean().optional(),
})
export type MusicCue = z.infer<typeof MusicCueSchema>
export const MUSIC_VOLUME = 0.35
/** Bài to bài nhỏ được đưa về mức này, để cùng một `volume` thì nghe to như nhau. */
const LEVEL_DB = -18
export const levelOf = ({ loudness }: Pick<Sound, 'loudness'>): number => (loudness === undefined ? 1 : Math.min(4, Math.max(0.25, 10 ** ((LEVEL_DB - loudness) / 20))))
export const MusicInputSchema = z.strictObject({ id: z.string().optional(), sound: z.string().min(1), from: z.string().min(1), to: z.string().min(1).optional(), volume: z.number().min(0).max(2).optional() })
export type MusicInput = z.infer<typeof MusicInputSchema>

/** Danh sách cảnh đổi từ `before` sang `after`: mỗi đoạn nhạc co lại theo những cảnh còn giữ, mất hết thì bỏ. */
export function keepMusic(music: MusicCue[] | undefined, before: string[], after: string[]): MusicCue[] | undefined {
  const left = new Set(after)
  return music?.flatMap((cue) => {
    const kept = before.slice(before.indexOf(cue.from), before.indexOf(cue.to) + 1).filter((id) => left.has(id))
    return kept.length ? [{ ...cue, from: kept[0]!, to: kept.at(-1)! }] : []
  })
}

const FREE = /\bcc[\s-]?0\b|public domain|publicdomain|phạm vi công cộng|tự thu|của tôi|của kênh/i
/** Dòng phải ghi ở mô tả video; không cần thì trống. */
export function creditOf({ name, source, license, credit }: Pick<Sound, 'name' | 'source' | 'license' | 'credit'>): string {
  if (credit) return credit
  return FREE.test(license) || !/\bcc[\s-]?by|attribution|ghi (?:công|nguồn|tên)|creativecommons\.org\/licenses/i.test(license) ? '' : `"${name}", ${source}\nGiấy phép: ${license}`
}
