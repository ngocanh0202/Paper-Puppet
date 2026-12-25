import { useEffect, useRef, type ReactNode } from 'react'
import { useKept } from '../useKept.ts'
import { afterApproval, mayPress, type Reviewable } from './review.ts'

export interface ReviewItem extends Reviewable { title: string; note?: string }

/** Con dấu "Đã duyệt" cần kịp hiện trước khi sang mục khác. */
const STAMP_MS = 420
const REFUSED_MS = 4000

/** Danh sách bên trái, mục đang xem bên phải. Nút duyệt của mục mang `data-approve` để Ctrl+Enter bấm đúng nút đó. */
export function Review({ name, label, items, extra, foot, children }: {
  /** Tên để nhớ chỗ đang xem. */
  name: string; label: string; items: ReviewItem[]; extra?: { id: string; title: string; note?: string }; foot?: ReactNode; children: (id: string) => ReactNode
}) {
  const [picked, setPicked] = useKept(name, () => (items.find((x) => !x.approved || x.stale) ?? items[0])?.id ?? '')
  const known = [...items.map((x) => x.id), ...(extra ? [extra.id] : [])]
  const place = useRef(0)
  // Mục đang xem vừa bị bỏ thì đứng ở mục cạnh nó.
  const id = known.includes(picked) ? picked : known[Math.min(place.current, known.length - 1)] ?? ''
  place.current = known.indexOf(id)
  const pane = useRef<HTMLDivElement>(null)
  const asked = useRef<string | null>(null)
  const advanced = useRef(-Infinity)
  const pick = (next: string) => {
    asked.current = null
    setPicked(next)
  }

  useEffect(() => {
    const next = afterApproval(asked.current, items)
    if (!next) return
    const timer = setTimeout(() => {
      if (!asked.current) return
      if (next !== asked.current) advanced.current = performance.now()
      pick(next)
    }, STAMP_MS)
    return () => clearTimeout(timer)
  }, [items.map((x) => `${x.id}${x.approved}${x.stale}`).join()])

  const keys = useRef<(e: KeyboardEvent) => void>(() => {})
  keys.current = (e) => {
    if (!e.ctrlKey || e.altKey || e.shiftKey) return
    const field = (e.target as Element).closest?.('input, textarea, select')
    const elsewhere = document.querySelector('.sheet') !== null || Boolean(field && !field.closest('.review'))
    if (elsewhere) return
    const step = { ArrowUp: -1, ArrowDown: 1 }[e.key]
    if (step) pick(known[Math.max(0, Math.min(known.length - 1, known.indexOf(id) + step))]!)
    else if (e.key === 'Enter') {
      const button = pane.current?.querySelector<HTMLButtonElement>('[data-approve]:not(:disabled)')
      if (button && asked.current !== id && mayPress({ repeat: e.repeat, elsewhere, sinceAdvance: performance.now() - advanced.current })) {
        asked.current = id
        // Duyệt không được thì ở lại, và lát sau bấm lại được.
        setTimeout(() => { if (asked.current === id) asked.current = null }, REFUSED_MS)
        button.click()
      }
    } else return
    e.preventDefault()
  }
  useEffect(() => {
    const listen = (e: KeyboardEvent) => keys.current(e)
    addEventListener('keydown', listen)
    return () => removeEventListener('keydown', listen)
  }, [])
  useEffect(() => { document.querySelector('.reviewlist [aria-current=true]')?.scrollIntoView({ block: 'nearest' }) }, [id])

  return (
    <div className="review">
      <div className="reviewlist" role="group" aria-label={label}>
        {items.map((x, i) => (
          <button key={x.id} className="entry" aria-current={x.id === id} onClick={() => pick(x.id)}>
            <b>{i + 1}</b>
            <span>{x.title}{x.note && <small>{x.note}</small>}</span>
            <i className={x.stale ? 'mark old' : x.approved ? 'mark on' : 'mark'} title={x.stale ? 'Đã cũ, cần xem lại' : x.approved ? 'Đã duyệt' : 'Chờ duyệt'}>{x.stale ? '!' : '✓'}</i>
          </button>
        ))}
        {extra && <button className="entry extra" aria-current={extra.id === id} onClick={() => pick(extra.id)}><b /><span>{extra.title}{extra.note && <small>{extra.note}</small>}</span></button>}
        {foot && <div className="listfoot">{foot}</div>}
      </div>
      {/* Bấm chuột trong lúc chờ là đang làm việc khác: đừng tự chuyển mục. */}
      <div key={id} ref={pane} className="pane enter" onPointerDown={() => { asked.current = null }}>{id && children(id)}</div>
    </div>
  )
}
