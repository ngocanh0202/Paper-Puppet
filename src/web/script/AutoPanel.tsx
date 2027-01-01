import { useState } from 'react'
import { AUTO_NOTES, AUTO_STOPS, type AutoStop } from '../../shared/auto.ts'
import type { EpisodeDetail } from '../../shared/episode.ts'
import { api } from '../api.ts'
import type { Run } from './common.tsx'

const when = (at: string) => new Date(at).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })

/** Bật chế độ tự động cho tập, xem agent đang làm gì và đọc báo cáo. */
export function AutoPanel({ detail: { episode, auto }, run }: { detail: EpisodeDetail; run: Run }) {
  const [copied, setCopied] = useState(false)
  const [wanted, setWanted] = useState<AutoStop>('video')
  const { on, until, notes, report, setup, startedAt = '' } = auto
  const underway = notes.some((n) => n.at > startedAt)
  const stop = on ? until : wanted
  const order = `Làm tự động tập "${episode.title}"${until === 'video' ? '' : `, tới ${AUTO_STOPS[until].toLowerCase()} thì dừng`}`
  return (
    <section className="panel auto" aria-label="Chế độ tự động">
      <h3>{on ? 'Đang cho AI tự làm tập này' : 'Để AI tự làm tập này'}</h3>
      <p className="dim">
        AI tự chọn, tự duyệt từ tư liệu tới mốc bạn chọn, rồi dừng và báo cáo lại. Phần nào bạn tự sửa hoặc tự duyệt thì AI giữ nguyên.
        Tải thêm model, xóa hay đổi style thì AI vẫn hỏi bạn. App không tự đăng video.
      </p>
      <div className="line">
        <label>Làm tới <select value={stop} onChange={(e) => {
          const next = e.target.value as AutoStop
          setWanted(next)
          if (on) void run(() => api.setAuto(episode.slug, true, next))
        }}>{Object.entries(AUTO_STOPS).map(([id, name]) => <option key={id} value={id}>{name.toLowerCase()}</option>)}</select></label>
        <button className={on ? '' : 'main'} onClick={() => run(() => api.setAuto(episode.slug, !on, on ? undefined : wanted))}>{on ? 'Tắt, để tôi duyệt' : 'Bật cho tập này'}</button>
      </div>
      {on && !!setup.length && <div className="warning"><p>Bạn cần chọn một lần cho cả kênh:</p><ul>{setup.map((s) => <li key={s}>{s}</li>)}</ul></div>}
      {on && (
        <div className="line">
          <span>{underway ? 'AI dừng giữa chừng thì nhắn lại:' : 'Giờ nhắn cho Claude Code, Codex hoặc opencode:'} <code>{order}</code></span>
          <button onClick={async () => { await navigator.clipboard.writeText(order); setCopied(true); setTimeout(() => setCopied(false), 2000) }}>{copied ? 'Đã chép' : 'Chép câu này'}</button>
        </div>
      )}
      {report && (
        <div className="autoreport">
          <h3>{on ? 'Báo cáo lần trước' : report.unfinished ? 'Báo cáo: chưa xong' : 'Báo cáo: đã xong'} <small className="dim">{when(report.at)}</small></h3>
          {report.unfinished && <p className="warning">{report.unfinished}</p>}
          <p className="long">{report.summary}</p>
          {!!report.check.length && <><p><b>Nên xem lại trước khi đăng</b></p><ul>{report.check.map((c, i) => <li key={i}>{c}</li>)}</ul></>}
        </div>
      )}
      {!!notes.length && (
        <>
          <h3>Nhật ký</h3>
          <ol className="autolog">
            {notes.toReversed().map((n) => <li key={n.id} className={n.kind}><time dateTime={n.at}>{when(n.at)}</time><b>{AUTO_NOTES[n.kind]}</b><span>{n.text}</span></li>)}
          </ol>
        </>
      )}
    </section>
  )
}
