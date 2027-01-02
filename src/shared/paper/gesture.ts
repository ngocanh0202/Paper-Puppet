import { z } from 'zod'
import { ArtError } from './art.ts'
import type { LegRig } from './legs.ts'

export const HANDS = { nam: 'Nắm', xoe: 'Xòe', chi: 'Chỉ' } as const
export type Hand = keyof typeof HANDS
/** Góc tính bằng độ: vai 0 là buông thẳng, 90 là dang ngang, 180 là giơ thẳng; khuỷu 0 là duỗi, dương là gập lên phía ngoài. */
export const LIMITS = { shoulder: [-180, 270], elbow: [-170, 170], wrist: [-180, 180], x: [-250, 450], y: [-450, 500] } as const
export const MAX_FRAMES = 24
export const MAX_SECONDS = 20

const ArmSchema = z.strictObject({
  shoulder: z.number().optional(), elbow: z.number().optional(),
  /** Đưa bàn tay tới đúng chỗ này thay cho hai góc: [ra phía tay đó, xuống dưới], gốc là cằm. Người vai rộng hay hẹp đều tới đúng chỗ. */
  to: z.tuple([z.number(), z.number()]).optional(),
  /** Khuỷu chìa lên phía ngoài, hoặc rũ xuống. Chỉ dùng với `to`. */
  bend: z.enum(['up', 'down']).optional(),
  wrist: z.number().optional(),
  hand: z.enum(Object.keys(HANDS) as [Hand, ...Hand[]]).optional(),
})
export type ArmKey = z.infer<typeof ArmSchema>
/** Tay không ghi thì về dáng gốc của nhân vật. */
export const FrameSchema = z.strictObject({ at: z.number(), left: ArmSchema.optional(), right: ArmSchema.optional() })
export type GestureFrame = z.infer<typeof FrameSchema>
export const GestureShape = z.object({
  frames: z.array(FrameSchema),
  /** Lặp lại tới hết khối, thay vì làm một lần. */
  loop: z.boolean().optional(),
  /** Làm bằng tay đang cầm đồ. */
  item: z.boolean().optional(),
  /** Cất đồ cầm tay trong lúc làm. */
  empty: z.boolean().optional(),
})
export interface Gesture extends z.infer<typeof GestureShape> { /** Các góc là độ lệch so với dáng gốc. */ add?: true }

export const GESTURE_PREFIX = 'gesture-'
export const OwnGestureSchema = GestureShape.extend({
  id: z.string(), name: z.string(), status: z.enum(['pending', 'approved', 'rejected']), createdAt: z.string(),
  /** Đã bỏ khỏi danh sách; giữ lại vì cảnh cũ có thể còn dùng. */
  removed: z.boolean().optional(),
})
export type OwnGesture = z.infer<typeof OwnGestureSchema>
export const OwnGesturesSchema = z.object({ rev: z.number(), gestures: z.array(OwnGestureSchema) })
export type OwnGesturesView = z.infer<typeof OwnGesturesSchema>
export interface NamedGesture { name: string; when: string; gesture: Gesture }

const pose = (shoulder: number, elbow: number, hand?: Hand, wrist?: number): ArmKey => ({ shoulder, elbow, ...(hand && { hand }), ...(wrist !== undefined && { wrist }) })
const to = (x: number, y: number, hand: Hand = 'nam', bend: 'up' | 'down' = 'up'): ArmKey => ({ to: [x, y], bend, hand })
const both = (at: number, arm: ArmKey): GestureFrame => ({ at, left: arm, right: arm })
const one = (at: number, right?: ArmKey): GestureFrame => ({ at, ...(right && { right }) })

