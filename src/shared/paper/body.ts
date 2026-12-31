import { reach, type ArmRig, type Hand } from './gesture.ts'
import { GOLD, INK, L, RIM, e, limb, line, n, p, r, shade, type Part } from './paint.ts'

const C = 420
/** Số đo thân: nửa vai, nửa eo, nửa gấu; `top` là vai, `belt` là thắt lưng; chân luôn đứng ở y=1150. */
export interface Build extends Part { sh: number; w: number; hem: number; top: number; belt: number; head: number; belly?: number; lean?: number; arm?: number; /** Đang quay sang phải: hai mũi chân cùng hướng. */ turned?: boolean; /** Chỉ vẽ một chiếc giày, ở giữa hình, mũi sang phải. */ single?: true }
export const BUILDS: Record<string, Build> = {
  thuong: { name: 'Bình thường', words: '', sh: 142, w: 146, hem: 190, top: 590, belt: 800, head: 1 },
  gay: { name: 'Gầy nhom', words: 'gầy|gầy gò|gầy nhom|scrawny|skinny|=thin|slim|ốm', sh: 104, w: 92, hem: 128, top: 580, belt: 800, head: 0.96, arm: 0.86 },
  map: { name: 'Béo bụng', words: 'béo|mập|mũm mĩm|bụng phệ|to béo|fat|chubby|plump|big belly|bụng', sh: 158, w: 220, hem: 226, top: 590, belt: 850, head: 1.02, belly: 30 },
  'luc-si': { name: 'Lực sĩ', words: 'luc si|lực lưỡng|vạm vỡ|to con|muscular|burly|strong|broad|giant|wrestler|vam vo', sh: 212, w: 138, hem: 168, top: 580, belt: 800, head: 0.84, arm: 1.3 },
  lun: { name: 'Lùn tròn', words: 'lùn|short|stout|dwarf|tiny man', sh: 136, w: 152, hem: 172, top: 700, belt: 880, head: 1.12, arm: 0.95 },
  cao: { name: 'Cao lêu nghêu', words: 'cao lớn|cao ráo|cao kều|cao gầy|người cao|tall|lanky|leu ngheu', sh: 118, w: 108, hem: 160, top: 500, belt: 740, head: 0.82, arm: 0.9 },
  'tre-em': { name: 'Trẻ con', words: 'tre em|child|kid|boy|little girl|cau be|chu be|be gai|be trai', sh: 96, w: 100, hem: 136, top: 770, belt: 920, head: 1.12, arm: 0.72 },
  gia: { name: 'Già, lưng còng', words: '!già|old|elder|hunched|cu gia|ong lao|ba lao|cu ong|cu ba', sh: 116, w: 128, hem: 158, top: 640, belt: 830, head: 0.96, lean: 34, arm: 0.86 },
  'qua-le': { name: 'Hông rộng', words: 'hong rong|pear|curvy|matron|phu nhan', sh: 108, w: 152, hem: 236, top: 590, belt: 800, head: 0.98, arm: 0.9 },
}

type Draw = (m: Build, c: string, d: string) => string
export const torso = (m: Build, grow = 0) => {
  const s = m.sh + grow
  const w = m.w + grow
  const b = m.belly ?? 0
  return `M${C - s} ${m.top + 6} Q${C} ${m.top - 36} ${C + s} ${m.top + 6} Q${C + s + (w > s ? 8 : -4)} ${(m.top + m.belt) / 2} ${C + w} ${m.belt - b} Q${C + w * 0.8} ${m.belt + 30} ${C} ${m.belt + 34} Q${C - w * 0.8} ${m.belt + 30} ${C - w} ${m.belt - b} Q${C - s - (w > s ? 8 : -4)} ${(m.top + m.belt) / 2} ${C - s} ${m.top + 6} Z`
}
export const skirt = (m: Build, end: number, flare = 1) => `M${C - m.w + 8} ${m.belt - 40} Q${C - m.hem * flare} ${(m.belt + end) / 2} ${C - m.hem * flare} ${end} Q${C} ${end + 44} ${C + m.hem * flare} ${end} Q${C + m.hem * flare} ${(m.belt + end) / 2} ${C + m.w - 8} ${m.belt - 40} Z`
export const HEM = (m: Build, end: number, flare = 1, h = 46) => { const x = m.hem * flare; return `M${C - x} ${end - h} Q${C} ${end - h + 44} ${C + x} ${end - h} L${C + x} ${end} Q${C} ${end + 44} ${C - x} ${end} Z` }
const belt = (m: Build, c: string, h = 52) => { const y = m.belt - (m.belly ?? 0); return p(`M${C - m.w - 5} ${y - h / 2} Q${C} ${y + 34} ${C + m.w + 5} ${y - h / 2} L${C + m.w + 5} ${y + h / 2} Q${C} ${y + h / 2 + 36} ${C - m.w - 5} ${y + h / 2} Z`, c) }
const buckle = (m: Build) => m.belt - (m.belly ?? 0) + 18
/** Vị trí hai chân. */
export const feet = (m: Build): [number, number] => { const d = Math.max(36, Math.min(74, m.w * 0.42)); return [C - d, C + d] }
const both = (m: Build, f: (x: number, side: -1 | 1) => string) => { if (m.single) return f(C, 1); const [a, b] = feet(m); return f(a, m.turned ? 1 : -1) + f(b, 1) }

