import { GROUND, type LegRig } from './legs.ts'

/** Góc chân tính bằng độ: hông 0 là thẳng xuống, dương là đưa về phía trước (nhìn thẳng thì là ra ngoài); gối 0 là duỗi, dương là gập ra sau. `short` là đùi hướng về phía người xem nên trông ngắn lại. */
export interface Leg { hip: number; knee: number; short: number; hide?: 'shin' | 'all' }
/** Dáng cả người: hai chân (gần người xem trước), ngả bao nhiêu độ, hông cách chỗ tựa bao nhiêu, tà vén hay thả, tà đung đưa bao nhiêu độ. */
export interface Stance { legs: [Leg, Leg]; tilt: number; lift: number; lap: boolean; /** Đùi nằm trước vạt áo. */ over?: boolean; sway: number; /** Dời ngang, để người nằm trên đồ vật nằm giữa nó chứ không phải hông ở giữa. */ slide?: number }

type Legs = [Leg, Leg]
const leg = (hip: number, knee: number, short = 1, hide?: Leg['hide']): Leg => ({ hip, knee, short, ...(hide && { hide }) })
/** `rest`: thân tựa vào đâu. `foot` là chân chạm đất, `seat` là mông, `back` là nằm, `knee` là chống hai gối. */
interface Shape { side: Legs; front: Legs; tilt?: number; rest: 'foot' | 'seat' | 'back' | 'knee'; lap?: boolean; over?: boolean; quick?: number }
export interface NamedStance { name: string; when: string; shape: Shape; /** Ngồi trên đồ vật thì chân khác lúc ngồi đất. */ on?: Pick<Shape, 'side' | 'front'> }

/** Bò thì thân chúi về trước bấy nhiêu độ, đùi vẫn dựng thẳng. */
const BO = 58
export const STANCES = {
  dung: { name: 'Đứng', when: 'mặc định', shape: { side: [leg(0, 0), leg(0, 0)], front: [leg(0, 0), leg(0, 0)], rest: 'foot' } },
  ngoi: {
    name: 'Ngồi', when: 'trên ghế, chõng, trong nôi; không có `on` thì ngồi bệt dưới đất',
    shape: { side: [leg(112, 142), leg(100, 126)], front: [leg(72, 152, 0.9), leg(72, 152, 0.9)], rest: 'seat', lap: true, over: true },
    on: { side: [leg(86, 88), leg(80, 82)], front: [leg(12, 10, 0.4), leg(12, 10, 0.4)] },
  },
  cuoi: { name: 'Cưỡi', when: 'trên lưng ngựa, voi, trâu; cần `on`', shape: { side: [leg(52, 66), leg(52, 66, 1, 'all')], front: [leg(44, 40, 0.8), leg(44, 40, 0.8)], rest: 'seat', lap: true } },
  nam: { name: 'Nằm', when: 'ngủ, ốm, em bé trong nôi', shape: { side: [leg(6, 10), leg(0, 4)], front: [leg(4, 0), leg(4, 0)], tilt: -90, rest: 'back' } },
  quy: { name: 'Quỳ', when: 'lạy, van xin, nhận lệnh', shape: { side: [leg(8, 96), leg(-4, 88)], front: [leg(8, 0, 1, 'shin'), leg(8, 0, 1, 'shin')], rest: 'foot', lap: true } },
  nga: { name: 'Ngã ngửa', when: 'trúng đòn, trượt chân, lăn ra vì sốc', shape: { side: [leg(62, 70), leg(24, 20)], front: [leg(34, 30), leg(20, 6)], tilt: -84, rest: 'back', quick: 0.22 } },
  bo: { name: 'Bò', when: 'bò trốn, bò dậy sau khi ngã, lén lút; đi ngang thì tay chân tự bò', shape: { side: [leg(BO + 8, 92), leg(BO - 10, 84)], front: [leg(8, 0, 1, 'shin'), leg(8, 0, 1, 'shin')], tilt: BO, rest: 'knee', lap: true } },
  tan: { name: 'Xuống tấn', when: 'thủ thế, sắp đánh, kéo co', shape: { side: [leg(46, 58), leg(-34, 22)], front: [leg(36, 44), leg(36, 44)], rest: 'foot', lap: true } },
  cui: { name: 'Cúi chào', when: 'chào người trên, xin lỗi, vâng dạ; cả đám cúi cùng lúc thì vui', shape: { side: [leg(28, 0), leg(24, 0)], front: [leg(4, 0), leg(4, 0)], tilt: 28, rest: 'foot', quick: 0.16 } },
  da: { name: 'Đá', when: 'đá một cú, đạp cửa', shape: { side: [leg(88, 6), leg(-8, 6)], front: [leg(4, 0), leg(70, 14)], tilt: -12, rest: 'foot', lap: true, quick: 0.14 } },
} satisfies Record<string, NamedStance>
export type StanceName = keyof typeof STANCES
export const STANCE_NAMES = Object.keys(STANCES) as [StanceName, ...StanceName[]]