/** Khua tay khi nói: tự gắn vào người đang nói, cộng thêm vào dáng tay của họ. */
export const TALK = 'noi'
/** Tay đưa ra: tự gắn vào người đang cầm lấy món đồ. */
export const REACH = 'dua-ra'
/** `gesture` của người không khua tay kể cả lúc nói. */
export const STILL = 'khong'
export const GESTURES: Record<string, NamedGesture> = {
  [TALK]: { name: 'Khua tay khi nói', when: 'đang nói; người nói tự có sẵn', gesture: { loop: true, add: true, frames: [
    { at: 0 }, { at: 0.35, right: pose(10, 82, 'xoe') }, { at: 0.75, right: pose(4, 58, 'xoe') }, { at: 1.15, left: pose(10, 76, 'xoe'), right: pose(14, 90, 'xoe') },
    { at: 1.6, left: pose(4, 50, 'xoe'), right: pose(4, 46, 'xoe') }, { at: 2.05, left: pose(4, 40, 'xoe'), right: pose(18, 100, 'chi') }, { at: 2.6 },
  ] } },
  vo: { name: 'Vơ lên vơ xuống', when: 'hoảng hốt, ăn mừng, gọi người ở xa', gesture: { loop: true, frames: [both(0, pose(25, 10, 'xoe')), both(0.45, pose(150, 18, 'xoe')), both(0.9, pose(25, 10, 'xoe'))] } },
  'vo-tung-tay': { name: 'Vơ từng tay', when: 'cuống cuồng, bơi, chạy loạn', gesture: { loop: true, frames: [
    { at: 0, left: pose(25, 10, 'xoe'), right: pose(150, 18, 'xoe') }, { at: 0.5, left: pose(150, 18, 'xoe'), right: pose(25, 10, 'xoe') }, { at: 1, left: pose(25, 10, 'xoe'), right: pose(150, 18, 'xoe') },
  ] } },
  vay: { name: 'Vẫy chào', when: 'chào, tạm biệt', gesture: { frames: [one(0), one(0.35, pose(115, 20, 'xoe')), one(0.6, pose(115, 80, 'xoe')), one(0.85, pose(115, 20, 'xoe')), one(1.1, pose(115, 80, 'xoe')), one(1.35, pose(115, 20, 'xoe')), one(1.8)] } },
  'chi-tay': { name: 'Chỉ tay ra lệnh', when: 'ra lệnh, buộc tội, chỉ đường', gesture: { frames: [one(0), one(0.3, pose(70, 105, 'chi')), one(0.48, pose(88, 4, 'chi')), one(1.5, pose(88, 0, 'chi')), one(1.9)] } },
  'dua-ra': { name: 'Đưa hai tay đón', when: 'nhận, đưa, với lấy một món đồ; người có hiệu ứng cam-lay tự có sẵn', gesture: { frames: [{ at: 0 }, both(0.28, pose(36, 34, 'xoe')), both(0.55, to(44, 150, 'xoe', 'down')), both(1.8, to(44, 150, 'xoe', 'down')), { at: 2.3 }] } },
  chem: { name: 'Chém', when: 'đánh nhau, dọa dẫm; tay đang cầm vũ khí', gesture: { item: true, frames: [one(0), one(0.45, pose(140, 40, 'nam', -55)), one(0.65, pose(148, 46, 'nam', -56)), one(0.8, pose(80, -6, 'nam', -76)), one(0.95, pose(58, -10, 'nam', -76)), one(1.2, pose(54, -10, 'nam', -62)), one(1.7)] } },
  dam: { name: 'Đấm', when: 'đấm thẳng một cú', gesture: { frames: [{ at: 0 }, { at: 0.4, left: to(60, 60), right: pose(-50, 120) }, { at: 0.65, left: to(60, 60), right: pose(-58, 128) }, { at: 0.8, left: to(60, 90), right: pose(92, 0) }, { at: 1.1, left: to(60, 90), right: pose(88, 4) }, { at: 1.5 }] } },
  'do-don': { name: 'Giơ lên đỡ', when: 'đỡ đòn, che đầu', gesture: { item: true, frames: [{ at: 0 }, { at: 0.55, left: pose(110, 60), right: pose(120, 62, 'nam', 60) }, { at: 0.8, left: pose(104, 72), right: pose(112, 74, 'nam', 60) }, { at: 1.2, left: pose(110, 60), right: pose(120, 62, 'nam', 60) }, { at: 1.6 }] } },
  'trung-don': { name: 'Trúng đòn', when: 'bị đánh trúng, tay văng lên', gesture: { frames: [{ at: 0.0 }, { at: 0.78 }, both(1.06, pose(138, 22, 'xoe')), both(1.35, pose(118, 30, 'xoe')), { at: 2 }] } },
  'ho-xung-phong': { name: 'Hô xung phong', when: 'xông trận, hô khẩu hiệu, thắng trận', gesture: { item: true, frames: [one(0), one(0.3, pose(165, 8)), one(0.5, pose(140, 36)), one(0.7, pose(168, 4)), one(0.9, pose(140, 36)), one(1.1, pose(168, 4)), one(1.6)] } },
  'xua-tay': { name: 'Xua tay', when: 'từ chối, chối tội, bảo thôi', gesture: { frames: [one(0), one(0.3, pose(55, 75, 'xoe')), one(0.5, pose(62, 25, 'xoe')), one(0.7, pose(55, 75, 'xoe')), one(0.9, pose(62, 25, 'xoe')), one(1.1, pose(55, 75, 'xoe')), one(1.5)] } },
  'nhun-vai': { name: 'Nhún vai', when: 'chịu thua, không biết, mỉa mai', gesture: { frames: [{ at: 0 }, both(0.3, pose(24, 86, 'xoe')), both(1.2, pose(27, 80, 'xoe')), { at: 1.6 }] } },
  'vo-tay': { name: 'Vỗ tay', when: 'khen, mỉa mai, ăn mừng', gesture: { empty: true, frames: [{ at: 0 }, both(0.3, to(56, 150, 'xoe', 'down')), ...[8, 56, 8, 56, 8, 56].map((x, i) => both(0.45 + i * 0.15, to(x, 150, 'xoe', 'down'))), { at: 1.6 }] } },
  'vai-lay': { name: 'Chắp tay vái', when: 'chào vua, xin tha, cảm tạ', gesture: { empty: true, frames: [{ at: 0 }, ...[90, 150, 90, 150].map((y, i) => both(0.4 + i * 0.3, to(14, y, 'nam', 'down'))), { at: 1.8 }] } },
  'u-oa': { name: 'Ú òa', when: 'chọc em bé: che mặt rồi mở ra', gesture: { empty: true, frames: [{ at: 0 }, both(0.45, to(64, -150, 'xoe', 'down')), both(0.95, to(64, -150, 'xoe', 'down')), both(1.25, pose(78, 78, 'xoe')), both(1.75, pose(84, 72, 'xoe')), { at: 2.1 }] } },
  bo: { name: 'Chống tay bò', when: 'đi với dáng bò; người đang bò tự có sẵn', gesture: { loop: true, empty: true, frames: [{ at: 0, left: pose(-46, 0, 'xoe'), right: pose(78, 0, 'xoe') }, { at: 0.35, left: pose(-78, 0, 'xoe'), right: pose(46, 0, 'xoe') }, { at: 0.7, left: pose(-46, 0, 'xoe'), right: pose(78, 0, 'xoe') }] } },
  'gai-dau': { name: 'Gãi đầu', when: 'bối rối, nghĩ không ra', gesture: { frames: [one(0), one(0.4, to(165, -150, 'xoe')), ...[-178, -150, -178, -150, -178].map((y, i) => one(0.55 + i * 0.15, to(165, y, 'xoe'))), one(1.6)] } },
  'vuot-rau': { name: 'Vuốt râu', when: 'ngẫm nghĩ, ra vẻ thông thái, mưu mô', gesture: { loop: true, frames: [one(0, to(24, -30)), one(0.7, to(14, 95)), one(0.9, to(50, 60)), one(1.2, to(24, -30))] } },
  'vo-tran': { name: 'Vỗ trán', when: 'chợt nhớ, ngán ngẩm', gesture: { frames: [one(0), one(0.35, pose(120, 30, 'xoe')), one(0.5, to(40, -165, 'xoe')), one(1.4, to(40, -160, 'xoe')), one(1.8)] } },
}