/** Phần mặc dưới. `legs`: có lộ chân trần hay không. */
export const LOWERS: Record<string, Part & { draw: (m: Build, c: string, d: string, skin: string) => string }> = {
  'vay-dai': { name: 'Tà dài chấm gót', words: 'long robe|robe|ao dai|gown', draw: (m, c, d) => L(p(skirt(m, 1070), c)) + L(p(HEM(m, 1070), d, 6)) },
  'vay-xoe': { name: 'Váy xòe', words: 'vay xoe|dress|skirt|wide skirt|ball gown', draw: (m, c, d) => L(p(skirt(m, 1090, 1.3), c)) + L(line(`M${C - m.w * 0.5} ${m.belt} L${C - m.hem * 0.72} 1080 M${C} ${m.belt + 20} V1100 M${C + m.w * 0.5} ${m.belt} L${C + m.hem * 0.72} 1080`, shade(c, -0.2), 7)) + L(p(HEM(m, 1090, 1.3, 30), d, 6)) },
  'ta-ngan': { name: 'Vạt ngắn, quần bó', words: 'tunic|short tunic|ta ngan|soldier|lính|peasant', draw: (m, c, d) => L(both(m, (x) => r(x - 28, m.belt, 56, 1095 - m.belt, d))) + L(both(m, (x) => line(`M${x - 24} 1010 h48 M${x - 24} 1048 h48`, shade(d, -0.3), 7))) + L(p(skirt(m, Math.min(950, m.belt + 140), 0.94), c)) },
  'vat-rach': { name: 'Vạt rách tả tơi', words: 'ragged|rách|tattered|beggar|ăn mày|torn', draw: (m, c, d, s) => { const y = Math.min(960, m.belt + 150); const h = m.hem; return L(both(m, (x) => r(x - 25, m.belt, 50, 1100 - m.belt, s))) + L(p(`M${C - m.w + 6} ${m.belt - 40} L${C - h} ${y} L${C - h * 0.66} ${y - 28} L${C - h * 0.42} ${y + 18} L${C - h * 0.14} ${y - 22} L${C + h * 0.12} ${y + 24} L${C + h * 0.38} ${y - 20} L${C + h * 0.7} ${y + 14} L${C + h} ${y - 14} L${C + m.w - 6} ${m.belt - 40} Z`, c)) + L(r(C + h * 0.26, y - 92, 48, 44, d, 5), line(`M${C + h * 0.26 - 6} ${y - 84} h12 M${C + h * 0.26 + 42} ${y - 62} h12`, INK, 5)) } },
  'quan-dai': { name: 'Quần dài ống đứng', words: 'trousers|pants|quần dài|worker|modern', draw: (m, c, d) => L(p(`M${C - m.w} ${m.belt - 30} L${C - m.w * 0.96} 1090 H${C - 14} L${C} ${m.belt + 110} L${C + 14} 1090 H${C + m.w * 0.96} L${C + m.w} ${m.belt - 30} Z`, d)) + L(line(`M${C - m.w * 0.5} ${m.belt + 90} V1060 M${C + m.w * 0.5} ${m.belt + 90} V1060`, shade(d, -0.2), 6)) },
  'quan-phong': { name: 'Quần phồng', words: 'baggy|quần phồng|harem|pirate|genie|a rap|arab', draw: (m, _, d) => { const x = m.hem * 1.06; const y = 1010; return L(p(`M${C - m.w} ${m.belt - 30} Q${C - x - 30} ${y - 60} ${C - x * 0.72} ${y + 50} L${C - 34} ${y + 50} Q${C - 6} ${y - 20} ${C} ${m.belt + 120} Q${C + 6} ${y - 20} ${C + 34} ${y + 50} L${C + x * 0.72} ${y + 50} Q${C + x + 30} ${y - 60} ${C + m.w} ${m.belt - 30} Z`, d)) + L(both(m, (fx) => r(fx - 34, y + 38, 68, 42, shade(d, -0.24), 6))) } },
  'quan-xan': { name: 'Quần xắn gối', words: 'rolled|barefoot|farmer|nong dan|fisherman|ngu dan|quan xan', draw: (m, _, d, s) => L(both(m, (x) => r(x - 24, 940, 48, 170, s))) + L(p(`M${C - m.w} ${m.belt - 30} L${C - m.w * 0.9} 980 H${C - 12} L${C} ${m.belt + 100} L${C + 12} 980 H${C + m.w * 0.9} L${C + m.w} ${m.belt - 30} Z`, d)) + L(p(`M${C - m.w * 0.93} 952 H${C - 10} V990 H${C - m.w * 0.93} Z M${C + 10} 952 H${C + m.w * 0.93} V990 H${C + 10} Z`, shade(d, 0.2), 6)) },
  kho: { name: 'Khố', words: 'loincloth|đóng khố|wrestler|tribal|yet kieu|swimmer', draw: (m, c, d, s) => L(both(m, (x) => p(`M${x - 36} ${m.belt - 10} L${x - 26} 1100 h52 L${x + 38} ${m.belt - 10} Z`, s))) + L(p(`M${C - m.w - 4} ${m.belt - 24} Q${C} ${m.belt + 20} ${C + m.w + 4} ${m.belt - 24} L${C + m.w * 0.7} ${m.belt + 76} Q${C} ${m.belt + 120} ${C - m.w * 0.7} ${m.belt + 76} Z`, c)) + L(p(`M${C - 46} ${m.belt + 10} H${C + 46} L${C + 36} ${m.belt + 190} Q${C} ${m.belt + 214} ${C - 36} ${m.belt + 190} Z`, d)) },
  'giap-vay': { name: 'Váy giáp', words: 'armour skirt|armor|giáp|general|commander|tướng', draw: (m, c, d) => { const y = Math.min(1010, m.belt + 210); const w = m.w + 14; return L(both(m, (x) => r(x - 30, m.belt, 60, 1095 - m.belt, shade(c, -0.35)))) + L(p(skirt(m, Math.min(1040, y + 30)), c)) + L(...[-1, -0.34, 0.34].map((k) => p(`M${C + k * w} ${m.belt - 6} h${w * 0.62} l8 ${y - m.belt} q${-w * 0.36} 26 ${-w * 0.62 - 16} 0 Z`, d, 6))) + L(...[0.3, 0.56, 0.82].map((k) => line(`M${C - w + 8} ${m.belt + (y - m.belt) * k} Q${C} ${m.belt + (y - m.belt) * k + 26} ${C + w - 8} ${m.belt + (y - m.belt) * k}`, shade(d, -0.3), 6))) } },
  'ta-xe': { name: 'Tà xẻ, quần rộng', words: 'ao tu than|ao dai|slit|vietnamese woman|thieu nu|cô dâu', draw: (m, c, d) => L(p(`M${C - m.w + 6} ${m.belt} L${C - m.hem * 0.9} 1110 H${C + m.hem * 0.9} L${C + m.w - 6} ${m.belt} Z`, d)) + L(p(`M${C - m.w + 6} ${m.belt - 40} L${C - m.w * 0.94} 1040 Q${C} 1076 ${C + m.w * 0.94} 1040 L${C + m.w - 6} ${m.belt - 40} Z`, c)) + L(line(`M${C} ${m.belt + 30} V1046`, shade(c, -0.18), 6)) },
}

export const SHOES: Record<string, Part & { draw: (m: Build, c: string, skin: string) => string }> = {
  ung: { name: 'Ủng', words: 'boots|soldier|general', draw: (m, c) => L(both(m, (x, s) => p(`M${x - 38} 1074 h76 l${s > 0 ? 6 : 4} 36 ${s > 0 ? 'q30 4 36 20 q8 28 -16 32 h-92 q-20 0 -14 -26' : 'q0 34 -14 52 h-92 q-24 -4 -14 -32 q8 -16 34 -20'} Z`, c))) },
  hai: { name: 'Hài mũi cong', words: 'curled shoes|noble|court|scholar|official', draw: (m, c) => L(both(m, (x, s) => p(`M${x - s * 40} 1100 H${x + s * 34} Q${x + s * 66} 1112 ${x + s * 92} 1082 Q${x + s * 104} 1150 ${x + s * 40} 1160 H${x - s * 40} Q${x - s * 56} 1130 ${x - s * 40} 1100 Z`, c)), both(m, (x, s) => line(`M${x - s * 30} 1146 H${x + s * 50}`, shade(c, 0.4), 6))) },
  dep: { name: 'Dép quai', words: 'sandals|straw sandals|guoc|clogs|monk|farmer', draw: (m, c, s) => L(both(m, (x, k) => p(`M${x - 28} 1084 h54 q4 28 ${k > 0 ? 30 : 4} 40 q10 26 -14 26 h-72 q-26 0 -${k > 0 ? 6 : 26} -28 Z`, s))) + L(both(m, (x, k) => p(`M${x - (k > 0 ? 40 : 66)} 1144 h106 v20 h-106 Z`, c, 5)), both(m, (x) => line(`M${x - 26} 1142 L${x} 1112 L${x + 28} 1142`, c, 9))) },
  'chan-tran': { name: 'Chân trần', words: 'barefoot|chan tran|chan dat', draw: (m, _, s) => L(both(m, (x, k) => p(`M${x - 26} 1080 h52 q4 28 ${k > 0 ? 36 : 4} 46 q14 32 -14 34 h-76 q-26 -2 -${k > 0 ? 2 : 30} -34 Z`, s)), both(m, (x, k) => line([0, 1, 2].map((i) => `M${x + k * (28 + i * 11)} 1146 v10`).join(' '), shade(s, -0.3), 4))) },
  giay: { name: 'Giày thể thao', words: 'sneakers|shoes|modern|student', modern: true, draw: (m, c) => L(both(m, (x, s) => p(`M${x - s * 36} 1086 H${x + s * 30} Q${x + s * 44} 1120 ${x + s * 80} 1126 Q${x + s * 92} 1150 ${x + s * 84} 1162 H${x - s * 42} Z`, c))) + L(both(m, (x, s) => line(`M${x - s * 40} 1156 H${x + s * 82}`, RIM, 9) + line(`M${x + s * 24} 1104 l${s * 18} -8 M${x + s * 36} 1116 l${s * 18} -8`, RIM, 5))) },
}

