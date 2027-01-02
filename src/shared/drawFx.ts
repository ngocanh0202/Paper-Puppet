import { RIM, TAU, box, byHand, chance, clipped, cut, disc, easeBoth, easeOut, part, poly, spring, type Point, type Shape } from './cut.ts'
import { drawBurn, drawWave, drawYears } from './drawPast.ts'
import type { FxName, StrikeName } from './fx.ts'
import type { Context2D, Layers } from './sprite.ts'

/** Các hiệu ứng cắt giấy, vẽ thẳng bằng nét nên không cần file hình. Cùng giờ luôn cho cùng hình. */
export interface Turn {
  width: number; height: number
  /** Vẽ khung cuối của cảnh trước, hoặc cảnh mới, lên khung chính hay một tờ phụ. */
  before: (on?: Context2D) => void
  now: (on?: Context2D) => void
  layer: Layers
  /** Đang từ quá khứ trở về hiện tại: chạy ngược. */
  back: boolean
  /** Chữ trên các trang năm. */
  pages: string[]
  /** Giây tính từ đầu chuyển cảnh. */
  t: number
  font: string
  /** Chỗ lỗ tròn khép vào: khuôn mặt ở cảnh trước. */
  focus: { x: number; y: number }
}
/** Chuyển cảnh ở mức `p` (0-1). Cảnh mới đã được vẽ sẵn bên dưới. */
export function drawTurn(c: Context2D, name: FxName, p: number, turn: Turn): void {
  const { width: w, height: h, before, focus } = turn
  if (name === 'gon-song') return drawWave(c, p, turn)
  if (name === 'lat-nam') return drawYears(c, p, turn)
  if (name === 'chay-giay') return drawBurn(c, p, turn)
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
    if (name === 'man-giay') return curtain(c, k, w, h, u)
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

/** Hai cánh màn đã khép `k` phần (1 là kín). */
function curtain(c: Context2D, k: number, w: number, h: number, u: number): void {
  for (const side of [-1, 1]) {
    const reach = (w / 2 + 30 * u) * easeBoth(k)
    const [x, far] = side < 0 ? [reach - 30 * u, -60 * u] : [w + 30 * u - reach, w + 60 * u]
    const teeth = Array.from({ length: 13 }, (_, i): Point => [x - side * (i % 2 ? 14 * u : 0), -20 * u + (i * (h + 40 * u)) / 12])
    cut(c, poly([[far, -20 * u], ...teeth, [far, h + 20 * u]]), side < 0 ? '#b5452f' : '#a53c29', 4 * u, 6 * u)
  }
}

/** Lửa phun từ miệng con vật: `x`, `y` là miệng, `dir` là phía phun, `size` là chiều dài. */
export function drawFire(c: Context2D, t: number, seconds: number, { x, y, dir, size }: { x: number; y: number; dir: 1 | -1; size: number }): void {
  const s = Math.floor(t * 9 + 1e-6)
  const long = easeOut(part(t, 0, 0.35)) * (1 - easeBoth(part(t, seconds - 0.3, seconds)))
  if (long <= 0) return
  c.save()
  c.translate(x, y)
  c.scale((dir * size) / 100, size / 100)
  // Hơi chúc xuống, về phía người đứng trước nó.
  c.rotate(0.2)
  const tongue = (k: number, i: number): Shape => {
    const [l, h] = [100 * long * k, 30 * k * (0.5 + 0.5 * long)]
    const wag = (n: number) => 1 + (chance(s * 7 + n + i * 31) - 0.5) * 0.34
    return (p) => {
      p.moveTo(0, -2.5)
      p.quadraticCurveTo(l * 0.25, -h * 0.35, l * 0.42, -h * 0.75 * wag(1))
      p.quadraticCurveTo(l * 0.5, -h * 0.35, l * 0.62, -h * wag(2))
      p.quadraticCurveTo(l * 0.72, -h * 0.4, l * 0.88, -h * 0.6 * wag(3))
      p.quadraticCurveTo(l * 0.86, -h * 0.2, l * wag(4), h * 0.05)
      p.quadraticCurveTo(l * 0.85, h * 0.25, l * 0.84, h * 0.65 * wag(5))
      p.quadraticCurveTo(l * 0.66, h * 0.45, l * 0.55, h * 0.95 * wag(6))
      p.quadraticCurveTo(l * 0.4, h * 0.4, 0, 2.5)
      p.closePath()
    }
  }
  for (const [i, [k, color]] of ([[1, '#e8712a'], [0.76, '#f2a93b'], [0.5, '#fbe08a']] as const).entries()) cut(c, tongue(k, i), color, i ? 0 : 0.8, i ? 0 : 1)
  c.restore()
}

/** Mưa, lá, chớp phủ cả khung. `t` là giây của cảnh với mưa và lá, để cắt khối ra vẫn rơi liền mạch; với chớp là giây của khối. */
export function drawCover(c: Context2D, name: FxName, t: number, width: number, height: number): void {
  const u = Math.min(width, height) / 360
  const [w, h] = [width / u, height / u]
  const crowd = (w * h) / (640 * 360)
  const s = byHand(t)
  c.save()
  c.scale(u, u)
  if (name === 'khep-man') curtain(c, part(t, 0, 1.1), w, h, 1)
  else if (name === 'mua') {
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
  } else if (name === 'mo-hoi') {
    c.scale(size / 100, size / 100)
    // Ba giọt lăn lệch nhau, giọt to nhất ở thái dương.
    for (const [x, y, r, late] of [[34, -84, 7, 0], [38, -65, 4.5, 0.18], [-34, -80, 5.5, 0.3]] as const) {
      const k = grown(t, seconds, late)
      if (k <= 0) continue
      const slide = 14 * part(s, late + 0.3, seconds)
      c.save()
      c.translate(x, y + slide)
      c.scale(k, k)
      cut(c, (p) => {
        p.moveTo(0, -r * 1.9)
        p.quadraticCurveTo(r * 1.25, -r * 0.2, r, r * 0.35)
        p.arc(0, r * 0.35, r, 0, Math.PI)
        p.quadraticCurveTo(-r * 1.25, -r * 0.2, 0, -r * 1.9)
        p.closePath()
      }, '#8fcbe0', 1.6, 1.6)
      c.restore()
    }
  } else if (name === 'bang-gac') {
    c.scale(size / 100, size / 100)
    c.translate(24, -96)
    c.rotate(0.35)
    for (const turn of [0, Math.PI / 2]) {
      c.save()
      c.rotate(turn)
      cut(c, box(-15, -4.5, 30, 9), '#f7f1e1', 1.2, 1.6)
      c.restore()
    }
  } else if (name === 'xi-khoi') {
    c.scale(size / 100, size / 100)
    // Hai bên tai thay nhau phì ra từng cụm.
    for (const side of [-1, 1]) for (let i = 0; i < 2; i++) {
      const beat = s / 0.9 + (side > 0 ? 0.5 : 0) + i * 0.5
      const p = beat % 1
      const k = grown(t, seconds) * (p < 0.3 ? spring(p / 0.3) : 1 - part(p, 0.6, 1))
      if (k <= 0.05) continue
      c.save()
      c.translate(side * (58 + 26 * easeOut(p)), -84 - 24 * easeOut(p))
      c.scale(side * k, k)
      cut(c, (q) => { for (const [x, y, r] of [[-7, 4, 6], [0, -2, 9], [9, 1, 7], [3, 6, 7]] as const) disc(x, y, r)(q) }, '#f7f1e1', 1.4, 1.8)
      c.restore()
    }
  } else if (name === 'toi-mat') {
    c.scale(size / 100, size / 100)
    const k = shown(t, seconds)
    // Những nét gạch rủ xuống trán, dài ngắn khác nhau.
    c.strokeStyle = `rgba(38,48,74,${0.82 * k})`
    for (let i = 0; i < 9; i++) {
      const x = -26 + i * 6.5
      c.lineWidth = 1.5 + chance(i)
      c.beginPath()
      c.moveTo(x, -108)
      c.lineTo(x + Math.sin(s * 6 + i) * 0.6, -108 + (18 + chance(i + 7) * 15) * k)
      c.stroke()
    }
  } else if (name === 'nuoc-ban') {
    c.scale(size / 100, size / 100)
    const p = part(s, 0, seconds)
    // Vành nước loang ra trên mặt, rồi tan.
    c.lineWidth = 3
    for (const late of [0, 0.18]) {
      const q = part(p, late, 1)
      if (q <= 0 || q >= 1) continue
      c.strokeStyle = `rgba(220,235,242,${0.9 * (1 - q)})`
      c.beginPath()
      c.ellipse(0, 0, 18 + 62 * easeOut(q), 5 + 15 * easeOut(q), 0, 0, TAU)
      c.stroke()
    }
    // Vương miện nước bật lên rồi sụp xuống; lớp sau sẫm, lớp trước nhạt.
    const up = p < 0.22 ? spring(p / 0.22) : 1 - easeBoth(part(p, 0.3, 0.72))
    if (up > 0.04) for (const [wide, high, color, seed] of [[46, 74, '#3f8fb0', 3], [36, 52, '#8fcbe0', 17]] as const) {
      const tongues = 5
      const spread = wide * (0.75 + 0.45 * easeOut(p))
      const at = (i: number, k: number): Point => [((i / tongues) * 2 - 1) * spread * (0.72 + 0.28 * k), -high * up * k]
      cut(c, (o) => {
        o.moveTo(...at(0, 0))
        // Mỗi lưỡi nước vươn lên rồi tròn đầu, giữa hai lưỡi lõm xuống.
        for (let i = 0; i < tongues; i++) {
          const tall = (0.62 + chance(i + seed) * 0.38) * (1 - 0.3 * Math.abs((i * 2 + 1) / tongues - 1))
          const [left, right] = [at(i + 0.18, tall), at(i + 0.82, tall)]
          const lean = ((i * 2 + 1) / tongues - 1) * 12
          o.quadraticCurveTo(at(i + 0.4, 0)[0] + lean * 0.4, left[1] * 0.55, left[0] + lean, left[1])
          o.quadraticCurveTo((left[0] + right[0]) / 2 + lean, left[1] - 9 * up, right[0] + lean, right[1])
          const dip = at(i + 1, i === tongues - 1 ? 0 : 0.26)
          o.quadraticCurveTo(at(i + 0.6, 0)[0] + lean * 0.4, right[1] * 0.55, ...dip)
        }
        o.quadraticCurveTo(0, 16, ...at(0, 0))
        o.closePath()
      }, color, 2, 2)
    }
    // Giọt văng ra mọi phía theo đường ném, rơi lại xuống mặt.
    for (let i = 0; i < 18; i++) {
      const q = part(p, 0.02 + chance(i) * 0.06, 0.72 + chance(i + 3) * 0.28)
      if (q <= 0 || q >= 1) continue
      const side = (i / 17) * 2 - 1
      const reach = side * (78 + chance(i + 5) * 62)
      const high = 62 + chance(i + 9) * 78
      const r = 2.4 + chance(i + 2) * 3.4
      const fall = high * 4 * (1 - 2 * q)
      c.save()
      c.translate(side * 16 + reach * q, -high * 4 * q * (1 - q))
      // Đầu nhọn của giọt ở phía sau đường bay.
      c.rotate(Math.atan2(-fall, reach) - Math.PI / 2)
      cut(c, (o) => {
        o.moveTo(0, -r * 2)
        o.quadraticCurveTo(r * 1.2, -r * 0.2, r, r * 0.35)
        o.arc(0, r * 0.35, r, 0, Math.PI)
        o.quadraticCurveTo(-r * 1.2, -r * 0.2, 0, -r * 2)
        o.closePath()
      }, i % 3 ? '#8fcbe0' : '#dcebf2', 1.4, 1.6)
      c.restore()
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
/** Vệt vung, sao trúng đòn, bụi lúc rơi xuống. `spot` tính bằng điểm ảnh; `t` là giây của đòn. */
export function drawStrike(c: Context2D, name: StrikeName, t: number, { x, y, from, size, dir, hit, landings }: { x: number; y: number; from: number; size: number; dir: number; hit: number; landings: { x: number; y: number; at: number }[] }): void {
  const u = size / 180
  const burst = (px: number, py: number, r: number, n: number, color: string, seed: number) => cut(c, poly(Array.from({ length: n * 2 }, (_, i): Point => {
    const a = (i / (n * 2)) * TAU + seed
    const long = r * (i % 2 ? 0.46 : 0.86 + chance(i + seed * 9) * 0.3)
    return [px + Math.cos(a) * long, py + Math.sin(a) * long]
  })), color, 2.5 * u, 3 * u)
  if (name !== 'don-dam' && name !== 'don-huc' && t > hit - 0.14 && t < hit + 0.2) {
    // Vệt lưỡi: vung từ sau đầu xuống trước mặt, rồi mỏng dần.
    const [head, tail] = [easeOut(part(t, hit - 0.14, hit + 0.02)), part(t, hit, hit + 0.2)]
    const wide = name === 'don-quet' ? 1.45 : 1
    const r = 118 * u * wide
    const angle = (p: number) => -2.2 + p * 2.5
    const arc = Array.from({ length: 13 }, (_, i) => angle(tail + ((head - tail) * i) / 12))
    const at = (a: number, long: number): Point => [from + dir * Math.cos(a) * long, y + 6 * u + Math.sin(a) * long]
    if (head > tail + 0.02) cut(c, poly([...arc.map((a) => at(a, r)), ...arc.toReversed().map((a, i) => at(a, r - 30 * u * Math.sin((Math.PI * i) / 12) * (1 - tail)))]), '#f7f1e1', 2 * u, 3 * u)
  }
  if (t >= hit && t < hit + 0.38) {
    const k = spring(part(t, hit, hit + 0.1)) * (1 - part(t, hit + 0.26, hit + 0.38))
    const seed = Math.floor((t - hit) * 12) * 0.35
    if (k > 0.02) {
      burst(x, y, 50 * u * k, name === 'don-do' ? 7 : 10, name === 'don-do' ? '#dfe7ea' : '#f2b632', seed)
      burst(x, y, 24 * u * k, 8, RIM, seed + 0.2)
    }
  }
  for (const { x: px, y: py, at } of landings) {
    const p = part(t, at, at + 0.5)
    if (p <= 0 || p >= 1) continue
    for (const side of [-1, 1]) for (const i of [0, 1, 2]) cut(c, disc(px + side * (18 + i * 13 + 34 * easeOut(p)) * u, py - (4 + i * 5 * easeOut(p)) * u, (11 - i * 2) * u * (1 - p)), '#e6dcc4', 1.5 * u, 2 * u)
  }
}
export const joltAt = (t: number) => (t >= 0 && t < 0.4 ? Math.sin(t * 70) * 0.008 * (1 - t / 0.4) : 0)
