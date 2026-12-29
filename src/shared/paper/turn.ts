import { z } from 'zod'
import { ArtError } from './art.ts'

/** Các phần xê dịch riêng được khi quay. Tay gần là tay phía người xem. */
export const TURN_PARTS = { mat: 'Mắt, lông mày', mui: 'Mũi', mieng: 'Miệng, râu', tai: 'Tai', toc: 'Tóc', mu: 'Mũ', than: 'Áo, đai', tayGan: 'Tay phía trước', taySau: 'Tay phía sau' } as const
export type TurnPart = keyof typeof TURN_PARTS
type Shift = [x: number, y: number]
/** Quay chếch sang phải. `move` tính theo cỡ đầu rộng khoảng 350. */
export interface Turn { angle: number; /** Quay hẳn lưng lại; `angle` khi đó là 180. */ behind?: true; move?: Partial<Record<TurnPart, Shift>> }

export const ANGLE = { min: 10, max: 45 }
export const MAX_MOVE = 60
const TurnShape = z.object({ angle: z.number(), move: z.partialRecord(z.enum(Object.keys(TURN_PARTS) as [TurnPart, ...TurnPart[]]), z.tuple([z.number(), z.number()])).optional() })
export const TURN_PREFIX = 'turn-'
export const OwnTurnSchema = TurnShape.extend({
  id: z.string(), name: z.string(), status: z.enum(['pending', 'approved', 'rejected']), createdAt: z.string(),
  /** Đã bỏ khỏi danh sách; giữ lại vì cảnh cũ có thể còn dùng. */
  removed: z.boolean().optional(),
})
export type OwnTurn = z.infer<typeof OwnTurnSchema>
export const OwnTurnsSchema = z.object({ rev: z.number(), turns: z.array(OwnTurnSchema) })
export type OwnTurnsView = z.infer<typeof OwnTurnsSchema>

/** Có sẵn, không sửa được; muốn khác thì tạo kiểu mới từ đó. */
export const TURNS: Record<string, { name: string; turn: Turn }> = {
  'hoi-quay': { name: 'Hơi quay', turn: { angle: 16 } },
  chech: { name: 'Quay chếch', turn: { angle: 30 } },
  'quay-han': { name: 'Quay nhiều', turn: { angle: 42 } },
  'quay-lung': { name: 'Quay lưng', turn: { angle: 180, behind: true } },
}
/** Kiểu quay lưng về phía khán giả. */
export const BEHIND = 'quay-lung'
export const DEFAULT_TURN = 'chech'
/** Đúng lúc câu đó cất lên, riêng cái đầu quay sang đâu, tính theo người xem. */
export const HeadTurnSchema = z.object({ lineId: z.string(), look: z.enum(['trai', 'thang', 'phai']) })
export type HeadTurn = z.infer<typeof HeadTurnSchema>

/** Kiểm tra kiểu quay do người hoặc AI đưa vào; bỏ những chỗ dời bằng không. */
export function readTurn({ angle, move = {} }: { angle: number; move?: Record<string, readonly number[]> }): Turn {
  if (!(angle >= ANGLE.min && angle <= ANGLE.max)) throw new ArtError(`Góc quay phải từ ${ANGLE.min} đến ${ANGLE.max} độ`)
  const kept: Turn['move'] = {}
  for (const [part, shift] of Object.entries(move)) {
    if (!Object.hasOwn(TURN_PARTS, part)) throw new ArtError(`move: không có phần "${part}". Chọn trong: ${Object.keys(TURN_PARTS).join(', ')}`)
    if (shift.length !== 2 || shift.some((v) => !(Math.abs(v) <= MAX_MOVE))) throw new ArtError(`move.${part} là [ngang, dọc], mỗi số từ -${MAX_MOVE} đến ${MAX_MOVE}`)
    if (shift[0] || shift[1]) kept[part as TurnPart] = [shift[0]!, shift[1]!]
  }
  return { angle, ...(Object.keys(kept).length && { move: kept }) }
}

/** Hình trụ xoay: điểm ở giữa dời nhiều nhất, hai mép đứng yên. `most` là quãng dời ở góc 30 độ. */
export function slideOf(angle: number, radius: number, most: number): (dx: number) => number {
  // Dời quá nửa bán kính thì các điểm vượt qua nhau và hình bị gấp nếp.
  const by = Math.min((most * angle) / 30, radius * 0.46)
  return (dx) => dx + by * Math.max(0, 1 - (dx / radius) ** 2)
}