/** `sleeve`: kiểu tay áo; `lower`: phần dưới hợp nhất khi không chọn. */
export interface Outfit extends Part { sleeve: 'gon' | 'rong' | 'ngan' | 'tran'; lower: string; draw: Draw }
const outfit = (name: string, words: string, sleeve: Outfit['sleeve'], lower: string, draw: Draw, modern?: true): Outfit => ({ name, words, sleeve, lower, draw, ...(modern && { modern }) })
const cross = (m: Build, d: string, k = 1) => p(`M${C - 70} ${m.top - 22} L${C + m.w * 0.52} ${m.belt - 30} L${C + m.w * 0.52 - 44 * k} ${m.belt - 10} L${C - 104} ${m.top - 8} Z`, d, 6) + p(`M${C + 70} ${m.top - 22} L${C - 4} ${m.top + 96} L${C - 32} ${m.top + 56} L${C + 30} ${m.top - 20} Z`, d, 6)
const chest = (m: Build) => m.top + (m.belt - m.top) * 0.45
export const OUTFITS: Record<string, Outfit> = {
  'co-v': outfit('Áo tướng cổ chữ V', 'v collar|general|lord|ngo quyen|chúa', 'gon', 'vay-dai', (m, c, d) => L(p(torso(m), c)) + L(p(`M${C - 72} ${m.top - 18} L${C} ${m.top + 110} L${C + 72} ${m.top - 18} L${C + 104} ${m.top - 8} L${C + 14} ${m.top + 168} H${C - 14} L${C - 104} ${m.top - 8} Z`, d, 6)) + L(belt(m, shade(d, -0.45))) + L(r(C - 36, buckle(m) - 34, 72, 70, d, 6), e(C, buckle(m), 17, 17, shade(d, -0.45)))),
  'giao-linh': outfit('Áo giao lĩnh cổ chéo', 'giao linh|cross collar|scholar|ancient robe|vietnamese robe|hanfu', 'rong', 'vay-dai', (m, c, d) => L(p(torso(m), c)) + L(cross(m, d)) + L(belt(m, d, 40)) + L(p(`M${C - 24} ${buckle(m) + 6} L${C - 38} ${buckle(m) + 150} L${C - 4} ${buckle(m) + 158} L${C + 6} ${buckle(m) + 8} Z M${C + 6} ${buckle(m) + 6} L${C + 18} ${buckle(m) + 128} L${C + 46} ${buckle(m) + 118} L${C + 28} ${buckle(m) + 4} Z`, d, 6))),
  'ao-lao-dong': outfit('Áo ngắn dân thường', 'short tunic|peasant|soldier|lính|dan thuong|commoner|worker', 'gon', 'ta-ngan', (m, c, d) => L(p(torso(m), c)) + L(p(`M${C - 50} ${m.top - 20} L${C} ${m.top + 92} L${C + 50} ${m.top - 20} L${C + 74} ${m.top - 14} L${C + 8} ${m.top + 126} L${C - 74} ${m.top - 14} Z`, shade(c, -0.28), 6)) + L(belt(m, d, 40)) + L(p(`M${C - m.w * 0.5} ${buckle(m) + 2} l34 8 l-8 92 l-40 -10 Z`, d, 6))),
  'ao-ba-ba': outfit('Áo bà ba cài cúc', 'bà ba|button shirt|nam bo|boatman|lai do|farmer|nong dan', 'gon', 'quan-xan', (m, c, d) => L(p(torso(m, 6), c)) + L(line(`M${C} ${m.top - 6} V${m.belt + 26}`, shade(c, -0.28), 6)) + L(...[0.16, 0.38, 0.6, 0.82].map((k) => e(C + 14, m.top + (m.belt - m.top) * k, 9, 9, d, 4))) + L(r(C - m.w * 0.72, m.belt - 74, m.w * 0.46, 54, shade(c, -0.12), 5), r(C + m.w * 0.28, m.belt - 74, m.w * 0.46, 54, shade(c, -0.12), 5)) + L(p(`M${C - 58} ${m.top - 22} Q${C} ${m.top + 44} ${C + 58} ${m.top - 22} L${C + 40} ${m.top - 30} Q${C} ${m.top + 10} ${C - 40} ${m.top - 30} Z`, shade(c, -0.2), 5))),
  'giap-vay-ca': outfit('Giáp vảy cá', 'scale armour|scale armor|giap vay|commander|armored|armoured|tướng|hoang thao', 'gon', 'vay-dai', (m, c, d) => { const w = Math.min(m.sh, m.w) * 0.72; const y = m.top + 10; const step = (w * 2) / 5; const rows = Math.floor((m.belt - 70 - y) / 34); return L(p(torso(m), c)) + L(p(`M${C - w - 14} ${y - 8} Q${C} ${y - 34} ${C + w + 14} ${y - 8} L${C + w + 6} ${y + rows * 34 + 26} Q${C} ${y + rows * 34 + 52} ${C - w - 6} ${y + rows * 34 + 26} Z`, shade(d, -0.4))) + L(...Array.from({ length: rows }, (_, i) => Array.from({ length: 5 }, (_, k) => p(`M${n(C - w + k * step + 3)} ${y + i * 34} h${n(step - 6)} v20 q${n(-(step - 6) / 2)} 16 ${n(-(step - 6))} 0 Z`, i % 2 ? d : shade(d, 0.16), 3)).join(''))) + L(belt(m, '#26262c')) + L(e(C, buckle(m), 32, 28, GOLD, 6)) }),
  'giap-ban': outfit('Giáp tấm ngực', 'plate armour|breastplate|plate armor|knight|hiep si|cuirass', 'gon', 'giap-vay', (m, c, d) => L(p(torso(m), c)) + L(p(`M${C - m.sh * 0.8} ${m.top + 4} Q${C} ${m.top + 44} ${C + m.sh * 0.8} ${m.top + 4} L${C + m.w * 0.86} ${m.belt - 40} Q${C} ${m.belt + 6} ${C - m.w * 0.86} ${m.belt - 40} Z`, d)) + L(line([0.34, 0.56, 0.78].map((k) => { const y = m.top + (m.belt - m.top) * k; return `M${C - m.w * 0.7} ${y - 12} Q${C} ${y + 34} ${C + m.w * 0.7} ${y - 12}` }).join(' '), shade(d, -0.24), 7), e(C - m.sh * 0.56, m.top + 34, 9, 9, GOLD, 3), e(C + m.sh * 0.56, m.top + 34, 9, 9, GOLD, 3)) + L(line(`M${C} ${m.top + 34} V${m.belt - 20}`, shade(d, -0.3), 7)) + L(belt(m, shade(c, -0.4), 44)) + L(r(C - 28, buckle(m) - 24, 56, 50, GOLD, 5, 8))),
  'giap-da': outfit('Giáp da đinh tán', 'leather armour|leather armor|giap da|scout|archer|cung thủ|studded', 'ngan', 'ta-ngan', (m, c, d) => L(p(torso(m), c)) + L(...[0.3, 0.54, 0.78].map((k) => { const y = m.top + (m.belt - m.top) * k; return line(`M${C - m.w * 0.9} ${y} Q${C} ${y + 26} ${C + m.w * 0.9} ${y}`, shade(c, -0.3), 7) + [-0.64, -0.22, 0.22, 0.64].map((x) => e(C + m.w * x, y - 14, 8, 8, d)).join('') })) + L(p(`M${C - 56} ${m.top - 20} L${C} ${m.top + 50} L${C + 56} ${m.top - 20} L${C + 34} ${m.top - 28} L${C} ${m.top + 8} L${C - 34} ${m.top - 28} Z`, d, 5)) + L(belt(m, shade(c, -0.42), 44), r(C - 24, buckle(m) - 22, 48, 44, d, 5))),
  'long-bao': outfit('Long bào', 'long bao|dragon robe|emperor|king|=vua|hoang de|court|imperial', 'rong', 'vay-dai', (m, c, d) => L(p(torso(m, 8), c)) + L(p(`M${C - 76} ${m.top - 18} Q${C} ${m.top + 66} ${C + 76} ${m.top - 18} L${C + 50} ${m.top - 30} Q${C} ${m.top + 18} ${C - 50} ${m.top - 30} Z`, d, 6)) + L(e(C, chest(m) + 20, 62, 62, d, 6), e(C, chest(m) + 20, 48, 48, shade(c, -0.16))) + L(line(`M${C - 30} ${chest(m) + 38} q-10 -44 26 -46 q38 0 26 30 q-10 24 -30 10 q-10 -12 6 -18 M${C + 18} ${chest(m) - 12} l16 -10 M${C - 24} ${chest(m) + 44} l-10 12`, d, 9)) + L(belt(m, shade(c, -0.4), 40), ...[-0.6, -0.2, 0.2, 0.6].map((k) => r(C + m.w * k - 15, buckle(m) - 15 - Math.abs(k) * 22, 30, 28, '#4fa39a', 4, 4)))),
  'quan-phuc': outfit('Quan phục bổ tử', 'bo tu|thái giám|hoạn quan|hầu cận|eunuch|mandarin square|official|quan lai|mandarin|minister|dai than', 'rong', 'vay-dai', (m, c, d) => L(p(torso(m, 6), c)) + L(p(`M${C - 66} ${m.top - 18} Q${C} ${m.top + 50} ${C + 66} ${m.top - 18} L${C + 44} ${m.top - 28} Q${C} ${m.top + 14} ${C - 44} ${m.top - 28} Z`, shade(c, -0.3), 5)) + L(r(C - 66, chest(m) - 48, 132, 122, d, 6)) + L(r(C - 52, chest(m) - 34, 104, 94, shade(c, -0.25), 0)) + L(p(`M${C - 36} ${chest(m) + 40} Q${C - 30} ${chest(m) - 6} ${C + 4} ${chest(m) - 8} L${C + 8} ${chest(m) - 26} L${C + 26} ${chest(m) - 14} Q${C + 30} ${chest(m) + 20} ${C} ${chest(m) + 40} Z`, RIM, 0)) + L(belt(m, shade(d, -0.3), 34))),
  'tu-than': outfit('Áo tứ thân, yếm', 'tu than|yem|vietnamese woman|thieu nu|village girl|co gai|northern', 'gon', 'ta-xe', (m, c, d) => L(p(torso(m), d)) + L(p(`M${C - m.sh} ${m.top + 6} Q${C - 60} ${m.top - 30} ${C - 46} ${m.top - 24} L${C - 18} ${m.belt} L${C - m.w + 2} ${m.belt + 18} Z M${C + m.sh} ${m.top + 6} Q${C + 60} ${m.top - 30} ${C + 46} ${m.top - 24} L${C + 18} ${m.belt} L${C + m.w - 2} ${m.belt + 18} Z`, c)) + L(line(`M${C - 34} ${m.top + 8} Q${C} ${m.top + 40} ${C + 34} ${m.top + 8}`, shade(d, -0.3), 6)) + L(belt(m, shade(d, -0.1), 34)) + L(p(`M${C - 8} ${buckle(m)} L${C - 40} ${buckle(m) + 130} L${C - 8} ${buckle(m) + 124} L${C + 4} ${buckle(m) + 30} L${C + 26} ${buckle(m) + 118} L${C + 52} ${buckle(m) + 104} L${C + 16} ${buckle(m)} Z`, shade(d, -0.1), 5))),
  'ao-dai': outfit('Áo dài cổ đứng', 'ao dai|bride|cô dâu|groom|chu re|nguyen dynasty|landlord|dia chu|teacher', 'gon', 'ta-xe', (m, c, d) => L(p(torso(m), c)) + L(r(C - 46, m.top - 44, 92, 44, d, 6, 8)) + L(line(`M${C + 10} ${m.top} Q${C + 60} ${m.top + 40} ${C + m.sh * 0.8} ${m.top + 70}`, shade(c, -0.3), 6), ...[[14, 8], [54, 36], [m.sh * 0.66, 58]].map(([x, y]) => e(C + x!, m.top + y!, 8, 8, d, 3))) + L(...[[-0.4, 0.5], [0.3, 0.64], [-0.1, 0.84]].map(([x, k]) => e(C + m.w * x!, m.top + (m.belt - m.top) * k!, 18, 18, d) + e(C + m.w * x!, m.top + (m.belt - m.top) * k!, 7, 7, c)))),
  'ca-sa': outfit('Áo cà sa', 'ca sa|monk|buddhist|nha su|su thay|kasaya', 'rong', 'vay-dai', (m, c, d) => L(p(torso(m), d)) + L(p(`M${C + m.sh * 0.5} ${m.top - 18} L${C + m.sh + 4} ${m.top + 8} Q${C + m.w + 8} ${chest(m)} ${C + m.w + 6} ${m.belt + 20} Q${C} ${m.belt + 90} ${C - m.w - 6} ${m.belt + 16} L${C - m.w} ${m.belt - 60} Q${C} ${m.belt - 60} ${C + m.sh * 0.5} ${m.top - 18} Z`, c)) + L(line(`M${C + m.sh * 0.74} ${m.top + 20} Q${C + 40} ${m.belt - 20} ${C - m.w * 0.8} ${m.belt - 10} M${C + m.sh * 0.9} ${chest(m)} Q${C + 60} ${m.belt + 20} ${C - m.w * 0.4} ${m.belt + 40}`, GOLD, 6)) + L(e(C + m.sh * 0.5, m.top + 34, 19, 19, GOLD, 5))),
  'coi-tran': outfit('Cởi trần', 'coi tran|bare chest|shirtless|wrestler|topless|đóng khố|yet kieu', 'tran', 'kho', (m, c) => L(p(torso(m), c)) + L(line(`M${C - m.sh * 0.62} ${chest(m) - 14} Q${C - m.sh * 0.3} ${chest(m) + 20} ${C - 8} ${chest(m) - 6} M${C + m.sh * 0.62} ${chest(m) - 14} Q${C + m.sh * 0.3} ${chest(m) + 20} ${C + 8} ${chest(m) - 6} M${C} ${chest(m) + 20} V${m.belt - 60}`, shade(c, -0.24), 7), e(C, m.belt - 40, 7, 9, shade(c, -0.35)))),
  'ao-rach': outfit('Áo rách vá', 'rách|ragged|patched|beggar|ăn mày|poor|ngheo|tattered', 'ngan', 'vat-rach', (m, c, d) => L(p(torso(m), c)) + L(p(`M${C - 44} ${m.top - 24} L${C - 10} ${m.top + 80} L${C + 6} ${m.top + 50} L${C + 20} ${m.top + 74} L${C + 46} ${m.top - 24} L${C + 66} ${m.top - 16} L${C + 24} ${m.top + 108} L${C - 14} ${m.top + 116} L${C - 66} ${m.top - 16} Z`, shade(c, -0.3), 5)) + L(r(C - m.w * 0.66, chest(m) + 10, 60, 54, d, 5), r(C + m.w * 0.2, m.belt - 80, 50, 46, shade(d, -0.2), 5)) + L(line(`M${C - m.w * 0.66 - 8} ${chest(m) + 22} h14 M${C - m.w * 0.66 - 8} ${chest(m) + 46} h14 M${C - m.w * 0.66 + 54} ${chest(m) + 30} h14 M${C + m.w * 0.2 + 12} ${m.belt - 88} v14`, INK, 5)) + L(line(`M${C - m.w} ${m.belt - (m.belly ?? 0)} Q${C} ${m.belt + 44} ${C + m.w} ${m.belt - (m.belly ?? 0)} M${C + 14} ${m.belt + 26} l-12 70 M${C + 20} ${m.belt + 26} l22 58`, '#b98a5a', 13))),
  'ao-long': outfit('Áo da thú', 'fur|da thú|nomad|barbarian|hunter|tho san|caveman|du muc|mongol', 'ngan', 'ta-ngan', (m, c, d) => { const fringe = (x: number) => Array.from({ length: 6 }, (_, i) => `L${n(x + (i % 2 ? 24 : -6))} ${n(m.top + ((m.belt - m.top) * (i + 1)) / 6)}`).join(' '); return L(p(torso(m), shade(c, -0.25))) + L(p(`M${C - m.sh - 4} ${m.top + 6} Q${C - 50} ${m.top - 34} ${C - 40} ${m.top - 22} ${fringe(C - 26)} L${C - m.w - 4} ${m.belt + 16} Z M${C + m.sh + 4} ${m.top + 6} Q${C + 50} ${m.top - 34} ${C + 40} ${m.top - 22} ${Array.from({ length: 6 }, (_, i) => `L${n(C + 26 + (i % 2 ? -24 : 6))} ${n(m.top + ((m.belt - m.top) * (i + 1)) / 6)}`).join(' ')} L${C + m.w + 4} ${m.belt + 16} Z`, c)) + L(...[[-0.7, 0.3], [-0.6, 0.62], [0.66, 0.4], [0.7, 0.74]].map(([x, k]) => e(C + m.w * x!, m.top + (m.belt - m.top) * k!, 14, 10, shade(c, -0.35)))) + L(belt(m, d, 42)) }),
  'ao-gi-le': outfit('Áo vest cà vạt', 'suit|vest|com le|boss|office|sếp|businessman|giam doc|modern', 'gon', 'quan-dai', (m, c, d) => L(p(torso(m), RIM)) + L(p(`M${C - 18} ${m.top + 2} h36 l10 34 l-14 ${m.belt - m.top - 60} l-14 26 l-14 -26 l-14 -${m.belt - m.top - 60} Z`, d, 5)) + L(p(`M${C - m.sh} ${m.top + 6} Q${C - 70} ${m.top - 30} ${C - 58} ${m.top - 24} L${C - 6} ${m.belt - 20} L${C - 16} ${m.belt + 60} L${C - m.w - 6} ${m.belt + 46} Z M${C + m.sh} ${m.top + 6} Q${C + 70} ${m.top - 30} ${C + 58} ${m.top - 24} L${C + 6} ${m.belt - 20} L${C + 16} ${m.belt + 60} L${C + m.w + 6} ${m.belt + 46} Z`, c)) + L(p(`M${C - 58} ${m.top - 24} L${C - 108} ${m.top + 44} L${C - 74} ${m.top + 58} L${C - 14} ${m.belt - 40} Z M${C + 58} ${m.top - 24} L${C + 108} ${m.top + 44} L${C + 74} ${m.top + 58} L${C + 14} ${m.belt - 40} Z`, shade(c, 0.14), 5)), true),
  'ao-thun': outfit('Áo thun', 't-shirt|tee|ao thun|student|sinh vien|modern|casual', 'ngan', 'quan-dai', (m, c, d) => L(p(torso(m, 4), c)) + L(p(`M${C - 60} ${m.top - 22} Q${C} ${m.top + 40} ${C + 60} ${m.top - 22} L${C + 42} ${m.top - 28} Q${C} ${m.top + 16} ${C - 42} ${m.top - 28} Z`, d, 4)) + L(p(`M${C} ${chest(m) - 34} l15 32 l35 4 l-26 24 l8 35 l-32 -18 l-32 18 l8 -35 l-26 -24 l35 -4 Z`, d, 5)), true),
  'ao-choang-kin': outfit('Áo choàng kín', 'cloak|hooded|wizard|phu thuy|assassin|sat thu|mysterious|bi an', 'rong', 'vay-dai', (m, c, d) => L(p(torso(m, 14), c)) + L(p(`M${C - 92} ${m.top - 14} Q${C} ${m.top + 74} ${C + 92} ${m.top - 14} L${C + 70} ${m.top - 42} Q${C} ${m.top + 10} ${C - 70} ${m.top - 42} Z`, shade(c, -0.24))) + L(line(`M${C} ${m.top + 34} V${m.belt + 34}`, shade(c, -0.35), 7)) + L(e(C, m.top + 36, 23, 23, d, 6), e(C, m.top + 36, 9, 9, shade(c, -0.3)))),
}

