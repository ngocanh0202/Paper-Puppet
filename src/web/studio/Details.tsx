import { useEffect, useRef } from 'react'
import { writeTags, type PostView } from '../../shared/publish.ts'
import type { RenderView } from '../../shared/render.ts'
import type { EpisodeCard } from '../../shared/studio.ts'
import { api, media } from '../api.ts'
import { Loading } from '../Loading.tsx'
import { minutes } from '../script/common.tsx'
import { inShell, tellShell } from '../shell.ts'
import { useLive } from '../useLive.ts'
import { Copy } from '../video/Publish.tsx'

export interface Exported { tone: 'online' | 'busy' | 'warning' | 'dim'; text: string; /** File nên mở: bản thật mới nhất, không có thì bản nháp. */ file?: RenderView; error?: string }

/** Video này đã xuất chưa. `renders` xếp mới nhất trước, của cả tập; `shortId` trống là video dài. */
export function exportedOf(renders: RenderView[], shortId?: string): Exported {
  const mine = renders.filter((r) => r.shortId === shortId)
  const real = mine.find((r) => r.state === 'done' && !r.draft)
  const file = real ?? mine.find((r) => r.state === 'done')
  const has = file && { file }
  const running = mine.find((r) => r.state === 'running')
  if (running) return { tone: 'busy', text: `Đang xuất${running.draft ? ' nháp' : ''} ${Math.floor(running.progress * 100)}%`, ...has }
  const waiting = mine.find((r) => r.state === 'waiting')
  if (waiting) return { tone: 'busy', text: `Đang chờ xuất${waiting.draft ? ' nháp' : ''}`, ...has }
  const failed = mine[0]?.state === 'failed' ? { error: `Lần xuất gần nhất bị lỗi. ${mine[0].error ?? ''}`.trim() } : {}
  if (!file) return { tone: 'dim', text: 'Chưa xuất', ...failed }
  if (!real) return { tone: 'warning', text: 'Mới xuất bản nháp', ...has, ...failed }
  return real.outdated ? { tone: 'warning', text: 'Đã xuất, nhưng tập đã sửa sau đó', ...has, ...failed } : { tone: 'online', text: 'Đã xuất', ...has, ...failed }
}

/** Thư mục chứa file. Gốc ổ đĩa phải giữ dấu gạch: "D:" là chỗ khác. */
export const folderOf = (path: string): string => path.replace(/[\\/][^\\/]*$/, '').replace(/^[a-z]:$/i, '$&\\')

/** Thông tin chi tiết của một tập: từng video đã xuất chưa, file ở đâu, tiêu đề và mô tả để đăng. */
export function Details({ card, close, open }: { card: EpisodeCard; close: () => void; open: () => void }) {
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => { box.current?.showModal() }, [])
  const { value: view } = useLive(() => api.publish(card.slug), 5000, [card.slug])
  const { value: renders } = useLive(() => api.renders(card.slug), 2000, [card.slug])
  const made = renders?.some((r) => r.state === 'done')
  return (
    <dialog ref={box} className="details pop" aria-label={`Thông tin chi tiết của ${card.title}`} onClose={close} onClick={(e) => { if (e.target === e.currentTarget) close() }}>
      <div className="inside">
        <div className="line"><h2>{card.title}</h2><button onClick={close}>Đóng</button></div>
        <p className="dim">{card.stage} · sửa lần cuối {new Date(card.changedAt).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' })}</p>
        {!view || !renders ? <Loading small text="Đang xem các video của tập" /> : <>
          {made && <div className="folder"><span className="dim">Thư mục video: <span className="path">{view.folder}</span></span>{inShell ? <button onClick={() => tellShell({ type: 'open', path: view.folder })}>Mở thư mục</button> : <Copy text={view.folder} name="Chép đường dẫn" />}</div>}
          {view.posts.map((p) => <Video key={p.shortId ?? 'long'} post={p} exported={exportedOf(renders, p.shortId)} />)}
          <div className="line"><button className="main" onClick={open}>{card.built ? 'Mở Dựng video' : 'Mở kịch bản'}</button><span className="dim">{card.built ? 'Sửa tiêu đề, mô tả: bấm Đăng video ở trong đó.' : 'Dựng video xong thì viết được tiêu đề, mô tả.'}</span></div>
        </>}
      </div>
    </dialog>
  )
}

export function Video({ post, exported: { tone, text, file, error } }: { post: PostView; exported: Exported }) {
  return (
    <section>
      <div className="line"><h3>{post.shortId ? `Short: ${post.name}` : post.name}</h3><span className={tone}>{text}</span></div>
      {error && <p className="warning">{error}</p>}
      {file && <>
        <div className="folder">
          <span className="dim">{file.draft ? 'Bản nháp' : 'Bản thật'}, dài {minutes(file.seconds)}, {file.width}x{file.height}, xuất lúc {new Date(file.createdAt).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}</span>
          <a href={media(file.file!)} target="_blank" rel="noreferrer">Mở xem</a>
          {inShell && <button onClick={() => tellShell({ type: 'reveal', file: file.file! })}>Mở thư mục</button>}
        </div>
        {file.savedTo && <div className="folder"><span className="dim">Đã chép sang: <span className="path">{file.savedTo}</span></span>{inShell && <button onClick={() => tellShell({ type: 'open', path: folderOf(file.savedTo!) })}>Mở thư mục đó</button>}</div>}
      </>}
      <dl>
        <dt>Tiêu đề</dt><dd>{post.title || <span className="dim">Chưa có tiêu đề</span>} {post.title && <Copy text={post.title} name="Chép tiêu đề" />}</dd>
        <dt>Mô tả</dt><dd><span className="about">{post.description || <span className="dim">Chưa có mô tả</span>}</span>{post.allHashtags.length > 0 && <span className="dim tags">{writeTags(post.allHashtags)}</span>} {post.text && <Copy text={post.text} name="Chép mô tả" />}</dd>
      </dl>
    </section>
  )
}
