import { useState } from 'react'
import type { VideoChangesView } from '../../shared/changes.ts'
import { clock } from '../../shared/moment.ts'
import { layoutTimes, type Timeline } from '../../shared/timeline.ts'
import type { Player } from './player.ts'

type Change = VideoChangesView['changes'][number]
const when = (iso: string) => new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })

/** Những đợt AI đã sửa video, để chủ kênh xem lại và lấy lại bản trước đó. */
export function ChangesPanel({ changes, timeline, player, restore, close }: { changes: Change[]; timeline: Timeline; player: Player | null; restore: (c: Change) => void; close: () => void }) {
  const [asking, setAsking] = useState<string | null>(null)
  const times = layoutTimes(timeline)
  const places = (c: Change) => c.sceneIds.flatMap((id) => { const i = timeline.scenes.findIndex((s) => s.id === id); return i < 0 ? [] : [i] }).sort((a, b) => a - b)
  return (
    <div className="inspector notes changes">
      <div className="line"><h2>AI đã sửa</h2><button onClick={close}>Đóng</button></div>
      <p className="dim">Video đã dựng thì AI phải hỏi bạn trước khi sửa, trừ tập đang bật Tự động. Mọi lần sửa đều nằm ở đây.</p>
      {!changes.length && <p className="dim">Chưa có lần nào.</p>}
      {changes.map((c) => {
        const at = places(c)
        return (
          <article key={c.id}>
            <b>{when(c.until)}</b>
            <small className={c.outside ? 'warning' : 'dim'}>{c.outside ? 'Không qua app' : c.auto ? 'Chế độ tự động' : c.restored ? 'Đã lấy lại' : 'Bạn cho phép'}</small>
            <p>{c.what.join(', ')}</p>
            {c.said && <p className="reply">Bạn nói: “{c.said}”</p>}
            {c.outside && <p>Có phần mềm hoặc AI đã sửa thẳng file. Xem lại tập này; thấy sai thì lấy lại từ bản sao lưu ở Cài đặt.</p>}
            {at.length > 0 && <div className="line">{at.slice(0, 12).map((i) => <button key={i} title="Tới cảnh này" onClick={() => player?.seek(times[i]!.start)}>Cảnh {i + 1} · {clock(times[i]!.start)}</button>)}{at.length > 12 && <span className="dim">và {at.length - 12} cảnh khác</span>}</div>}
            {c.canRestore && (asking === c.id
              ? <div className="confirm">Trả {at.length ? `${at.length} cảnh này` : 'phần này'} về như trước khi AI sửa? Phần bạn sửa thêm ở đó sau lúc ấy cũng mất, nhưng bấm Hoàn tác là có lại.{' '}
                  <button className="main" onClick={() => { setAsking(null); restore(c) }}>Lấy lại</button> <button onClick={() => setAsking(null)}>Thôi</button></div>
              : <button onClick={() => setAsking(c.id)}>Lấy lại bản trước đó</button>)}
          </article>
        )
      })}
    </div>
  )
}
