import { z } from 'zod'
import { MarkSchema } from './moment.ts'

export const RenderSchema = z.object({
  rev: z.number(),
  id: z.string(),
  shortId: z.string().optional(),
  title: z.string(),
  /** Bản nháp còn sót từ trước 0.31: không hiện trong danh sách, chờ chủ kênh xóa. */
  draft: z.boolean(),
  state: z.enum(['waiting', 'running', 'done', 'failed', 'cancelled']),
  progress: z.number(),
  width: z.number(),
  height: z.number(),
  seconds: z.number(),
  file: z.string().optional(),
  /** Chủ kênh muốn chép thêm một bản sang thư mục này; trống là chỉ để trong kho. */
  folder: z.string().optional(),
  /** Bản chép nằm ở đâu, hoặc vì sao chưa chép được. */
  savedTo: z.string().optional(),
  saveError: z.string().optional(),
  error: z.string().optional(),
  /** Băm của timeline, hình và giọng lúc bấm xuất. Khác hiện tại nghĩa là bản này đã cũ. */
  basis: z.string(),
  createdAt: z.string(),
  /** Cảnh và câu nào nằm ở giây nào trong file này. Bản xuất từ trước 0.15 không có. */
  marks: z.array(MarkSchema).optional(),
})
export type Render = z.infer<typeof RenderSchema>
export type RenderView = Omit<Render, 'basis' | 'rev' | 'marks'> & { outdated: boolean }
/** Một video đang xuất hoặc đang chờ tới lượt, của bất kỳ tập nào. */
export type QueuedRender = Pick<Render, 'id' | 'title' | 'state' | 'progress' | 'seconds'> & { slug: string; /** Tên tập. */ episode: string }
/** `go`: nơi trên trang để sửa. */
export interface RenderIssue { message: string; go?: 'script' | 'voice' | 'library' | 'timeline'; sceneId?: string; /** App dời giúp được. */ tidy?: true }
/** `folder`: nơi lưu khi không chọn chỗ khác. */
export interface RenderCheck { blockers: RenderIssue[]; warnings: RenderIssue[]; folder: string }