/** Mặc hoặc đeo thêm ra ngoài áo. */
export const OVERS: Record<string, Part & { draw: Draw }> = {
  khong: { name: 'Không', words: '', draw: () => '' },
  'giap-vai': { name: 'Giáp vai', words: 'shoulder|pauldron|giap vai|general|commander|tướng', draw: (m, c, d) => L(...[-1, 1].map((s) => p(`M${C + s * (m.sh - 42)} ${m.top - 16} Q${C + s * (m.sh + 58)} ${m.top - 26} ${C + s * (m.sh + 88)} ${m.top + 62} Q${C + s * (m.sh + 26)} ${m.top + 108} ${C + s * (m.sh - 44)} ${m.top + 84} Z`, c) + line(`M${C + s * (m.sh - 28)} ${m.top + 54} Q${C + s * (m.sh + 24)} ${m.top + 72} ${C + s * (m.sh + 70)} ${m.top + 46}`, d, 7))) },
  'khan-quang': { name: 'Khăn quàng', words: 'scarf|khan quang|bandit|traveller|lu khach', draw: (m, c) => L(p(`M${C + 30} ${m.top + 10} L${C + 74} ${m.top + 190} L${C + 24} ${m.top + 198} L${C - 6} ${m.top + 30} Z`, shade(c, -0.12))) + L(p(`M${C - 116} ${m.top - 20} Q${C} ${m.top + 52} ${C + 116} ${m.top - 20} L${C + 108} ${m.top + 24} Q${C} ${m.top + 92} ${C - 108} ${m.top + 24} Z`, c)) },
  'day-cheo': { name: 'Dây đeo chéo', words: 'sash|bandolier|day deo|courier|messenger|quiver strap', draw: (m, c, d) => L(p(`M${C - m.sh * 0.78} ${m.top - 6} L${C + m.w * 0.94} ${m.belt - 34} L${C + m.w * 0.9} ${m.belt + 14} L${C - m.sh * 0.98} ${m.top + 20} Z`, c, 6)) + L(e(C, (m.top + m.belt) / 2 - 8, 17, 17, d, 5)) },
  'chuoi-hat': { name: 'Chuỗi hạt', words: 'beads|necklace|chuoi hat|monk|trang hat|vong co|prayer', draw: (m, c, d) => L(...Array.from({ length: 13 }, (_, i) => { const a = Math.PI * (i / 12); return e(n1(C + Math.cos(a) * 96), n1(m.top + 4 + Math.sin(a) * 128), i === 6 ? 18 : 14, i === 6 ? 20 : 14, i === 6 ? d : c, 4) })) },
  'tap-de': { name: 'Tạp dề', words: 'apron|tap de|cook|blacksmith|tho ren|chef|dau bep|vendor', draw: (m, c, d) => L(p(`M${C - 66} ${m.top + 40} H${C + 66} L${C + m.w * 0.72} ${m.belt - 20} L${C + m.w * 0.78} ${Math.min(1010, m.belt + 170)} Q${C} ${Math.min(1040, m.belt + 200)} ${C - m.w * 0.78} ${Math.min(1010, m.belt + 170)} L${C - m.w * 0.72} ${m.belt - 20} Z`, c)) + L(line(`M${C - 60} ${m.top + 44} L${C - 78} ${m.top - 14} M${C + 60} ${m.top + 44} L${C + 78} ${m.top - 14}`, c, 12)) + L(r(C - 52, m.belt + 14, 104, 72, d, 5, 8)) },
  'ao-ngoai': { name: 'Áo ngoài phanh ngực', words: 'open coat|vest|waistcoat|ao ngoai|merchant|thuong nhan|arab', draw: (m, c, d) => L(p(`M${C - m.sh - 6} ${m.top + 4} Q${C - 70} ${m.top - 32} ${C - 60} ${m.top - 26} L${C - m.w * 0.42} ${m.belt + 80} L${C - m.w - 14} ${m.belt + 70} Z M${C + m.sh + 6} ${m.top + 4} Q${C + 70} ${m.top - 32} ${C + 60} ${m.top - 26} L${C + m.w * 0.42} ${m.belt + 80} L${C + m.w + 14} ${m.belt + 70} Z`, c)) + L(line(`M${C - 60} ${m.top - 20} L${C - m.w * 0.42} ${m.belt + 76} M${C + 60} ${m.top - 20} L${C + m.w * 0.42} ${m.belt + 76}`, d, 10)) },
  'huy-hieu': { name: 'Huy chương lủng lẳng', words: 'medals|medal|huan chuong|decorated|show off|=khoe', draw: (m, c, d) => L(...[0, 1, 2].map((i) => p(`M${C + 22 + i * 40} ${m.top + 60} h28 l-4 40 h-20 Z`, c, 4) + e(C + 36 + i * 40, m.top + 114, 17, 17, d, 4))) },
}
const n1 = (v: number) => Math.round(v * 10) / 10

