import { useEffect, useRef, useState } from 'react'
import { PART_NAMES, type CopyCard, type CopyDiff, type CopyPart, type PartDiff, type PartState } from '../../shared/copies.ts'
import type { EpisodeCard } from '../../shared/studio.ts'
import type { Act } from '../App.tsx'
import { api } from '../api.ts'
import { Loading } from '../Loading.tsx'
import { useLive } from '../useLive.ts'

const when = (at: string) => new Date(at).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' })
const nameOf = ({ name, by }: CopyCard) => name ?? (by === 'app' ? 'Tự chụp trước khi AI sửa' : by === 'agent' ? 'AI chụp' : 'Bạn chụp')
const STATES: Record<PartState, string> = { same: 'Giống hệt', changed: 'Khác', added: 'Lúc sao lưu chưa có', missing: 'Bây giờ không còn', broken: 'File bây giờ bị hỏng', unreadable: 'Hỏng từ lúc sao lưu' }
/** Lấy lại được phần này, và lấy lại thì có gì đổi. */
const canRestore = ({ state }: PartDiff) => state === 'changed' || state === 'missing' || state === 'broken'

/** Các bản sao lưu của một tập: chụp, so với bây giờ, lấy lại. */
export function Copies({ card, act, close }: { card: Pick<EpisodeCard, 'slug' | 'title'>; act: Act; close: () => void }) {
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => { box.current?.showModal() }, [])
  const { slug, title } = card
  const { value, reload } = useLive(() => api.copies(slug), 4000, [slug])
  const [name, setName] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [told, setTold] = useState('')
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true)
    setTold('')
    const done = await act(async () => { try { await work() } finally { await reload() } })
    setBusy(false)
    return done
  }
  return (
    <dialog ref={box} className="details copies pop" aria-label={`Bản sao lưu của ${title}`} onClose={close} onClick={(e) => { if (e.target === e.currentTarget) close() }}>
      <div className="inside">
        <div className="line"><h2>Bản sao lưu: {title}</h2><button onClick={close}>Đóng</button></div>
        <p className="dim">Giữ lời, cảnh, giọng đang chọn, timeline, short và bài đăng. App tự chụp trước khi AI sửa tập. Hình trong Kho và video đã xuất không nằm trong này.</p>
        <form className="folder" onSubmit={(e) => { e.preventDefault(); void run(() => api.makeCopy(slug, name)).then((ok) => { if (ok) setName('') }) }}>
          <input aria-label="Tên bản sao lưu" placeholder="Tên, không bắt buộc" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          <button className="main" disabled={busy}>Sao lưu ngay</button>
        </form>
        <p role="status">{told}</p>
        {!value ? <Loading small text="Đang xem các bản sao lưu" /> : !value.copies.length ? <p className="dim">Chưa có bản nào. Bấm Sao lưu ngay để giữ lại tập như bây giờ.</p> : (
          <ul>
            {value.copies.map((c) => (
              <li key={c.id}>
                <div className="line">
                  <div><b>{nameOf(c)}</b><br /><span className="dim">{when(c.at)}</span></div>
                  <button aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)}>{open === c.id ? 'Thu lại' : 'So với bây giờ'}</button>
                </div>
                {open === c.id && <Compared slug={slug} copy={c} busy={busy} run={run} done={(text) => { setOpen(null); setTold(text) }} />}
              </li>
            ))}
          </ul>
        )}
      </div>
    </dialog>
  )
}

function Compared({ slug, copy, busy, run, done }: { slug: string; copy: CopyCard; busy: boolean; run: (work: () => Promise<unknown>) => Promise<boolean>; done: (text: string) => void }) {
  const [diff, setDiff] = useState<CopyDiff | null>(null)
  const [error, setError] = useState('')
  const [picked, setPicked] = useState<CopyPart[]>([])
  const [asking, setAsking] = useState<'restore' | 'remove' | null>(null)
  useEffect(() => {
    let left = false
    api.compareCopy(slug, copy.id).then((d) => { if (!left) { setDiff(d); setPicked(d.parts.filter(canRestore).map((p) => p.part)) } }, (e: Error) => { if (!left) setError(e.message) })
    return () => { left = true }
  }, [slug, copy.id])
  const restore = () => run(async () => {
    const { restored } = await api.restoreCopy(slug, copy.id, picked)
    done(restored.length ? `Đã lấy lại: ${restored.map((p) => PART_NAMES[p]).join(', ')}. Bản ngay trước đó cũng đã được giữ lại.` : 'Tập đang giống bản này nên không có gì phải đổi.')
  })
  const same = diff && !diff.parts.some((p) => p.state !== 'same')
  return (
    <div className="compared">
      {error ? <p className="warning">{error}</p> : !diff ? <Loading small text="Đang so với tập bây giờ" /> : same ? <p>Tập bây giờ giống hệt bản này.</p> : diff.parts.map((p) => (
        <details key={p.part} open={p.state === 'changed' && p.rows.length <= 12}>
          <summary>
            {canRestore(p) && <input type="checkbox" aria-label={`Lấy lại phần ${p.name}`} checked={picked.includes(p.part)} onClick={(e) => e.stopPropagation()} onChange={(e) => setPicked(e.target.checked ? [...picked, p.part] : picked.filter((x) => x !== p.part))} />}
            <b>{p.name}</b> <span className={p.state === 'same' || p.state === 'added' ? 'dim' : 'warning'}>{STATES[p.state]}{p.rows.length > 0 && ` ${p.rows.length} chỗ`}</span>
          </summary>
          {p.rows.length > 0 && <ul>{p.rows.map((r, i) => (
            <li key={i}><span className="dim">{r.where}</span>{r.was !== undefined && <p><b>Bản sao:</b> {r.was}</p>}{r.now !== undefined && <p><b>Bây giờ:</b> {r.now}</p>}</li>
          ))}</ul>}
        </details>
      ))}
      {asking === 'restore' ? (
        <div role="alertdialog" aria-label="Lấy lại bản sao lưu">
          <p>Đưa {picked.map((p) => PART_NAMES[p]).join(', ')} về như lúc {when(copy.at)}? Những gì sửa sau đó ở các phần này sẽ bị thay. App giữ lại bản bây giờ trước, nên đổi ý được.</p>
          <div className="buttons"><button className="main" autoFocus disabled={busy} onClick={restore}>{busy ? 'Đang lấy lại...' : 'Lấy lại'}</button><button onClick={() => setAsking(null)}>Thôi</button></div>
        </div>
      ) : asking === 'remove' ? (
        <div role="alertdialog" aria-label="Xóa bản sao lưu">
          <p>Xóa bản sao lưu này? Không lấy lại được nữa. Tập không bị đụng tới.</p>
          <div className="buttons"><button className="danger" disabled={busy} onClick={() => run(() => api.removeCopy(slug, copy.id))}>Xóa bản này</button><button autoFocus onClick={() => setAsking(null)}>Thôi</button></div>
        </div>
      ) : (
        <div className="buttons">
          {diff && !same && <button className="main" disabled={busy || !picked.length} onClick={() => setAsking('restore')}>Lấy lại phần đã chọn</button>}
          <button className="danger" disabled={busy} onClick={() => setAsking('remove')}>Xóa bản này</button>
        </div>
      )}
    </div>
  )
}