/** Kiểm tra cử chỉ do người hoặc AI đưa vào. */
export function readGesture(input: { frames: unknown; loop?: boolean; item?: boolean; empty?: boolean }): Gesture {
  const parsed = z.array(FrameSchema).safeParse(input.frames)
  if (!parsed.success) {
    const { path, message } = parsed.error.issues[0]!
    throw new ArtError(`frames${path.length ? `.${path.join('.')}` : ''}: ${message}. Mỗi mốc là {"at":0.4,"right":{"shoulder":90,"elbow":0,"hand":"chi"}}`)
  }
  const frames = parsed.data
  if (frames.length < 2 || frames.length > MAX_FRAMES) throw new ArtError(`Cử chỉ cần từ 2 đến ${MAX_FRAMES} mốc`)
  if (frames[0]!.at !== 0) throw new ArtError('Mốc đầu tiên phải có at là 0')
  if (frames.some((f, i) => i > 0 && f.at - frames[i - 1]!.at < 0.03)) throw new ArtError('Các mốc phải theo thứ tự thời gian và cách nhau ít nhất 0.03 giây')
  if (frames.at(-1)!.at > MAX_SECONDS) throw new ArtError(`Cử chỉ dài tối đa ${MAX_SECONDS} giây`)
  if (!frames.some((f) => f.left || f.right)) throw new ArtError('Cử chỉ chưa có mốc nào cử động tay. Ghi left hoặc right cho ít nhất một mốc')
  const inside = (value: number | undefined, name: keyof typeof LIMITS, where: string) => {
    const [low, high] = LIMITS[name]
    if (value !== undefined && !(value >= low && value <= high)) throw new ArtError(`${where}: số phải từ ${low} đến ${high}`)
  }
  frames.forEach((frame, i) => {
    for (const side of ['left', 'right'] as const) {
      const arm = frame[side]
      if (!arm) continue
      const where = `frames.${i}.${side}`
      if (arm.to ? arm.shoulder !== undefined || arm.elbow !== undefined : arm.shoulder === undefined || arm.elbow === undefined) throw new ArtError(`${where}: ghi cả shoulder và elbow, hoặc chỉ ghi to`)
      for (const name of ['shoulder', 'elbow', 'wrist'] as const) inside(arm[name], name, `${where}.${name}`)
      inside(arm.to?.[0], 'x', `${where}.to`)
      inside(arm.to?.[1], 'y', `${where}.to`)
    }
  })
  return { frames, ...(input.loop && { loop: true }), ...(input.item && { item: true }), ...(input.empty && { empty: true }) }
}