/** Đeo sau lưng. */
export const BACKS: Record<string, Part & { draw: Draw }> = {
  khong: { name: 'Không', words: '', draw: () => '' },
  'ao-choang': { name: 'Áo choàng', words: 'cape|cloak|ao choang|commander|hero|hoang thao', draw: (m, c) => L(p(`M${C - m.sh - 6} ${m.top + 16} Q${C - m.hem - 60} ${m.belt + 60} ${C - m.hem - 76} 1076 Q${C} 1140 ${C + m.hem + 76} 1076 Q${C + m.hem + 60} ${m.belt + 60} ${C + m.sh + 6} ${m.top + 16} Z`, c)) },
  'ao-choang-long': { name: 'Áo choàng cổ lông', words: 'fur cape|fur collar|lord|king|northern|=vua', draw: (m, c, d) => L(p(`M${C - m.sh - 10} ${m.top + 16} Q${C - m.hem - 70} ${m.belt + 60} ${C - m.hem - 80} 1080 Q${C} 1144 ${C + m.hem + 80} 1080 Q${C + m.hem + 70} ${m.belt + 60} ${C + m.sh + 10} ${m.top + 16} Z`, c)) + L(...[-1, 1].map((s) => [0, 1, 2, 3].map((i) => e(C + s * (m.sh * 0.5 + i * 34), m.top - 18 + i * 14, 42, 36, d, 6)).join(''))) },
  'kiem-lung': { name: 'Kiếm đeo hông', words: 'sword at|sheathed|scabbard|kiem ben hong|ngo quyen|general', draw: (m, c, d) => L(p(`M${C + m.w - 20} ${m.belt - 40} L${C + m.w + 150} ${m.belt + 220} L${C + m.w + 122} ${m.belt + 238} L${C + m.w - 60} ${m.belt - 10} Z`, c)) + L(p(`M${C + m.w - 30} ${m.belt - 78} l42 48 l-34 24 l-38 -50 Z`, d)) },
  'song-kiem': { name: 'Hai kiếm chéo lưng', words: 'twin swords|dual swords|song kiem|assassin|ninja', draw: (m, c, d) => L(...[-1, 1].map((s) => p(`M${C + s * 60} ${m.belt} L${C + s * (m.sh + 62)} ${m.top - 60} L${C + s * (m.sh + 36)} ${m.top - 82} L${C + s * 24} ${m.belt - 30} Z`, c) + p(`M${C + s * (m.sh + 22)} ${m.top - 54} L${C + s * (m.sh + 66)} ${m.top - 22} L${C + s * (m.sh + 76)} ${m.top - 38} L${C + s * (m.sh + 34)} ${m.top - 70} Z`, d, 5) + p(`M${C + s * (m.sh + 44)} ${m.top - 62} L${C + s * (m.sh + 104)} ${m.top - 138} L${C + s * (m.sh + 126)} ${m.top - 120} L${C + s * (m.sh + 66)} ${m.top - 44} Z`, INK, 6))) },
  'ong-ten': { name: 'Ống tên', words: 'quiver|archer|cung thủ|ong ten|bowman|hunter', draw: (m, c, d) => L(...[0, 1, 2].map((i) => { const x = C + m.sh + 30 + i * 26; return line(`M${x - 40} ${m.top + 60} L${x} ${m.top - 116}`, '#8a6238', 8) + p(`M${x - 12} ${m.top - 104} l10 -44 l18 10 l-4 44 Z`, d, 4) })) + L(p(`M${C + m.sh - 30} ${m.top - 20} L${C + m.sh + 62} ${m.top + 4} L${C + 40} ${m.belt + 10} L${C - 40} ${m.belt - 20} Z`, c)) },
  gui: { name: 'Gùi mây', words: 'basket|highland|tay nguyen|porter|farmer|harvest', draw: (m, c, d) => L(p(`M${C - m.sh - 44} ${m.top - 24} H${C + m.sh + 44} L${C + m.sh + 14} ${m.belt + 40} H${C - m.sh - 14} Z`, c)) + L(line(`M${C - m.sh - 40} ${m.top + 30} H${C + m.sh + 40} M${C - m.sh - 32} ${m.top + 90} H${C + m.sh + 32} M${C - m.sh - 24} ${m.top + 150} H${C + m.sh + 24}`, d, 9)) + L(...[-1, 1].map((s) => e(C + s * (m.sh + 18), m.top - 40, 40, 32, '#5f8f4e', 6))) },
  'co-lung': { name: 'Cờ lệnh sau lưng', words: 'back flags|opera|hat boi|tướng|war flags|cờ lệnh', draw: (m, c, d) => L(...[-64, -34, 34, 64].map((a) => `<g transform="translate(${C} ${m.top + 60}) rotate(${a})">${r(-5, -330, 10, 330, '#8a6238', 5)}${p(`M${a < 0 ? -5 : 5} -326 l${a < 0 ? -104 : 104} 40 l${a < 0 ? 104 : -104} 50 Z`, Math.abs(a) > 50 ? c : d, 6)}</g>`)) },
  canh: { name: 'Đôi cánh', words: 'wings|angel|fairy|thien than|bird', draw: (m, c, d) => L(...[-1, 1].map((s) => p(`M${C + s * 60} ${m.top + 60} Q${C + s * 180} ${m.top - 170} ${C + s * 380} ${m.top - 150} Q${C + s * 370} ${m.top - 60} ${C + s * 330} ${m.top - 20} Q${C + s * 340} ${m.top + 60} ${C + s * 270} ${m.top + 90} Q${C + s * 260} ${m.top + 150} ${C + s * 190} ${m.top + 160} Q${C + s * 120} ${m.top + 180} ${C + s * 60} ${m.top + 140} Z`, c) + line(`M${C + s * 120} ${m.top + 40} Q${C + s * 220} ${m.top - 60} ${C + s * 320} ${m.top - 90} M${C + s * 130} ${m.top + 90} Q${C + s * 210} ${m.top + 30} ${C + s * 290} ${m.top + 10}`, d, 8))) },
}

