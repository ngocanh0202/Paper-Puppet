import { n, svg } from './paint.ts'
import { OWN_COLORS, OWN_KINDS, ownArt, type Box, type OwnArt, type OwnKind } from './own.ts'
import { randomPerson, readPerson, type PersonPart, type PersonRecipe } from './person.ts'
import { propSvg } from './prop.ts'
import { DEFAULT_TURN, TURNS, type Turn } from './turn.ts'
import { layersFor } from './turned.ts'
import { warpArt } from './warp.ts'

const FIELD: Record<Exclude<OwnKind, 'thing'>, PersonPart> = { hair: 'hair', outfit: 'outfit', hat: 'hat', mark: 'mark', over: 'over', back: 'back', hold: 'holdRight' }
/** Người mẫu cỡ thường, mặc đơn giản, để thử món. */
export const MANNEQUIN = readPerson({
  build: 'thuong', head: 'tron', ears: 'thuong', nose: 'nho', eyes: 'to', brows: 'thuong', beard: 'khong', mark: 'khong', hair: 'toc-ngan', hat: 'khong', outfit: 'giao-linh', over: 'khong', back: 'khong', shoes: 'hai',
  armLeft: 'buong', armRight: 'buong', holdLeft: 'khong', holdRight: 'khong', skin: 'vua', hairColor: '#3a2723', outfitColor: '#d9c39a', outfitTrim: '#b98a5a', lowerColor: '#8d95a5', shoesColor: '#4a3226',
}, randomPerson(1))
const ID = 'my-look'
/** Người mẫu để vẽ lên: tóc thì đầu trọc, áo thì cởi trần, cho khỏi rối mắt. */
export const modelFor = (kind: OwnKind) => readPerson(kind === 'hair' ? { hair: 'troc' } : kind === 'outfit' ? { outfit: 'coi-tran', lower: 'quan-dai' } : {}, MANNEQUIN)
/** Áo thì mặc thử lên ba dáng khác hẳn nhau, vì app phải nới nó. */
const FITTING = ['thuong', 'map', 'tre-em']
const APART = 640

/** Viền giấy thò ra ngoài hình chừng này. */
const EDGE = 5
/** Khung bao ước lượng để xem ngay lúc đang vẽ; lúc cất thì máy chủ đo lại từ hình thật. */
export function roughBox({ kind, svg: art }: Pick<OwnArt, 'kind' | 'svg'>): Box {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [, d, rest] of warpArt(ownArt({ kind, svg: art }, ...OWN_COLORS), (x, y) => [x, y]).matchAll(/<path d="([^"]*)"([^>]*)/g)) {
    const pad = EDGE + Number(/stroke-width="([\d.]+)"/.exec(rest!)?.[1] ?? 0) / 2
    for (const [, x, y] of d!.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)) {
      left = Math.min(left, Number(x) - pad); right = Math.max(right, Number(x) + pad)
      top = Math.min(top, Number(y) - pad); bottom = Math.max(bottom, Number(y) + pad)
    }
  }
  return right < left ? [0, 0, 800, 800] : [left, top, right - left, bottom - top]
}

/** Mỗi người trong cùng một hình cần khung cắt riêng, không thì mí mắt của người này cắt theo mắt của người kia. */
function ownClips(person: string, i: number): string {
  const ids = new Set([...person.matchAll(/<clipPath id="([^"]+)"/g)].map((m) => m[1]!))
  return person.replace(/(<clipPath id="|clip-path="url\(#)([^")]+)/g, (all, before, id) => (ids.has(id) ? `${before}${id}-${i}` : all))
}

/** Hình một món để xem và duyệt: mặc thử lên người mẫu, đồ vật thì đứng riêng. */
export function partLook(art: OwnArt, width: number, grain?: number): string {
  const own = { [ID]: art }
  if (art.kind === 'thing') return propSvg({ thing: ID, own }, width, grain)
  const wear = readPerson({ [FIELD[art.kind]]: ID, ...(art.kind === 'hold' && { armRight: 'cam-ngang' }) }, MANNEQUIN, own)
  const draw = (q: PersonRecipe, turn?: Turn) => { const v = layersFor(q, turn); return v.under + v.face('tinh-bo', 'closed') + v.over + v.brows('tinh-bo') }
  const one = art.kind === 'outfit' ? { x: 100, y: 60, w: APART, h: 1180 } : OWN_KINDS[art.kind].look
  const row = (art.kind === 'outfit' ? FITTING : [wear.build]).map((build) => draw({ ...wear, build }))
  // Có hình nhìn từ bên thì cho xem luôn lúc quay mặt.
  if (art.side) row.push(draw(wear, TURNS[DEFAULT_TURN]!.turn))
  const look = { ...one, w: one.w * row.length }
  const body = row.map((person, i) => (i ? `<g transform="translate(${n(i * one.w)} 0)">${ownClips(person, i)}</g>` : person)).join('')
  return svg(look, width, Math.round((width * look.h) / look.w), body, grain)
}
