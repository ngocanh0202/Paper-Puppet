import { useCallback, useEffect, useRef, useState } from 'react'
import type { EpisodeDetail, Research } from '../../shared/episode.ts'
import type { Act } from '../App.tsx'
import { api } from '../api.ts'
import { settle, useDraft, type Clean } from './drafts.ts'

/** Chạy lần lượt từng thao tác trên bản mới nhất. Thao tác trước hỏng thì các thao tác đang xếp hàng sau nó dừng lại. */
export type Run = (work: (detail: EpisodeDetail) => Promise<unknown>) => Promise<boolean>

export function useEpisode(slug: string, act: Act): { detail: EpisodeDetail | null; run: Run } {
  const [detail, setDetail] = useState<EpisodeDetail | null>(null)
  const latest = useRef<EpisodeDetail | null>(null)
  const order = useRef({ asked: 0, shown: 0 })
  const pending = useRef<Promise<boolean> | null>(null)

  const load = useCallback(async () => {
    const mine = ++order.current.asked
    const next = await api.episode(slug).catch(() => null) // mất kết nối đã được báo ở đầu trang
    if (!next || mine < order.current.shown) return
    order.current.shown = mine
    latest.current = next
    setDetail(next)
  }, [slug])
  useEffect(() => {
    void load()
    const timer = setInterval(load, 2000)
    return () => clearInterval(timer)
  }, [load])

  const run: Run = (work) => {
    const before = pending.current ?? Promise.resolve(true)
    const mine: Promise<boolean> = before.then((ok) => ok && act(async () => {
      try {
        await work(latest.current!)
      } finally {
        await load()
      }
    }))
    pending.current = mine
    void mine.then(() => {
      if (pending.current === mine) pending.current = null
    })
    return mine
  }
  return { detail, run }
}

/** Việc dựa trên nội dung đang thấy (duyệt, thay lời, nhận cảnh): lưu nốt chữ đang gõ trước, và không chạy khi còn ô xung đột. */
export function runSettled(run: Run, groups: string[], work: Parameters<Run>[0]): Promise<boolean> {
  const problem = settle(...groups)
  return run(problem ? async () => { throw new Error(problem) } : work)
}

/** Ô chữ tự lưu. `group` là phần nội dung mà ô này thuộc về. */
export function DraftText({ id, group, saved, save, clean, label, placeholder, rows = 1 }: {
  id: string; group: string; clean?: Clean; saved: string; save: (text: string) => Promise<boolean>; label: string; placeholder?: string; rows?: number
}) {
  const { value, conflict, failed, commit, change, takeSaved } = useDraft({ id, group, saved, save, clean })
  return (
    <div className="draft">
      <textarea aria-label={label} placeholder={placeholder} rows={rows} value={value} onChange={(e) => change(e.target.value)} onBlur={() => commit()} />
      {conflict && (
        <p className="warning" role="alert">Bản lưu vừa đổi: “{saved || 'trống'}”{' '}
          <button onClick={() => commit(true)}>Giữ chữ của tôi</button> <button onClick={takeSaved}>Lấy bản lưu</button>
        </p>
      )}
      {failed && !conflict && <p className="warning" role="alert">Chưa lưu được. <button onClick={() => commit()}>Lưu lại</button></p>}
    </div>
  )
}

/** Các nút số của sự kiện; bấm vào thì hiện câu trích và link nguồn. */
export function Facts({ ids, research }: { ids: string[]; research: Research }) {
  const [open, setOpen] = useState<string | null>(null)
  const shown = ids.includes(open ?? '') ? open : null
  return (
    <span className="facts">
      {ids.map((id) => {
        const index = research.facts.findIndex((f) => f.id === id)
        return <button key={id} className="chip" aria-expanded={shown === id} title={research.facts[index]?.text} onClick={() => setOpen(shown === id ? null : id)}>{index + 1}{research.facts[index]?.disputed ? '?' : ''}</button>
      })}
      {shown && <FactCard id={shown} research={research} />}
    </span>
  )
}

export function FactCard({ id, research }: { id: string; research: Research }) {
  const fact = research.facts.find((f) => f.id === id)
  if (!fact) return null
  return (
    <span className="fact">
      <b>{research.facts.indexOf(fact) + 1}.</b> {fact.text} {fact.disputed && <em className="tag">còn tranh cãi</em>}
      {fact.citations.map((c, i) => {
        const source = research.sources.find((s) => s.id === c.sourceId)
        return <span key={i} className="quote">“{c.quote}” <a href={source?.url} target="_blank" rel="noopener noreferrer">{source?.title}</a>{c.found && c.found !== 'yes' && <em className={c.found === 'no' ? 'tag old' : 'tag'}>{c.found === 'no' ? 'không thấy câu này trong trang' : 'app không mở được trang'}</em>}</span>
      })}
    </span>
  )
}

export const minutes = (seconds: number) => `${Math.floor(Math.round(seconds) / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}`

export function Status({ approved, stale, ready }: { approved: boolean; stale: boolean; ready: boolean }) {
  // Chỉ đóng dấu khi vừa duyệt ngay trước mắt, không phải khi mở một mục đã duyệt sẵn.
  const already = useRef(approved && !stale)
  useEffect(() => { if (!approved || stale) already.current = false })
  if (stale) return <span className="tag old">Đã cũ: sự kiện hoặc lời vừa đổi</span>
  if (approved) return <span className={already.current ? 'tag done' : 'tag done stamped'}>Đã duyệt</span>
  return <span className="tag">{ready ? 'Chờ duyệt' : 'Chưa có'}</span>
}
