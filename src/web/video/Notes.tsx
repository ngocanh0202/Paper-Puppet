import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { clock } from '../../shared/moment.ts'
import type { VideoNoteView } from '../../shared/notes.ts'
import type { RuleAbout } from '../../shared/rules.ts'
import type { Player } from './player.ts'
import { RuleForm } from './RuleForm.tsx'

/** Ghi chú đang viết, hoặc đang sửa nếu có `id`. */
export interface NoteDraft { id?: string; from: number; to: number; text: string }
export const NOTE_ROW = 20
const LEAST = 0.2
const DRAG_PX = 3
const STATE: Record<VideoNoteView['state'], string> = { open: 'Chờ AI sửa', answered: 'AI đã sửa, bạn xem lại', done: 'Đã xong' }

export interface Band { key: string; id?: string; from: number; to: number; text: string; state: string; lane: number }
/** Các dải ghi chú trên timeline; trùng giờ thì nằm ở làn khác nhau. */
export function bandsOf(notes: VideoNoteView[], draft: NoteDraft | null): { bands: Band[]; lanes: number } {
  const all = notes.filter((n) => n.found !== 'gone' && n.id !== draft?.id).map((n) => ({ key: n.id, id: n.id, from: n.from, to: n.to, text: n.text, state: n.state as string }))
  if (draft) all.push({ key: 'draft', id: draft.id!, from: draft.from, to: draft.to, text: draft.text || 'Ghi chú mới', state: 'draft' })
  const ends: number[] = []
  const bands = all.sort((a, b) => a.from - b.from).map((b) => {
    const free = ends.findIndex((end) => end <= b.from + 0.001)
    const lane = free < 0 ? ends.length : free
    ends[lane] = b.to
    return { ...b, lane }
  })
  return { bands, lanes: Math.max(1, ends.length) }
}

/** Hàng ghi chú trên timeline: kéo ở chỗ trống để đánh dấu một khoảng, kéo dải để dời hay đổi độ dài. */
export function NotesRow({ bands, lanes, top, px, total, current, player, change, open }: {
  bands: Band[]; lanes: number; top: number; px: number; total: number; current: string | null; player: Player | null
  /** `id` trống là ghi chú mới. */
  change: (range: { id?: string; from: number; to: number; fresh?: boolean }) => void
  open: (id: string) => void
}) {
  const row = useRef<HTMLDivElement>(null)
  const drag = useRef<{ mode: 'draw' | 'move' | 'start' | 'end'; x: number; band?: Band; going: boolean } | null>(null)
  const at = (e: PointerEvent) => Math.max(0, Math.min(total, (e.clientX - row.current!.getBoundingClientRect().left) / px))
  const down = (e: PointerEvent) => {
    e.stopPropagation()
    if (e.button !== 0) return
    const target = e.target as HTMLElement
    const band = bands.find((b) => b.key === target.closest<HTMLElement>('[data-note]')?.dataset.note)
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { mode: band ? (target.dataset.edge as 'start' | 'end') ?? 'move' : 'draw', x: at(e), band, going: false }
  }
  const move = (e: PointerEvent) => {
    const d = drag.current
    if (!d || (!d.going && Math.abs(at(e) - d.x) * px < DRAG_PX)) return
    const [first, now] = [!d.going, at(e)]
    d.going = true
    if (!d.band) return change({ from: Math.min(d.x, now), to: Math.max(d.x + LEAST, now), fresh: first })
    const { id, from, to } = d.band
    const by = Math.max(-from, Math.min(total - to, now - d.x))
    change(d.mode === 'move' ? { id, from: from + by, to: to + by } : d.mode === 'start' ? { id, from: Math.min(now, to - LEAST), to } : { id, from, to: Math.max(now, from + LEAST) })
  }
  const up = (e: PointerEvent) => {
    const d = drag.current
    drag.current = null
    if (!d) return
    // Vừa đánh dấu xong thì cho xem đúng chỗ bắt đầu.
    if (d.going) { if (!d.band) player?.seek(Math.min(d.x, at(e))) }
    else if (d.band?.id) open(d.band.id)
    else if (!d.band) player?.seek(at(e))
  }
  return (
    <div ref={row} className="notesrow" title="Kéo ở đây để đánh dấu một khoảng rồi ghi chú" style={{ top, height: lanes * NOTE_ROW, width: total * px }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null }}>
      {bands.map((b) => (
        <div key={b.key} data-note={b.key} className={`clip note ${b.state}`} aria-current={b.state === 'draft' || b.id === current} title={b.text}
          style={{ left: b.from * px, width: Math.max(6, (b.to - b.from) * px), top: b.lane * NOTE_ROW, height: NOTE_ROW - 2 }}>{b.text}<i data-edge="start" /><i data-edge="end" /></div>
      ))}
    </div>
  )
}

