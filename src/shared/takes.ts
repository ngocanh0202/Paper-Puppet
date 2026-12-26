import type { Character } from './schema.ts'

/** Lượt vẽ đang xem của một biểu cảm: lượt cuối của hình gốc hiện tại, chưa có thì lượt cuối cùng. -1 là chưa vẽ. */
export function currentTake({ baseId, expressions }: Pick<Character, 'baseId' | 'expressions'>, name: string): number {
  const takes = expressions[name] ?? []
  const mine = takes.findLastIndex((t) => t.baseId === baseId)
  return mine < 0 ? takes.length - 1 : mine
}
