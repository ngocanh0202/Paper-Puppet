import { RIM, TAU, byHand, chance, clipped, easeBoth, part, poly, spring, type Point } from './cut.ts'
import type { Turn } from './drawFx.ts'
import type { FxName } from './fx.ts'
import type { Context2D, Layers } from './sprite.ts'

/** Hồi tưởng: ba cách chuyển vào quá khứ, ba kiểu hình quá khứ, và bảng thời gian. */
const unit = (w: number, h: number) => Math.min(w, h) / 360
const PAGES = 5

/** Chữ trên các trang năm. "938-934" lật từ năm này về năm kia; một năm thì lật dần tới năm đó; không có năm thì ghi số năm lùi lại. */
export function yearPages(text: string | undefined, back = false): string[] {
  const found = (text?.match(/\d+/g) ?? []).map(Number)
  if (!found.length) return Array.from({ length: PAGES }, (_, i) => `${back ? '+' : '−'}${i + 1}`)
  const [from, to] = found.length > 1 ? [found[0]!, found[1]!] : [found[0]! + PAGES - 1, found[0]!]
  const n = Math.min(PAGES, Math.abs(from - to) + 1)
  const years = Array.from({ length: n }, (_, i) => String(Math.round(from + ((to - from) * i) / Math.max(1, n - 1))))
  return back ? years.reverse() : years
}

/** Hình lắc lư rồi tan sang cảnh kia. */
export function drawWave(c: Context2D, p: number, { width: w, height: h, before, now, layer, t }: Turn): void {
  const u = unit(w, h)
  const force = Math.sin(p * Math.PI) * 17 * u
  const mix = easeBoth(part(p, 0.25, 0.75))
  const wide = w + force * 2.3
  const n = Math.min(h, Math.round(h / Math.max(1, u * 1.5)))
  const sway = (i: number, alpha: number, draw: (on: Context2D) => void) => {
    const page = layer(i, w, h)
    draw(page.getContext('2d')!)
    c.globalAlpha = alpha
    for (let j = 0; j < n; j++) {
      const [y, end] = [Math.floor((j * h) / n), Math.floor(((j + 1) * h) / n)]
      c.drawImage(page as unknown as CanvasImageSource, 0, y, w, end - y, (w - wide) / 2 + Math.sin(y / (21 * u) + byHand(t) * 7) * force, y, wide, end - y)
    }
  }
  c.save()
  if (mix < 1) sway(0, 1, before)
  if (mix > 0) sway(1, mix, now)
  c.globalAlpha = Math.sin(p * Math.PI) * 0.4
  c.fillStyle = '#fff3d0'
  c.fillRect(0, 0, w, h)
  c.restore()
}

/** Các trang ghi năm bay vào chồng lên nhau, rồi cả xấp bay đi. */
export function drawYears(c: Context2D, p: number, { width: w, height: h, before, back, pages, font }: Turn): void {
  const u = unit(w, h)
  const slant = 34 * u
  const reach = w + slant * 3
  if (p < 0.62) before()
  c.save()
  // Trở về hiện tại thì trang bay từ phía bên kia.
  const flip = () => { c.translate(w, 0); c.scale(-1, 1) }
  if (back) flip()
  c.translate(easeBoth(part(p, 0.66, 1)) * (reach + slant), 0)
  pages.forEach((text, i) => {
    const q = easeBoth(part(p, (i * 0.5) / pages.length, (i * 0.5) / pages.length + 0.22))
    if (q <= 0) return
    const edge = q * reach - slant * 1.5
    const tail = edge - w - slant * 4.5
    const sheet = poly([[tail + slant, 0], [edge + slant, 0], [edge - slant, h], [tail - slant, h]])
    c.save()
    c.shadowColor = 'rgba(0,0,0,0.45)'
    c.shadowBlur = 18 * u
    c.fillStyle = i % 2 ? '#f3e2ba' : '#fbf0d4'
    c.beginPath()
    sheet(c)
    c.fill()
    c.restore()
    clipped(c, sheet, () => {
      c.fillStyle = '#b5452f'
      c.fillRect(-w * 1.5, 0, w * 4, h * 0.13)
      c.translate(edge - w - slant * 1.5, 0)
      if (back) flip()
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.fillStyle = '#fff3d8'
      c.font = `700 ${22 * u}px "${font}", sans-serif`
      c.fillText('Năm', w / 2, h * 0.068)
      c.fillStyle = '#3a2415'
      const px = Math.min(150 * u, (w * 0.8) / (Math.max(3, text.length) * 0.62))
      c.font = `700 ${px}px "${font}", sans-serif`
      c.fillText(text, w / 2, h * 0.55)
    })
  })
  c.restore()
}

