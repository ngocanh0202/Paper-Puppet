export type Point = [x: number, y: number]
/** Một lần rê chuột: `cut` là mảnh giấy, `pen` là nét vẽ lên mảnh vừa cắt. */
export interface Piece { tool: 'cut' | 'pen'; color: string; d: string }
interface Stroke { tool: Piece['tool']; color: string; points: Point[]; mirror?: number }

const MIN_SIZE = 14
const MAX_POINTS = 90

/** Bỏ bớt điểm sát nhau cho nét gọn và mềm. */
function thin(points: Point[]): Point[] {
  const length = points.reduce((sum, p, i) => (i ? sum + Math.hypot(p[0] - points[i - 1]![0], p[1] - points[i - 1]![1]) : 0), 0)
  const step = Math.max(10, length / MAX_POINTS)
  const kept = [points[0]!]
  for (const p of points) if (Math.hypot(p[0] - kept.at(-1)![0], p[1] - kept.at(-1)![1]) >= step) kept.push(p)
  const last = points.at(-1)!
  if (kept.at(-1) !== last && Math.hypot(last[0] - kept.at(-1)![0], last[1] - kept.at(-1)![1]) > 3) kept.push(last)
  return kept
}
const mid = (a: Point, b: Point) => `${Math.round((a[0] + b[0]) / 2)} ${Math.round((a[1] + b[1]) / 2)}`
/** Đường cong đi giữa các điểm, nên tay run cũng ra nét mềm. */
function closed(points: Point[]): string {
  const next = (i: number) => points[(i + 1) % points.length]!
  return `M${mid(points[0]!, next(0))} ${points.slice(1).map((p, i) => `Q${p[0]} ${p[1]} ${mid(p, next(i + 1))}`).join(' ')} Q${points[0]![0]} ${points[0]![1]} ${mid(points[0]!, next(0))} Z`
}
const open = (points: Point[]) => `M${points[0]!.join(' ')} ${points.slice(1, -1).map((p, i) => `Q${p[0]} ${p[1]} ${mid(p, points[i + 2]!)}`).join(' ')} L${points.at(-1)!.join(' ')}`

export function addPiece(pieces: Piece[], { tool, color, points, mirror }: Stroke): Piece[] {
  const kept = thin(points)
  const [xs, ys] = [kept.map((p) => p[0]), kept.map((p) => p[1])]
  const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))
  if (size < MIN_SIZE || kept.length < (tool === 'cut' ? 3 : 2)) return pieces
  const other = mirror === undefined ? [] : kept.map(([x, y]): Point => [2 * mirror - x, y])
  if (tool === 'cut') return [...pieces, { tool, color, d: closed([...kept, ...other.reverse()]) }]
  return [...pieces, ...[kept, other].filter((p) => p.length).map((p) => ({ tool, color, d: open(p) }))]
}

function sheets(pieces: Piece[]): Piece[][] {
  const all: Piece[][] = []
  for (const piece of pieces) {
    if (piece.tool === 'cut' || !all.length) all.push([piece])
    else all.at(-1)!.push(piece)
  }
  return all
}
export const sheetsOf = (pieces: Piece[]) => sheets(pieces).length
/** Bản vẽ gửi cho server: mỗi mảnh giấy là một `<g>`. */
export const artOf = (pieces: Piece[]) => sheets(pieces).map((sheet) => `<g>${sheet.map(({ tool, color, d }) => (tool === 'cut' ? `<path d="${d}" fill="${color}"/>` : `<path d="${d}" fill="none" stroke="${color}" stroke-width="12"/>`)).join('')}</g>`).join('')
