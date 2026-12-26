import { BUILDS, type Build } from './body.ts'
import { n } from './paint.ts'

type Point = [x: number, y: number]
type Matrix = [a: number, b: number, c: number, d: number, e: number, f: number]
const PLAIN: Matrix = [1, 0, 0, 1, 0, 0]
const apply = ([a, b, c, d, e, f]: Matrix, [x, y]: Point): Point => [a * x + c * y + e, b * x + d * y + f]
const times = (m: Matrix, [a, b, c, d, e, f]: Matrix): Matrix => [m[0] * a + m[2] * b, m[1] * a + m[3] * b, m[0] * c + m[2] * d, m[1] * c + m[3] * d, ...apply(m, [e, f])]
const NUMBER = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g
const numbers = (s: string) => (s.match(NUMBER) ?? []).map(Number)

function transformOf(text: string): Matrix {
  let m = PLAIN
  for (const [, name, inner] of text.matchAll(/(\w+)\(([^)]*)\)/g)) {
    const v = numbers(inner!)
    const [a = 0, b, c = 0] = v
    const turn = (a * Math.PI) / 180
    if (name === 'translate') m = times(m, [1, 0, 0, 1, a, b ?? 0])
    else if (name === 'scale') m = times(m, [a, 0, 0, b ?? a, 0, 0])
    else if (name === 'rotate') m = times(times(times(m, [1, 0, 0, 1, b ?? 0, c]), [Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn), 0, 0]), [1, 0, 0, 1, -(b ?? 0), -c])
    else if (name === 'skewX') m = times(m, [1, 0, Math.tan(turn), 1, 0, 0])
    else if (name === 'skewY') m = times(m, [1, Math.tan(turn), 0, 1, 0, 0])
    else if (name === 'matrix' && v.length === 6) m = times(m, v as Matrix)
  }
  return m
}

/** Mỗi đoạn dài chừng này thì chấm một điểm: đủ mịn để uốn mà không dài dòng. Số đoạn chẵn để luôn có điểm ở đỉnh cung. */
const STEP = 14
const MAX_STEPS = 40
const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** Đường vẽ đổi thành các chuỗi điểm. Đủ mọi lệnh của SVG, kể cả viết tắt và tọa độ tương đối. */
function trace(d: string, toPage: (p: Point) => Point): { points: Point[]; closed: boolean }[] {
  const runs: { points: Point[]; closed: boolean }[] = []
  let [at, start, control]: [Point, Point, Point] = [[0, 0], [0, 0], [0, 0]]
  let last = ''
  let run: Point[] = []
  const begin = () => { run = [at]; runs.push({ points: run, closed: false }) }
  const curve = (length: number, f: (t: number) => Point, end: Point) => {
    if (!run.length) begin()
    const steps = Math.min(MAX_STEPS, Math.max(1, Math.ceil(length / STEP / 2)) * 2)
    for (let i = 1; i < steps; i++) run.push(f(i / steps))
    run.push(end)
    at = end
  }
  const seen = (...p: Point[]) => p.slice(1).reduce((sum, q, i) => sum + distance(toPage(p[i]!), toPage(q)), 0)
  const mix = (points: Point[], weights: number[]): Point => [0, 1].map((k) => points.reduce((sum, p, i) => sum + p[k]! * weights[i]!, 0)) as Point
  const lineTo = (to: Point) => { const from = at; curve(seen(from, to), (t) => mix([from, to], [1 - t, t]), to) }
  for (const [, command, rest] of d.matchAll(/([MmLlHhVvCcSsQqTtAaZz])([^MmLlHhVvCcSsQqTtAaZz]*)/g)) {
    const kind = command!.toUpperCase()
    const relative = command !== kind
    const size = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 }[kind]!
    if (kind === 'Z') {
      if (run.length) { lineTo(start); runs.at(-1)!.closed = true }
      run = []
      last = kind
      continue
    }
    // Hai cờ của cung tròn được phép viết dính vào số sau: "0 01100 0".
    const spaced = kind === 'A' ? rest!.replace(new RegExp(`(${NUMBER.source}[\\s,]*)(${NUMBER.source}[\\s,]*)(${NUMBER.source}[\\s,]*)([01])[\\s,]*([01])[\\s,]*(${NUMBER.source}[\\s,]*)(${NUMBER.source}[\\s,]*)`, 'g'), '$1 $2 $3 $4 $5 $6 $7 ') : rest!
    const args = numbers(spaced)
    for (let i = 0; i + size <= args.length; i += size) {
      const v = args.slice(i, i + size)
      const [ox, oy] = relative ? at : [0, 0]
      const point = (k: number): Point => [v[k]! + ox, v[k + 1]! + oy]
      const from = at
      const mirrored: Point = [2 * at[0] - control[0], 2 * at[1] - control[1]]
      if (kind === 'M' && i === 0) { at = point(0); start = at; begin() }
      else if (kind === 'M' || kind === 'L') lineTo(point(0))
      else if (kind === 'H') lineTo([v[0]! + ox, at[1]])
      else if (kind === 'V') lineTo([at[0], v[0]! + oy])
      else if (kind === 'C' || kind === 'S') {
        const a = kind === 'C' ? point(0) : 'CS'.includes(last) && last ? mirrored : at
        const [b, to] = [point(size - 4), point(size - 2)]
        curve(seen(from, a, b, to), (t) => mix([from, a, b, to], [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3]), to)
        control = b
      } else if (kind === 'Q' || kind === 'T') {
        const a = kind === 'Q' ? point(0) : 'QT'.includes(last) && last ? mirrored : at
        const to = point(size - 2)
        curve(seen(from, a, to), (t) => mix([from, a, to], [(1 - t) ** 2, 2 * t * (1 - t), t * t]), to)
        control = a
      } else {
        const to = point(5)
        const arc = arcOf(from, v as [number, number, number, number, number], to)
        if (arc) curve(seen(from, arc(0.25), arc(0.5), arc(0.75), to), arc, to)
        else lineTo(to)
      }
      last = kind
    }
  }
  return runs.filter((r) => r.points.length > 1)
}