// ---------- tính dáng tay ở một thời điểm ----------
/** Dáng tay gốc. `item` là góc của đồ cầm so với phương thẳng đứng. */
export interface ArmRest { shoulder: number; elbow: number; hand: Hand; item: number; behind: boolean; holds: boolean; /** Tay đang rảnh, khua thoải mái được. */ loose: boolean; /** Đồ cầm mềm tới đâu: 0 là cứng, 1 là cành tre. */ flex?: number }
/** Vai ở (x, y); hai khúc tay dài `upper` và `fore`. */
export interface ArmRig { x: number; y: number; upper: number; fore: number; rest: ArmRest }
/** `arms` là tay bên trái hình rồi tay bên phải hình. (cx, chin) là cằm. */
export interface RigBody { cx: number; chin: number; head: number; turned: boolean; /** Quay lưng: hai tay ở phía xa, luôn khuất sau thân. */ behind?: boolean; arms: [ArmRig, ArmRig]; /** Có khi bộ rối tách được chân. */ legs?: LegRig }
export type Depth = 'behind' | 'body' | 'top'
export interface ArmPose { shoulder: number; elbow: number; wrist: number; item: number; hand: Hand; depth: Depth; holds: boolean; /** Ngọn của đồ cầm trễ lại bấy nhiêu độ so với tay, dương là về phía ngoài. */ bend?: number }
export interface GestureUse { id: string; start: number; duration: number }

const RAD = Math.PI / 180
const clamp = (v: number, low = 0, high = 1) => Math.min(high, Math.max(low, v))
const smooth = (u: number) => (u < 0.5 ? 2 * u * u : 1 - (2 - 2 * u) ** 2 / 2)

/** Góc vai và khuỷu để bàn tay tới (dx, dy) tính từ vai; xa quá thì duỗi hết về phía đó. */
export function reach(upper: number, fore: number, dx: number, dy: number, bend: 'up' | 'down' = 'up'): { shoulder: number; elbow: number } {
  const d = clamp(Math.hypot(dx, dy), Math.abs(upper - fore) + 4, (upper + fore) * 0.998)
  const aim = Math.atan2(dx, dy) / RAD
  const lift = Math.acos(clamp((upper ** 2 + d ** 2 - fore ** 2) / (2 * upper * d), -1, 1)) / RAD
  const elbow = 180 - Math.acos(clamp((upper ** 2 + fore ** 2 - d ** 2) / (2 * upper * fore), -1, 1)) / RAD
  const shoulder = bend === 'up' ? aim - lift : aim + lift
  return { shoulder: shoulder < -120 ? shoulder + 360 : shoulder, elbow: bend === 'up' ? elbow : -elbow }
}
/** Bàn tay ở đâu so với vai, x dương là ra phía ngoài. */
export function handAt({ upper, fore }: Pick<ArmRig, 'upper' | 'fore'>, { shoulder, elbow }: Pick<ArmPose, 'shoulder' | 'elbow'>): [number, number] {
  const [a, b] = [shoulder * RAD, (shoulder + elbow) * RAD]
  return [Math.sin(a) * upper + Math.sin(b) * fore, Math.cos(a) * upper + Math.cos(b) * fore]
}