/** Đỉnh đầu ở khoảng này trong khung vẽ người. */
const HEAD = 130
/** Từ hông xuống tới chỗ thấp nhất của hai chân. */
function reachDown(rig: LegRig, legs: Legs): number {
  const cos = (deg: number) => Math.cos((deg * Math.PI) / 180)
  return Math.max(...legs.filter((l) => l.hide !== 'all').map(({ hip, knee, short, hide }) => {
    const bend = rig.thigh * short * cos(hip)
    return hide === 'shin' ? bend + 30 : Math.max(bend + 42, bend + rig.shin * cos(hip - knee) + rig.foot * Math.max(0.4, cos(hip - knee)))
  }))
}

/** Dáng đứng yên theo tên. `on`: đang ở trên đồ vật. */
export function stanceOf(rig: LegRig, name: StanceName, turned: boolean, on = false): Stance {
  const { shape, on: seated } = STANCES[name] as NamedStance
  const legs = (on && seated ? seated : shape)[turned ? 'side' : 'front']
  const lift = shape.rest === 'back' ? rig.lie : shape.rest === 'knee' ? rig.thigh + 30 : shape.rest === 'foot' ? reachDown(rig, legs) : on ? rig.half * 0.3 : Math.max(rig.half * 0.42, reachDown(rig, legs))
  return { legs, tilt: shape.tilt ?? 0, lift, lap: Boolean(shape.lap), ...(shape.over && { over: true }), sway: 0, ...(on && shape.rest === 'back' && { slide: (rig.y - HEAD - rig.thigh - rig.shin) / 2 }) }
}

/** Người mẫu, dùng khi chưa có con rối thật. */
const TYPICAL: LegRig = { hips: [380, 460], y: 818, thigh: 139, shin: 139, foot: 60, half: 100, lie: 170 }
/** Giữa khuôn mặt cách mặt đất bấy nhiêu phần chiều cao người. */
export const FACE_HEIGHT = 0.76
/** So với lúc đứng thì khuôn mặt dời đi bao nhiêu phần chiều cao người: `x` dương là về phía đang nhìn, `y` dương là xuống. Không dùng cho dáng nằm. */
export function headShift(name: StanceName, rig: LegRig = TYPICAL): { x: number; y: number } {
  const [stand, now] = [stanceOf(rig, 'dung', true), stanceOf(rig, name, true)]
  const [tilt, tall] = [(now.tilt * Math.PI) / 180, GROUND - HEAD]
  const neck = rig.y - (GROUND - FACE_HEIGHT * tall)
  return { x: (Math.sin(tilt) * neck) / tall, y: (stand.lift - now.lift + neck * (1 - Math.cos(tilt))) / tall }
}