/** Cung tròn đi từ điểm này tới điểm kia, theo cách tính trong chuẩn SVG. */
function arcOf(from: Point, [w, h, tilt, large, sweep]: [number, number, number, number, number], to: Point): ((t: number) => Point) | undefined {
  let [rx, ry] = [Math.abs(w), Math.abs(h)]
  if (!rx || !ry || distance(from, to) === 0) return undefined
  const phi = (tilt * Math.PI) / 180
  const [cos, sin] = [Math.cos(phi), Math.sin(phi)]
  const [dx, dy] = [(from[0] - to[0]) / 2, (from[1] - to[1]) / 2]
  const [x, y] = [cos * dx + sin * dy, -sin * dx + cos * dy]
  const grow = Math.sqrt(Math.max(1, (x / rx) ** 2 + (y / ry) ** 2))
  rx *= grow
  ry *= grow
  const under = (rx * y) ** 2 + (ry * x) ** 2
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, ((rx * ry) ** 2 - under) / under))
  const [cx, cy] = [(k * rx * y) / ry, (-k * ry * x) / rx]
  const first = Math.atan2((y - cy) / ry, (x - cx) / rx)
  let turn = Math.atan2((-y - cy) / ry, (-x - cx) / rx) - first
  if (sweep && turn < 0) turn += 2 * Math.PI
  if (!sweep && turn > 0) turn -= 2 * Math.PI
  const middle: Point = [cos * cx - sin * cy + (from[0] + to[0]) / 2, sin * cx + cos * cy + (from[1] + to[1]) / 2]
  return (t) => {
    const [u, v] = [rx * Math.cos(first + turn * t), ry * Math.sin(first + turn * t)]
    return [cos * u - sin * v + middle[0], sin * u + cos * v + middle[1]]
  }
}