export const restPose = ({ rest }: ArmRig): ArmPose => ({ shoulder: rest.shoulder, elbow: rest.elbow, wrist: 0, item: rest.item, hand: rest.hand, depth: rest.behind ? 'behind' : 'body', holds: rest.holds })

const LOOP_BACK = 0.4
/** Vòng lặp mà mốc cuối khác mốc đầu thì tự nối về mốc đầu, để không giật. */
function cycle({ frames, loop }: Gesture): GestureFrame[] {
  const [first, last] = [frames[0]!, frames.at(-1)!]
  const same = (a: GestureFrame, b: GestureFrame) => JSON.stringify([a.left, a.right]) === JSON.stringify([b.left, b.right])
  return loop && !same(first, last) ? [...frames, { ...first, at: last.at + LOOP_BACK }] : frames
}
export const gestureSeconds = (g: Gesture) => cycle(g).at(-1)!.at

/** Cử chỉ làm bằng tay nào: trả về, cho tay trái và tay phải hình, tên cột mốc mà tay đó đọc. */
function castArms(gesture: Gesture, { arms, turned }: RigBody): ['left' | 'right' | null, 'left' | 'right' | null] {
  const uses = (side: 'left' | 'right') => gesture.frames.some((f) => f[side])
  if (gesture.add || (uses('left') && uses('right'))) return ['left', 'right']
  const column = uses('left') ? 'left' : 'right'
  let arm = column === 'left' ? 0 : 1
  // Đang quay mặt: chạm vào mặt thì bằng tay gần người xem, vươn ra thì bằng tay phía đang nhìn.
  if (turned) arm = gesture.frames.some((f) => f[column]?.to) ? 0 : 1
  const holds = arms.map((a) => a.rest.holds)
  if (holds[0] !== holds[1] && holds[arm] !== Boolean(gesture.item) && (gesture.item || holds[arm])) arm = 1 - arm
  return arm === 0 ? [column, null] : [null, column]
}

const GAP = 0.03
/** Mức vào và ra của cử chỉ: bắt đầu và kết thúc đều êm, từ dáng gốc và về dáng gốc. */
const RAMP = 0.32
/** Cử chỉ lặp vào thẳng dáng của mốc đầu, có khi ở xa dáng gốc, nên cần lâu hơn. */
const LOOP_RAMP = 0.5
const blend = (a: number, b: number, u: number) => a + (b - a) * u

function keyPose(key: ArmKey | undefined, rig: ArmRig, body: RigBody, add: boolean, mirrored: boolean): ArmPose {
  const rest = restPose(rig)
  if (!key) return rest
  if (add) {
    const k = rig.rest.behind ? 0 : rig.rest.loose && !rig.rest.holds ? 1 : 0.22
    const elbow = (key.elbow ?? 0) * k * (mirrored ? -0.9 : 1)
    return { ...rest, shoulder: rest.shoulder + (key.shoulder ?? 0) * k, elbow: rest.elbow + elbow, hand: k === 1 && key.hand ? key.hand : rest.hand }
  }
  let { shoulder = 0, elbow = 0 } = key
  if (key.to) {
    const [x, y] = key.to
    const outward = Math.abs(rig.x - body.cx)
    ;({ shoulder, elbow } = reach(rig.upper, rig.fore, x - outward, body.chin + (y < 0 ? y * body.head : y) - rig.y, key.bend))
  }
  const item = key.wrist === undefined ? rest.item : 90 - shoulder - elbow - key.wrist
  return { shoulder, elbow, wrist: key.wrist ?? 0, item, hand: rig.rest.holds ? 'nam' : key.hand ?? 'nam', depth: key.to ? 'top' : 'body', holds: rest.holds }
}