/** Quá khứ nằm trong lỗ cháy: vào thì lỗ loang ra, trở về thì lỗ khép lại. */
export function drawBurn(c: Context2D, p: number, { width: w, height: h, before, now, back, t }: Turn): void {
  const u = unit(w, h)
  const r = easeBoth(back ? 1 - p : p) * Math.hypot(w, h) * 0.74
  const [x, y] = [w / 2, h * 0.48]
  if (!back) before()
  if (r < 2) return
  const hole = (extra: number) => poly(Array.from({ length: 72 }, (_, i): Point => {
    const a = (i / 72) * TAU
    const long = r * (1 + (chance(i) - 0.5) * 0.13 + Math.sin(a * 3 + 1) * 0.09 + Math.sin(a * 7) * 0.05) + extra * u
    return [x + Math.cos(a) * long, y + Math.sin(a) * long]
  }))
  c.save()
  for (const [extra, color] of [[30, 'rgba(80,42,14,0.35)'], [19, 'rgba(48,22,8,0.75)'], [10, '#1b0c05'], [4.5, '#e5611f'], [1.8, '#ffd46a']] as const) {
    c.fillStyle = color
    c.beginPath()
    hole(extra)(c)
    c.fill()
  }
  c.restore()
  clipped(c, hole(0), () => (back ? before() : now()))
  c.save()
  for (let i = 0; i < 26; i++) {
    const a = chance(i + 40) * TAU
    const life = (byHand(t) * 1.5 + chance(i)) % 1
    const far = r * (1 + life * 0.12) + 8 * u
    c.fillStyle = i % 2 ? `rgba(255,170,60,${1 - life})` : `rgba(70,35,15,${1 - life})`
    c.fillRect(x + Math.cos(a) * far, y + Math.sin(a) * far - life * 60 * u, 3 * u, 3 * u)
  }
  c.restore()
}

/** Tờ giấy ố: nhân lên hình thì hình ngả nâu, có vết ố và tối dần ở mép. Vẽ một lần rồi giữ lại. */
function agedSheet(c: Context2D, w: number, h: number): void {
  const u = unit(w, h)
  c.fillStyle = '#f6d9a2'
  c.fillRect(0, 0, w, h)
  for (let i = 0; i < 7; i++) {
    const [x, y, r] = [chance(i + 3) * w, chance(i + 9) * h, (40 + chance(i) * 90) * u]
    const stain = c.createRadialGradient(x, y, r * 0.2, x, y, r)
    stain.addColorStop(0, 'rgba(176,120,58,0.1)')
    stain.addColorStop(0.86, 'rgba(150,95,40,0.26)')
    stain.addColorStop(1, 'rgba(150,95,40,0)')
    c.fillStyle = stain
    c.fillRect(x - r, y - r, r * 2, r * 2)
  }
  const edge = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.38, w / 2, h / 2, Math.hypot(w, h) * 0.55)
  edge.addColorStop(0, 'rgba(90,50,18,0)')
  edge.addColorStop(1, 'rgba(74,38,12,0.5)')
  c.fillStyle = edge
  c.fillRect(0, 0, w, h)
}
function age(c: Context2D, w: number, h: number, t: number, layer: Layers): void {
  const u = unit(w, h)
  c.save()
  c.globalCompositeOperation = 'saturation'
  c.fillStyle = 'rgba(128,128,128,0.82)'
  c.fillRect(0, 0, w, h)
  c.globalCompositeOperation = 'screen'
  c.fillStyle = 'rgba(255,236,200,0.26)'
  c.fillRect(0, 0, w, h)
  c.globalCompositeOperation = 'multiply'
  c.drawImage(layer('aged', w, h, agedSheet) as unknown as CanvasImageSource, 0, 0)
  c.restore()
  // Vài vết xước và bụi, đổi chỗ 8 lần một giây.
  const s = Math.floor(t * 8 + 1e-6)
  c.save()
  c.lineWidth = 1.3 * u
  c.strokeStyle = 'rgba(255,246,220,0.4)'
  for (let i = 0; i < 3; i++) {
    const [x, y] = [chance(s * 7 + i * 3) * w, chance(s + i) * h * 0.6]
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(x + (chance(s + i * 5) - 0.5) * 8 * u, y + (60 + chance(i + s) * 140) * u)
    c.stroke()
  }
  c.fillStyle = 'rgba(60,32,10,0.5)'
  for (let i = 0; i < 6; i++) {
    c.beginPath()
    c.arc(chance(s * 3 + i) * w, chance(s * 5 + i * 7) * h, (0.8 + chance(i + s) * 1.8) * u, 0, TAU)
    c.fill()
  }
  c.restore()
}
function folds(c: Context2D, w: number, h: number): void {
  const u = unit(w, h)
  c.save()
  c.lineWidth = 1.8 * u
  for (const [x1, y1, x2, y2] of [[w * 0.335, 0, w * 0.325, h], [w * 0.668, 0, w * 0.675, h], [0, h * 0.51, w, h * 0.495]] as const) {
    for (const [shift, color] of [[0, 'rgba(70,38,12,0.34)'], [1.8 * u, 'rgba(255,246,220,0.5)']] as const) {
      c.strokeStyle = color
      c.beginPath()
      c.moveTo(x1 + shift, y1 + shift)
      c.lineTo(x2 + shift, y2 + shift)
      c.stroke()
    }
  }
  c.restore()
}