/** Con rối giấy không bước mượt: mỗi bước chỉ có vài hình. */
const JERK = 5
const PACE = { walk: { swing: 34, bend: 52, lean: 0 }, run: { swing: 52, bend: 96, lean: 10 } }
const ROBE = 0.5
export interface Stride { /** Đã bước mấy bước. */ steps: number; run: boolean; /** Lấy đà và dừng lại: 0 là đứng yên. */ level: number }
/** Dáng ở một thời điểm của bước đi. */
export function walkStance(rig: LegRig, { steps, run, level }: Stride, turned: boolean): Stance {
  const { swing, bend, lean } = PACE[run ? 'run' : 'walk']
  const phase = (Math.round(steps * JERK) / JERK) * Math.PI
  const k = level * (rig.robe ? ROBE : 1)
  const one = (at: number): Leg => (turned
    ? leg(Math.sin(at) * swing * k + (run ? 8 * k : 0), (6 + Math.max(0, Math.cos(at)) * bend) * k)
    // Nhìn thẳng thì không thấy chân đưa tới trước, chỉ thấy từng chân nhấc lên.
    : leg(0, 0, 1 - Math.max(0, Math.sin(at)) * 0.34 * k))
  const legs: Legs = [one(phase), one(phase + Math.PI)]
  return { legs, tilt: turned ? lean * level : 0, lift: reachDown(rig, legs), lap: run || !rig.robe, sway: turned ? Math.sin(phase) * 3 * level : 0 }
}

/** Bò: hai gối thay nhau đưa lên. */
function crawl(rig: LegRig, { steps, level }: Stride): Stance {
  const still = stanceOf(rig, 'bo', true)
  const swing = Math.sin((Math.round(steps * JERK) / JERK) * Math.PI) * 20 * level
  return { ...still, legs: [leg(BO + swing, 90), leg(BO - swing, 90)] }
}

const lerp = (a: number, b: number, u: number) => a + (b - a) * u
function blend(a: Stance, b: Stance, u: number): Stance {
  const near = u < 0.5 ? a : b
  const mix = (i: 0 | 1): Leg => ({ hip: lerp(a.legs[i].hip, b.legs[i].hip, u), knee: lerp(a.legs[i].knee, b.legs[i].knee, u), short: lerp(a.legs[i].short, b.legs[i].short, u), ...(near.legs[i].hide && { hide: near.legs[i].hide }) })
  return { legs: [mix(0), mix(1)], tilt: lerp(a.tilt, b.tilt, u), lift: lerp(a.lift, b.lift, u), lap: near.lap, ...(near.over && { over: true }), sway: lerp(a.sway, b.sway, u), slide: lerp(a.slide ?? 0, b.slide ?? 0, u) }
}

export interface PoseUse { start: number; pose: StanceName }
/** Đổi dáng mất bấy nhiêu giây. */
export const CHANGE = 0.3
/** Đổi dáng hơi quá tay rồi mới dừng, như tờ giấy bật. */
const settle = (u: number) => 1 + 1.9 * (u - 1) ** 3 + 0.9 * (u - 1) ** 2
export const poseNow = (poses: PoseUse[] | undefined, t: number): StanceName => poses?.findLast((p) => p.start <= t + 1e-6)?.pose ?? 'dung'
/** Dáng ở giây `t` của khối. Đang đi thì bước, đổi dáng thì chuyển trong chốc lát. */
export function stanceAt(rig: LegRig, poses: PoseUse[] | undefined, t: number, turned: boolean, on: boolean, stride?: Stride): Stance {
  const list = poses ?? []
  const i = list.findLastIndex((p) => p.start <= t + 1e-6)
  const still = (k: number): Stance => stanceOf(rig, list[k]?.pose ?? 'dung', turned, on)
  const now = stride && list[i]?.pose === 'bo' && turned ? crawl(rig, stride) : i >= 0 && list[i]!.pose !== 'dung' ? still(i) : stride && stride.level > 0 ? walkStance(rig, stride, turned) : still(i)
  const use = list[i]
  if (!use || use.start <= 0.001) return now
  const u = (t - use.start) / ((STANCES[use.pose] as NamedStance).shape.quick ?? CHANGE)
  return u >= 1 ? now : blend(still(i - 1), now, settle(Math.max(0, u)))
}
