import { useState } from 'react'
import type { Angle, EpisodeDetail } from '../../shared/episode.ts'
import { api } from '../api.ts'
import { FactCard, Facts, type Run } from './common.tsx'

export function ResearchStep({ detail: { episode, research, script }, run, onChosen }: { detail: EpisodeDetail; run: Run; onChosen: () => void }) {
  const [asking, setAsking] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  if (!research.angles.length) {
    return <p className="dim">Chưa có góc kể. Nhắn agent: <code>tìm tư liệu và đưa 3 góc kể cho tập {episode.title}</code></p>
  }
  const quotes = research.facts.flatMap((f) => f.citations)
  const missing = quotes.filter((c) => c.found === 'no').length
  const unread = quotes.filter((c) => c.found === 'unread').length
  const left = quotes.filter((c) => !c.found).length
  const check = async () => {
    setChecking(true)
    await run((d) => api.checkQuotes(d.episode.slug))
    setChecking(false)
  }
  const choose = async (a: Angle, replace: boolean) => {
    if (await run((d) => api.chooseAngle(d, a.id, replace))) onChosen()
    setAsking(null)
  }
  return (
    <>
      <div className="angles">
        {research.angles.map((a) => {
          const chosen = script?.angleId === a.id
          return (
            <article key={a.id} className={chosen ? 'chosen' : ''}>
              <h3>{a.title}</h3>
              <p className="hook">{a.hook}</p>
              <p className="dim">{a.summary}</p>
              {a.role && <p><b>{script?.cast.find((c) => c.slug === script.host)?.name ?? 'Nhân vật của kênh'}:</b> {a.role}</p>}
              <ol>{a.outline.map((o) => <li key={o.id}>{o.idea} <Facts ids={o.factIds} research={research} /></li>)}</ol>
              {chosen ? <span className="tag done">Đang dùng</span>
                : asking === a.id ? (
                  <div className="confirm">
                    <p>Kịch bản mới sẽ bắt đầu từ góc này. Bản hiện tại được cất vào thư mục <code>versions</code> của tập.</p>
                    <button className="main" onClick={() => choose(a, true)}>Đổi góc kể</button> <button onClick={() => setAsking(null)}>Thôi</button>
                  </div>
                ) : <button className={script ? '' : 'main'} onClick={() => (script ? setAsking(a.id) : choose(a, false))}>{script ? 'Đổi sang góc này' : 'Chọn góc kể này'}</button>}
            </article>
          )
        })}
      </div>
      <h3>{research.facts.length} sự kiện, {research.sources.length} nguồn</h3>
      <div className="line">
        <button disabled={checking} onClick={check}>{checking ? 'Đang mở các trang nguồn' : 'Kiểm câu trích với trang nguồn'}</button>
        {!checking && quotes.some((c) => c.found) && <span className="dim">{missing ? `${missing} câu không thấy trong trang nguồn. ` : 'Chưa thấy câu nào sai. '}{unread > 0 && `${unread} câu chưa kiểm được vì app không mở được trang. `}{left > 0 && `Còn ${left} câu chưa kiểm, bấm lần nữa để kiểm tiếp.`}</span>}
      </div>
      <div className="factlist">{research.facts.map((f) => <FactCard key={f.id} id={f.id} research={research} />)}</div>
    </>
  )
}
