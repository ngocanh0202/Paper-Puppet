import { useCallback, useState } from 'react'

const kept = new Map<string, unknown>()

/** Như useState, nhưng đổi màn rồi quay lại vẫn còn. Tải lại trang thì mất. */
export function useKept<T>(key: string, initial: () => T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => (kept.has(key) ? (kept.get(key) as T) : initial()))
  const set = useCallback((next: T) => {
    kept.set(key, next)
    setValue(next)
  }, [key])
  return [value, set]
}
