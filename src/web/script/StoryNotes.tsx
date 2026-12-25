import { POINT_KINDS, type EpisodeDetail, type StoryPoint } from '../../shared/episode.ts'
import { api } from '../api.ts'
import type { Run } from './common.tsx'

/** Dòng nhỏ dưới tên mục ở danh sách bên trái. */
export function storyNote({ review }: EpisodeDetail): string {
  const points = review.reviews[0]?.points
  if (!points) return 'Chưa có'
  const open = points.filter((p) => p.decision === 'open').length
  return open ? `${open} góp ý chờ bạn chọn` : `${points.length} góp ý, đã chọn hết`
}

/** Góp ý của agent cho cả tập; chủ kênh chọn sửa điểm nào. */
export function StoryNotes({ detail, run }: { detail: EpisodeDetail; run: Run }) {
  const { review: { reviews }, episode, script } = detail
  const [latest, ...older] = reviews
  const ask = <>Nhắn agent: <code>xem lại cốt truyện tập {episode.title}</code></>
  if (!latest) return <section className="needs"><h2>Góp ý cả tập</h2><p className="dim">Khi các ý đã có lời, agent đọc cả tập một mạch rồi chỉ ra chỗ mở đầu chậm, chỗ chùng, chỗ lặp, chỗ sai sử. Bạn chọn sửa điểm nào. {ask}</p></section>
  const place = ({ beatId, lineIds = [] }: StoryPoint) => {
    const at = script?.beats.findIndex((b) => b.id === beatId) ?? -1
    const lines = script?.beats.flatMap((b) => b.lines).filter((l) => lineIds.includes(l.id)) ?? []
    return <>{at >= 0 && <span className="dim">Ý {at + 1}: {script!.beats[at]!.idea}</span>}{lines.map((l) => <blockquote key={l.id}>{l.text}</blockquote>)}</>
  }
  const decide = (p: StoryPoint, decision: StoryPoint['decision']) => run((d) => api.decidePoint(d, p.id, p.decision === decision ? 'open' : decision))
  const list = (points: StoryPoint[]) => points.map((p) => (
    <article key={p.id} className={`beat point ${p.decision}`}>
      <header><b>{POINT_KINDS[p.kind]}</b><span className="grow">{p.problem}</span></header>
      {place(p)}
      <p>Nên sửa: {p.suggestion}</p>
      <div className="line">
        <button aria-pressed={p.decision === 'fix'} onClick={() => decide(p, 'fix')}>Sửa</button>
        <button aria-pressed={p.decision === 'skip'} onClick={() => decide(p, 'skip')}>Bỏ qua</button>
        {p.decision === 'fix' && (p.reply ? <span className="online">Đã sửa: {p.reply}</span> : <span className="busy">Chờ agent sửa</span>)}
      </div>
    </article>
  ))
  return (
    <section className="needs">
      <h2>Góp ý cả tập</h2>
      {latest.stale && <p className="warning">Lời đã đổi sau lượt góp ý này. Muốn góp ý mới thì {ask}</p>}
      <p>{latest.summary}</p>
      {list(latest.points)}
      {latest.points.some((p) => p.decision === 'fix' && !p.reply) && <p className="dim">Chọn xong thì nhắn agent: <code>sửa các góp ý đã chọn của tập {episode.title}</code></p>}
      {older.length > 0 && <details><summary>{older.length} lượt góp ý trước</summary>{older.map((r) => <div key={r.id}><p className="dim">{r.summary}</p>{list(r.points)}</div>)}</details>}
    </section>
  )
}
