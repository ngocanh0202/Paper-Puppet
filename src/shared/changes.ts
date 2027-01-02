import { z } from 'zod'

/** Một đợt AI sửa video đã dựng. Sửa liền nhau theo cùng một lời cho phép thì là một đợt. */
export const VideoChangeSchema = z.object({
  id: z.string(),
  at: z.string(),
  until: z.string(),
  /** Nguyên văn lời chủ kênh đã cho phép. */
  said: z.string().optional(),
  /** Tập đang bật chế độ tự động nên không cần hỏi. */
  auto: z.boolean().optional(),
  /** File bị sửa thẳng, không qua app. */
  outside: z.boolean().optional(),
  what: z.array(z.string()),
  sceneIds: z.array(z.string()),
  music: z.boolean().optional(),
  lively: z.boolean().optional(),
  /** `rev` của timeline trước và sau đợt này; bản trước nằm ở `versions/`. */
  before: z.number().optional(),
  after: z.number().optional(),
  restored: z.string().optional(),
})
export type VideoChange = z.infer<typeof VideoChangeSchema>
export const VideoChangesSchema = z.object({ rev: z.number(), changes: z.array(VideoChangeSchema) })
export interface VideoChangesView { changes: (Omit<VideoChange, 'before' | 'after' | 'music' | 'lively'> & { canRestore: boolean })[] }
