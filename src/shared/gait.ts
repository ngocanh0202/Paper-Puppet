import type { Stride } from './paper/stance.ts'
import type { Context2D, Sprite } from './sprite.ts'

const LEGS = [0, 1, 2, 3] as const
export type GaitPiece = 'than' | `dui${0 | 1 | 2 | 3}` | `cang${0 | 1 | 2 | 3}`
export const GAIT_PIECES: GaitPiece[] = ['than', ...LEGS.flatMap((i): GaitPiece[] => [`dui${i}`, `cang${i}`])]
/** Khóa của các mảnh rời của một con vật; `key` là khóa của hình liền. */
export const gaitKey = (key: string, piece: GaitPiece) => `${key}~${piece}`
export const gaitKeys = (key: string) => GAIT_PIECES.map((p) => gaitKey(key, p))

/** Con vật giấy không chạy mượt: mỗi bước chỉ có vài hình. */
const JERK = 5
/** Mỗi chân trễ bao nhiêu phần của một vòng: đi thì bốn chân lần lượt, phi thì hai chân sau rồi hai chân trước. */
const OFFSET = { walk: [0, 0.25, 0.5, 0.75], run: [0, 0.5, 0.14, 0.64] }
const SWING = { walk: { hip: 20, knee: 36 }, run: { hip: 38, knee: 74 } }
const RAD = Math.PI / 180
/** Góc hông (dương là đưa về trước) và gối (dương là gập ra sau) của từng chân. */
export function gaitAt({ steps, run, level }: Stride): { hip: number; knee: number }[] {
  const pace = run ? 'run' : 'walk'
  const turn = Math.round(steps * JERK) / JERK / 2
  return OFFSET[pace].map((late) => {
    const a = (turn - late) * Math.PI * 2
    return { hip: Math.sin(a) * SWING[pace].hip * level, knee: (6 + Math.max(0, Math.cos(a)) * SWING[pace].knee) * level }
  })
}

/** Đang chồm lên: thân ngửa `tilt` độ, hai chân trước co và quơ theo giây `t`. */
export interface Rear { tilt: number; t: number }
/** Hai chân sau vẫn thẳng đứng trên đất nên xoay ngược lại với thân. */
export function rearAt({ tilt, t }: Rear): { hip: number; knee: number }[] {
  const up = tilt / REAR
  const paw = Math.round(Math.sin(t * 11) * 2) / 2
  return LEGS.map((i) => (i % 2 ? { hip: (48 + (i === 1 ? 14 : -14) * paw) * up, knee: (86 - (i === 1 ? 22 : -22) * paw) * up } : { hip: -tilt, knee: 0 }))
}
/** Chồm hết cỡ thì thân ngửa bấy nhiêu độ, quanh khớp hông sau (phần của bề ngang và chiều cao, tính từ giữa đáy). */
export const REAR = 27
export const REAR_HIP = { x: -0.24, y: -0.32 }

/** Ráp con vật đang chạy. Các mảnh nằm trên khung giống hệt hình liền `whole`, gốc tọa độ là chân hình. Thiếu mảnh thì trả về `false`. */
export function drawGait(ctx: Context2D, piece: (name: GaitPiece) => Sprite | undefined, whole: Sprite, stride: Stride | Rear): boolean {
  if (GAIT_PIECES.some((name) => !piece(name))) return false
  const origin = [-(whole.box.x + whole.box.w / 2), -(whole.box.y + whole.box.h)] as const
  const put = (name: GaitPiece, x = 0, y = 0) => ctx.drawImage(piece(name)!.source, x, y)
  /** Khớp nằm giữa đầu trên của mảnh. */
  const joint = (name: GaitPiece) => { const { x, y, w } = piece(name)!.box; return [x + w / 2, y + w / 2] as const }
  const angles = 'tilt' in stride ? rearAt(stride) : gaitAt(stride)
  const leg = (i: 0 | 1 | 2 | 3) => {
    const [thigh, shin] = [`dui${i}`, `cang${i}`] as const
    const [[hx, hy], [kx, ky]] = [joint(thigh), joint(shin)]
    const { hip, knee } = angles[i]!
    ctx.save()
    ctx.translate(hx, hy)
    ctx.rotate(-hip * RAD)
    ctx.save()
    ctx.translate(kx - hx, ky - hy)
    ctx.rotate(knee * RAD)
    put(shin, -kx, -ky)
    ctx.restore()
    put(thigh, -hx, -hy)
    ctx.restore()
  }
  ctx.save()
  ctx.translate(...origin)
  leg(0)
  leg(1)
  put('than')
  leg(2)
  leg(3)
  ctx.restore()
  return true
}