function outline(name: string, get: (key: string) => string | undefined): string {
  const v = (key: string) => Number(get(key) ?? 0)
  if (name === 'path') return get('d') ?? ''
  if (name === 'line') return `M${v('x1')} ${v('y1')}L${v('x2')} ${v('y2')}`
  if (name === 'polyline' || name === 'polygon') return `M${numbers(get('points') ?? '').join(' ')}${name === 'polygon' ? 'Z' : ''}`
  if (name === 'rect') {
    const [x, y, w, h] = [v('x'), v('y'), v('width'), v('height')]
    const rx = Math.min(w / 2, Number(get('rx') ?? get('ry') ?? 0))
    const ry = Math.min(h / 2, Number(get('ry') ?? get('rx') ?? 0))
    if (!rx || !ry) return `M${x} ${y}H${x + w}V${y + h}H${x}Z`
    const corner = (dx: number, dy: number) => `a${rx} ${ry} 0 0 1 ${dx} ${dy}`
    return `M${x + rx} ${y}H${x + w - rx}${corner(rx, ry)}V${y + h - ry}${corner(-rx, ry)}H${x + rx}${corner(-rx, -ry)}V${y + ry}${corner(rx, -ry)}Z`
  }
  const [rx, ry] = name === 'circle' ? [v('r'), v('r')] : [v('rx'), v('ry')]
  const [cx, cy] = [v('cx'), v('cy')]
  return [[rx, 0], [0, ry], [-rx, 0], [0, -ry], [rx, 0]].map(([x, y], i) => (i ? `A${rx} ${ry} 0 0 1 ${cx + x!} ${cy + y!}` : `M${cx + x!} ${cy + y!}`)).join('') + 'Z'
}

const PAINT = ['stroke-linecap', 'stroke-linejoin', 'paint-order', 'fill', 'stroke', 'opacity']
/** Uốn hình đã qua `cleanArt`: từng điểm được dời riêng, nên bóng, viền giấy và bề dày nét không bị kéo méo. */
export function warpArt(clean: string, move: (x: number, y: number) => Point): string {
  // Bề dày nét được ghi thẳng vào từng hình, vì mỗi hình có thể phóng khác thẻ ngoài.
  const nested: { m: Matrix; width: number; inked: boolean }[] = [{ m: PLAIN, width: 1, inked: false }]
  return clean.replace(/<(\/?)(\w+)([^>]*?)(\/?)>/g, (_, closing: string, name: string, attributes: string) => {
    if (closing) { nested.pop(); return `</${name}>` }
    const outer = nested.at(-1)!
    const all = new Map([...attributes.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1]!, m[2]!]))
    // Khuôn cắt của mắt: thẻ ngoài giữ nguyên, hình bên trong vẫn được dời.
    if (name === 'clipPath') { nested.push(outer); return _ }
    const m = times(outer.m, transformOf(all.get('transform') ?? ''))
    const width = Number(all.get('stroke-width') ?? outer.width)
    const inked = outer.inked || all.has('stroke')
    const keep = (keys: string[]) => keys.map((key) => (all.has(key) ? ` ${key}="${all.get(key)}"` : '')).join('')
    if (name === 'g') {
      nested.push({ m, width, inked })
      return `<g${keep(['clip-path', 'filter', ...PAINT])}>`
    }
    const d = trace(outline(name, (key) => all.get(key)), (p) => apply(m, p)).map(({ points, closed }) =>
      points.map((p, i) => { const [x, y] = move(...apply(m, p)); return `${i ? 'L' : 'M'}${n(x)} ${n(y)}` }).join('') + (closed ? 'Z' : '')).join('')
    return d ? `<path d="${d}"${keep(PAINT)}${inked ? ` stroke-width="${n(width * Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])))}"` : ''}/>` : ''
  })
}

const MIDDLE = 420
const FEET = 1150
const HEM = 1070
/** Gần giữa thân, như cổ áo và hàng cúc, thì giữ nguyên cỡ. */
const CORE = 90
/** Áo vẽ trên người cỡ thường, nới theo vai, eo và gấu của dáng khác. */
export function fitBody(m: Build): (x: number, y: number) => Point {
  const o = BUILDS.thuong!
  const [shoulder, waist, hem] = [m.sh / o.sh, m.w / o.w, m.hem / o.hem]
  const between = (v: number, a: number, b: number) => Math.min(1, Math.max(0, (v - a) / (b - a)))
  return (x, y) => {
    const wide = y < o.belt ? shoulder + (waist - shoulder) * between(y, o.top, o.belt) : waist + (hem - waist) * between(y, o.belt, HEM)
    const dx = x - MIDDLE
    const down = y < o.top ? m.top + y - o.top : y < o.belt ? m.top + (y - o.top) * ((m.belt - m.top) / (o.belt - o.top)) : m.belt + (y - o.belt) * ((FEET - m.belt) / (FEET - o.belt))
    return [MIDDLE + dx * (1 + (wide - 1) * Math.min(1, Math.abs(dx) / CORE)), down]
  }
}