/** Tấm ảnh trên trang album: khung dọc thì bỏ bớt phần trên và dưới, là chỗ giao diện Shorts che. */
const photo = (w: number, h: number) => (h > w ? { k: 0.9, top: 0.09, bottom: 0.87, y: 0.46 } : { k: 0.84, top: 0, bottom: 1, y: 0.5 })
const LEAN = -0.018
function albumPage(c: Context2D, w: number, h: number): void {
  const u = unit(w, h)
  const { k, top, bottom, y } = photo(w, h)
  c.fillStyle = '#3d2a1d'
  c.fillRect(0, 0, w, h)
  for (let i = 0; i < 260; i++) {
    c.fillStyle = i % 2 ? 'rgba(255,230,190,0.05)' : 'rgba(0,0,0,0.09)'
    c.fillRect(chance(i) * w, chance(i + 500) * h, (8 + chance(i + 9) * 50) * u, 1.4 * u)
  }
  c.save()
  c.translate(w / 2, h * y)
  c.rotate(LEAN)
  const [a, b] = [(w * k) / 2 + 11 * u, (h * k * (bottom - top)) / 2 + 11 * u]
  c.shadowColor = 'rgba(0,0,0,0.55)'
  c.shadowBlur = 16 * u
  c.shadowOffsetY = 7 * u
  c.fillStyle = '#f3e8cf'
  // Viền răng cưa: một dãy nửa hình tròn chạy quanh.
  c.beginPath()
  const [nx, ny] = [Math.round(a / (5 * u)), Math.round(b / (5 * u))]
  const [dx, dy] = [a / nx, b / ny]
  c.moveTo(-a, -b)
  for (let i = 0; i < nx; i++) c.arc(-a + dx * (2 * i + 1), -b, dx * 0.92, Math.PI, 0)
  for (let i = 0; i < ny; i++) c.arc(a, -b + dy * (2 * i + 1), dy * 0.92, -Math.PI / 2, Math.PI / 2)
  for (let i = nx - 1; i >= 0; i--) c.arc(-a + dx * (2 * i + 1), b, dx * 0.92, 0, Math.PI)
  for (let i = ny - 1; i >= 0; i--) c.arc(-a, -b + dy * (2 * i + 1), dy * 0.92, Math.PI / 2, Math.PI * 1.5)
  c.closePath()
  c.fill()
  c.restore()
}

