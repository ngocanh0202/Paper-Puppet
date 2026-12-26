import type { FxName } from './fx.ts'
import type { Context2D } from './sprite.ts'

/** Các hiệu ứng cắt giấy, vẽ thẳng bằng nét nên không cần file hình. Cùng giờ luôn cho cùng hình. */
type Shape = (c: Context2D) => void
type Point = readonly [x: number, y: number]
const TAU = Math.PI * 2
const RIM = '#fffaf0'
const clamp = (v: number) => Math.min(1, Math.max(0, v))
const part = (t: number, from: number, to: number) => clamp((t - from) / (to - from))
const easeOut = (p: number) => 1 - (1 - p) ** 3
const easeBoth = (p: number) => (p < 0.5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2)
/** Bật quá một chút rồi về. */
const spring = (p: number) => 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2
/** Số "ngẫu nhiên" cố định theo `i`. */
const chance = (i: number) => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x) }
/** 12 hình một giây, cho giống xê dịch giấy bằng tay. */
const byHand = (t: number) => Math.floor(t * 12 + 1e-6) / 12

const poly = (points: readonly Point[]): Shape => (c) => {
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
  c.closePath()
}
const disc = (x: number, y: number, r: number): Shape => (c) => {
  c.moveTo(x + r, y)
  c.arc(x, y, r, 0, TAU)
}
const box = (x: number, y: number, w: number, h: number) => poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]])

/** Một miếng giấy: bóng lệch, viền trắng, ruột màu. */
function cut(c: Context2D, shape: Shape, color: string, rim = 3, shade = 4): void {
  const paint = (fill: string, line: string) => {
    c.beginPath()
    shape(c)
    if (rim) {
      c.strokeStyle = line
      c.stroke()
    }
    c.fillStyle = fill
    c.fill()
  }
  c.save()
  c.lineJoin = 'round'
  c.lineWidth = rim * 2
  if (shade) {
    c.save()
    c.translate(shade * 0.6, shade)
    paint('rgba(0,0,0,0.2)', 'rgba(0,0,0,0.2)')
    c.restore()
  }
  paint(color, RIM)
  c.restore()
}
function clipped(c: Context2D, shape: Shape, draw: () => void): void {
  c.save()
  c.beginPath()
  shape(c)
  c.clip()
  draw()
  c.restore()
}

