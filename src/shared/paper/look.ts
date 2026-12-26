import { svg } from './paint.ts'
import { OWN_KINDS, type OwnArt, type OwnKind } from './own.ts'
import { personLayers, randomPerson, readPerson, type PersonPart } from './person.ts'
import { propSvg } from './prop.ts'

const FIELD: Record<Exclude<OwnKind, 'thing'>, PersonPart> = { hat: 'hat', mark: 'mark', over: 'over', back: 'back', hold: 'holdRight' }
/** Người mẫu cỡ thường, mặc đơn giản, để thử món. */
export const MANNEQUIN = readPerson({
  build: 'thuong', head: 'tron', ears: 'thuong', nose: 'nho', eyes: 'to', brows: 'thuong', beard: 'khong', mark: 'khong', hair: 'toc-ngan', hat: 'khong', outfit: 'giao-linh', over: 'khong', back: 'khong', shoes: 'hai',
  armLeft: 'buong', armRight: 'buong', holdLeft: 'khong', holdRight: 'khong', skin: 'vua', hairColor: '#3a2723', outfitColor: '#d9c39a', outfitTrim: '#b98a5a', lowerColor: '#8d95a5', shoesColor: '#4a3226',
}, randomPerson(1))
const ID = 'my-look'

/** Hình một món để xem và duyệt: mặc thử lên người mẫu, đồ vật thì đứng riêng. */
export function partLook(art: OwnArt, width: number, grain?: number): string {
  const own = { [ID]: art }
  if (art.kind === 'thing') return propSvg({ thing: ID, own }, width, grain)
  const wear = readPerson({ [FIELD[art.kind]]: ID, ...(art.kind === 'hold' && { armRight: 'cam-ngang' }) }, MANNEQUIN, own)
  const v = personLayers(wear)
  const { look } = OWN_KINDS[art.kind]
  return svg(look, width, Math.round((width * look.h) / look.w), v.under + v.face('tinh-bo', 'closed') + v.over + v.brows('tinh-bo'), grain)
}