/** Tay tính từ vai, x dương là hướng ra ngoài. `behind`: tay khuất sau lưng. */
export interface Pose extends Part { elbow: [number, number]; hand: [number, number]; behind?: true; point?: 'up' | 'out'; tilt?: number; /** Tay rảnh, khua thoải mái khi nói. */ loose?: true }
export const POSES: Record<string, Pose> = {
  buong: { name: 'Buông xuôi', words: 'arms down|relaxed', elbow: [40, 112], hand: [44, 226], loose: true },
  'chong-nanh': { name: 'Chống nạnh', words: 'hand on hip|hands on hips|chong nanh|arrogant|proud|boss', elbow: [112, 104], hand: [18, 196] },
  'gio-cao': { name: 'Giơ cao', words: 'raised|gio cao|cheer|charge|xung phong|victory', elbow: [104, 24], hand: [112, -128], tilt: 10 },
  'chi-troi': { name: 'Chỉ lên trời', words: 'pointing up|chi troi|explaining|genius|lecture', elbow: [104, 66], hand: [112, -58], point: 'up', loose: true },
  'chi-ngang': { name: 'Chỉ sang bên', words: 'pointing|chi ngang|order|command|accuse|ra lenh', elbow: [92, 56], hand: [186, 6], point: 'out', loose: true },
  'cam-truoc': { name: 'Cầm trước ngực', words: 'holding|cam truoc|hold', elbow: [62, 112], hand: [-42, 122], tilt: -8 },
  'cam-ngang': { name: 'Đưa đồ ra bên', words: 'holding spear|cam giao|staff|lean|guard|linh canh', elbow: [66, 104], hand: [136, 120] },
  'xoe-tay': { name: 'Xòe tay nhún vai', words: 'shrug|xoe tay|confused|who knows', elbow: [64, 124], hand: [156, 62], loose: true },
  'om-bung': { name: 'Ôm bụng', words: 'holding belly|om bung|laugh|hungry|full', elbow: [82, 132], hand: [-30, 198] },
  'chap-tay': { name: 'Chắp tay', words: 'praying|clasped|chap tay|respectful|cung kính', elbow: [52, 146], hand: [-112, 128] },
  'sau-lung': { name: 'Giấu sau lưng', words: 'behind back|sau lung|hiding|guilty|shy', elbow: [66, 112], hand: [-10, 190], behind: true },
}

