import { hasWord, matchPart } from './paper/match.ts'
import type { Part } from './paper/paint.ts'
import { CHILD, type PersonRecipe } from './paper/person.ts'
import { suggestProp, type PropRecipe } from './paper/prop.ts'
import type { Character, ImageAsset, LibraryItem } from './schema.ts'

/** Cỡ của người và đạo cụ: cao bằng bao nhiêu lần một người lớn. */
export const SIZE_LIMIT = { min: 0.03, max: 4 }
const ADULT = 1
const KID = 0.55
/** Không nhận ra là gì thì cao gần nửa người. */
const UNKNOWN = 0.44

/** Chiều cao thật của các món trong bộ khung giấy, so với một người lớn. */
const THING_SIZES: Record<string, number> = {
  'coc-go': 1, 'coc-bit-sat': 1.1, 'thuyen-nhe': 1.5, 'thuyen-chien': 1.9, be: 0.5, 'giao-dung': 1.05, 'may-ban-da': 1.6, 'dai-bac': 0.6, 'trong-tran': 0.8, chieng: 1, 'lua-trai': 0.5,
  'leu-trai': 1.5, 'nha-tranh': 1.8, 'nha-san': 1.9, dinh: 1.9, 'cung-dien': 1.9, 'cong-thanh': 1.9, 'thap-canh': 1.9, 'hang-rao': 0.6, gieng: 0.6, cau: 0.8,
  'cay-tron': 1.9, 'cay-tre': 1.8, 'cay-dua': 1.9, 'cay-thong': 1.9, 'cay-kho': 1.7, 'cay-dao': 1.6, 'bui-co': 0.35, 'lau-say': 0.9, sen: 0.35, 'da-tang': 0.5, 'dong-rom': 1.1,
  'ghe-tuong': 0.75, 'ngai-vang': 1.1, 'ban-thap': 0.3, 'mam-com': 0.25, giuong: 0.5, ruong: 0.4, 'vai-ruou': 0.5, 'noi-lau': 0.45, 'gia-nen': 0.6, 'binh-phong': 1.1, 'bia-da': 1.2,
  'ban-do': 0.55, 'dong-ho-cat': 0.25, 'xe-bo': 0.8, 'mo-neo': 0.6, 'danh-thiep': 0.2, 'phong-thu': 0.2, 'dong-tien': 0.15, 'bang-ten': 0.9,
  ngua: 1.1, voi: 1.8, trau: 0.85, cho: 0.35, ga: 0.25, heo: 0.4, ho: 0.6, rua: 0.2, rong: 1.6, chim: 0.2, 'ca-lon': 0.3, 'may-tinh': 0.2, 'xe-may': 0.65, 'bang-trang': 1,
  kiem: 0.55, dao: 1, giao: 1.15, kich: 1.15, riu: 0.55, bua: 0.35, chuy: 0.4, cung: 0.75, khien: 0.4, 'khien-dai': 0.7, gay: 0.85, 'gay-phep': 0.95, quat: 0.2, 'quat-long': 0.25,
  'cuon-giay': 0.2, sach: 0.18, but: 0.18, 'bau-ruou': 0.2, chen: 0.1, 'den-long': 0.35, co: 1.2, duoc: 0.45, cuoc: 0.8, cheo: 0.9, 'can-cau': 0.9, ca: 0.2, sao: 0.08, dan: 0.55, trong: 0.3,
  'tui-tien': 0.15, 'an-tin': 0.15, o: 0.6, 'dui-ga': 0.15, 'am-tra': 0.18, 'kinh-lup': 0.18, bom: 0.2, hoa: 0.25, 'dien-thoai': 0.12, loa: 0.25,
}
type Sizes = Record<string, Part & { size: number }>
const table = (sizes: Record<string, number>): Sizes => Object.fromEntries(Object.entries(sizes).map(([words, size]) => [words, { name: '', words, size }]))
/** Những thứ hay gặp mà bộ khung không có. */
const OTHERS = table({
  'bát cơm|bát|rice bowl|bowl': 0.12, 'chõng tre|chõng|bamboo bed': 0.4, 'cũi tre|cũi|nôi|cradle|crib': 0.45, 'đèn dầu|oil lamp|lamp': 0.25, 'áo giáp|armor|armour': 0.6, 'áo|shirt|tunic': 0.4,
  'cửa gỗ|cánh cửa|door': 1.2, 'nồi cơm|nồi|cooking pot': 0.25, 'giạ gạo|thúng|basket': 0.25, 'vết chân|dấu chân|footprint': 0.35, 'cà muối|hũ|vại|jar': 0.3, 'roi sắt|iron rod|whip': 0.7, 'đền|miếu|temple|shrine': 1.9,
})
/** Tên một chữ thì xét sau cùng, để "đùi gà" không thành con gà. */
const SHORT = table({ '!gà|!vịt|duck': 0.25, '!ngựa': 1.1, '!voi': 1.8, '!trâu|!bò|cow': 0.85, '!chó|!mèo|cat': 0.35, '!heo|!lợn': 0.4, '!hổ': 0.6, '!rùa': 0.2, '!rồng|dragon': 1.6, '!chim|bird': 0.2, '!cây|tree': 1.9, '!nhà|house': 1.8 })

const paperOf = (options: ImageAsset[], pick: (o: ImageAsset) => boolean) => options.find((o) => pick(o) && o.recipe)?.recipe

export function sizeOfCharacter({ size, description, options, baseId }: Pick<Character, 'size' | 'description' | 'options' | 'baseId'>): number {
  if (size !== undefined) return size
  const recipe = paperOf(options, (o) => o.id === baseId) as PersonRecipe | undefined
  return (recipe ? recipe.build === 'tre-em' : hasWord(description, CHILD)) ? KID : ADULT
}

/** Chưa có trong kho thì đoán theo tên. */
export function sizeOfProp(name: string, item?: Pick<LibraryItem, 'size' | 'description' | 'options'>): number {
  if (item?.size !== undefined) return item.size
  const drawn = (paperOf(item?.options ?? [], (o) => o.status === 'approved') as PropRecipe | undefined)?.thing
  const find = (sizes: Sizes, text: string) => sizes[matchPart(sizes, text) ?? '']?.size
  const guess = (text: string) => find(OTHERS, text) ?? THING_SIZES[suggestProp(text)?.thing ?? ''] ?? find(SHORT, text)
  return THING_SIZES[drawn ?? ''] ?? guess(name) ?? guess(item?.description ?? '') ?? UNKNOWN
}
