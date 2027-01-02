import { useState } from 'react'
import { NARRATOR, type BeatView, type EpisodeDetail, type Line, type Staging } from '../../shared/episode.ts'
import { api } from '../api.ts'
import { DialogueNotes, Manners } from './DialogueNotes.tsx'
import { Review } from './Review.tsx'
import { StoryNotes, storyNote } from './StoryNotes.tsx'
import { DraftText, Facts, Status, minutes, runSettled, type Run } from './common.tsx'

const STORY = 'gop-y'

/** Dời theo id trên bản mới nhất, nên bấm nhanh nhiều lần vẫn đúng. */
function shift<T extends { id: string }>(list: T[], id: string, step: 1 | -1): T[] {
  const i = list.findIndex((x) => x.id === id)
  const j = i + step
  return i < 0 || !list[j] ? list : list.map((x, k) => (k === i ? list[j]! : k === j ? list[i]! : x))
}

export function ScriptStep({ detail, run }: { detail: EpisodeDetail; run: Run }) {
  const { script, episode } = detail
  if (!script) return <p className="dim">Hãy chọn góc kể ở bước Góc kể trước.</p>
  const waiting = script.beats.every((b) => !b.stagings.length && !b.lines.length)
  return (
    <>
      {waiting && <p className="dim">Các ý đã sẵn sàng. Nhắn agent: <code>viết cách diễn cho tập {episode.title}</code>. Bạn cũng có thể tự viết lời ngay bên dưới.</p>}
      <Review name={`${episode.slug}/script`} label="Các ý" extra={waiting ? undefined : { id: STORY, title: 'Góp ý cả tập', note: storyNote(detail) }}
        items={script.beats.map((b) => ({ id: b.id, title: b.idea, note: minutes(b.seconds), approved: b.approved, stale: b.stale }))}
        foot={<button onClick={() => run((d) => api.setBeats(d, [...d.script!.beats, { idea: 'Ý mới', factIds: [] }]))}>+ Thêm ý</button>}>
        {(id) => id === STORY ? <><StoryNotes detail={detail} run={run} /><DialogueNotes script={script} ask={`sửa những chỗ app soát lời ra ở tập ${episode.title}`} /><Manners script={script} /></> : <BeatCard beat={script.beats.find((b) => b.id === id)!} index={script.beats.findIndex((b) => b.id === id)} detail={detail} run={run} />}
      </Review>
    </>
  )
}

