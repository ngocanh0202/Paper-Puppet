import { z } from 'zod'

export const SHOT_SIZES = { toan: 'Toàn cảnh', trung: 'Trung cảnh', can: 'Cận cảnh', 'dac-ta': 'Đặc tả', 'qua-vai': 'Qua vai' } as const
export const CAMERA_MOVES = { yen: 'Đứng yên', 'day-vao': 'Tiến vào', 'lui-ra': 'Lùi ra', 'lia-trai': 'Lia sang trái', 'lia-phai': 'Lia sang phải', theo: 'Chạy theo người', 'phong-nhanh': 'Phóng nhanh vào mặt', nghieng: 'Máy nghiêng', 'lo-ra': 'Kéo ra để lộ', 'lia-sang': 'Lia sang chỗ này' } as const
export type ShotSize = keyof typeof SHOT_SIZES
export type CameraMove = keyof typeof CAMERA_MOVES
const keys = <K extends string>(names: Record<K, string>) => z.enum(Object.keys(names) as [K, ...K[]])

/** Cỡ cảnh và cách camera di chuyển. */
export const ShotSchema = z.object({ size: keys(SHOT_SIZES), move: keys(CAMERA_MOVES) })
export type Shot = z.infer<typeof ShotSchema>
/** Phần ghi trong storyboard: `who` là người camera nhìn vào, cận cảnh và đặc tả thì được là tên đạo cụ; bỏ trống `move` là đứng yên. */
export const SceneShotSchema = z.object({ size: keys(SHOT_SIZES), move: keys(CAMERA_MOVES).optional(), who: z.string().optional() })

const WIDTH: Record<ShotSize, number> = { 'dac-ta': 0, can: 1, 'qua-vai': 1, trung: 2, toan: 3 }
/** Cỡ này thấy nhiều hơn cỡ kia. */
export const isWider = (size: ShotSize, than: ShotSize) => WIDTH[size] > WIDTH[than]
interface Framed { lineIds: string[]; actors: unknown[]; shot?: z.infer<typeof SceneShotSchema>; cuts?: { lineId: string; at?: 'start' | 'end'; part?: number; size: ShotSize }[] }
/** Ngay trước chỗ cắt này hình đang ở cỡ nào. */
export function sizeBefore({ lineIds, actors, shot, cuts = [] }: Framed, cut: NonNullable<Framed['cuts']>[number]): ShotSize {
  const when = ({ lineId, at, part }: typeof cut) => lineIds.indexOf(lineId) + (part ?? (at === 'end' ? 1 - 1e-6 : 0))
  const last = cuts.filter((c) => when(c) < when(cut)).sort((a, b) => when(b) - when(a))[0]
  return last?.size ?? shot?.size ?? (actors.length === 1 || actors.length === 2 ? 'trung' : 'toan')
}

/** Vì sao chỗ cắt này không đi liền từ khung trước được; được thì không có gì. */
export function moveProblem(scene: Framed, cut: NonNullable<Framed['cuts']>[number] & { move?: 'lo-ra' | 'lia-sang' }): string | undefined {
  const before = sizeBefore(scene, cut)
  if (cut.move === 'lo-ra' && !isWider(cut.size, before)) return 'Kéo ra để lộ (lo-ra) phải tới một cỡ rộng hơn khung ngay trước. Trước đó cho cận (can), rồi kéo ra trung hoặc toan'
  if (cut.move !== 'lia-sang') return undefined
  if (cut.size === 'qua-vai' || before === 'qua-vai') return 'Lia (lia-sang) không đi từ khung qua vai hay tới khung qua vai được. Dùng cỡ khác, hoặc cắt thường'
  if (cut.lineId === scene.lineIds[0] && cut.part === undefined && cut.at !== 'end') return 'Lia (lia-sang) cần một khung ở trước để lia đi. Đặt ở giữa câu đầu (part), cuối câu đầu, hoặc câu sau'
  return undefined
}

/** Người đứng gần hay xa ống kính hơn hàng thường. */
export const DEPTHS = { gan: 'Gần ống kính', xa: 'Xa phía sau' } as const
export const DepthSchema = keys(DEPTHS)
export const GO = { left: 'Bên trái', center: 'Giữa', right: 'Bên phải', 'out-left': 'Ra khỏi khung bên trái', 'out-right': 'Ra khỏi khung bên phải' } as const
export type Go = keyof typeof GO
export const GoSchema = keys(GO)
