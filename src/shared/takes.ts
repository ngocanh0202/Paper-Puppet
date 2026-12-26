import type { Character, Expression } from './schema.ts'

/** Lượt vẽ đang xem của một biểu cảm: lượt cuối của hình gốc hiện tại, chưa có thì lượt cuối cùng. Đang đổi style thì không lấy lượt của bản cũ. -1 là chưa vẽ. */
export function currentTake({ baseId, previous, expressions }: Pick<Character, 'baseId' | 'previous' | 'expressions'>, name: string): number {
  const takes = expressions[name] ?? []
  const mine = takes.findLastIndex((t) => t.baseId === baseId)
  return mine < 0 && !previous ? takes.length - 1 : mine
}

type Look = Pick<Character, 'baseId' | 'previous' | 'expressions'>
const approvedFor = ({ expressions }: Look, baseId?: string): Record<string, Expression> => Object.fromEntries(Object.entries(expressions).flatMap(([name, takes]) => {
  const take = takes.findLast((t) => t.status === 'approved' && t.baseId === baseId)
  return take ? [[name, take]] : []
}))
/** Biểu cảm đã duyệt của hình gốc đang chọn. */
export const approvedNow = (c: Look) => approvedFor(c, c.baseId)
/** Biểu cảm đang dùng trong video: đang đổi style thì vẫn là trọn bộ cũ, để một nhân vật không lẫn hai kiểu vẽ. */
export const approvedInUse = (c: Look) => approvedFor(c, c.previous?.baseId ?? c.baseId)
/** Đang đổi style: những biểu cảm bản cũ có mà bản mới chưa duyệt. Rỗng là thay được. */
export function stillToRedo(c: Look): string[] {
  if (!c.previous) return []
  const now = approvedNow(c)
  return Object.keys(approvedInUse(c)).filter((name) => !now[name])
}
