import { baseName } from '../names.ts'
import { ArtError, cleanArt, placeArt } from './art.ts'
import { matchPart } from './match.ts'
import { gatherOwns, keepOwns, ownArt, ownOf, ownThings, type Owns } from './own.ts'
import { n, svg } from './paint.ts'
import { readColor } from './person.ts'
import type { GaitPiece } from '../gait.ts'
import { GAITS, THINGS } from './things.ts'

export interface PropRecipe { thing?: string; color?: string; trim?: string; svg?: string; own?: Owns }
const SIZE = 800
export const PROP_VIEW = { x: -16, y: -16, w: 832, h: 832 }

export function readProp({ thing, color, trim, svg: art, own, ...rest }: PropRecipe, mine: Owns = {}): PropRecipe {
  const pool = gatherOwns(own, undefined, mine)
  const [extra] = Object.keys(rest)
  if (extra) throw new ArtError(`Không có trường "${extra}". Có: thing, color, trim, svg`)
  if (!thing && !art) throw new ArtError('Cần thing (tên món có sẵn) hoặc svg (tự vẽ, khung 800x800)')
  if (thing && !Object.hasOwn({ ...THINGS, ...ownThings(pool) }, thing)) throw new ArtError(`Không có món "${thing}". Xem list_paper_parts nhóm thing, hoặc tự vẽ bằng svg`)
  if (art) cleanArt(art, { w: SIZE, h: SIZE })
  return { ...(thing && { thing }), ...(color && { color: readColor('color', color) }), ...(trim && { trim: readColor('trim', trim) }), ...(art && { svg: art }), ...(thing && keepOwns(pool, [thing])) }
}

/** Món có sẵn được phóng vừa khung vuông; hình tự vẽ nằm trên. */
export const hasGait = ({ thing, own }: PropRecipe) => thing !== undefined && Object.hasOwn(GAITS, thing) && !ownOf(own, thing)
/** `piece`: chỉ vẽ một mảnh của con vật có chân rời. */
export function propSvg({ thing, color, trim, svg: art, own }: PropRecipe, size: number, grain?: number | null, piece?: GaitPiece): string {
  let body = ''
  const known = { ...THINGS, ...ownThings(own) }
  // Hình cũ có thể dùng món mà bộ khung không còn.
  if (thing && Object.hasOwn(known, thing)) {
    const t = known[thing]!
    const [x, y, w, h] = t.box
    const k = 700 / Math.max(w, h)
    const [main, second] = [color ?? t.colors[0], trim ?? t.colors[1]]
    const place = ([left, top]: readonly number[]) => `translate(${n(400 - (left! + w / 2) * k)} ${n(400 - (top! + h / 2) * k)}) scale(${n(k)})`
    const mine = ownOf(own, thing)
    body = mine ? placeArt(ownArt(mine, main, second), place(mine.box)) : `<g transform="${place([x, y])}">${piece ? GAITS[thing]!(main, second)[piece] : t.draw(main, second)}</g>`
  }
  return svg(PROP_VIEW, size, size, body + (art && (!piece || piece === 'than') ? cleanArt(art, { w: SIZE, h: SIZE }) : ''), grain)
}

/** Món khớp với tên, không khớp thì tìm trong mô tả. Không có thì undefined: phải vẽ riêng. */
export function suggestProp(name: string, description = '', mine: Owns = {}): PropRecipe | undefined {
  const known = { ...ownThings(mine), ...THINGS }
  const said = baseName(name.trim()).normalize('NFC').toLowerCase()
  const thing = Object.keys(known).find((id) => known[id]!.name.normalize('NFC').toLowerCase() === said) ?? matchPart(known, name) ?? matchPart(known, description)
  return thing ? { thing, ...keepOwns(mine, [thing]) } : undefined
}
