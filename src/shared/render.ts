import { z } from 'zod'

export const RenderSchema = z.object({
  rev: z.number(),
  id: z.string(),
  shortId: z.string().optional(),
  title: z.string(),
  draft: z.boolean(),
  state: z.enum(['waiting', 'running', 'done', 'failed', 'cancelled']),
  progress: z.number(),
  width: z.number(),
  height: z.number(),
  seconds: z.number(),
  file: z.string().optional(),
  error: z.string().optional(),
  /** Băm của timeline, hình và giọng lúc bấm xuất. Khác hiện tại nghĩa là bản này đã cũ. */
  basis: z.string(),
  createdAt: z.string(),
})
export type Render = z.infer<typeof RenderSchema>
export type RenderView = Omit<Render, 'basis' | 'rev'> & { outdated: boolean }
/** `go`: nơi trên trang để sửa. */
export interface RenderIssue { message: string; go?: 'script' | 'voice' | 'library' | 'timeline'; sceneId?: string }
export interface RenderCheck { blockers: RenderIssue[]; warnings: RenderIssue[] }
