import { z } from 'zod'

/** `did`: đã làm; `decided`: tự quyết thay chủ kênh; `unsure`: chưa chắc; `ask`: đang chờ chủ kênh. */
export const AUTO_NOTES = { did: 'Đã làm', decided: 'Tự quyết', unsure: 'Chưa chắc', ask: 'Cần bạn' } as const
export type AutoNoteKind = keyof typeof AUTO_NOTES
export const AutoNoteSchema = z.object({ id: z.string(), at: z.string(), kind: z.enum(Object.keys(AUTO_NOTES) as [AutoNoteKind, ...AutoNoteKind[]]), text: z.string() })
export type AutoNote = z.infer<typeof AutoNoteSchema>

export const AutoReportSchema = z.object({
  at: z.string(),
  summary: z.string(),
  /** Vì sao chưa làm xong được. Không có là đã xong. */
  unfinished: z.string().optional(),
  /** App tự kiểm và ghi: những điều chủ kênh nên xem lại. */
  check: z.array(z.string()),
})

/** Chế độ tự động của một tập. Khóa của `mine`, `held`, `tries` là tên phần, ví dụ `lines:<id ý>`. */
export const AutoSchema = z.object({
  rev: z.number(),
  on: z.boolean(),
  startedAt: z.string().optional(),
  notes: z.array(AutoNoteSchema),
  report: AutoReportSchema.optional(),
  /** Phần do agent viết, kèm giá trị băm của nội dung lúc đó. Khác hiện tại nghĩa là chủ kênh đã sửa. */
  mine: z.record(z.string(), z.string()),
  /** Phần chủ kênh đã bỏ duyệt. */
  held: z.record(z.string(), z.literal(true)),
  /** Số lần agent đã đổi trong lượt này. */
  tries: z.record(z.string(), z.number()),
})
export type Auto = z.infer<typeof AutoSchema>
/** `setup`: thứ chủ kênh cần chọn một lần cho cả kênh trước khi chạy được trọn vẹn. */
export type AutoView = Pick<Auto, 'rev' | 'on' | 'startedAt' | 'notes' | 'report'> & { setup: string[] }
/** `todo`: còn thiếu gì thì tập mới xong. */
export type AutoStatus = AutoView & { todo: string[] }
