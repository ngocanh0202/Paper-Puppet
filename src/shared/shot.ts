import { z } from 'zod'

export const SHOT_SIZES = { toan: 'Toàn cảnh', trung: 'Trung cảnh', can: 'Cận cảnh', 'dac-ta': 'Đặc tả', 'qua-vai': 'Qua vai' } as const
export const CAMERA_MOVES = { yen: 'Đứng yên', 'day-vao': 'Tiến vào', 'lui-ra': 'Lùi ra', 'lia-trai': 'Lia sang trái', 'lia-phai': 'Lia sang phải', theo: 'Chạy theo người', 'phong-nhanh': 'Phóng nhanh vào mặt', nghieng: 'Máy nghiêng' } as const
export type ShotSize = keyof typeof SHOT_SIZES
export type CameraMove = keyof typeof CAMERA_MOVES
const keys = <K extends string>(names: Record<K, string>) => z.enum(Object.keys(names) as [K, ...K[]])

/** Cỡ cảnh và cách camera di chuyển. */
export const ShotSchema = z.object({ size: keys(SHOT_SIZES), move: keys(CAMERA_MOVES) })
export type Shot = z.infer<typeof ShotSchema>
/** Phần ghi trong storyboard: `who` là người camera nhìn vào, cận cảnh và đặc tả thì được là tên đạo cụ; bỏ trống `move` là đứng yên. */
export const SceneShotSchema = z.object({ size: keys(SHOT_SIZES), move: keys(CAMERA_MOVES).optional(), who: z.string().optional() })

/** Người đứng gần hay xa ống kính hơn hàng thường. */
export const DEPTHS = { gan: 'Gần ống kính', xa: 'Xa phía sau' } as const
export const DepthSchema = keys(DEPTHS)
export const GO = { left: 'Bên trái', center: 'Giữa', right: 'Bên phải', 'out-left': 'Ra khỏi khung bên trái', 'out-right': 'Ra khỏi khung bên phải' } as const
export type Go = keyof typeof GO
export const GoSchema = keys(GO)