export interface Turn {
  width: number; height: number
  /** Vẽ khung cuối của cảnh trước. */
  before: () => void
  /** Chỗ lỗ tròn khép vào: khuôn mặt ở cảnh trước. */
  focus: { x: number; y: number }
}
/** Chuyển cảnh ở mức `p` (0-1). Cảnh mới đã được vẽ sẵn bên dưới. */
export function drawTurn(c: Context2D, name: FxName, p: number, { width: w, height: h, before, focus }: Turn): void {
  const u = Math.min(w, h) / 360
  if (name === 'lat-trang') {
    const slant = 46 * u
    const fold = w + slant - easeBoth(p) * (w + slant * 2)
    const top: Point = [fold + slant, 0]
    const bottom: Point = [fold - slant, h]
    c.save()
    c.fillStyle = 'rgba(0,0,0,0.27)'
    c.beginPath()
    poly([top, [top[0] + 34 * u, 0], [bottom[0] + 34 * u, h], bottom])(c)
    c.fill()
    c.restore()
    clipped(c, poly([[-w * 2, 0], top, bottom, [-w * 2, h]]), before)
    // Mặt sau của trang là phần bên phải nếp gấp lật qua nếp gấp.
    const [dx, dy] = [bottom[0] - top[0], h]
    const mirror = (x: number, y: number): Point => {
      const k = ((x - top[0]) * dx + (y - top[1]) * dy) / (dx * dx + dy * dy)
      return [2 * (top[0] + k * dx) - x, 2 * (top[1] + k * dy) - y]
    }
    if (bottom[0] < w) {
      clipped(c, box(0, 0, w, h), () => {
        const back = poly([top, mirror(w, 0), mirror(w, h), bottom])
        const light = c.createLinearGradient(fold - 170 * u, 0, fold + 10 * u, 0)
        light.addColorStop(0, '#f5ecd6')
        light.addColorStop(0.75, RIM)
        light.addColorStop(1, '#cdbf9f')
        c.save()
        c.translate(-9 * u, 3 * u)
        c.fillStyle = 'rgba(0,0,0,0.2)'
        c.beginPath()
        back(c)
        c.fill()
        c.restore()
        c.fillStyle = light
        c.beginPath()
        back(c)
        c.fill()
      })
    }
  } else if (name === 'xe-giay') {
    const n = 16
    const rip = easeOut(part(p, 0, 0.35))
    const go = easeBoth(part(p, 0.3, 1))
    const edge = (i: number): Point => [w / 2 + (70 - (140 * i) / n + (chance(i * 3 + 1) - 0.5) * 46) * u, (i / n) * h]
    const line = Array.from({ length: n + 1 }, (_, i) => edge(i))
    if (go === 0) {
      before()
      c.save()
      c.strokeStyle = RIM
      c.lineWidth = 8 * u
      c.lineJoin = 'round'
      c.beginPath()
      line.slice(0, Math.floor(n * rip) + 1).forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
      c.stroke()
      c.restore()
      return
    }
    for (const side of [-1, 1]) {
      const far = side < 0 ? -60 * u : w + 60 * u
      const half = (extra: number): Shape => poly([[far, -1], ...line.map(([x, y], i): Point => [x - side * extra + (extra ? (chance(i + 50) - 0.5) * 8 * u : 0), y]), [far, h + 1]])
      c.save()
      // Trang càng cao thì góc dưới văng ngược càng xa, nên phải kéo ra thêm.
      c.translate(side * go * (w * 0.72 + h * 0.17), go * 30 * u)
      c.rotate(side * go * 0.16)
      for (const [x, y, color] of [[6, 8, 'rgba(0,0,0,0.27)'], [0, 0, RIM]] as const) {
        c.save()
        c.translate(x * u, y * u)
        c.fillStyle = color
        c.beginPath()
        half(10 * u)(c)
        c.fill()
        c.restore()
      }
      clipped(c, half(0), before)
      c.restore()
    }
  } else {
    const closing = p < 0.5
    if (closing) before()
    const k = closing ? p * 2 : 2 - p * 2
    if (name === 'man-giay') {
      for (const side of [-1, 1]) {
        const reach = (w / 2 + 30 * u) * easeBoth(k)
        const [x, far] = side < 0 ? [reach - 30 * u, -60 * u] : [w + 30 * u - reach, w + 60 * u]
        const teeth = Array.from({ length: 13 }, (_, i): Point => [x - side * (i % 2 ? 14 * u : 0), -20 * u + (i * (h + 40 * u)) / 12])
        cut(c, poly([[far, -20 * u], ...teeth, [far, h + 20 * u]]), side < 0 ? '#b5452f' : '#a53c29', 4 * u, 6 * u)
      }
      return
    }
    const [x, y] = closing ? [focus.x, focus.y] : [w / 2, h / 2]
    const wide = Math.hypot(w, h)
    const face = 77 * u
    // Khép tới khuôn mặt, dừng một nhịp, rồi khép hẳn.
    const r = !closing ? wide * (1 - easeBoth(k)) : k < 0.55 ? wide + (face - wide) * easeOut(k / 0.55) : face * (1 - easeBoth(part(k, 0.75, 1)))
    const n = 26
    c.save()
    c.fillStyle = '#262a33'
    c.strokeStyle = RIM
    c.lineWidth = 6 * u
    c.lineJoin = 'round'
    c.beginPath()
    box(-10 * u, -10 * u, w + 20 * u, h + 20 * u)(c)
    // Đi ngược chiều khung ngoài để thành lỗ.
    if (r > 1) poly(Array.from({ length: n }, (_, i): Point => {
      const a = (-i / n) * TAU
      const long = r * (1 + (chance(i) - 0.5) * 0.07)
      return [x + Math.cos(a) * long, y + Math.sin(a) * long]
    }))(c)
    c.fill()
    c.stroke()
    c.restore()
  }
}

