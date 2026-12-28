import { HEM, SHOES, bone, feet, skirt, type Build } from './body.ts'
import { L, line, n, p, shade } from './paint.ts'

const C = 420
/** Đế giày của mọi nhân vật. */
export const GROUND = 1156
const ANKLE = 1096

/** Khớp chân: hai hông, độ dài đùi và cẳng, bàn chân cao bao nhiêu; `half` là nửa bề ngang thân. `robe`: tà dài phủ kín chân. */
export interface LegRig { hips: [number, number]; y: number; thigh: number; shin: number; foot: number; half: number; /** Nửa bề dày lúc nằm: đầu to hơn thân thì tính theo đầu. */ lie: number; robe?: boolean }
interface Look { thigh: string; shin: string; wide: [number, number, number]; /** Hoa văn trên cẳng chân dài `len`. */ trim?: (len: number) => string; knee?: string; /** Tà lúc đi đứng, và tà vén gọn lúc ngồi hay gập chân. */ skirt: string; lap: string; robe?: boolean }

/** Vạt áo ngắn che hông. */
const flap = (m: Build, drop: number, c: string, k = 1) => L(p(`M${C - m.w * k + 4} ${m.belt - 40} L${C - m.w * k - 2} ${m.belt + drop} Q${C} ${m.belt + drop + 36} ${C + m.w * k + 2} ${m.belt + drop} L${C + m.w * k - 4} ${m.belt - 40} Z`, c))
/** Cạp quần, nối hai ống. */
const seat = (m: Build, c: string) => L(p(`M${C - m.w} ${m.belt - 30} Q${C - m.w - 2} ${m.belt + 40} ${C - m.w * 0.86} ${m.belt + 74} Q${C} ${m.belt + 104} ${C + m.w * 0.86} ${m.belt + 74} Q${C + m.w + 2} ${m.belt + 40} ${C + m.w} ${m.belt - 30} Z`, c))

/** Mỗi kiểu phần dưới có chân ra sao khi gập được. `c`, `d` như lúc vẽ liền; `under` là màu quần mặc trong. */
function lookOf(m: Build, lower: string, c: string, d: string, skin: string, under: string): Look {
  const slim: [number, number, number] = [36, 32, 27]
  const w = m.w
  const wide = (k: number): [number, number, number] => [w * 0.42 * k, w * 0.38 * k, w * 0.34 * k]
  const band = (color: string) => (len: number) => line(`M-24 ${n(len * 0.62)} h48 M-24 ${n(len * 0.84)} h48`, shade(color, -0.3), 7)
  switch (lower) {
    case 'vay-dai': return { thigh: c, shin: under, knee: d, wide: [Math.min(64, w * 0.44), 46, 29], skirt: L(p(skirt(m, 1070), c)) + L(p(HEM(m, 1070), d, 6)), lap: flap(m, 74, c), robe: true }
    case 'vay-xoe': return { thigh: c, shin: under, knee: d, wide: [Math.min(66, w * 0.46), 50, 28], skirt: L(p(skirt(m, 1090, 1.3), c)) + L(p(HEM(m, 1090, 1.3, 30), d, 6)), lap: flap(m, 74, c), robe: true }
    case 'ta-xe': return { thigh: d, shin: d, wide: wide(0.86), skirt: L(p(`M${C - w + 6} ${m.belt - 40} L${C - w * 0.94} 1030 Q${C} 1066 ${C + w * 0.94} 1030 L${C + w - 6} ${m.belt - 40} Z`, c)), lap: flap(m, 78, c), robe: true }
    case 'vat-rach': return { thigh: skin, shin: skin, wide: slim, skirt: rag(m, 128, c), lap: rag(m, 78, c) }
    case 'quan-dai': return { thigh: d, shin: d, wide: wide(1), skirt: seat(m, d), lap: seat(m, d) }
    case 'quan-phong': return { thigh: d, shin: d, wide: wide(1.12), skirt: seat(m, d), lap: seat(m, d) }
    case 'quan-xan': return { thigh: d, shin: skin, knee: shade(d, 0.2), wide: [w * 0.4, w * 0.35, 25], skirt: seat(m, d), lap: seat(m, d) }
    case 'kho': return { thigh: skin, shin: skin, wide: [40, 34, 26], skirt: loin(m, c, d, 180), lap: loin(m, c, d, 96) }
    case 'giap-vay': return { thigh: shade(c, -0.35), shin: shade(c, -0.35), wide: [40, 35, 30], skirt: plates(m, Math.min(150, 960 - m.belt), c, d), lap: plates(m, 84, c, d) }
    default: return { thigh: d, shin: d, wide: slim, trim: band(d), skirt: L(p(skirt(m, Math.min(940, m.belt + 126), 0.94), c)), lap: flap(m, 78, c) }
  }
}
const rag = (m: Build, drop: number, c: string) => { const y = m.belt + drop; const h = m.w + 6; return L(p(`M${C - m.w + 6} ${m.belt - 40} L${C - h} ${y} L${C - h * 0.66} ${y - 24} L${C - h * 0.42} ${y + 16} L${C - h * 0.14} ${y - 20} L${C + h * 0.12} ${y + 20} L${C + h * 0.38} ${y - 18} L${C + h * 0.7} ${y + 12} L${C + h} ${y - 12} L${C + m.w - 6} ${m.belt - 40} Z`, c)) }
const loin = (m: Build, c: string, d: string, drop: number) => L(p(`M${C - m.w - 4} ${m.belt - 24} Q${C} ${m.belt + 20} ${C + m.w + 4} ${m.belt - 24} L${C + m.w * 0.7} ${m.belt + 76} Q${C} ${m.belt + 120} ${C - m.w * 0.7} ${m.belt + 76} Z`, c)) + L(p(`M${C - 46} ${m.belt + 10} H${C + 46} L${C + 36} ${m.belt + drop} Q${C} ${m.belt + drop + 24} ${C - 36} ${m.belt + drop} Z`, d))
const plates = (m: Build, drop: number, c: string, d: string) => { const w = m.w + 10; return flap(m, drop + 14, c) + L(...[-1, -0.34, 0.34].map((k) => p(`M${C + k * w} ${m.belt - 6} h${n(w * 0.62)} l5 ${drop} q${n(-w * 0.34)} 22 ${n(-w * 0.62 - 10)} 0 Z`, d, 6))) + L(line(`M${C - w + 8} ${m.belt + drop * 0.5} Q${C} ${m.belt + drop * 0.5 + 24} ${C + w - 8} ${m.belt + drop * 0.5}`, shade(d, -0.3), 6)) }

