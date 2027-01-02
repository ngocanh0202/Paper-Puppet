import { useEffect, useRef, useState } from 'react'
import { Loading, SlowImage } from '../Loading.tsx'
import { findEpisodes, MARK_NAMES, MARKS, type EpisodeCard, type Mark, type TrashCard } from '../../shared/studio.ts'
import type { Act, Data, Go } from '../App.tsx'
import { api } from '../api.ts'
import { Receive } from '../script/Receive.tsx'
import { NewEpisode, REMEMBERED } from '../script/ScriptTab.tsx'
import { Share, weight } from '../script/Share.tsx'
import { minutes } from '../script/common.tsx'
import { useLive } from '../useLive.ts'
import { Copies } from './Copies.tsx'
import { Details } from './Details.tsx'
import '../script/script.css'
import './studio.css'

const LOOKS = ['grid', 'board'] as const
const FILTERS = ['all', ...MARKS] as const
/** Lựa chọn còn nhớ cả khi mở lại app. */
function useStored<T extends string>(key: string, options: readonly T[]): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => options.find((o) => o === localStorage.getItem(key)) ?? options[0]!)
  return [value, (next) => { localStorage.setItem(key, next); setValue(next) }]
}

type Panel = { kind: 'new' } | { kind: 'receive' } | { kind: 'share'; card: EpisodeCard }

/** Mọi tập trong xưởng: xem, mở, đổi tên, chia sẻ, xóa, lấy lại. */
export function StudioTab({ data, act, go }: { data: Data; act: Act; go: Go }) {
  const { value, reload } = useLive(() => api.studio(), 3000, [])
  const [panel, setPanel] = useState<Panel | null>(null)
  /** Tập đang xem thông tin chi tiết. */
  const [seen, setSeen] = useState<string | null>(null)
  /** Tập đang xem các bản sao lưu. */
  const [kept, setKept] = useState<EpisodeCard | null>(null)
  const [look, setLook] = useStored('paper-puppet-studio-look', LOOKS)
  const [filter, setFilter] = useStored('paper-puppet-studio-filter', FILTERS)
  const [text, setText] = useState('')
  const [dragged, setDragged] = useState<EpisodeCard | null>(null)
  const [over, setOver] = useState<Mark | null>(null)
  const transfer = useLive(() => api.transfer(), panel && panel.kind !== 'new' ? 700 : 3000, [])
  if (!value) return <Loading text="Đang mở Tập phim" />
  const { episodes, trash } = value
  const run = (work: () => Promise<unknown>) => act(async () => { try { await work() } finally { await reload() } })
  const open = (slug: string, built: boolean) => {
    localStorage.setItem(REMEMBERED, slug)
    go(built ? 'video' : 'script')
  }
  const toggle = (kind: 'new' | 'receive') => setPanel(panel?.kind === kind ? null : { kind })
  const board = look === 'board'
  const { shown, counts } = findEpisodes(episodes, text, board || filter === 'all' ? undefined : filter)
  const card = (c: EpisodeCard) => <Card key={c.slug} card={c} run={run} open={open} share={() => setPanel({ kind: 'share', card: c })} detail={() => setSeen(c.slug)} copies={() => setKept(c)} {...(board && { drag: (on: boolean) => { setDragged(on ? c : null); setOver(null) } })} />
  const drop = (mark: Mark) => {
    if (dragged && dragged.mark !== mark) void run(() => api.markEpisode(dragged.slug, mark, dragged.markRev))
    setDragged(null)
    setOver(null)
  }
  const inside = episodes.find((c) => c.slug === seen)
  const { incoming } = transfer.value ?? {}
  return (
    <main className="episodes">
      <div className="bar">
        <h2>Tập phim</h2>{episodes.length > 0 && <span className="dim">{episodes.length} tập</span>}
        <span className="end buttons">
          <button aria-pressed={panel?.kind === 'new'} onClick={() => toggle('new')}>+ Tập mới</button>
          <button className={incoming ? 'running' : ''} aria-pressed={panel?.kind === 'receive'} onClick={() => toggle('receive')} title="Nhận trọn một tập từ máy khác, bằng link hoặc file">Nhận tập phim</button>
        </span>
      </div>
      <div className="under">
        {panel && (
          <div className="sheet pop" onKeyDown={(e) => { if (e.key === 'Escape') setPanel(null) }}>
            {panel.kind === 'new' ? <NewEpisode act={act} onCreated={(slug) => open(slug, false)} />
              : panel.kind === 'receive' ? <Receive live={transfer} act={act} data={data} onOpen={(slug) => open(slug, false)} />
                : <Share key={panel.card.slug} episode={panel.card} live={transfer} act={act} />}
            <button className="shut" onClick={() => setPanel(null)}>Đóng</button>
          </div>
        )}
      </div>
      {episodes.length > 0 && (
        <div className="sift">
          <input type="search" aria-label="Tìm tập" placeholder="Tìm tập" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setText('') }} />
          {!board && <div className="buttons" role="group" aria-label="Lọc theo nhãn">{FILTERS.map((f) => <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f === 'all' ? 'Tất cả' : MARK_NAMES[f]} <span className="dim">{counts[f]}</span></button>)}</div>}
          <div className="buttons end" role="group" aria-label="Chế độ xem"><button aria-pressed={!board} onClick={() => setLook('grid')}>Lưới</button><button aria-pressed={board} onClick={() => setLook('board')}>Kanban</button></div>
        </div>
      )}
      {!episodes.length ? <div className="empty"><p>Chưa có tập nào. Nhắn agent: <code>làm tập về trận Bạch Đằng</code></p><p className="dim">hoặc bấm <i>+ Tập mới</i> để tạo tập trống.</p></div>
        : !shown.length ? <div className="empty"><p>{text.trim() ? `Không có tập nào khớp “${text.trim()}”${!board && filter !== 'all' ? ` trong ${MARK_NAMES[filter]}` : ''}.` : `Chưa có tập nào ở ${filter === 'all' ? 'đây' : MARK_NAMES[filter]}.`}</p><button onClick={() => { setText(''); setFilter('all') }}>Xem tất cả</button></div>
          : !board ? <ul className="tapes">{shown.map(card)}</ul> : (
            <div className="kanban">
              {MARKS.map((m) => (
                <section key={m} className={over === m && dragged?.mark !== m ? 'over' : ''} aria-label={MARK_NAMES[m]}
                  onDragOver={(e) => { if (dragged) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (over !== m) setOver(m) } }}
                  onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null) }}
                  onDrop={(e) => { if (dragged) { e.preventDefault(); drop(m) } }}>
                  <h3><i className={`markdot ${m}`} />{MARK_NAMES[m]} <span className="dim">{counts[m]}</span></h3>
                  {counts[m] ? <ul>{shown.filter((c) => c.mark === m).map(card)}</ul> : <p className="dim">{text.trim() ? 'Không có tập nào khớp' : 'Kéo tập vào đây'}</p>}
                </section>
              ))}
            </div>
          )}
      {inside && <Details key={inside.slug} card={inside} close={() => setSeen(null)} open={() => open(inside.slug, inside.built)} />}
      {kept && <Copies key={kept.slug} card={kept} act={act} close={() => { setKept(null); void reload() }} />}
      {trash.length > 0 && (
        <details className="bin">
          <summary>Thùng rác ({trash.length})</summary>
          <p className="dim">Tập ở đây vẫn còn nguyên và lấy lại được. App không tự dọn.</p>
          <ul>{trash.map((t) => <Binned key={t.slug} card={t} run={run} />)}</ul>
        </details>
      )}
    </main>
  )
}

