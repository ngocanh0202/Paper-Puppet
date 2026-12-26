import { isKeyColor, n, toHex } from './paint.ts'

/** Lỗi trong hình do người hoặc AI đưa vào; lời báo nói rõ phải sửa gì. */
export class ArtError extends Error {}

export const MAX_TEXT = 100_000
export const MAX_SHAPES = 400
/** Mỗi tờ giấy là một lần vẽ bóng và viền, nên số tờ quyết định vẽ nhanh hay chậm. */
export const MAX_SHEETS = 24
const MAX_DEPTH = 8
const NUMBER = '[-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][-+]?\\d+)?'
const GEOMETRY: Record<string, string[]> = {
  path: ['d'], circle: ['cx', 'cy', 'r'], ellipse: ['cx', 'cy', 'rx', 'ry'], rect: ['x', 'y', 'width', 'height', 'rx', 'ry'],
  line: ['x1', 'y1', 'x2', 'y2'], polyline: ['points'], polygon: ['points'],
}
const PAINT = ['fill', 'stroke', 'stroke-width', 'opacity', 'transform']
/** Vô hại và không ảnh hưởng tới hình của bộ khung nên bỏ qua thay vì báo lỗi. */
const IGNORED = ['id', 'class', 'xmlns', 'version', 'stroke-linecap', 'stroke-linejoin', 'fill-rule', 'preserveAspectRatio', 'role', 'aria-label']

/** Đọc từng mẩu từ trái sang phải và dừng ở mẩu sai đầu tiên, nên chuỗi dài hay hỏng tới đâu cũng xong ngay. */
function madeOf(value: string, token: string): boolean {
  const next = new RegExp(token, 'y')
  while (next.lastIndex < value.length) if (!next.test(value)) return false
  return true
}
const MAX_SHORT = 300

function numeric(name: string, value: string): string {
  const v = value.trim().replace(/px$/, '')
  if (!new RegExp(`^${NUMBER}$`).test(v) || Math.abs(Number(v)) > 10_000) throw new ArtError(`${name}="${value.slice(0, 30)}" không phải số dùng được`)
  return n(Number(v))
}
function color(name: string, value: string): string {
  if (value.trim() === 'none' || value.trim() === 'transparent') return 'none'
  const hex = toHex(value)
  if (!hex) throw new ArtError(`${name}="${value.slice(0, 30)}" không phải màu dùng được. Ghi mã như #7a4c2e, không dùng gradient hay url()`)
  if (isKeyColor(hex)) throw new ArtError(`Màu ${value} quá gần màu hồng dùng để tách nền. Chọn màu khác`)
  return hex
}
function attribute(name: string, value: string): string {
  if (name !== 'd' && name !== 'points' && value.length > MAX_SHORT) throw new ArtError(`${name} dài quá ${MAX_SHORT} ký tự`)
  if (name === 'fill' || name === 'stroke') return color(name, value)
  if (name === 'd') {
    if (!/^[Mm]/.test(value.trimStart()) || !madeOf(value, `[MmLlHhVvCcSsQqTtAaZz]|[,\\s]+|${NUMBER}`)) throw new ArtError('Thuộc tính d của path có ký tự lạ hoặc không bắt đầu bằng M')
    return value.replace(/\s+/g, ' ').trim()
  }
  if (name === 'points') {
    if (!madeOf(value, `[,\\s]+|${NUMBER}`)) throw new ArtError('Thuộc tính points chỉ được chứa số')
    return value.replace(/\s+/g, ' ').trim()
  }
  if (name === 'transform') {
    if (!new RegExp(`^(?:\\s*(?:translate|rotate|scale|skewX|skewY|matrix)\\(\\s*${NUMBER}(?:[\\s,]+${NUMBER})*\\s*\\)[\\s,]*)+$`).test(value)) throw new ArtError(`transform="${value.slice(0, 40)}" không dùng được`)
    return value.replace(/\s+/g, ' ').trim()
  }
  return numeric(name, value)
}