/** Mưa, lá, chớp phủ cả khung. `t` là giây của cảnh với mưa và lá, để cắt khối ra vẫn rơi liền mạch; với chớp là giây của khối. */
export function drawCover(c: Context2D, name: FxName, t: number, width: number, height: number): void {
  const u = Math.min(width, height) / 360
  const [w, h] = [width / u, height / u]
  const crowd = (w * h) / (640 * 360)
  const s = byHand(t)
  c.save()
  c.scale(u, u)
  if (name === 'mua') {
    for (let i = 0; i < 70 * crowd; i++) {
      const long = 16 + chance(i + 7) * 16
      const y = ((chance(i + 3) * 460 + s * (430 + chance(i) * 220)) % (h + 100)) - 50
      c.save()
      c.translate(chance(i + 5) * (w + h * 0.44) - y * 0.22, y)
      c.rotate(0.22)
      cut(c, box(-1.6, 0, 3.2, long), i % 3 ? '#a9cbe0' : '#dcebf2', 0, 2)
      c.restore()
    }
    c.lineWidth = 2.5
    for (let i = 0; i < 9; i++) {
      const beat = s * 2.2 + chance(i)
      const q = beat % 1
      c.strokeStyle = `rgba(220,235,242,${1 - q})`
      c.beginPath()
      c.ellipse(chance(i + Math.floor(beat) * 13) * w, h - 35, 5 + q * 14, 2 + q * 4, 0, 0, TAU)
      c.stroke()
    }
  } else if (name === 'la-roi') {
    for (let i = 0; i < 14 * crowd; i++) {
      const sway = Math.sin(s * 1.7 + i)
      c.save()
      c.translate(chance(i + 4) * w + sway * 34, ((chance(i) * (h + 80) + s * (45 + chance(i + 2) * 35)) % (h + 80)) - 40)
      c.rotate(sway * 0.9 + i)
      cut(c, (p) => {
        p.moveTo(-15, 0)
        p.quadraticCurveTo(0, -13, 15, 0)
        p.quadraticCurveTo(0, 13, -15, 0)
        p.closePath()
      }, ['#d98a3a', '#c9553a', '#e0b354'][i % 3]!, 2, 3)
      c.restore()
    }
  } else if (name === 'chop') {
    // Chỉ sáng một lần rồi tối dần: nháy nhiều lần gây khó chịu cho mắt.
    c.fillStyle = `rgba(255,250,225,${0.6 * (1 - part(t, 0.05, 0.7))})`
    c.fillRect(0, 0, w, h)
    const bolt = (x: number, k: number) => poly(([[10, 0], [-26, 76], [-4, 72], [-34, 150], [30, 52], [8, 56], [34, 0]] as const).map(([a, b]): Point => [x + a * k, b * k - 6]))
    if (t < 0.55) cut(c, bolt(w * 0.23, 1.35 * spring(part(t, 0, 0.1))), '#f7d65a', 5)
    if (t > 0.12 && t < 0.55) cut(c, bolt(w * 0.72, 0.85), '#f7d65a')
  }
  c.restore()
}

/** Phần của hiệu ứng nằm sau lưng nhân vật. Gốc tọa độ là giữa cạnh dưới của khung bao, `size` là chiều cao khung bao. */
export function drawBehind(c: Context2D, name: FxName, t: number, seconds: number, size: number, reach: number): void {
  if (name === 'sao-choang') return stars(c, t, seconds, size, false)
  if (name !== 'tia-sang') return
  const k = shown(t, seconds)
  if (k <= 0) return
  c.save()
  c.translate(0, -size / 2)
  c.rotate(byHand(t) * 0.25)
  const rim = size * 0.0055
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU
    const tip = (b: number): Point => [Math.cos(b) * reach * k, Math.sin(b) * reach * k]
    cut(c, poly([[0, 0], tip(a - 0.13), tip(a + 0.13)]), i % 2 ? '#f1c14f' : '#e2683e', rim, rim)
  }
  c.restore()
}

/** Bật ra nhanh ở đầu, thu lại ở cuối. */
const grown = (t: number, seconds: number, late = 0) => {
  const quick = Math.min(0.3, seconds * 0.3)
  return t <= late ? 0 : spring(part(t, late, late + quick)) * (1 - part(t, seconds - Math.min(0.2, seconds * 0.2), seconds))
}
const shown = (t: number, seconds: number) => easeOut(part(t, 0, Math.min(0.4, seconds * 0.3))) * (1 - part(t, seconds - Math.min(0.3, seconds * 0.2), seconds))