type Run = (work: () => Promise<unknown>) => Promise<boolean>

/** `drag` chỉ có ở Kanban: báo lúc bắt đầu và lúc thôi kéo. */
function Card({ card, run, open, share, detail, copies, drag }: { card: EpisodeCard; run: Run; open: (slug: string, built: boolean) => void; share: () => void; detail: () => void; copies: () => void; drag?: (on: boolean) => void }) {
  const { slug, title, name, seconds, estimated, stage, built, shorts, image, broken, mark, markRev } = card
  const [mode, setMode] = useState<'menu' | 'mark' | 'rename' | 'remove' | null>(null)
  const [lost, setLost] = useState<string>()
  const [busy, setBusy] = useState(false)
  const box = useRef<HTMLLIElement>(null)
  // Bấm ra ngoài thì đóng, như mọi menu.
  useEffect(() => {
    if (!mode) return
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setMode(null) }
    addEventListener('pointerdown', away)
    return () => removeEventListener('pointerdown', away)
  }, [mode])
  const shown = name ?? title
  const work = async (what: () => Promise<unknown>) => {
    setBusy(true)
    if (await run(what)) setMode(null)
    setBusy(false)
  }
  return (
    <li ref={box} className="tape" draggable={Boolean(drag) && !mode && !busy} onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', shown); drag?.(true) }} onDragEnd={() => drag?.(false)} onKeyDown={(e) => { if (e.key === 'Escape') setMode(null) }}>
      <button className="cover" onClick={() => open(slug, built)} disabled={Boolean(broken)} aria-label={`Mở ${shown}`}>
        {image && image !== lost ? <SlowImage key={slug} src={image} alt="" draggable={false} loading="lazy" onError={() => setLost(image)} /> : <span className="nocover" aria-hidden="true">{shown.trim()[0]?.toUpperCase()}</span>}
        {seconds !== null && <span className="length" title={estimated ? 'Độ dài ước tính, vì chưa đủ giọng' : 'Độ dài video'}>{estimated && '≈ '}{minutes(seconds)}</span>}
      </button>
      <div className="about">
        <div className="marked">
          <button className="tapemark" disabled={busy} aria-expanded={mode === 'mark'} title="Bấm để đổi nhãn" onClick={() => setMode(mode === 'mark' ? null : 'mark')}><i className={`markdot ${mark}`} />{MARK_NAMES[mark]}</button>
          {mode === 'mark' && (
            <div className="tapemenu pop">
              {MARKS.map((m) => <button key={m} aria-pressed={m === mark} disabled={busy} onClick={() => (m === mark ? setMode(null) : work(() => api.markEpisode(slug, m, markRev)))}><i className={`markdot ${m}`} />{MARK_NAMES[m]}</button>)}
            </div>
          )}
        </div>
        <h3 title={shown}>{shown}</h3>
        {name && name !== title && <p className="dim">{title}</p>}
        <p className={broken ? 'warning' : 'dim'}>{broken ?? stage}{shorts > 0 && ` · ${shorts} short`}</p>
      </div>
      {mode === 'rename' ? <Rename title={title} busy={busy} close={() => setMode(null)} save={(next) => work(() => api.renameEpisode(slug, next, card.rev))} />
        : mode === 'remove' ? (
          <div className="ask" role="alertdialog" aria-label={`Xóa ${title}`}>
            <p>Đưa “{title}” vào Thùng rác? Bạn lấy lại được bất cứ lúc nào.</p>
            <div className="buttons"><button className="main" autoFocus disabled={busy} onClick={() => work(() => api.trashEpisode(slug))}>{busy ? 'Đang xóa...' : 'Xóa'}</button><button onClick={() => setMode(null)}>Thôi</button></div>
          </div>
        ) : (
          <div className="buttons">
            <button className="main" disabled={Boolean(broken)} onClick={() => open(slug, built)}>Mở</button>
            <button className="more" aria-label={`Việc khác với ${title}`} aria-expanded={mode === 'menu'} onClick={() => setMode(mode === 'menu' ? null : 'menu')}>⋯</button>
            {mode === 'menu' && (
              <div className="tapemenu pop">
                {!broken && <><button onClick={() => { setMode(null); detail() }}>Thông tin chi tiết</button><button onClick={() => open(slug, false)}>Mở kịch bản</button><button onClick={() => setMode('rename')}>Đổi tên</button><button onClick={() => { setMode(null); share() }}>Chia sẻ</button></>}
                <button onClick={() => { setMode(null); copies() }}>Bản sao lưu</button>
                <button className="danger" onClick={() => setMode('remove')}>Xóa</button>
              </div>
            )}
          </div>
        )}
    </li>
  )
}

