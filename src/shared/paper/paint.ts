/** Nét giấy dùng chung cho mọi hình của bộ khung. Chỉ tạo chuỗi SVG, nên trang và server vẽ giống hệt nhau. */
export const INK = '#2a211c'
export const RIM = '#fbf4e2'
export const GOLD = '#e0ab3f'

export const COLORS: Record<string, string> = {
  den: '#2b2628', trang: '#f7f1e1', kem: '#ecdcb4', do: '#c43a3c', 'do-sam': '#7d1f26', cam: '#d9772f', vang: '#e8c14a', 'vang-kim': GOLD,
  'xanh-la': '#5f8f4e', 'xanh-reu': '#7f8a45', 'xanh-dam': '#2f5a4a', 'xanh-lam': '#2f7186', 'xanh-cham': '#2c3f66', 'xanh-ngoc': '#4fa39a', 'xanh-troi': '#8fbfd0',
  tim: '#6b4a7d', nau: '#7a4c2e', 'nau-nhat': '#b98a5a', xam: '#8d95a5', 'xam-dam': '#4b4f5c', 'hong-dat': '#c98274', be: '#d9c39a', bac: '#c9ccd1',
}
/** Tên màu tiếng Anh hay gặp, để SVG do model viết không bị từ chối vì chuyện nhỏ. */
const ENGLISH: Record<string, string> = {
  black: '#2b2628', white: '#f7f1e1', red: '#c43a3c', darkred: '#7d1f26', orange: '#d9772f', yellow: '#e8c14a', gold: GOLD, green: '#5f8f4e', darkgreen: '#2f5a4a', olive: '#7f8a45',
  blue: '#2f7186', navy: '#2c3f66', teal: '#2f7186', skyblue: '#8fbfd0', purple: '#6b4a7d', brown: '#7a4c2e', saddlebrown: '#7a4c2e', gray: '#8d95a5', grey: '#8d95a5', silver: '#c9ccd1',
  darkgray: '#4b4f5c', darkgrey: '#4b4f5c', beige: '#d9c39a', tan: '#b98a5a', ivory: '#f7f1e1', maroon: '#7d1f26', crimson: '#c43a3c', cream: '#ecdcb4',
}
const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]
/** Mã hex 6 số, hoặc undefined nếu không hiểu. */
export function toHex(value: string): string | undefined {
  const v = value.trim().toLowerCase()
  if (/^#[0-9a-f]{6}$/.test(v)) return v
  if (/^#[0-9a-f]{3}$/.test(v)) return `#${[...v.slice(1)].map((c) => c + c).join('')}`
  return Object.hasOwn(COLORS, v) ? COLORS[v] : Object.hasOwn(ENGLISH, v) ? ENGLISH[v] : undefined
}
/** Hồng cánh sen dành riêng để tách nền, xem images.ts. */
export function isKeyColor(hex: string): boolean {
  const [r, g, b] = channels(hex)
  return Math.hypot(r - 255, g, b - 255) < 110
}
/** Đậm hơn khi k < 0, nhạt hơn khi k > 0. */
export const shade = (hex: string, k: number) => `#${channels(hex).map((v) => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k).toString(16).padStart(2, '0')).join('')}`

/** Bóng của một tờ giấy; `rim` thêm viền giấy trắng cho hình tự vẽ. */
const sheetFilter = (id: string, rim: boolean) => `<filter id="${id}" ${rim ? 'filterUnits="userSpaceOnUse" x="-1200" y="-1200" width="3600" height="3600"' : 'x="-15%" y="-15%" width="130%" height="135%"'} color-interpolation-filters="sRGB">
${rim ? `<feGaussianBlur in="SourceAlpha" stdDeviation="3" result="halo"/><feComponentTransfer in="halo" result="fat"><feFuncA type="linear" slope="14" intercept="-0.7"/></feComponentTransfer><feFlood flood-color="${RIM}"/><feComposite in2="fat" operator="in" result="edge"/><feMerge result="src"><feMergeNode in="edge"/><feMergeNode in="SourceGraphic"/></feMerge>` : '<feOffset in="SourceGraphic" result="src"/>'}
<feGaussianBlur in="src" stdDeviation="5" result="b"/><feOffset in="b" dx="4" dy="8" result="o"/><feColorMatrix in="o" type="matrix" values="0 0 0 0 0.12  0 0 0 0 0.07  0 0 0 0 0.04  0 0 0 0.42 0" result="sh"/>
<feMerge><feMergeNode in="sh"/><feMergeNode in="src"/></feMerge></filter>`
/** Hai loại nhiễu của giấy: mép cắt tay hơi gợn, và hạt giấy. Server tính sẵn một lần rồi dùng lại, trang thì để trình duyệt tính. */
export const WOBBLE = { noise: '<feTurbulence type="fractalNoise" baseFrequency="0.018" numOctaves="2" seed="4"', scale: 7 }
export const GRAIN = { noise: '<feTurbulence type="fractalNoise" baseFrequency="0.75 0.6" numOctaves="2" seed="9"', color: [64, 43, 26], red: 0.55, green: 0.35, person: 0.34, scene: 0.42 } as const
const EDGE = 12
const grainFilter = ({ x, y, w, h }: View, grain: number) => `<filter id="paper" filterUnits="userSpaceOnUse" x="${x - EDGE}" y="${y - EDGE}" width="${w + EDGE * 2}" height="${h + EDGE * 2}" color-interpolation-filters="sRGB">
${WOBBLE.noise} result="wob"/><feDisplacementMap in="SourceGraphic" in2="wob" scale="${WOBBLE.scale}" xChannelSelector="R" yChannelSelector="G" result="s"/>
${GRAIN.noise} result="n"/><feColorMatrix in="n" type="matrix" values="${GRAIN.color.map((c) => `0 0 0 0 ${n(c / 255)}`).join(' ')} ${GRAIN.red} ${GRAIN.green} 0 0 ${-grain}" result="g"/><feComposite in="g" in2="s" operator="in" result="grain"/>
<feMerge><feMergeNode in="s"/><feMergeNode in="grain"/></feMerge></filter>`

export interface View { x: number; y: number; w: number; h: number }
/** Một file SVG đủ, `width` x `height` là số pixel. `grain` là null thì chưa có nhiễu giấy. */
export const svg = (view: View, width: number, height: number, body: string, grain: number | null = GRAIN.person) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${view.x} ${view.y} ${view.w} ${view.h}"><defs>${sheetFilter('cut', false)}${sheetFilter('own', true)}${grain === null ? '' : grainFilter(view, grain)}</defs>${grain === null ? body : `<g filter="url(#paper)">${body}</g>`}</svg>`

/** Một tờ giấy: các nét cắt cùng tờ thì chung một bóng. */
export const L = (...parts: string[]) => `<g filter="url(#cut)">${parts.join('')}</g>`
const rimmed = (rim: number) => (rim ? ` stroke="${RIM}" stroke-width="${rim}" stroke-linejoin="round" paint-order="stroke"` : '')
export const p = (d: string, fill: string, rim = 8) => `<path d="${d}" fill="${fill}"${rimmed(rim)}/>`
/** Khung bao của nét thẳng đứng hoặc nằm ngang rộng bằng 0 làm bộ lọc giấy bỏ mất nét, nên kèm một dấu vô hình cho khung có bề dày. */
const pad = (d: string) => {
  const m = /^M\s*(-?[\d.]+)[\s,]+(-?[\d.]+)/.exec(d)
  return m ? `<path d="M${Number(m[1]) - 24} ${Number(m[2]) - 24}h48v48" fill="none"/>` : ''
}
export const line = (d: string, color = INK, w = 8) => `${pad(d)}<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`
export const e = (x: number, y: number, rx: number, ry: number, fill: string, rim = 0, rot = 0) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}"${rot ? ` transform="rotate(${rot} ${x} ${y})"` : ''}${rimmed(rim)}/>`
export const r = (x: number, y: number, w: number, h: number, fill: string, rim = 8, round = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${round}" fill="${fill}"${rimmed(rim)}/>`
export const at = (x: number, y: number, scale: number, inner: string, rot = 0, flip = false) =>
  `<g transform="translate(${n(x)} ${n(y)})${rot ? ` rotate(${n(rot)})` : ''} scale(${flip ? n(-scale) : n(scale)} ${n(scale)})">${inner}</g>`
export const n = (v: number) => String(Math.round(v * 1000) / 1000)

/** Tay áo, cánh tay: dải cong qua ba điểm, rộng hẹp khác nhau. `until` nhỏ hơn 1 thì dừng giữa chừng. */
export function limb([s, m, t]: [number, number][], widths: [number, number, number], fill: string, until = 1, rim = 8): string {
  const [a, b, c] = [s!, m!, t!]
  const ctl = [2 * b[0] - (a[0] + c[0]) / 2, 2 * b[1] - (a[1] + c[1]) / 2] as const
  const left: string[] = []
  const right: string[] = []
  for (let i = 0; i <= 10; i++) {
    const k = (i / 10) * until
    const q = [0, 1].map((j) => (1 - k) ** 2 * a[j]! + 2 * k * (1 - k) * ctl[j]! + k * k * c[j]!) as [number, number]
    const d = [0, 1].map((j) => 2 * (1 - k) * (ctl[j]! - a[j]!) + 2 * k * (c[j]! - ctl[j]!)) as [number, number]
    const size = Math.hypot(...d) || 1
    const half = k < 0.5 ? widths[0] + (widths[1] - widths[0]) * k * 2 : widths[1] + (widths[2] - widths[1]) * (k * 2 - 1)
    left.push(`${n(q[0] - (d[1] / size) * half)} ${n(q[1] + (d[0] / size) * half)}`)
    right.unshift(`${n(q[0] + (d[1] / size) * half)} ${n(q[1] - (d[0] / size) * half)}`)
  }
  return p(`M${[...left, ...right].join(' L')} Z`, fill, rim)
}

/** Gộp các lớp thành một tờ: cho món nhỏ ở xa, vẽ nhanh hơn nhiều. */
export const flat = (layers: string) => L(layers.replaceAll(' filter="url(#cut)"', ''))

/** Số cố định cho mỗi đoạn chữ. */
export const hash = (s: string) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261)

/** Số giả ngẫu nhiên từ một hạt: cùng hạt cho cùng hình. */
export function randomFrom(seed: number): () => number {
  let a = (seed * 2654435761) >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Một món của bộ khung. `words` là các chữ (không dấu) giúp tìm món theo tên hoặc mô tả. */
export interface Part { name: string; words: string; modern?: true }
export const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase()