/** Dáng hai tay đúng ở một mốc, để chỉnh. */
export const framePose = (body: RigBody, { left, right }: Pick<GestureFrame, 'left' | 'right'>): [ArmPose, ArmPose] => [keyPose(left, body.arms[0], body, false, false), keyPose(right, body.arms[1], body, false, false)]
/** Ghi lại dáng một tay vừa kéo. Bàn tay chạm vào người thì ghi chỗ, để người vai rộng hay hẹp đều chạm đúng; vươn ra ngoài thì ghi góc. */
export function keyFrom(body: RigBody, side: 0 | 1, { shoulder, elbow }: Pick<ArmPose, 'shoulder' | 'elbow'>, { hand, wrist }: Pick<ArmKey, 'hand' | 'wrist'>): ArmKey {
  const rig = body.arms[side]
  const [x, y] = handAt(rig, { shoulder, elbow })
  const more = { ...(hand && { hand }), ...(wrist && { wrist }) }
  const within = (v: number, name: keyof typeof LIMITS) => Math.round(clamp(v, ...LIMITS[name]))
  if (x >= 0) return { shoulder: within(shoulder, 'shoulder'), elbow: within(elbow, 'elbow'), ...more }
  const down = rig.y + y - body.chin
  return { to: [within(x + Math.abs(rig.x - body.cx), 'x'), within(down < 0 ? down / body.head : down, 'y')], bend: elbow >= 0 ? 'up' : 'down', ...more }
}

/** Bàn tay giữ nguyên chỗ, khuỷu lật sang phía kia. */
export const flipElbow = (rig: ArmRig, pose: ArmPose) => reach(rig.upper, rig.fore, ...handAt(rig, pose), pose.elbow < 0 ? 'up' : 'down')

const mix = (a: ArmPose, b: ArmPose, u: number): ArmPose => ({
  shoulder: blend(a.shoulder, b.shoulder, u), elbow: blend(a.elbow, b.elbow, u), wrist: blend(a.wrist, b.wrist, u), item: blend(a.item, b.item, u),
  ...(({ hand, holds }) => ({ hand, holds }))(u < 0.5 ? a : b), depth: a.depth === b.depth ? a.depth : u < 0.35 ? a.depth : u > 0.8 || a.depth !== 'top' ? b.depth : 'top',
})

/** Dáng hai tay ở giây `t` của khối dài `clipSeconds`. Cử chỉ đặt sau đè cử chỉ đặt trước; khua tay khi nói luôn nhường cử chỉ khác. */
export function poseArms(body: RigBody, uses: GestureUse[], known: (id: string) => Gesture | undefined, t: number, clipSeconds: number): [ArmPose, ArmPose] {
  const now = body.arms.map(restPose) as [ArmPose, ArmPose]
  /** Tay đang vung đồ: giơ cao thì phải thấy, dù là tay phía bên kia. */
  let swinging = -1
  const found = uses.flatMap((use) => { const gesture = known(use.id); return gesture ? [{ use, gesture }] : [] })
  for (const { use, gesture } of [...found.filter((f) => f.gesture.add), ...found.filter((f) => !f.gesture.add)]) {
    const frames = cycle(gesture)
    const natural = frames.at(-1)!.at
    const length = use.duration || (gesture.loop ? Math.max(GAP, clipSeconds - use.start) : natural)
    const x = t - use.start
    if (x < 0 || x >= length) continue
    const at = gesture.loop ? x % natural : (x * natural) / length
    const i = clamp(frames.findLastIndex((f) => f.at <= at), 0, frames.length - 2)
    const [from, next] = [frames[i]!, frames[i + 1]!]
    const u = smooth(clamp((at - from.at) / (next.at - from.at)))
    const ramp = Math.min(gesture.loop ? LOOP_RAMP : RAMP, length / 2)
    const level = smooth(clamp(Math.min(x, length - x) / ramp))
    castArms(gesture, body).forEach((column, side) => {
      if (!column) return
      const rig = body.arms[side]!
      const key = (f: GestureFrame) => keyPose(f[column], rig, body, Boolean(gesture.add), body.turned && side === 0)
      const wanted = mix(key(from), key(next), u)
      if (gesture.item) swinging = side
      now[side] = mix(now[side]!, gesture.empty ? { ...wanted, holds: false } : wanted, level)
    })
  }
  return now.map((pose, side) => {
    const rig = body.arms[side]!
    if (body.behind) return { ...pose, depth: 'body' }
    // Quay mặt thì tay bên kia khuất sau thân.
    if (body.turned && side === 1 && !(swinging === 1 && handAt(rig, pose)[1] < -20)) return { ...pose, depth: 'behind' }
    return pose.depth === 'body' && handAt(rig, pose)[1] < -20 ? { ...pose, depth: 'top' } : pose
  }) as [ArmPose, ArmPose]
}