/** Đọc SVG do người khác viết và viết lại từ đầu, chỉ với hình cơ bản, số và màu. Mỗi `<g>` hay hình ngoài cùng là một tờ giấy. */
export function cleanArt(text: string, frame: { w: number; h: number }): string {
  if (text.length > MAX_TEXT) throw new ArtError(`Hình dài quá ${MAX_TEXT} ký tự. Bớt chi tiết lại`)
  const source = text.trim()
  const tag = /<(\/?)([A-Za-z]+)((?:\s+[\w:-]+\s*=\s*(?:"[^"<>]*"|'[^'<>]*'))*)\s*(\/?)>/y
  const out: string[] = []
  const open: string[] = []
  let shapes = 0
  let sheets = 0
  let fit = ''
  // Viền và bóng nằm ngoài phép phóng, nên dày như nhau dù hình viết theo khung nào.
  const sheetStart = () => `<g filter="url(#own)"><g stroke-linecap="round" stroke-linejoin="round"${fit && ` transform="${fit}"`}>`
  const sheetEnd = () => '</g></g>'
  let pos = 0
  while (pos < source.length) {
    const gap = /\s*/y
    gap.lastIndex = pos
    pos += gap.exec(source)![0].length
    if (pos >= source.length) break
    // Lời ghi chú và dòng khai báo <?xml ?>: bỏ qua.
    const aside = source.startsWith('<!--', pos) ? '-->' : source.startsWith('<?', pos) ? '?>' : undefined
    if (aside) {
      const end = source.indexOf(aside, pos + 2)
      if (end < 0) throw new ArtError(`Thiếu ${aside} để đóng "${source.slice(pos, pos + 20)}"`)
      pos = end + aside.length
      continue
    }
    tag.lastIndex = pos
    const found = tag.exec(source)
    if (!found) throw new ArtError(`Không đọc được SVG ở chỗ "${source.slice(pos, pos + 40)}"`)
    pos = tag.lastIndex
    const [, closing, name, rest, selfClosing] = found as unknown as [string, string, string, string, string]
    if (closing) {
      if (open.pop() !== name) throw new ArtError(`Thẻ </${name}> đóng không đúng chỗ`)
      if (name === 'g') out.push('</g>')
      if (name === 'g' && !open.includes('g')) out.push(sheetEnd())
      continue
    }
    const attrs = new Map([...rest.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((m) => [m[1]!, m[2] ?? m[3] ?? '']))
    if (name === 'svg') {
      if (open.length || out.length) throw new ArtError('Chỉ có một thẻ <svg> ở ngoài cùng')
      const box = attrs.get('viewBox')?.trim().split(/[\s,]+/).map(Number)
      if (box?.length === 4 && box.every(Number.isFinite) && box[2]! > 0 && box[3]! > 0) {
        const k = Math.min(frame.w / box[2]!, frame.h / box[3]!)
        fit = `translate(${n((frame.w - box[2]! * k) / 2 - box[0]! * k)} ${n((frame.h - box[3]! * k) / 2 - box[1]! * k)}) scale(${n(k)})`
      }
      if (!selfClosing) open.push(name)
      continue
    }
    if (name !== 'g' && !Object.hasOwn(GEOMETRY, name)) throw new ArtError(`Thẻ <${name}> không dùng được. Chỉ dùng g, ${Object.keys(GEOMETRY).join(', ')}`)
    const allowed = name === 'g' ? PAINT : [...GEOMETRY[name]!, ...PAINT]
    let clean = ''
    for (const [key, value] of attrs) {
      if (IGNORED.includes(key)) continue
      if (!allowed.includes(key)) throw new ArtError(`Thuộc tính ${key} của <${name}> không dùng được. Dùng ${allowed.join(', ')}`)
      clean += ` ${key}="${attribute(key, value)}"`
    }
    const outermost = !open.includes('g')
    if (outermost && !(name === 'g' && selfClosing) && ++sheets > MAX_SHEETS) throw new ArtError(`Nhiều quá ${MAX_SHEETS} tờ giấy. Gom các hình cùng lớp vào một <g>`)
    if (name === 'g') {
      if (selfClosing) continue
      if (open.length >= MAX_DEPTH) throw new ArtError('Các thẻ <g> lồng nhau quá sâu')
      open.push(name)
      out.push(outermost ? `${sheetStart()}<g${clean}>` : `<g${clean}>`)
      continue
    }
    if (++shapes > MAX_SHAPES) throw new ArtError(`Nhiều quá ${MAX_SHAPES} hình. Bớt chi tiết lại`)
    const shape = `<${name}${clean}/>`
    out.push(outermost ? `${sheetStart()}${shape}${sheetEnd()}` : shape)
    if (!selfClosing) open.push(name)
  }
  if (open.length) throw new ArtError(`Thẻ <${open.at(-1)}> chưa đóng`)
  if (!shapes) throw new ArtError('SVG chưa có hình nào')
  return out.join('')
}

/** Số tờ giấy của một hình đã lọc. */
/** Dời và phóng hình đã lọc mà viền giấy với bóng vẫn dày như cũ. */
export const placeArt = (clean: string, place: string) => clean.replace(/(<g filter="url\(#own\)"><g stroke-linecap="round" stroke-linejoin="round")(?: transform="([^"]*)")?>/g, (_, open, fit) => `${open} transform="${place}${fit ? ` ${fit}` : ''}">`)
export const countSheets = (clean: string) => clean.split('url(#own)').length - 1