export function NotesPanel({ notes, draft, setDraft, current, open, start, save, settle, remove, close, player, total, order, rule }: {
  notes: VideoNoteView[]; draft: NoteDraft | null; setDraft: (d: NoteDraft | null) => void; current: string | null; open: (id: string) => void
  start: () => void; save: (d: NoteDraft) => void; settle: (n: VideoNoteView, ok: boolean) => void; remove: (n: VideoNoteView) => void
  close: () => void; player: Player; total: number; order: string
  /** Ghi lời chê thành luật của kênh. */
  rule: (n: VideoNoteView, rule: { text: string; about: RuleAbout }) => Promise<boolean>
}) {
  const [copied, setCopied] = useState(false)
  const waiting = notes.filter((n) => n.state !== 'done')
  const done = notes.filter((n) => n.state === 'done')
  const card = (n: VideoNoteView) => (
    <Card key={n.id} note={n} current={n.id === current} open={open} settle={settle} remove={remove} rule={(x) => rule(n, x)} edit={() => { open(n.id); setDraft({ id: n.id, from: n.from, to: n.to, text: n.text }) }} />
  )
  return (
    <div className="inspector notes">
      <div className="line"><h2>Ghi chú cho AI</h2><button onClick={close}>Đóng</button></div>
      {draft ? <Form key={draft.id ?? 'new'} draft={draft} setDraft={setDraft} save={save} player={player} total={total} />
        : <button className="main" onClick={start}>Ghi chú ở chỗ đang xem</button>}
      {!notes.length && !draft && <p className="dim">Thấy chỗ nào chưa ưng thì dừng ở đó và bấm nút trên, hoặc kéo một khoảng ở hàng Ghi chú trên timeline. Ghi xong thì bảo AI sửa theo ghi chú.</p>}
      {waiting.some((n) => n.state === 'open') && !draft && <button title={order} onClick={async () => { await navigator.clipboard.writeText(order); setCopied(true); setTimeout(() => setCopied(false), 2000) }}>{copied ? 'Đã chép' : 'Chép câu nhờ AI sửa'}</button>}
      {waiting.map(card)}
      {done.length > 0 && <details><summary>{done.length} ghi chú đã xong</summary>{done.map(card)}</details>}
    </div>
  )
}

function Card({ note: n, current, open, settle, remove, edit, rule }: {
  note: VideoNoteView; current: boolean; open: (id: string) => void; settle: (n: VideoNoteView, ok: boolean) => void; remove: (n: VideoNoteView) => void; edit: () => void; rule: (x: { text: string; about: RuleAbout }) => Promise<boolean>
}) {
  const [ruling, setRuling] = useState<'no' | 'open' | 'saved'>('no')
  const box = useRef<HTMLElement>(null)
  useEffect(() => { if (current) box.current?.scrollIntoView({ block: 'nearest' }) }, [current])
  return (
    <article ref={box} className="note" aria-current={current}>
      {n.found === 'gone' ? <small className="warning">Đoạn này không còn trong video</small> : <button className="when" title="Tới đoạn này" onClick={() => open(n.id)}>{clock(n.from)} - {clock(n.to)}</button>}
      <small className={n.state === 'answered' ? 'warning' : 'dim'}>{STATE[n.state]}</small>
      <p>{n.text}</p>
      {n.replies.map((r, i) => <p key={i} className="reply">AI: {r}</p>)}
      <div className="line">
        {n.state === 'answered' && <><button className="main" onClick={() => settle(n, true)}>Được rồi</button><button onClick={() => settle(n, false)}>Chưa được</button></>}
        {n.state === 'done' && <button onClick={() => settle(n, false)}>Mở lại</button>}
        {n.found !== 'gone' && n.state !== 'done' && <button onClick={edit}>Sửa</button>}
        {ruling !== 'open' && <button disabled={ruling === 'saved'} title="AI sẽ đọc luật này trước khi làm mọi tập sau" onClick={() => setRuling('open')}>{ruling === 'saved' ? 'Đã ghi thành luật' : 'Ghi thành luật của kênh'}</button>}
        <button onClick={() => remove(n)}>Xóa</button>
      </div>
      {ruling === 'open' && <RuleForm text={n.text.slice(0, 200)} name="Ghi luật" save={async (x) => { const ok = await rule(x); if (ok) setTimeout(() => setRuling('saved')); return ok }} close={() => setRuling('no')} />}
    </article>
  )
}

function Form({ draft, setDraft, save, player, total }: { draft: NoteDraft; setDraft: (d: NoteDraft | null) => void; save: (d: NoteDraft) => void; player: Player; total: number }) {
  const { from, to, text } = draft
  // Kéo dời một mốc qua mốc kia thì mốc kia dời theo.
  const setFrom = (t: number) => { const at = Math.min(t, total - LEAST); setDraft({ ...draft, from: at, to: Math.max(to, at + LEAST) }) }
  const setTo = (t: number) => { const at = Math.max(t, LEAST); setDraft({ ...draft, to: at, from: Math.min(from, at - LEAST) }) }
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(draft) }}>
      <div className="span"><span>Từ <b>{clock(from)}</b></span><button type="button" onClick={() => setFrom(player.time)}>Lấy chỗ đang xem</button></div>
      <div className="span"><span>Đến <b>{clock(to)}</b></span><button type="button" onClick={() => setTo(player.time)}>Lấy chỗ đang xem</button></div>
      <textarea autoFocus rows={4} maxLength={2000} aria-label="Ghi chú" placeholder="Muốn đổi gì ở đoạn này? Ví dụ: cho sấm kéo dài hơn" value={text} onChange={(e) => setDraft({ ...draft, text: e.target.value })}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && text.trim()) save(draft) }} />
      <div className="line"><button className="main" disabled={!text.trim()}>Lưu ghi chú</button><button type="button" onClick={() => setDraft(null)}>Thôi</button></div>
    </form>
  )
}
