import { z } from 'zod'

/** `board`: cảnh vừa chia, trước khi duyệt. `video`: cảnh đã dựng, trước khi xuất. */
export const REVIEW_STAGES = ['board', 'video'] as const
export type ReviewStage = (typeof REVIEW_STAGES)[number]

export const SceneNoteSchema = z.object({
  sceneId: z.string(),
  /** Ai làm gì, với đồ vật nào, ở câu nào. */
  doing: z.string().trim().max(500),
  /** Lời nhắc tới gì, và thứ đó thấy ở đâu trong hình. */
  said: z.string().trim().max(500),
  /** Nối với cảnh trước thế nào: chỗ, đồ vật, chỗ đứng. */
  joins: z.string().trim().max(500),
  /** Còn lỗi gì phải sửa; có là cảnh này chưa qua. */
  problem: z.string().trim().max(500).optional(),
  /** Máy có nhắc mà vẫn để nguyên: vì sao. */
  keep: z.string().trim().max(500).optional(),
})
export type SceneNote = z.infer<typeof SceneNoteSchema>

const EntrySchema = z.object({
  /** Băm nội dung cảnh lúc xem. Cảnh đổi là phải xem và rà lại. */
  basis: z.string(),
  /** Cảnh có mấy khung, và đã xem những khung nào. */
  shots: z.number(),
  got: z.array(z.number()),
  /** Đã xem ở những giây nào của cảnh. */
  at: z.array(z.number()),
  note: SceneNoteSchema.omit({ sceneId: true }).optional(),
})
export type SceneReviewEntry = z.infer<typeof EntrySchema>
export const SceneReviewSchema = z.object({ rev: z.number(), board: z.record(z.string(), EntrySchema), video: z.record(z.string(), EntrySchema) })
export type SceneReview = z.infer<typeof SceneReviewSchema>

export interface ReviewedScene {
  id: string
  beatId: string
  number: number
  /** Chưa xem đủ, xem rồi chưa rà, rà ra lỗi, đã qua. */
  state: 'unseen' | 'seen' | 'fix' | 'done'
  /** Chưa xem đủ thì xem bằng gì. */
  look?: string
  /** Giây trong video, khi đã dựng. */
  from?: number
  to?: number
  /** Lời nhắc của máy: sửa cảnh, hoặc nói vì sao để nguyên. */
  hints: string[]
  note?: SceneReviewEntry['note']
}
export interface SceneReviewView { stage: ReviewStage; left: number; scenes: ReviewedScene[] }