const reachOf = (m: Build) => Math.min(1.12, Math.max(0.72, (m.belt - m.top) / 210))
/** Vai, khuỷu, bàn tay của một dáng tay, theo dáng người. */
function armPoints(m: Build, side: -1 | 1, pose: Pose): [number, number][] {
  const k = m.arm ?? 1
  const from: [number, number] = [C + side * (m.sh - 24), m.top + 44]
  const reach = reachOf(m)
  // Tay thu vào trong phải chạm đúng giữa thân, dù vai rộng hay hẹp.
  const spread = (v: number) => (v < 0 ? v * Math.max(0.55, (m.sh - 24) / 118) : v)
  const to = ([x, y]: [number, number]): [number, number] => [from[0] + side * spread(x) * (x > 0 ? Math.max(0.85, k) : 1), from[1] + y * reach]
  return [from, to(pose.elbow), to(pose.hand)]
}
const sleeveWidths = (k: number): Record<Outfit['sleeve'], [number, number, number]> => ({ gon: [48 * k, 43 * k, 35 * k], rong: [48 * k, 56 * k, 74 * k], ngan: [52 * k, 50 * k, 46 * k], tran: [0, 0, 0] })
const palmSize = (k: number) => 34 * (0.7 + k * 0.3)

export interface ArmParts { behind: string; front: string }
export function drawArm(m: Build, side: -1 | 1, pose: Pose, sleeve: Outfit['sleeve'], cloth: string, skin: string, item: string): ArmParts {
  const k = m.arm ?? 1
  const points = armPoints(m, side, pose)
  const hand = points[2]!
  const bare = limb(points, [34 * k, 29 * k, 24 * k], skin)
  const cover = sleeve === 'tran' ? '' : L(limb(points, sleeveWidths(k)[sleeve], cloth, sleeve === 'ngan' ? 0.42 : sleeve === 'rong' ? 0.86 : 0.93))
  const size = palmSize(k)
  const finger = pose.point === 'up' ? p(`M${n(hand[0] - side * 33)} ${n(hand[1] - 2)} l${side * 3} -78 q${side * 12} -13 ${side * 23} 1 l${side * 1} 68 Z`, skin) : pose.point === 'out' ? p(`M${n(hand[0] + side * 14)} ${n(hand[1] - 15)} l${side * 56} 2 q14 12 0 24 l${side * -58} 1 Z`, skin) : ''
  // Ngón trỏ nằm ở mép bàn tay, ba ngón còn lại gập, để không bị nhìn nhầm.
  const folded = pose.point === 'up' ? line([-2, 9, 20].map((x) => `M${n(hand[0] + side * x)} ${n(hand[1] - 20)} v22`).join(' '), shade(skin, -0.28), 4) : ''
  const palm = L(finger + e(n1(hand[0]), n1(hand[1]), n1(size), n1(size * 0.95), skin, 8) + folded)
  const held = item ? `<g transform="translate(${n(hand[0])} ${n(hand[1])}) rotate(${side * (pose.tilt ?? 0)})">${item}</g>` : ''
  const arm = `${L(bare)}${cover}`
  return pose.behind ? { behind: arm + palm + held, front: '' } : { behind: '', front: arm + held + palm }
}