function stars(c: Context2D, t: number, seconds: number, size: number, front: boolean): void {
  const k = size / 144
  for (let i = 0; i < 5; i++) {
    const a = byHand(t) * 3.6 + (i / 5) * TAU
    if (Math.sin(a) > 0 !== front) continue
    const r = (11 + Math.sin(a) * 3) * k * grown(t, seconds)
    if (r <= 0) continue
    const [x, y] = [Math.cos(a) * 72 * k, Math.sin(a) * 17 * k - size / 2]
    cut(c, poly(Array.from({ length: 10 }, (_, j): Point => {
      const b = (j / 10) * TAU + a
      return [x + Math.cos(b) * (j % 2 ? r * 0.45 : r), y + Math.sin(b) * (j % 2 ? r * 0.45 : r)]
    })), '#f1c14f', 2 * k, 2 * k)
  }
}

/** Phần nằm trước mặt nhân vật. Gốc tọa độ như `drawBehind`. */
export function drawMark(c: Context2D, name: FxName, t: number, seconds: number, size: number, font: string): void {
  if (name === 'sao-choang') return stars(c, t, seconds, size, true)
  c.save()
  const s = byHand(t)
  if (name === 'cham-hoi') {
    c.scale(size / 100, size / 100)
    c.font = `700 108px "${font}", sans-serif`
    c.textAlign = 'center'
    c.textBaseline = 'alphabetic'
    c.lineJoin = 'round'
    c.lineWidth = 16
    for (const [sign, x, lean, color, late] of [['!', -26, 0.02, '#d9432c', 0], ['?', 24, 0.16, '#e8a92f', 0.1]] as const) {
      const k = grown(t, seconds, late)
      if (k <= 0) continue
      c.save()
      c.translate(x, -10)
      c.rotate(lean + Math.sin(s * 9) * 0.05)
      c.scale(k, k)
      c.strokeStyle = c.fillStyle = 'rgba(0,0,0,0.27)'
      c.strokeText(sign, 4, 6)
      c.strokeStyle = RIM
      c.strokeText(sign, 0, 0)
      c.fillStyle = color
      c.fillText(sign, 0, 0)
      c.restore()
    }
  } else if (name === 'bong-den') {
    const k = (grown(t, seconds) * size) / 136
    if (k > 0) {
      c.translate(0, -size / 2)
      c.scale(k, k)
      for (let i = 0; i < 9; i++) {
        // Chừa phía dưới cho đuôi đèn.
        const a = Math.PI * 0.86 + (i / 8) * Math.PI * 1.28 + Math.sin(s * 5) * 0.05
        c.save()
        c.translate(0, -8)
        c.rotate(a)
        cut(c, box(44, -3, 14, 6), '#f1c14f', 2, 2)
        c.restore()
      }
      cut(c, box(-12, 22, 24, 26), '#8b8f96', 3, 3)
      cut(c, disc(0, -8, 34), '#fbe38c', 4)
      c.strokeStyle = '#c9772a'
      c.lineWidth = 4
      c.lineJoin = 'round'
      c.beginPath()
      ;([[-10, 22], [-13, -6], [-4, 4], [0, -8], [4, 4], [13, -6], [10, 22]] as const).forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
      c.stroke()
    }
  } else if (name === 'khoi') {
    c.scale(size / 162, size / 162)
    const pace = seconds / 2.2
    for (let i = 0; i < 13; i++) {
      const p = part(s, chance(i) * 0.25 * pace, (1.5 + chance(i + 4) * 0.6) * pace)
      if (p <= 0 || p >= 1) continue
      const r = (26 + chance(i + 2) * 22) * (p < 0.25 ? spring(p * 4) : 1 - (p - 0.25) / 0.75)
      if (r < 2) continue
      const x = (i / 6 - 1) * (120 + 110 * easeOut(p))
      const y = -20 - easeOut(p) * (30 + chance(i + 6) * 90)
      cut(c, (q) => { for (let j = 0; j < 6; j++) disc(x + Math.cos(j) * r * 0.55, y + Math.sin(j) * r * 0.45, r * 0.6)(q) }, i % 2 ? '#e9dfc8' : '#d8cab0')
    }
  }
  c.restore()
}
/** Cả cảnh rung khi khói bốc lên, theo phần của khung. */
export const joltAt = (t: number) => (t >= 0 && t < 0.4 ? Math.sin(t * 70) * 0.008 * (1 - t / 0.4) : 0)
