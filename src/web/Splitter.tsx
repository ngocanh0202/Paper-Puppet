import { useState, type KeyboardEvent, type PointerEvent } from 'react'

const [MIN, MAX, DEFAULT] = [30, 78, 56]
const clamp = (v: number) => Math.round(Math.max(MIN, Math.min(MAX, v)) * 10) / 10

/** Phần trăm chiều cao của ô phía trên vạch ngăn, nhớ cho lần sau. */
export function useSplit(key: string) {
  const [percent, setPercent] = useState(() => clamp(Number(localStorage.getItem(key)) || DEFAULT))
  const set = (value: number) => {
    localStorage.setItem(key, String(clamp(value)))
    setPercent(clamp(value))
  }
  const drag = (e: PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    const above = e.currentTarget.previousElementSibling!.getBoundingClientRect()
    const total = e.currentTarget.parentElement!.getBoundingClientRect().bottom - above.top
    set(((e.clientY - above.top) / total) * 100)
  }
  const splitter = (
    <div className="splitter" role="separator" aria-orientation="horizontal" aria-label="Chia chỗ giữa hình và timeline" aria-valuenow={percent} aria-valuemin={MIN} aria-valuemax={MAX} tabIndex={0}
      onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId) }} onPointerMove={drag} onDoubleClick={() => set(DEFAULT)}
      onKeyDown={(e: KeyboardEvent) => {
        const step = { ArrowUp: -3, ArrowDown: 3 }[e.key]
        if (!step) return
        e.preventDefault()
        set(percent + step)
      }} />
  )
  return { percent, splitter }
}
