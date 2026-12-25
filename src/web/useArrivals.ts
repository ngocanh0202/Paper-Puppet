import { useState } from 'react'

/** Lớp chuyển động cho hình vừa vẽ xong. Hình đã có sẵn lúc mở màn thì đứng yên. */
export function useArrivals(ids: string[]): (id: string) => string {
  const [before] = useState(() => new Set(ids))
  return (id) => (before.has(id) ? '' : 'arrived')
}
