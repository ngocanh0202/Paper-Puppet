import { z } from 'zod'

export const SoundSchema = z.object({
  id: z.string(),
  name: z.string(),
  file: z.string(),
  seconds: z.number(),
  /** Lấy từ đâu: đường dẫn hoặc tên người làm. */
  source: z.string(),
  license: z.string(),
  /** Giấy phép ghi là không được dùng để kiếm tiền. */
  nonCommercial: z.boolean(),
  createdAt: z.string(),
})
export type Sound = z.infer<typeof SoundSchema>
export const SoundsSchema = z.object({ rev: z.number(), sounds: z.array(SoundSchema) })
