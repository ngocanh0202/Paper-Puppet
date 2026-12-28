import { BROWS, EYES } from './head.ts'
import { INK, e, line, n, p } from './paint.ts'

const MX = 428
const MY = 506
const EYE_Y = 408
interface Look { ry?: number; look?: number; up?: number; pupil?: number; lid?: number; low?: number; tilt?: number; wet?: true }
interface Mood { eyes: [Look, Look]; brows: [[turn: number, lift: number], [turn: number, lift: number]]; closed: string; open: string; extra?: string }
const hole = (d: string, inside = '') => `<path d="${d}" fill="#5a1f1c" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/>${inside}`
const teeth = (d: string) => p(d, '#fffdf6', 0)
const tongue = (x: number, y: number, rx: number, ry: number) => e(x, y, rx, ry, '#c9605a')
const tear = (x: number, y: number, k = 1) => `<path d="M${x} ${y} q${-20 * k} ${30 * k} 0 ${43 * k} q${20 * k} ${-13 * k} 0 ${-43 * k} Z" fill="#8cc7dc" stroke="${INK}" stroke-width="5"/>`

/** Khóa trùng với EXPRESSIONS ở server. */
export const MOODS: Record<string, Mood> = {
  'tinh-bo': { eyes: [{ lid: 0.46 }, { lid: 0.46 }], brows: [[0, 0], [0, 0]], closed: line(`M${MX - 34} ${MY} L${MX + 36} ${MY}`), open: hole(`M${MX - 30} ${MY - 8} H${MX + 32} Q${MX + 30} ${MY + 28} ${MX} ${MY + 28} Q${MX - 28} ${MY + 28} ${MX - 30} ${MY - 8} Z`) },
  'venh-vao': {
    eyes: [{ lid: 0.5, look: 13 }, { lid: 0.3, look: 13, low: 0.1 }], brows: [[6, 4], [-9, -20]],
    closed: line(`M${MX - 36} ${MY + 6} Q${MX + 14} ${MY + 18} ${MX + 48} ${MY - 20} M${MX + 42} ${MY - 30} Q${MX + 56} ${MY - 24} ${MX + 56} ${MY - 10}`),
    open: hole(`M${MX - 34} ${MY} Q${MX + 12} ${MY + 4} ${MX + 50} ${MY - 24} Q${MX + 48} ${MY + 34} ${MX + 6} ${MY + 32} Q${MX - 26} ${MY + 28} ${MX - 34} ${MY} Z`, teeth(`M${MX - 22} ${MY + 3} Q${MX + 14} ${MY + 6} ${MX + 44} ${MY - 14} L${MX + 41} ${MY - 2} Q${MX + 14} ${MY + 16} ${MX - 18} ${MY + 13} Z`)),
  },
  so: {
    eyes: [{ ry: 1.25, pupil: 0.52, look: 4 }, { ry: 1.25, pupil: 0.52, look: 4 }], brows: [[-20, -18], [20, -18]], extra: tear(606, 392, 1.2),
    closed: line(`M${MX - 40} ${MY + 6} q13 -16 26 0 t26 0 t26 0`),
    open: hole(`M${MX - 34} ${MY + 28} Q${MX - 32} ${MY - 18} ${MX + 2} ${MY - 18} Q${MX + 36} ${MY - 18} ${MX + 38} ${MY + 28} Q${MX + 20} ${MY + 18} ${MX + 2} ${MY + 28} Q${MX - 16} ${MY + 38} ${MX - 34} ${MY + 28} Z`, tongue(MX + 4, MY + 16, 17, 8)),
  },
  tuc: {
    eyes: [{ ry: 0.86, pupil: 0.8, lid: 0.3, tilt: 16 }, { ry: 0.86, pupil: 0.8, lid: 0.3, tilt: -16 }], brows: [[24, 12], [-24, 12]],
    closed: `<rect x="${MX - 40}" y="${MY - 14}" width="82" height="30" rx="10" fill="#fffdf6" stroke="${INK}" stroke-width="7"/>` + line(`M${MX - 38} ${MY + 1} H${MX + 40} M${MX - 14} ${MY - 12} V${MY + 14} M${MX + 13} ${MY - 12} V${MY + 14}`, INK, 5),
    open: hole(`M${MX - 40} ${MY - 14} Q${MX} ${MY - 26} ${MX + 42} ${MY - 14} Q${MX + 50} ${MY + 38} ${MX} ${MY + 40} Q${MX - 48} ${MY + 38} ${MX - 40} ${MY - 14} Z`, tongue(MX, MY + 26, 24, 9) + teeth(`M${MX - 32} ${MY - 11} Q${MX} ${MY - 21} ${MX + 34} ${MY - 11} L${MX + 32} ${MY + 1} H${MX - 30} Z`)),
  },
  vui: {
    eyes: [{ low: 0.26, pupil: 1.15 }, { low: 0.26, pupil: 1.15 }], brows: [[-6, -12], [6, -12]],
    closed: line(`M${MX - 46} ${MY - 10} Q${MX} ${MY + 38} ${MX + 48} ${MY - 10} M${MX - 54} ${MY - 14} q8 -6 14 2 M${MX + 56} ${MY - 14} q-8 -6 -14 2`),
    open: hole(`M${MX - 46} ${MY - 14} Q${MX} ${MY - 4} ${MX + 48} ${MY - 14} Q${MX + 44} ${MY + 42} ${MX} ${MY + 42} Q${MX - 42} ${MY + 42} ${MX - 46} ${MY - 14} Z`, tongue(MX, MY + 28, 26, 10) + teeth(`M${MX - 38} ${MY - 9} Q${MX} ${MY} ${MX + 40} ${MY - 9} L${MX + 36} ${MY + 5} Q${MX} ${MY + 12} ${MX - 34} ${MY + 5} Z`)),
  },
  buon: {
    eyes: [{ lid: 0.24, tilt: -14, up: -8, wet: true }, { lid: 0.24, tilt: 14, up: -8, wet: true }], brows: [[-22, -4], [22, -4]], extra: tear(300, 440, 0.95),
    closed: line(`M${MX - 32} ${MY + 14} Q${MX} ${MY - 18} ${MX + 34} ${MY + 14}`),
    open: hole(`M${MX - 36} ${MY + 28} Q${MX - 30} ${MY - 16} ${MX} ${MY - 16} Q${MX + 32} ${MY - 16} ${MX + 38} ${MY + 28} Q${MX} ${MY + 8} ${MX - 36} ${MY + 28} Z`),
  },
  'ngac-nhien': {
    eyes: [{ ry: 1.28, pupil: 0.75, look: 2 }, { ry: 1.28, pupil: 0.75, look: 2 }], brows: [[-4, -26], [4, -26]],
    closed: e(MX, MY + 2, 13, 11, '#5a1f1c') + `<ellipse cx="${MX}" cy="${MY + 2}" rx="13" ry="11" fill="none" stroke="${INK}" stroke-width="7"/>`,
    open: hole(`M${MX - 26} ${MY + 8} Q${MX - 26} ${MY - 24} ${MX} ${MY - 24} Q${MX + 26} ${MY - 24} ${MX + 26} ${MY + 8} Q${MX + 26} ${MY + 42} ${MX} ${MY + 42} Q${MX - 26} ${MY + 42} ${MX - 26} ${MY + 8} Z`, tongue(MX, MY + 28, 15, 9)),
  },
  'nghi-ngo': {
    eyes: [{ lid: 0.34, low: 0.26, look: 15 }, { lid: 0.16, low: 0.12, look: 15 }], brows: [[14, 10], [-10, -16]],
    closed: line(`M${MX - 32} ${MY + 8} Q${MX - 8} ${MY - 10} ${MX + 10} ${MY + 2} T${MX + 42} ${MY - 6}`),
    open: hole(`M${MX - 10} ${MY - 8} Q${MX + 22} ${MY - 18} ${MX + 46} ${MY - 10} Q${MX + 46} ${MY + 22} ${MX + 18} ${MY + 22} Q${MX - 10} ${MY + 18} ${MX - 10} ${MY - 8} Z`),
  },
}

