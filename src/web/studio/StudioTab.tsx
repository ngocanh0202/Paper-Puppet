import { useEffect, useRef, useState } from 'react'
import type { EpisodeCard, TrashCard } from '../../shared/studio.ts'
import type { Act, Data, Go } from '../App.tsx'
import { api } from '../api.ts'
import { Receive } from '../script/Receive.tsx'
import { NewEpisode, REMEMBERED } from '../script/ScriptTab.tsx'
import { Share, weight } from '../script/Share.tsx'
import { minutes } from '../script/common.tsx'
import { useLive } from '../useLive.ts'
import '../script/script.css'
import './studio.css'

type Panel = { kind: 'new' } | { kind: 'receive' } | { kind: 'share'; card: EpisodeCard }

/** Mọi tập trong xưởng: xem, mở, đổi tên, chia sẻ, xóa, lấy lại. */
export function StudioTab({ data, act, go }: { data: Data; act: Act; go: Go }) {
  const { value, reload } = useLive(() => api.studio(), 3000, [])
  const [panel, setPanel] = useState<Panel | null>(null)
  const transfer = useLive(() => api.transfer(), panel && panel.kind !== 'new' ? 700 : 3000, [])
  if (!value) return null
  const { episodes, trash } = value
  const run = (work: () => Promise<unknown>) => act(async () => { try { await work() } finally { await reload() } })
  const open = (slug: string, built: boolean) => {
    localStorage.setItem(REMEMBERED, slug)
    go(built ? 'video' : 'script')
  }
  const toggle = (kind: 'new' | 'receive') => setPanel(panel?.kind === kind ? null : { kind })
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
      {episodes.length ? (
        <ul className="tapes">
          {episodes.map((c) => <Card key={c.slug} card={c} run={run} open={open} share={() => setPanel({ kind: 'share', card: c })} />)}
        </ul>
      ) : <div className="empty"><p>Chưa có tập nào. Nhắn agent: <code>làm tập về trận Bạch Đằng</code></p><p className="dim">hoặc bấm <i>+ Tập mới</i> để tạo tập trống.</p></div>}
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

function Card({ card, run, open, share }: { card: EpisodeCard; run: Run; open: (slug: string, built: boolean) => void; share: () => void }) {
  const { slug, title, name, seconds, estimated, stage, built, shorts, image, broken } = card
  const [mode, setMode] = useState<'menu' | 'rename' | 'remove' | null>(null)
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
    <li ref={box} className="tape" onKeyDown={(e) => { if (e.key === 'Escape') setMode(null) }}>
      <button className="cover" onClick={() => open(slug, built)} disabled={Boolean(broken)} aria-label={`Mở ${shown}`}>
        {image && image !== lost ? <img src={image} alt="" loading="lazy" onError={() => setLost(image)} /> : <span className="nocover" aria-hidden="true">{shown.trim()[0]?.toUpperCase()}</span>}
        {seconds !== null && <span className="length" title={estimated ? 'Độ dài ước tính, vì chưa đủ giọng' : 'Độ dài video'}>{estimated && '≈ '}{minutes(seconds)}</span>}
      </button>
      <div className="about">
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
                {!broken && <><button onClick={() => open(slug, false)}>Mở kịch bản</button><button onClick={() => setMode('rename')}>Đổi tên</button><button onClick={() => { setMode(null); share() }}>Chia sẻ</button></>}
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
          <p className="warning">Xóa hẳn “{title}”? Không lấy lại được nữa. {gone.length ? `Mất luôn ${gone.join(' và ')}.` : 'Tập này chưa có giọng tự thu hay video nào.'} Video, ảnh bìa đã lưu ra thư mục khác thì vẫn còn.</p>
          <div className="buttons"><button className="danger" disabled={busy} onClick={() => work(() => api.deleteEpisode(slug))}>Xóa hẳn</button><button autoFocus onClick={() => setAsking(false)}>Thôi</button></div>
        </div>
      ) : <div className="buttons"><button disabled={busy} onClick={() => work(() => api.restoreEpisode(slug))}>Lấy lại</button><button className="danger" disabled={busy} onClick={() => setAsking(true)}>Xóa hẳn</button></div>}
    </li>
  )
}
