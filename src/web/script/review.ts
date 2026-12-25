export interface Reviewable { id: string; approved: boolean; stale?: boolean }

const waiting = (x: Reviewable) => !x.approved || Boolean(x.stale)

/** Mục cần duyệt kế tiếp sau `id`, vòng lại từ đầu. Hết thì ở nguyên. */
export function nextAfter(items: Reviewable[], id: string): string {
  const at = items.findIndex((x) => x.id === id)
  const order = [...items.slice(at + 1), ...items.slice(0, Math.max(0, at))]
  return (order.find(waiting) ?? items[at] ?? items[0])!.id
}

/** `asked` là mục vừa bấm duyệt bằng phím. Null là chưa đi đâu. */
export function afterApproval(asked: string | null, items: Reviewable[]): string | null {
  const item = items.find((x) => x.id === asked)
  return item && !waiting(item) ? nextAfter(items, item.id) : null
}