/** `cut`: nửa bề ngang của đầu có miệng cắt ngang. */
export interface FaceStyle { skin: string; hair: string; eyes: string; brows: string; cut?: number }

const SLIT = '#2a2320'
/** Đường cắt ngang mặt: độ cao mép trên ở bên trái, giữa, bên phải, rồi bề dày ở ba chỗ đó. */
type Slit = [left: number, middle: number, right: number, thickLeft: number, thickMiddle: number, thickRight: number]
const SLITS: Record<string, { closed: Slit; open: Slit; teeth?: true; wave?: number }> = {
  'tinh-bo': { closed: [474, 474, 474, 30, 22, 14], open: [464, 464, 464, 66, 54, 40] },
  'venh-vao': { closed: [492, 484, 452, 12, 16, 30], open: [478, 468, 438, 34, 52, 72] },
  so: { closed: [486, 482, 486, 14, 16, 14], open: [466, 450, 466, 44, 80, 44], wave: 11 },
  tuc: { closed: [470, 470, 470, 40, 40, 40], open: [462, 448, 462, 62, 84, 62], teeth: true },
  vui: { closed: [452, 502, 452, 14, 20, 14], open: [444, 460, 444, 26, 92, 26] },
  buon: { closed: [508, 466, 508, 12, 18, 12], open: [500, 448, 500, 24, 66, 24] },
  'ngac-nhien': { closed: [480, 474, 480, 18, 30, 18], open: [470, 436, 470, 30, 108, 30] },
  'nghi-ngo': { closed: [466, 484, 494, 26, 16, 10], open: [456, 472, 484, 58, 46, 28] },
}
function slit(w: number, mood: string, mouth: 'closed' | 'open'): string {
  const { [mouth]: [a, b, c, ha, hb, hc], teeth: bite, wave = 0 } = SLITS[mood]!
  // Quá mép giấy một chút để cắt đứt cả viền.
  const [x0, x1] = [420 - w - 5, 420 + w + 5]
  const mid = (l: number, m: number, r: number) => 2 * m - (l + r) / 2
  const upper = wave && mouth === 'closed'
    ? `M${x0} ${a}` + Array.from({ length: 8 }, (_, i) => ` Q${n(x0 + ((x1 - x0) * (i + 0.5)) / 8)} ${a + (i % 2 ? wave : -wave)} ${n(x0 + ((x1 - x0) * (i + 1)) / 8)} ${a}`).join('')
    : `M${x0} ${a} Q420 ${mid(a, b, c)} ${x1} ${c}`
  const lower = wave && mouth === 'closed'
    ? ` L${x1} ${c + hc}` + Array.from({ length: 8 }, (_, i) => ` Q${n(x1 - ((x1 - x0) * (i + 0.5)) / 8)} ${a + ha + (i % 2 ? -wave : wave)} ${n(x1 - ((x1 - x0) * (i + 1)) / 8)} ${a + ha}`).join('')
    : ` L${x1} ${c + hc} Q420 ${mid(a + ha, b + hb, c + hc)} ${x0} ${a + ha}`
  const gap = `<path d="${upper}${lower} Z" fill="${SLIT}"/>`
  if (!bite) return gap
  const at = (x: number, l: number, m: number, r: number) => { const t = (x - x0) / (x1 - x0); return (1 - t) ** 2 * l + 2 * t * (1 - t) * mid(l, m, r) + t * t * r }
  return gap + Array.from({ length: 6 }, (_, i) => {
    const x = 420 - 132 + i * 44
    const top = at(x + 22, a, b, c)
    return `<rect x="${x + 3}" y="${n(top + 4)}" width="38" height="${mouth === 'open' ? 22 : 32}" rx="5" fill="#fffdf6"/>`
  }).join('')
}
/** Miệng, theo kiểu của khuôn mặt. */
export const drawMouth = ({ cut }: FaceStyle, mood: string, mouth: 'closed' | 'open') => (cut ? slit(cut, mood, mouth) : MOODS[mood]![mouth])