/** Các phần của một cảnh, để mỗi kiểu quá khứ xếp lại theo ý mình. */
export interface Parts { back: (on: Context2D) => void; puppets: (on: Context2D) => void; front: (on: Context2D) => void }
/** Vẽ cả cảnh theo kiểu quá khứ. */
export function drawPast(c: Context2D, name: FxName, t: number, w: number, h: number, { back, puppets, front }: Parts, layer: Layers): void {
  const u = unit(w, h)
  const all = () => { back(c); puppets(c); front(c) }
  if (name === 'giay-o') {
    all()
    age(c, w, h, t, layer)
    folds(c, w, h)
  } else if (name === 'trang-album') {
    const { k, top, bottom, y } = photo(w, h)
    c.drawImage(layer('album', w, h, albumPage) as unknown as CanvasImageSource, 0, 0)
    c.save()
    c.translate(w / 2, h * y)
    c.rotate(LEAN)
    c.save()
    c.scale(k, k)
    c.translate(-w / 2, (-h * (top + bottom)) / 2)
    clipped(c, poly([[0, h * top], [w, h * top], [w, h * bottom], [0, h * bottom]]), () => {
      all()
      age(c, w, h, t, layer)
    })
    c.restore()
    // Bốn góc giữ ảnh.
    const [a, b, long] = [(w * k) / 2 + 16 * u, (h * k * (bottom - top)) / 2 + 16 * u, 40 * u]
    c.fillStyle = '#1d130c'
    for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
      c.beginPath()
      poly([[sx * a, sy * b], [sx * (a - long), sy * b], [sx * a, sy * (b - long)]])(c)
      c.fill()
    }
    c.restore()
  } else {
    back(c)
    c.save()
    c.globalCompositeOperation = 'saturation'
    c.fillStyle = '#808080'
    c.fillRect(0, 0, w, h)
    c.globalCompositeOperation = 'screen'
    c.fillStyle = 'rgba(255,196,100,0.34)'
    c.fillRect(0, 0, w, h)
    c.globalCompositeOperation = 'multiply'
    // Ánh đèn dầu lung linh rất nhẹ.
    const flicker = 1 + Math.sin(byHand(t) * 9) * 0.02 + Math.sin(byHand(t) * 5.3) * 0.02
    const glow = c.createRadialGradient(w / 2, h * 0.45, 0, w / 2, h * 0.45, Math.hypot(w, h) * 0.56 * flicker)
    glow.addColorStop(0, '#ffdf92')
    glow.addColorStop(0.45, '#ee9f45')
    glow.addColorStop(1, '#4c1c0c')
    c.fillStyle = glow
    c.fillRect(0, 0, w, h)
    c.restore()
    const page = layer(2, w, h)
    const on = page.getContext('2d')!
    puppets(on)
    on.save()
    on.globalCompositeOperation = 'source-in'
    on.fillStyle = '#1c0d07'
    on.fillRect(0, 0, w, h)
    on.restore()
    c.save()
    c.globalAlpha = 0.25
    c.drawImage(page as unknown as CanvasImageSource, 7 * u, 4 * u)
    c.globalAlpha = 1
    c.drawImage(page as unknown as CanvasImageSource, 0, 0)
    c.restore()
    front(c)
  }
}

/** Tấm bảng giấy thả xuống từ mép trên, `top` là mép trên của vùng an toàn. */
export function drawSign(c: Context2D, text: string, t: number, seconds: number, w: number, h: number, top: number, font: string): void {
  const u = unit(w, h)
  const drop = spring(part(t, 0, Math.min(0.45, seconds * 0.3))) * (1 - easeBoth(part(t, seconds - Math.min(0.35, seconds * 0.2), seconds)))
  if (drop <= 0.001) return
  const px = (h > w ? 27 : 29) * u
  const high = 56 * u
  const y = Math.max(top * h, 18 * u)
  c.save()
  c.font = `700 ${px}px "${font}", sans-serif`
  const wide = c.measureText(text).width + 46 * u
  const k = Math.min(1, (w * 0.8) / wide)
  c.translate(w / 2, (drop - 1) * (y + high + 20 * u))
  c.rotate(Math.sin(byHand(t) * 4) * 0.05 * Math.exp(-t * 0.8))
  c.strokeStyle = '#4a2f1a'
  c.lineWidth = 3 * u
  for (const side of [-1, 1]) {
    c.beginPath()
    c.moveTo(side * wide * k * 0.36, -h)
    c.lineTo(side * wide * k * 0.36, y + 8 * u)
    c.stroke()
  }
  c.translate(0, y + high / 2)
  c.scale(k, k)
  const board = (extra: number) => {
    const [a, b] = [wide / 2 + extra * u, high / 2 + extra * u]
    c.beginPath()
    poly([[-a, -b + 2 * u], [-a * 0.3, -b - 2 * u], [a * 0.5, -b + u], [a, -b - u], [a - 2 * u, b], [a * 0.2, b + 3 * u], [-a * 0.6, b], [-a + 3 * u, b + 2 * u]])(c)
    c.fill()
  }
  c.save()
  c.translate(3 * u, 5 * u)
  c.fillStyle = 'rgba(0,0,0,0.3)'
  board(4)
  c.restore()
  c.fillStyle = RIM
  board(4)
  c.fillStyle = '#b5452f'
  board(0)
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillStyle = '#fff3d8'
  c.fillText(text, 0, px * 0.04)
  c.restore()
}