function BeatCard({ beat, index, detail, run }: { beat: BeatView; index: number; detail: EpisodeDetail; run: Run }) {
  const [asking, setAsking] = useState<string | null>(null)
  const { research } = detail
  const { beats, cast } = detail.script!
  const ready = beat.lines.some((l) => l.text.trim())

  const change = (patch: (b: BeatView) => { idea?: string; factIds?: string[] }) =>
    run((d) => api.setBeats(d, d.script!.beats.map((b) => (b.id === beat.id ? { ...b, ...patch(b) } : b))))
  const move = (step: 1 | -1) => run((d) => api.setBeats(d, shift(d.script!.beats, beat.id, step)))
  const approve = () => runSettled(run, [beat.id], (d) => api.approveBeat(d, beat.id, true, research.rev))
  const editLines = (edit: (lines: Line[]) => Line[]) =>
    run((d) => api.editLines(d, beat.id, edit(d.script!.beats.find((b) => b.id === beat.id)?.lines ?? [])))
  const editLine = (id: string, patch: Partial<Line>) => editLines((lines) => lines.map((l) => (l.id === id ? { ...l, ...patch } : l)))
  const choose = async (s: Staging, discardEdits: boolean) => {
    if (beat.edited && !discardEdits) return setAsking(s.id)
    setAsking(null)
    await runSettled(run, [beat.id], (d) => api.chooseStaging(d, beat.id, s.id, discardEdits))
  }

  return (
    <article className="beat">
      <header>
        <b>Ý {index + 1}</b>
        <DraftText group={beat.id} id={`${beat.id}-idea`} label={`Nội dung ý ${index + 1}`} saved={beat.idea} save={(idea) => change(() => ({ idea }))} />
        <Facts ids={beat.factIds} research={research} />
        <Status approved={beat.approved} stale={beat.stale} ready={ready} />
        <span className="dim">{minutes(beat.seconds)}</span>
        <button aria-label={`Đưa ý ${index + 1} lên`} disabled={index === 0} onClick={() => move(-1)}>↑</button>
        <button aria-label={`Đưa ý ${index + 1} xuống`} disabled={index === beats.length - 1} onClick={() => move(1)}>↓</button>
        <button aria-label={`Bỏ ý ${index + 1}`} disabled={beats.length === 1} onClick={() => setAsking('remove')}>✕</button>
      </header>
      {asking === 'remove' && (
        <div className="confirm">Bỏ ý này khỏi kịch bản? Bản hiện tại được cất lại.{' '}
          <button className="main" onClick={() => run((d) => api.setBeats(d, d.script!.beats.filter((b) => b.id !== beat.id)))}>Bỏ ý</button> <button onClick={() => setAsking(null)}>Thôi</button>
        </div>
      )}

      {beat.stagings.length > 0 && (
        <div className="stagings">
          {beat.stagings.map((s) => (
            <button key={s.id} aria-pressed={beat.chosen === s.id} onClick={() => choose(s, false)}>
              <b>{s.situation}</b>
              <span>{s.conflict}</span>
              <span className="punch">{s.punchline}</span>
              {s.acts?.map((a, i) => <span key={i} className="deed">{cast.find((c) => c.slug === a.who)?.name ?? a.who} {a.does}{a.changes && ` → ${a.changes}`}</span>)}
              {s.reply && <span className="dim">Trả lời nhận xét: {s.reply}</span>}
              <span className="peek">{s.lines.map((l, i) => <i key={i}>{l.text}</i>)}</span>
            </button>
          ))}
        </div>
      )}
      {beat.stagings.filter((s) => s.id === asking).map((s) => (
        <div key={s.id} className="confirm">Bạn đã sửa lời của ý này. Đổi sang “{s.situation}” sẽ thay bản đã sửa; bấm <i>Lấy lại bản đã sửa</i> để quay về.{' '}
          <button className="main" onClick={() => choose(s, true)}>Đổi cách diễn</button> <button onClick={() => setAsking(null)}>Thôi</button>
        </div>
      ))}

      <DialogueNotes script={detail.script!} beatId={beat.id} />
      {beat.lines.map((l, i) => (
        <div key={l.id} className="speech">
          <select aria-label={`Người nói câu ${i + 1}`} value={l.speaker} onChange={(e) => editLine(l.id, { speaker: e.target.value, kind: e.target.value === NARRATOR ? 'narration' : 'dialogue' })}>
            {cast.filter((c) => !c.of).map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
          </select>
          <DraftText group={beat.id} id={l.id} label={`Lời câu ${i + 1} của ý ${index + 1}`} saved={l.text} save={(text) => editLine(l.id, { text })} />
          {l.kind === 'narration'
            ? <button className={l.invented ? 'tag made' : 'tag'} title="Bấm để đổi giữa sự thật và hư cấu" onClick={() => editLine(l.id, { invented: !l.invented })}>{l.invented ? 'hư cấu' : 'sự thật'}</button>
            : <span className="tag made">lời thoại</span>}
          <button aria-label={`Đưa câu ${i + 1} lên`} disabled={i === 0} onClick={() => editLines((lines) => shift(lines, l.id, -1))}>↑</button>
          <button aria-label={`Đưa câu ${i + 1} xuống`} disabled={i === beat.lines.length - 1} onClick={() => editLines((lines) => shift(lines, l.id, 1))}>↓</button>
          <button aria-label={`Bỏ câu ${i + 1}`} onClick={() => editLines((lines) => lines.filter((x) => x.id !== l.id))}>✕</button>
        </div>
      ))}

      <div className="line">
        <button onClick={() => editLines((lines) => [...lines, { id: crypto.randomUUID().slice(0, 8), kind: 'narration', speaker: NARRATOR, text: '', invented: true }])}>+ Thêm câu</button>
        {beat.previousLines && <button onClick={() => runSettled(run, [beat.id], (d) => api.undoLines(d, beat.id))}>Lấy lại bản đã sửa</button>}
        <details>
          <summary>Gắn sự kiện</summary>
          {research.facts.map((f, i) => (
            <label key={f.id} className="check">
              <input type="checkbox" checked={beat.factIds.includes(f.id)} onChange={({ target: { checked } }) => change((b) => ({ factIds: [...b.factIds.filter((x) => x !== f.id), ...(checked ? [f.id] : [])] }))} />
              {i + 1}. {f.text}
            </label>
          ))}
        </details>
      </div>
      <div className="line act">
        <DraftText group={beat.id} id={`${beat.id}-note`} label={`Nhận xét cho AI về ý ${index + 1}`} placeholder="Nhận xét cho AI, ví dụ: ngắn hơn, cho anh lính cãi lại sếp" saved={beat.note ?? ''} save={(note) => run((d) => api.noteBeat(d, beat.id, note))} />
        {beat.approved
          ? <button onClick={() => run((d) => api.approveBeat(d, beat.id, false))}>Bỏ duyệt</button>
          : <button className="main" data-approve title="Ctrl+Enter: duyệt rồi sang ý kế tiếp" disabled={!ready} onClick={approve}>{beat.stale ? 'Duyệt lại' : 'Duyệt ý này'}</button>}
      </div>
    </article>
  )
}
