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

/** Giao cho AI làm tới đâu, từ gần tới xa. */
export const AUTO_STOPS = { script: 'Hết kịch bản', scenes: 'Hết chia cảnh', video: 'Xuất xong video' } as const
export type AutoStop = keyof typeof AUTO_STOPS
export const AutoStopSchema = z.enum(Object.keys(AUTO_STOPS) as [AutoStop, ...AutoStop[]])
const ORDER = Object.keys(AUTO_STOPS)
/** Giao tới `until` thì có gồm cả phần `step` không. */
export const reaches = (until: AutoStop, step: AutoStop) => ORDER.indexOf(until) >= ORDER.indexOf(step)

/** Chế độ tự động của một tập. Khóa của `mine`, `held`, `tries` là tên phần, ví dụ `lines:<id ý>`. */
export const AutoSchema = z.object({
  rev: z.number(),
  on: z.boolean(),
  /** Không có là làm tới video. */
  until: AutoStopSchema.optional(),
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
export type AutoView = Pick<Auto, 'rev' | 'on' | 'startedAt' | 'notes' | 'report'> & { setup: string[]; until: AutoStop }
/** `todo`: còn thiếu gì thì tập mới xong. */
export type AutoStatus = AutoView & { todo: string[] }