function eye(side: 0 | 1, look: Look, { skin, eyes }: FaceStyle, mood: string, shut = false): string {
  const style = EYES[eyes]!
  const out = side ? 1 : -1
  const x = 420 + out * (78 + (style.apart ?? 0))
  const grow = style.uneven ? (side ? 0.72 : 1.16) : 1
  const rx = style.rx * grow
  const ry = Math.min(56, style.ry * grow * (look.ry ?? 1))
  const { look: dx = 8, up = 0, pupil = 1, low = 0, tilt = 0 } = look
  const lid = Math.min(0.62, (look.lid ?? 0) + (style.lid ?? 0))
  const lashes = style.lash ? line(`M${n(x + out * rx * 0.72)} ${n(EYE_Y - ry * 0.7)} l${out * 17} -13 M${n(x + out * rx * 0.96)} ${n(EYE_Y - ry * 0.24)} l${out * 19} -6`, INK, 6) : ''
  if (shut) {
    // Nhắm lại là một tờ mí cùng màu da, viền dưới cong xuống.
    const [w, h] = style.dot ? [Math.max(24, rx), 10] : [rx, ry]
    const arc = line(`M${n(x - w * 0.92)} ${n(EYE_Y + h * 0.2)} Q${n(x)} ${n(EYE_Y + h * 0.2 + w * 0.62)} ${n(x + w * 0.92)} ${n(EYE_Y + h * 0.2)}`, INK, 8)
    return (style.dot ? '' : `<ellipse cx="${n(x)}" cy="${EYE_Y}" rx="${n(rx)}" ry="${n(ry)}" fill="${skin}" stroke="${INK}" stroke-width="7"/>`) + arc
  }
  const bag = style.bag ? line(`M${n(x - rx * 0.7)} ${n(EYE_Y + ry + 13)} Q${n(x)} ${n(EYE_Y + ry + 27)} ${n(x + rx * 0.7)} ${n(EYE_Y + ry + 11)}`, '#8a5c4a', 6) : ''
  if (style.bold) {
    // Chấm to như icon: mí là tờ giấy cùng màu da che bớt chấm.
    const [w, h] = [rx * Math.max(0.62, Math.min(1.12, pupil)), ry * Math.max(0.62, Math.min(1.12, pupil)) * (look.ry && look.ry > 1 ? 1.12 : 1)]
    const cx = n1(x + dx * 0.6)
    const cover = (at: number, down: boolean) => `<rect x="${n(cx - 48)}" y="${n(down ? at : at - 60)}" width="96" height="60" fill="${skin}"/>`
    const lids = (lid > 0.2 && mood !== 'tinh-bo' ? cover(EYE_Y - h + (lid - 0.2) * h * 1.7, false) : '') + (low ? cover(EYE_Y + h - low * h * 2, true) : '')
    return e(cx, EYE_Y + up * 0.5, n1(w), n1(h), INK) + (lids && `<g transform="rotate(${tilt} ${cx} ${EYE_Y})">${lids}</g>`)
  }
  if (style.dot) {
    const small = Math.max(0.6, Math.min(1.2, pupil)) * (look.ry ? 1.15 : 1)
    const cover = lid > 0.2 || low > 0.2 ? `<g transform="rotate(${tilt} ${n(x)} ${EYE_Y})">${line(`M${n(x - 25)} ${EYE_Y - 13} H${n(x + 25)}`, INK, 8)}</g>` : ''
    return e(n1(x + dx * 0.5), EYE_Y + (cover ? 3 : 0), n1(15 * small), n1((cover ? 13 : 19) * small), INK) + e(n1(x + dx * 0.5 + 4), EYE_Y - 4, 4, 4, '#fff') + cover
  }
  const pr = 15 * pupil * style.pupil
  const id = `eye${side}`
  const white = `<ellipse cx="${n(x)}" cy="${EYE_Y}" rx="${n(rx)}" ry="${n(ry)}"`
  const upper = lid ? `<rect x="${n(x - 70)}" y="${n(EYE_Y - ry - 50)}" width="140" height="${n(50 + lid * ry * 2)}" fill="${skin}"/><rect x="${n(x - 70)}" y="${n(EYE_Y - ry + lid * ry * 2 - 7)}" width="140" height="8" fill="${INK}"/>` : ''
  const lower = low ? `<rect x="${n(x - 70)}" y="${n(EYE_Y + ry - low * ry * 2)}" width="140" height="70" fill="${skin}"/><rect x="${n(x - 70)}" y="${n(EYE_Y + ry - low * ry * 2)}" width="140" height="6" fill="${INK}"/>` : ''
  return `<clipPath id="${id}">${white}/></clipPath>${white} fill="#fffdf6"/><g clip-path="url(#${id})">${look.wet ? e(n1(x), n1(EYE_Y + ry * 0.8), n1(rx), 15, '#a9d6e4') : ''}${e(n1(x + dx), EYE_Y + 3 + up, n1(pr), n1(pr * 1.12), INK)}${e(n1(x + dx + pr * 0.33), n1(EYE_Y + up - pr * 0.28), n1(pr * 0.3), n1(pr * 0.3), '#fff')}<g transform="rotate(${tilt} ${n(x)} ${EYE_Y})">${upper}${lower}</g></g>${white} fill="none" stroke="${INK}" stroke-width="7"/>${lashes}${bag}`
}
const n1 = (v: number) => Math.round(v * 10) / 10

