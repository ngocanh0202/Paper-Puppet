import { useEffect, useState } from 'react'
import { Loading } from '../Loading.tsx'
import type { RenderIssue, RenderView } from '../../shared/render.ts'
import type { Short } from '../../shared/episode.ts'
import type { Act, Go } from '../App.tsx'
import { api, media } from '../api.ts'
import { minutes } from '../script/common.tsx'
import { inShell, tellShell } from '../shell.ts'
import { useLive } from '../useLive.ts'
import { SavedAt, SaveTo } from './SaveTo.tsx'

const STATE: Record<RenderView['state'], string> = { waiting: 'Đang chờ', running: 'Đang xuất', done: 'Xong', failed: 'Bị lỗi', cancelled: 'Đã hủy' }
const PLACE = { script: 'Mở Kịch bản', voice: 'Mở bước Giọng', library: 'Mở kho hình', timeline: 'Tới đoạn đó' } as const
const LONG = 'long'

export function RenderPanel({ slug, rev, shorts, shortId, act, go, jump }: {
  slug: string; rev: number; shorts: Short[]; shortId: string | null; act: Act; go: Go; jump: (sceneId: string) => void
}) {
  const [target, setTarget] = useState(shortId ?? LONG)
  useEffect(() => setTarget(shortId ?? LONG), [shortId])
  const id = target === LONG ? undefined : target
  const { value: check, reload: recheck } = useLive(() => api.renderCheck(slug, id), 5000, [slug, id])
  useEffect(() => void recheck(), [rev])
  const { value: renders, reload } = useLive(() => api.renders(slug), 1000, [slug])
  const { value: credits } = useLive(() => api.credits(slug, id), 5000, [slug, id, rev])
  /** Đã bấm xuất gì, đang hỏi lưu vào đâu. */
  const [asking, setAsking] = useState<{ ids: (string | undefined)[]; what: string } | null>(null)
  useEffect(() => setAsking(null), [id])
  /** Bản nháp còn sót từ khi app còn cho xuất nháp: không lẫn vào danh sách, chỉ mời xóa. */
  const drafts = renders?.filter((r) => r.draft) ?? []
  const [dropping, setDropping] = useState(false)
  const [erasing, setErasing] = useState(false)
  const [dropped, setDropped] = useState('')
  const [tidied, setTidied] = useState('')
  const start = (folder?: string) => act(async () => {
    for (const x of asking!.ids) await api.startRender(slug, { shortId: x, folder })
    setAsking(null)
    await reload()
  })
  const issue = (i: RenderIssue) => (
    <li key={i.message}>{i.message}{' '}
      {i.go === 'timeline' ? i.sceneId && <button onClick={() => jump(i.sceneId!)}>{PLACE.timeline}</button>
        : i.go && <button onClick={() => go(i.go === 'library' ? 'library' : 'script', i.go === 'voice' ? 5 : undefined)}>{PLACE[i.go]}</button>}
    </li>
  )
  return (
    <section className="render">
      <div className="line">
        <label>Xuất <select value={target} onChange={(e) => setTarget(e.target.value)}>
          <option value={LONG}>Video dài, ngang 1920x1080</option>
          {shorts.map((s) => <option key={s.id} value={s.id}>Short: {s.title}, dọc 1080x1920</option>)}
        </select></label>
        <button className="main" disabled={!check || check.blockers.length > 0} onClick={() => setAsking({ ids: [id], what: 'video' })}>Xuất video</button>
        {shorts.length > 1 && <button onClick={() => setAsking({ ids: shorts.map((s) => s.id), what: `${shorts.length} short` })}>Xuất cả {shorts.length} short</button>}
      </div>
      {asking && check && <SaveTo key={asking.what} usual={check.folder} what={asking.what} save={start} close={() => setAsking(null)} />}
      {!check && <Loading small text="Đang kiểm tra xem video đã xuất được chưa" />}
      {check && check.blockers.length > 0 && <><p className="warning">Chưa xuất được, nhưng vẫn xem thử được trong tab này. Còn vướng:</p><ul>{check.blockers.map(issue)}</ul></>}
      {check && check.warnings.length > 0 && <details open={check.warnings.length < 6}><summary>{check.warnings.length} điều nên xem lại</summary><ul>{check.warnings.map(issue)}</ul>
        {check.warnings.some((w) => w.tidy) && <p className="line"><button onClick={() => act(async () => {
          setTidied('Đang dời, chừng mười giây...')
          const { moved } = await api.tidyTimeline(slug).catch((e: unknown) => { setTidied(''); throw e })
          setTidied(moved.length ? `Đã dời ${[...new Set(moved.map((m) => m.who))].join(', ')}. Không ưng thì bấm Hoàn tác` : 'Không dời được: khối đã khóa, hoặc cảnh quá chật')
          await recheck()
        })}>Dời giúp chỗ đè nhau</button></p>}
      </details>}
      {tidied && <p className="dim" role="status">{tidied}</p>}
      {credits?.text && <Credits text={credits.text} />}
      {drafts.length > 0 && <p className="line">
        <span>{dropping ? `Xóa ${drafts.length} bản nháp của tập này? Không lấy lại được. Bản thật không bị đụng tới.` : `Còn ${drafts.length} bản nháp xuất từ trước, không dùng để đăng.`}</span>
        {dropping ? <>
          <button className="main" disabled={erasing} onClick={() => act(async () => {
            setErasing(true)
            const { removed, bytes, kept } = await api.removeDrafts(slug).finally(() => setErasing(false))
            setDropping(false)
            setDropped(`Đã xóa ${removed} bản nháp, trống thêm ${Math.round(bytes / 1_000_000)} MB${kept ? `. Còn ${kept} bản đang mở xem, đóng lại rồi xóa tiếp` : ''}`)
            await reload()
          })}>{erasing ? 'Đang xóa' : 'Xóa hẳn'}</button>
          <button autoFocus disabled={erasing} onClick={() => setDropping(false)}>Thôi</button>
        </> : <button onClick={() => setDropping(true)}>Xóa các bản nháp</button>}
      </p>}
      {dropped && <p className="dim" role="status">{dropped}</p>}
      {renders?.filter((r) => !r.draft).map((r) => (
        <div key={r.id} className="made">
          <b>{r.title}</b>
          <span>{STATE[r.state]}{r.state === 'running' && ` ${Math.floor(r.progress * 100)}%`}</span>
          <small className="dim">{minutes(r.seconds)}, {r.width}x{r.height}, lúc {new Date(r.createdAt).toLocaleTimeString('vi', { hour: '2-digit', minute: '2-digit' })}</small>
          {r.state === 'running' && <progress value={r.progress} />}
          {(r.state === 'running' || r.state === 'waiting') && <button onClick={() => act(async () => { await api.cancelRender(slug, r.id); await reload() })}>Hủy</button>}
          {r.state === 'done' && <><a href={media(r.file!)} target="_blank" rel="noreferrer">Mở xem</a><a href={media(r.file!)} download={`${slug}-${r.shortId ? r.title : 'video-dai'}.mp4`}>Tải về</a>{inShell && <button onClick={() => tellShell({ type: 'reveal', file: r.file! })}>Mở thư mục</button>}</>}
          {r.state === 'done' && r.outdated && <small className="warning">Đã cũ: timeline, hình hoặc giọng đã đổi từ lúc xuất</small>}
          {r.error && <small className="warning">{r.error}</small>}
          {r.savedTo && <SavedAt path={r.savedTo} />}
          {r.saveError && <small className="warning">Video đã xong nhưng chưa chép được sang thư mục bạn chọn. {r.saveError}</small>}
        </div>
      ))}
    </section>
  )
}

function Credits({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <details className="credits"><summary>Phần ghi nguồn nhạc: dán vào mô tả video khi đăng</summary>
      <pre>{text}</pre>
      <button onClick={async () => { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000) }}>{copied ? 'Đã chép' : 'Chép phần ghi nguồn'}</button>
    </details>
  )
}
