import { useState } from 'react'
import type { QueuedRender } from '../../shared/render.ts'
import type { Act } from '../App.tsx'
import { api } from '../api.ts'
import { minutes } from '../script/common.tsx'
import { useLive } from '../useLive.ts'

const nameOf = (r: QueuedRender) => `${r.title}${r.draft ? ' (nháp)' : ''}`

/** Dải báo đang xuất video, hiện ở mọi tab: đang xuất video nào của tập nào, còn mấy video, và chỗ hủy. */
export function Exporting({ act }: { act: Act }) {
  const { value, reload } = useLive(() => api.renderQueue(), 1500, [])
  if (!value?.length) return null
  return <ExportStrip queue={value} run={(work) => act(async () => { try { await work() } finally { await reload() } })} />
}

/** Video đứng đầu `queue` là video đang xuất. */
export function ExportStrip({ queue, run }: { queue: QueuedRender[]; run: (work: () => Promise<unknown>) => Promise<boolean> }) {
  /** Đang hỏi lại trước khi hủy: id của một video, hoặc `all`. */
  const [asking, setAsking] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const now = queue[0]!
  const waiting = queue.slice(1)
  const cancel = async (work: () => Promise<unknown>) => {
    setBusy(true)
    await run(work)
    setAsking(null)
    setBusy(false)
  }
  const sure = asking === 'all' ? waiting.length > 0 : asking === now.id
  return (
    <section className="strip exporting" aria-label="Đang xuất video">
      <div className="line">
        <span>{now.state === 'running' ? 'Đang xuất' : 'Sắp xuất'} <b>{now.episode}</b>: {nameOf(now)}</span>
        <progress value={now.progress} aria-label={`Tiến độ xuất ${nameOf(now)}`} />
        <span className="percent">{Math.floor(now.progress * 100)}%</span>
        <span className="dim">{waiting.length ? `còn ${waiting.length} video đang chờ` : 'không còn video nào chờ'}</span>
        {!sure && <span className="buttons">
          <button disabled={busy} onClick={() => setAsking(now.id)}>Hủy video này</button>
          {waiting.length > 0 && <button disabled={busy} onClick={() => setAsking('all')}>Hủy hết</button>}
        </span>}
      </div>
      {sure && (
        <div className="line" role="alertdialog" aria-label="Hủy xuất video">
          <span>{asking === 'all' ? `Hủy cả ${queue.length} video? Phần đang xuất bị bỏ, lần sau phải xuất lại từ đầu.` : `Hủy ${nameOf(now)} của ${now.episode}? Đã xuất ${Math.floor(now.progress * 100)}%, lần sau phải xuất lại từ đầu.`}</span>
          <span className="buttons">
            <button className="main" disabled={busy} onClick={() => cancel(asking === 'all' ? api.cancelRenders : () => api.cancelRender(now.slug, now.id))}>{busy ? 'Đang hủy' : asking === 'all' ? 'Hủy hết' : 'Hủy video này'}</button>
            <button autoFocus disabled={busy} onClick={() => setAsking(null)}>Cứ xuất tiếp</button>
          </span>
        </div>
      )}
      {waiting.length > 0 && (
        <details>
          <summary>Xem {waiting.length} video đang chờ</summary>
          <ol>{waiting.map((r) => (
            <li key={r.id}><span><b>{r.episode}</b>: {nameOf(r)} <span className="dim">dài {minutes(r.seconds)}</span></span> <button disabled={busy} aria-label={`Hủy ${nameOf(r)} của ${r.episode}`} onClick={() => cancel(() => api.cancelRender(r.slug, r.id))}>Hủy</button></li>
          ))}</ol>
        </details>
      )}
    </section>
  )
}