/** Mắt và miệng, nằm dưới mũ và kính. */
export const drawFace = (style: FaceStyle, mood: string, mouth: 'closed' | 'open', shut = false) => drawEyes(style, mood, shut) + drawMouth(style, mood, mouth)
export const drawEyes = (style: FaceStyle, mood: string, shut = false) => MOODS[mood]!.eyes.map((look, side) => eye(side as 0 | 1, look, style, mood, shut)).join('')

/** Lông mày và giọt mồ hôi nằm trên cả mũ, kiểu hoạt hình, để không mất biểu cảm. */
export function drawBrows({ hair, eyes, brows }: FaceStyle, mood: string): string {
  const m = MOODS[mood]!
  const b = BROWS[brows]!
  const apart = EYES[eyes]!.apart ?? 0
  const one = (side: 0 | 1) => {
    const out = side ? 1 : -1
    const x = 420 + out * (78 + apart)
    const [turn, lift] = m.brows[side]
    const y = 340 + lift
    return `<path transform="rotate(${n(turn - out * (b.tilt ?? 0))} ${x} ${y})" d="M${x - b.w} ${y + 8} Q${x} ${y - b.bend - b.h} ${x + b.w} ${y + 6} L${x + b.w - 5} ${n(y + 6 + b.h * 0.7)} Q${x} ${y + b.h - b.bend} ${x - b.w + 4} ${n(y + 8 + b.h * 0.7)} Z" fill="${hair}" stroke="${hair}" stroke-width="3" stroke-linejoin="round"/>`
  }
  const bridge = b.joined ? line(`M390 ${n(348 + m.brows[0][1] * 0.8)} L450 ${n(348 + m.brows[1][1] * 0.8)}`, hair, 14) : ''
  return (b.w ? one(0) + one(1) + bridge : '') + (m.extra ?? '')
}

/** Vùng duy nhất được đổi giữa các biểu cảm, trong hệ tọa độ của đầu. */
export const FACE_AREA = { x: 256, y: 262, w: 384, h: 302 }