export interface LegArt { rig: LegRig; /** Đùi, cẳng, bàn; `far` là chân bên kia, sẫm hơn. Gốc của mỗi mảnh là khớp trên của nó. */ pieces: Record<string, string>; skirt: string; lap: string }
/** Chân rời của một người. `turned`: đang nhìn sang phải nên hai mũi chân cùng hướng. */
export function legArt(m: Build, wear: { lower: string; shoes: string; shoesColor: string; skin: string; under: string }, [c, d]: readonly [string, string]): LegArt {
  const look = lookOf(m, wear.lower, c, d, wear.skin, wear.under)
  const y = m.belt + 18
  const length = ANKLE - y
  const [thigh, shin] = [length * 0.5, length * 0.5]
  const [a, b, e] = look.wide
  const leg = (dim: number, tag: string) => {
    const tone = (x: string) => (dim ? shade(x, dim) : x)
    const shoe = SHOES[wear.shoes]!.draw({ ...m, single: true }, tone(wear.shoesColor), tone(wear.skin))
    return {
      [`thigh${tag}`]: bone(thigh, a, b, tone(look.thigh)) + (look.knee ? p(`M${n(-b - 2)} ${n(thigh - 26)} H${n(b + 2)} V${n(thigh + 4)} Q0 ${n(thigh + 26)} ${n(-b - 2)} ${n(thigh + 4)} Z`, tone(look.knee), 6) : ''),
      [`shin${tag}`]: bone(shin, b * 0.94, e, tone(look.shin)) + (look.trim?.(shin) ?? ''),
      [`foot${tag}`]: `<g transform="translate(${-C} ${-ANKLE})">${shoe}</g>`,
    }
  }
  const [x0, x1] = feet(m)
  const near = m.turned ? 0.6 : 1
  return {
    rig: { hips: [C + (x0 - C) * near, C + (x1 - C) * near], y, thigh, shin, foot: GROUND - ANKLE, half: m.w, lie: Math.max(m.w * 1.05, 170 * m.head), ...(look.robe && { robe: true }) },
    pieces: { ...leg(0, ''), ...(m.turned && leg(-0.16, 'Far')) }, skirt: look.skirt, lap: look.lap,
  }
}
