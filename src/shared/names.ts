import { fold } from './paper/paint.ts'

/** Tên nền và đạo cụ do người gõ: bỏ qua hoa thường và khoảng trắng thừa. */
export const nameKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase()
const CLASSIFIERS = /^(?:con|chim|cai|cay|chiec) (?=.)/
const words = (name: string) => fold(name).replace(/[^a-z0-9]+/g, ' ').trim()
/** Đạo cụ này là hình của người nói đó: "Con gà trống" với `con-ga`. So theo cả từ, bỏ dấu và số thêm lúc trùng tên. */
export const voices = (prop: string, speaker: string) => {
  const [thing, who] = [words(baseName(prop)).replace(CLASSIFIERS, ''), words(speaker).replace(/ \d+$/, '').replace(CLASSIFIERS, '')]
  return who !== '' && `${thing} `.startsWith(`${who} `)
}
export const sameName = (a: string, b: string) => nameKey(a) === nameKey(b)
/** Tên trước khi được thêm số lúc nhận tập từ máy khác: "Bến sông (2)" vẫn là một bến sông. */
export const baseName = (name: string) => name.replace(/(?: \(\d+\))+$/, '') || name
