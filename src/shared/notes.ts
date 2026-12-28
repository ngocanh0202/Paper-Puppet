import { z } from 'zod'
import { MarkSchema, type Moment } from './moment.ts'

/** Ghi chú chủ kênh đánh dấu ngay trên video cho AI sửa. Giờ tính theo timeline lúc ghi; `marks` là cảnh và câu ở đó, để ghi chú đi theo khi timeline đổi. */
export const VideoNoteSchema = z.object({
  id: z.string(), createdAt: z.string(), shortId: z.string().optional(),
  from: z.number(), to: z.number(), marks: z.array(MarkSchema), text: z.string(),
  /** `open`: AI cần làm; `answered`: AI đã sửa, chờ chủ kênh xem; `done`: chủ kênh thấy được rồi. */
  state: z.enum(['open', 'answered', 'done']),
  /** AI đã làm gì, mỗi lần sửa một dòng. */
  replies: z.array(z.string()),
})
export type VideoNote = z.infer<typeof VideoNoteSchema>
export const VideoNotesSchema = z.object({ rev: z.number(), notes: z.array(VideoNoteSchema) })
export type VideoNotes = z.infer<typeof VideoNotesSchema>
/** Giờ ở đây tính theo timeline bây giờ. `scene`: câu lúc ghi đã bỏ, chỉ đúng cảnh; `gone`: đoạn đó không còn. */
export type VideoNoteView = Omit<VideoNote, 'marks'> & { found: 'line' | 'scene' | 'gone' }
export interface VideoNotesView { rev: number; notes: VideoNoteView[] }
/** Bản cho AI đọc: kèm mọi thứ đang có ở từng cảnh trong khoảng. */
export type VideoNoteBrief = VideoNoteView & { clock: string; short?: string; scenes: Moment[] }