function Rename({ title, busy, save, close }: { title: string; busy: boolean; save: (title: string) => void; close: () => void }) {
  const [text, setText] = useState(title)
  return (
    <form className="ask" onSubmit={(e) => { e.preventDefault(); save(text) }}>
      <label>Tên tập<input autoFocus required maxLength={120} value={text} onFocus={(e) => e.target.select()} onChange={(e) => setText(e.target.value)} /></label>
      <div className="buttons"><button className="main" disabled={busy || !text.trim()}>Lưu</button><button type="button" onClick={close}>Thôi</button></div>
    </form>
  )
}

function Binned({ card: { slug, title, at, recorded, renders, bytes }, run }: { card: TrashCard; run: Run }) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const work = async (what: () => Promise<unknown>) => { setBusy(true); await run(what); setBusy(false) }
  const gone = [recorded && `${recorded} câu bạn đã thu giọng`, renders && `${renders} video đã xuất`].filter(Boolean)
  return (
    <li>
      <div><b>{title}</b> <span className="dim">{[at && `xóa ngày ${new Date(at).toLocaleDateString('vi-VN')}`, weight(bytes)].filter(Boolean).join(' · ')}</span></div>
      {asking ? (
        <div role="alertdialog" aria-label={`Xóa hẳn ${title}`}>
          <p className="warning">Xóa hẳn “{title}”, cả các bản sao lưu của nó? Không lấy lại được nữa. {gone.length ? `Mất luôn ${gone.join(' và ')}.` : 'Tập này chưa có giọng tự thu hay video nào.'} Video, ảnh bìa đã lưu ra thư mục khác thì vẫn còn.</p>
          <div className="buttons"><button className="danger" disabled={busy} onClick={() => work(() => api.deleteEpisode(slug))}>Xóa hẳn</button><button autoFocus onClick={() => setAsking(false)}>Thôi</button></div>
        </div>
      ) : <div className="buttons"><button disabled={busy} onClick={() => work(() => api.restoreEpisode(slug))}>Lấy lại</button><button className="danger" disabled={busy} onClick={() => setAsking(true)}>Xóa hẳn</button></div>}
    </li>
  )
}
