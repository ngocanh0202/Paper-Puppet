import { z } from 'zod'

export const SOUND_KINDS = {
  people: 'Người, đám đông', battle: 'Trận mạc', nature: 'Thiên nhiên', object: 'Đồ vật', comic: 'Hài', music: 'Nhạc', other: 'Khác',
} as const
export type SoundKind = keyof typeof SOUND_KINDS
export const SoundKindSchema = z.enum(Object.keys(SOUND_KINDS) as [SoundKind, ...SoundKind[]])

export const SoundSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** Nghe thấy gì, hợp lúc nào. AI không nghe được nên chọn tiếng theo phần này. */
  description: z.string().default(''),
  kind: SoundKindSchema.default('other'),
  file: z.string(),
  seconds: z.number(),
  /** Độ to đo được lúc thêm, tính bằng dB. Tiếng thêm từ bản app cũ thì không có. */
  loudness: z.number().optional(),
  /** Lấy từ đâu: đường dẫn hoặc tên người làm. */
  source: z.string(),
  license: z.string(),
  /** Giấy phép ghi là không được dùng để kiếm tiền. */
  nonCommercial: z.boolean(),
  /** Nguyên văn phần phải ghi ở mô tả video, nếu trang nguồn yêu cầu. */
  credit: z.string().optional(),
  createdAt: z.string(),
  /** Đã bỏ khỏi kho. File vẫn giữ vì có thể còn video dùng nó. */
  removed: z.boolean().optional(),
})
export type Sound = z.infer<typeof SoundSchema>
export const SoundsSchema = z.object({ rev: z.number(), sounds: z.array(SoundSchema) })
export type SoundsView = z.infer<typeof SoundsSchema>

export const SoundAboutSchema = z.object({ name: z.string(), source: z.string(), license: z.string(), description: z.string().optional(), kind: SoundKindSchema.optional(), credit: z.string().optional() })
export type SoundAbout = z.infer<typeof SoundAboutSchema>

/** Một tiếng trong bộ đi kèm app. */
export const PackSchema = z.array(SoundAboutSchema.required({ description: true, kind: true }).extend({ slug: z.string().regex(/^[a-z0-9-]+$/), file: z.string() }))

const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd')
/** Tìm theo tên và mô tả, không phân biệt dấu; phải có đủ mọi từ đã gõ. */
export function findSounds(sounds: Sound[], text: string, kind?: SoundKind): Sound[] {
  const words = plain(text).split(/\s+/).filter(Boolean)
  return sounds.filter((s) => {
    const about = plain(`${s.name} ${s.description}`)
    return (!kind || s.kind === kind) && words.every((w) => about.includes(w))
  })
}

/** Tiếng chân người đi, chạy: chỉ nghe khi có người đang di chuyển. "Nước chảy" thì không phải. */
export const isSteps = ({ name, kind }: Pick<Sound, 'name' | 'kind'>) => kind !== 'music' && kind !== 'nature' && /bước chân|tiếng chân|(quân|người|đám đông) (chạy|đi đều)/i.test(name.normalize('NFC'))