/** Vai, độ dài hai khúc tay và dáng gốc, để ráp tay rời lúc dựng video. `dx`, `dy` là chỗ vai đã dời khi quay mặt. */
export function armRig(m: Build, side: -1 | 1, pose: Pose, holds: boolean, dx = 0, dy = 0, flex = 0): ArmRig {
  const [from, mid, hand] = armPoints(m, side, pose) as [[number, number], [number, number], [number, number]]
  const bone = (m.arm ?? 1) * Math.max(0.9, reachOf(m))
  const [upper, fore] = [122 * bone, 118 * bone]
  const out = (a: [number, number], b: [number, number]) => Math.atan2(side * (b[0] - a[0]), b[1] - a[1])
  const bend = Math.sin(out(mid, hand) - out(from, mid)) >= 0 ? 'up' : 'down'
  return {
    x: from[0] + dx, y: from[1] + dy, upper, fore,
    rest: { ...reach(upper, fore, side * (hand[0] - from[0]), hand[1] - from[1], bend), hand: pose.point ? 'chi' : 'nam', item: pose.tilt ?? 0, behind: Boolean(pose.behind), holds, loose: Boolean(pose.loose), ...(holds && flex && { flex }) },
  }
}
/** Một khúc tay thẳng: khớp ở gốc tọa độ, đầu kia ở (0, len). Hai đầu tròn để gập kiểu nào cũng kín. */
export const bone = (len: number, a: number, b: number, fill: string) => p(`M${n(-a)} 0 A${n(a)} ${n(a)} 0 0 1 ${n(a)} 0 L${n(b)} ${n(len)} A${n(b)} ${n(b)} 0 0 1 ${n(-b)} ${n(len)} Z`, fill)
export type ArmPiece = 'upper' | 'fore' | Hand
/** Các mảnh tay rời. Bàn tay hướng xuống, gốc là cổ tay. Bóng để lúc ráp mới vẽ, vì mảnh giấy còn xoay. */
export function armPieces(m: Build, sleeve: Outfit['sleeve'], cloth: string, skin: string): Record<ArmPiece, string> {
  const k = m.arm ?? 1
  const { upper, fore } = armRig(m, 1, POSES.buong!, false)
  const [a, b, c] = sleeveWidths(k)[sleeve]
  const size = palmSize(k)
  const cuff = (end: number, curve: number) => p(`M${n(-b)} 0 A${n(b)} ${n(b)} 0 0 1 ${n(b)} 0 L${n(c)} ${n(fore * end)} Q0 ${n(fore * (end + curve))} ${n(-c)} ${n(fore * end)} Z`, cloth)
  const ball = (rim: number) => e(0, 0, n1(size), n1(size * 0.95), skin, rim)
  const fold = (xs: number[]) => line(xs.map((x) => `M${x} 9 v16`).join(' '), shade(skin, -0.28), 4)
  const fingers = [-24, -8, 8, 24].map((x, i) => p(`M${x - 9} 10 L${n(x * 1.35 - 8)} ${[52, 62, 60, 48][i]} q8 12 16 0 L${x + 9} 10 Z`, skin, 6)).join('')
  const grown = (s: string) => `<g transform="scale(${n(size / 34)})">${s}</g>`
  return {
    upper: sleeve === 'tran' ? bone(upper, 34 * k, 29 * k, skin) : sleeve === 'ngan' ? bone(upper, 33 * k, 29 * k, skin) + bone(upper * 0.76, a, b, cloth) : bone(upper, a, b, cloth),
    fore: bone(fore, 29 * k, 24 * k, skin) + (sleeve === 'gon' ? cuff(0.86, 0.02) : sleeve === 'rong' ? cuff(0.8, 0.12) : ''),
    nam: ball(8) + fold([-12, 2, 15]),
    xoe: grown(p('M-20 -8 L-54 14 q-6 16 12 16 L-14 16 Z', skin, 6) + fingers) + ball(0),
    chi: grown(p('M-9 8 L-8 80 q10 14 20 0 L13 8 Z', skin, 7)) + ball(8) + fold([-16]),
  }
}

/** Cổ áo và cổ người. */
export const neck = (m: Build, skin: string) => L(p(`M${C - 38 + (m.lean ?? 0) * 0.6} ${m.top - 60} h76 L${C + 42} ${m.top + 8} Q${C} ${m.top + 34} ${C - 42} ${m.top + 8} Z`, skin, 6))
