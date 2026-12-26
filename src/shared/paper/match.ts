import { fold, type Part } from './paint.ts'

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const plain = (s: string) => s.normalize('NFC').toLowerCase()
/** Chữ có dấu đúng từng dấu; `fold` giữ nguyên số ký tự của chữ NFC nên hai bản khớp vị trí nhau. */
const accented = (s: string) => fold(s) !== s

/**
 * Tìm một từ khóa trong đoạn chữ, trả về độ dài phần khớp hoặc 0.
 * Từ khóa viết có dấu, như "đêm", chỉ khớp đúng dấu khi đoạn chữ là tiếng Việt có dấu ("đem quân" không phải ban đêm), và khớp cả "dem" khi đoạn chữ không dấu.
 * `=vua` cũng đòi đúng dấu, dành cho chữ vốn không có dấu. `!mẹ` chỉ tìm trong chữ có dấu, vì bỏ dấu đi thì nhầm.
 */
export function findWord(text: string, keyword: string): number {
  const strictOnly = keyword.startsWith('!')
  const word = plain(keyword.replace(/^[=!]/, ''))
  if (!word) return 0
  const raw = plain(text)
  const marked = accented(raw)
  if (strictOnly && !marked) return 0
  const exact = marked && (keyword !== word || accented(word))
  const found = new RegExp(`(?<![\\p{L}0-9])${escape(exact ? word : fold(word))}(?![\\p{L}0-9])`, 'u')
  return found.test(exact ? raw : fold(raw)) ? word.length : 0
}
export const hasWord = (text: string, words: string) => words.split('|').some((w) => findWord(text, w) > 0)

/** Món hợp nhất với đoạn chữ: từ khóa dài nhất thắng. */
export function matchPart(parts: Record<string, Part>, text: string): string | undefined {
  let best: { id: string; size: number } | undefined
  for (const [id, { words }] of Object.entries(parts)) {
    for (const word of words.split('|')) {
      if (word.length <= (best?.size ?? 0)) continue
      const size = findWord(text, word)
      if (size > (best?.size ?? 0)) best = { id, size }
    }
  }
  return best?.id
}
