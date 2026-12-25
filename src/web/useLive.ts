import { useCallback, useEffect, useRef, useState } from 'react'

/** Dữ liệu tự tải lại sau mỗi `ms`. Trả lời đến muộn hơn bản mới thì bỏ qua. */
export function useLive<T>(load: () => Promise<T>, ms: number, deps: unknown[]): { value: T | null; reload: () => Promise<void>; put: (value: T) => void } {
  const [value, setValue] = useState<T | null>(null)
  const order = useRef({ asked: 0, shown: 0 })
  const put = useCallback((next: T) => {
    order.current.shown = ++order.current.asked
    setValue(next)
  }, [])
  const reload = useCallback(async () => {
    const mine = ++order.current.asked
    const next = await load().catch(() => null) // mất kết nối đã được báo ở đầu trang
    if (next === null || mine < order.current.shown) return
    order.current.shown = mine
    setValue(next)
  }, deps)
  useEffect(() => {
    void reload()
    // Server đang bận thì đợi câu trả lời trước, không hỏi dồn.
    let busy = false
    const timer = setInterval(async () => {
      if (busy) return
      busy = true
      await reload()
      busy = false
    }, ms)
    return () => clearInterval(timer)
  }, [reload, ms])
  return { value, reload, put }
}
