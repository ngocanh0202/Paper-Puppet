import { hasWord, matchPart } from './paper/match.ts'
import type { Part } from './paper/paint.ts'
import { CHILD, type PersonRecipe } from './paper/person.ts'
import { suggestProp, type PropRecipe } from './paper/prop.ts'
import { THING_SIZES } from './paper/sizes.ts'
import type { Character, ImageAsset, LibraryItem } from './schema.ts'

/** Cỡ của người và đạo cụ: cao bằng bao nhiêu lần một người lớn. */
export const SIZE_LIMIT = { min: 0.03, max: 4 }
const ADULT = 1
const KID = 0.55
/** Người lớn mà mô tả nói rõ là lùn. Không nhận chữ "short" đứng riêng, vì tóc ngắn, áo ngắn cũng là short. */
const SMALL = 0.7
const SMALL_WORDS = 'short-statured|dwarf|lùn'
/** Không nhận ra là gì thì cao gần nửa người. */
const UNKNOWN = 0.44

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
  return (recipe ? recipe.build === 'tre-em' : hasWord(description, CHILD)) ? KID : hasWord(description, SMALL_WORDS) ? SMALL : ADULT
}

/** Chưa có trong kho thì đoán theo tên. */
export function sizeOfProp(name: string, item?: Pick<LibraryItem, 'size' | 'description' | 'options'>): number {
  if (item?.size !== undefined) return item.size
  const drawn = (paperOf(item?.options ?? [], (o) => o.status === 'approved') as PropRecipe | undefined)?.thing
  const find = (sizes: Sizes, text: string) => sizes[matchPart(sizes, text) ?? '']?.size
  const guess = (text: string) => find(OTHERS, text) ?? THING_SIZES[suggestProp(text)?.thing ?? ''] ?? find(SHORT, text)
  return THING_SIZES[drawn ?? ''] ?? guess(name) ?? guess(item?.description ?? '') ?? UNKNOWN
}
