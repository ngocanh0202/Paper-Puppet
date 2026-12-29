/**
 * Số ký tự tối đa của một lần trả lời. Nhiều agent cắt bớt kết quả dài mà không nói,
 * nên chia sẵn thành trang và ghi rõ còn bao nhiêu.
 */
export const LIMIT = 16_000
/** Trường ngắn (rev, tên...) lặp lại ở mọi trang. */
const SMALL = 300

const size = (value: unknown) => JSON.stringify(value)?.length ?? 0
const isBox = (value: unknown): value is object => typeof value === 'object' && value !== null

/** Xếp lần lượt vào từng trang, đầy thì sang trang mới. */
function pack<T>(items: T[], limit: number, sizeOf: (item: T) => number): T[][] {
  const pages: T[][] = []
  let used = Infinity
  for (const item of items) {
    const more = sizeOf(item) + 1
    if (used + more > limit) { pages.push([]); used = 0 }
    pages.at(-1)!.push(item)
    used += more
  }
  return pages
}

function split(value: unknown, limit: number): unknown[] {
  if (typeof value === 'string' && size(value) > limit) return splitText(value, limit)
  if (!isBox(value) || size(value) <= limit) return [value]
  // Chừa chỗ cho id và dấu ngoặc của mục bọc ngoài.
  const inner = Math.max(1000, limit - 2 * SMALL)
  if (Array.isArray(value)) return pack(value.flatMap((item) => split(item, inner)), limit, size)
  const entries = Object.entries(value)
  let head = entries.filter(([, v]) => size(v) <= SMALL)
  if (size(head) > limit / 4) head = []
  const kept = new Set(head.map(([k]) => k))
  const room = Math.max(1000, limit - size(head))
  const rest = entries.filter(([k]) => !kept.has(k)).flatMap(([k, v]) => split(v, room - SMALL).map((part) => [k, part] as [string, unknown]))
  // Hai phần của cùng một khóa không nằm chung một trang được.
  return pack(rest, room, size).flatMap((page) => {
    const out: Record<string, unknown>[] = [{}]
    for (const [k, part] of page) {
      if (k in out.at(-1)!) out.push({})
      out.at(-1)![k] = part
    }
    return out
  }).map((part) => ({ ...Object.fromEntries(head), ...part }))
}

const splitText = (text: string, limit = LIMIT): string[] => {
  const pieces = text.split(/\n(?=#{1,4} )/).flatMap((piece) => (piece.length <= limit ? [piece] : pack(piece.split('\n'), limit, (l) => l.length).map((l) => l.join('\n'))))
  return pack(pieces, limit, (p) => p.length).map((p) => p.join('\n'))
}

const noteOf = (page: number, pages: number) => (page < pages
  ? `Còn ${pages - page} trang. Gọi lại đúng công cụ này với page: ${page + 1} rồi mới kết luận; mục không thấy ở đây nằm ở trang khác.`
  : 'Đây là trang cuối.')

export function paged(value: unknown, page = 1): unknown {
  const isText = typeof value === 'string'
  const pages = isText ? (value.length <= LIMIT ? [value] : splitText(value)) : split(value, LIMIT)
  if (page > pages.length) throw new Error(`Kết quả này chỉ có ${pages.length} trang`)
  const part = pages[page - 1]
  if (pages.length === 1) return part
  const note = noteOf(page, pages.length)
  if (isText) return `[trang ${page}/${pages.length}. ${note}]\n${part as string}`
  const paging = { page, pages: pages.length, note }
  return Array.isArray(part) ? { paging, items: part } : { paging, ...(part as object) }
}
