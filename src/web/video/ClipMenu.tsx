import { useEffect, useLayoutEffect, useRef } from 'react'

export interface MenuItem { name: string; hint?: string; disabled?: boolean; run: () => void }

/** Menu chuột phải. Tự đóng khi bấm ra ngoài, nhấn Esc hoặc cửa sổ mất tiêu điểm. */
export function ClipMenu({ x, y, items, close }: { x: number; y: number; items: MenuItem[]; close: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = box.current!
    el.style.left = `${Math.min(x, innerWidth - el.offsetWidth - 8)}px`
    el.style.top = `${Math.min(y, innerHeight - el.offsetHeight - 8)}px`
    el.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
  }, [x, y])
  useEffect(() => {
    const outside = (e: Event) => { if (!box.current?.contains(e.target as Node)) close() }
    addEventListener('pointerdown', outside, true)
    addEventListener('wheel', outside, true)
    addEventListener('blur', close)
    return () => {
      removeEventListener('pointerdown', outside, true)
      removeEventListener('wheel', outside, true)
      removeEventListener('blur', close)
    }
  }, [close])
  return (
    <div ref={box} className="menu pop" role="menu" onContextMenu={(e) => e.preventDefault()} onKeyDown={(e) => {
      // Phím trong menu không được chạy tới timeline.
      e.stopPropagation()
      e.nativeEvent.stopImmediatePropagation()
      if (e.key === 'Escape') close()
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
      if (!step) return
      e.preventDefault()
      const all = [...box.current!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
      all[(all.indexOf(document.activeElement as HTMLButtonElement) + step + all.length) % all.length]?.focus()
    }}>
      {items.map((i) => <button key={i.name} role="menuitem" disabled={i.disabled} onClick={() => { close(); i.run() }}>{i.name}{i.hint && <kbd>{i.hint}</kbd>}</button>)}
    </div>
  )
}
