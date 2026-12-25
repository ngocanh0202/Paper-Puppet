import { useState } from 'react'
import type { EpisodeDetail, ShortsView } from '../../shared/episode.ts'
import type { Data } from '../App.tsx'
import { api } from '../api.ts'
import { DraftText, Status, minutes, runSettled, type Run } from './common.tsx'
import { Review } from './Review.tsx'
import { Frame } from './StoryboardStep.tsx'

/** Dài hơn mức này người xem hay lướt qua. */
const GOOD_SECONDS = 90

export function ShortStep({ detail, data, run }: { detail: EpisodeDetail; data: Data; run: Run }) {
  const { script, shorts, episode } = detail
  const ready = script?.beats.find((b) => b.approved)
  const add = ready && <button onClick={() => run((d) => api.addShort(d, 'Short mới', [ready.lines.find((l) => l.text.trim())!.id]))}>+ Tự cắt một bản short</button>
  return (
    <>
      <p className="dim">Bản dọc cho Shorts, TikTok, Reels, cắt từ chính video dài nên không phải thu giọng hay vẽ thêm. Sửa lời ở bước Lời thì bản short đổi theo.</p>
      {!ready ? <p className="dim">Duyệt lời ở bước Lời trước, rồi mới cắt short được.</p>
        : !shorts.shorts.length && <p className="dim">Chưa có bản short nào. Nhắn agent: <code>cắt short cho tập {episode.title}</code></p>}
      {!shorts.shorts.length ? add : (
        <Review name={`${episode.slug}/shorts`} label="Các bản short" foot={add} items={shorts.shorts.map((s) => ({ id: s.id, title: s.title, note: minutes(s.seconds), approved: s.approved, stale: s.stale }))}>
          {(id) => <ShortCard short={shorts.shorts.find((s) => s.id === id)!} detail={detail} data={data} run={run} />}
        </Review>
      )}
    </>
  )
}

function ShortCard({ short, detail, data, run }: { short: ShortsView['shorts'][number]; detail: EpisodeDetail; data: Data; run: Run }) {
  const [picking, setPicking] = useState(false)
  const [asking, setAsking] = useState(false)
  const script = detail.script!
  const has = (id: string) => short.lineIds.includes(id)
  const known = new Set(script.beats.flatMap((b) => b.lines.map((l) => l.id)))
  const toggle = (id: string, on: boolean) => run((d) => {
    const now = d.shorts.shorts.find((s) => s.id === short.id)!.lineIds.filter((x) => x !== id && known.has(x))
    return api.editShort(d, short.id, { lineIds: on ? [...now, id] : now })
  })
  const frames = script.beats.flatMap((beat) => (detail.board.beats.find((b) => b.beatId === beat.id)?.current?.scenes ?? [])
    .filter((s) => s.lineIds.some(has)).map((scene) => ({ beat, scene })))
  const drawn = new Set(frames.flatMap((f) => f.scene.lineIds))
  const chosen = script.beats.flatMap((b) => b.lines.filter((l) => has(l.id)))
  return (
    <article className="beat">
      <header>
        <DraftText group={short.id} id={`${short.id}-title`} label="Tên bản short" saved={short.title} save={(title) => run((d) => api.editShort(d, short.id, { title }))} />
        <span className={short.seconds > GOOD_SECONDS ? 'busy' : 'online'}>{minutes(short.seconds)}{short.seconds > GOOD_SECONDS && ', hơi dài'}</span>
        <Status approved={short.approved} stale={short.stale} ready />
        <button aria-pressed={picking} onClick={() => setPicking(!picking)}>{picking ? 'Xong' : 'Chọn câu'}</button>
        <button aria-label="Xóa bản short" onClick={() => setAsking(true)}>✕</button>
      </header>
      {asking && <div className="confirm">Xóa bản short này? Video dài không bị ảnh hưởng. <button className="main" onClick={() => run((d) => api.removeShort(d, short.id))}>Xóa</button> <button onClick={() => setAsking(false)}>Thôi</button></div>}
      {short.reason && <p className="dim">{short.reason}</p>}
      {short.missing > 0 && <p className="warning">{short.missing} câu đã bị bỏ khỏi kịch bản. Bấm <i>Chọn câu</i> để chọn lại.</p>}
      <div className="talls">{frames.map(({ beat, scene }) => <Frame key={scene.id} tall scene={scene} beat={beat} script={script} data={data} only={short.lineIds} />)}</div>
      {chosen.filter((l) => !drawn.has(l.id)).map((l) => <p key={l.id}><b>{script.cast.find((c) => c.slug === l.speaker)?.name}:</b> {l.text}</p>)}
      {picking && script.beats.filter((b) => b.approved).map((b) => (
        <fieldset key={b.id}>
          <legend>{b.idea}</legend>
          {b.lines.map((l) => <label key={l.id} className="check"><input type="checkbox" checked={has(l.id)} onChange={(e) => toggle(l.id, e.target.checked)} />{l.text}</label>)}
        </fieldset>
      ))}
      <div className="line act">
        {short.approved
          ? <button onClick={() => run((d) => api.approveShort(d, short.id, false))}>Bỏ duyệt</button>
          : <button className="main" data-approve title="Ctrl+Enter: duyệt rồi sang bản kế tiếp" disabled={short.missing > 0} onClick={() => runSettled(run, [short.id], (d) => api.approveShort(d, short.id, true))}>{short.stale ? 'Duyệt lại' : 'Duyệt bản short'}</button>}
      </div>
    </article>
  )
}
