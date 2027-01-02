import { useEffect, useRef, useState } from 'react'
import { Loading, SlowImage } from '../Loading.tsx'
import { LIMITS, parseTags, writeTags, type PostView } from '../../shared/publish.ts'
import type { Act } from '../App.tsx'
import { api, type Meta } from '../api.ts'
import { useKept } from '../useKept.ts'
import { useLive } from '../useLive.ts'
import { CoverEditor } from './Cover.tsx'
import { SavedAt, SaveTo } from './SaveTo.tsx'
import './publish.css'

/** Mọi thứ để đăng YouTube: ảnh bìa, tiêu đề, mô tả, hashtag. `at` là giây đang xem của video dài. */
export function PublishPanel({ slug, title, shortId, at, seconds, meta, act }: { slug: string; title: string; shortId: string | null; at: number; seconds: number; meta: Meta; act: Act }) {
  const { value: view, put, reload } = useLive(() => api.publish(slug), 3000, [slug])
  const { value: profile, reload: reloadProfile } = useLive(() => api.profile(), 5000, [])
  const [open, setOpen] = useKept<string | null>(`${slug}/cover`, () => null)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState<string | null>(null)
  // Rời ô chữ là lưu, rồi cú bấm nút tới ngay sau đó: lần sau đợi lần trước xong và dùng rev của nó.
  const latest = useRef(view)
  latest.current = view
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const post = view?.posts.find((p) => (p.shortId ?? null) === shortId)
  if (!view) return <Loading text="Đang mở phần đăng video" />
  if (!post) return null
  const edit = (change: { title?: string; description?: string; hashtags?: string[]; coverId?: string }) => {
    const work = queue.current.then(() => act(async () => {
      try {
        const next = await api.editPublish(slug, { ...change, ...(shortId && { shortId }) }, latest.current!.rev)
        latest.current = next
        put(next)
      } catch (e) { await reload(); throw e }
    }))
    queue.current = work
    return work
  }
  const card = view.covers.find((c) => c.id === open) ?? view.covers.find((c) => c.id === view.coverId) ?? view.covers[0]
  const image = (c: { id: string; version: string }) => api.coverImage(slug, c.id, c.version)
  const cover = view.covers.find((c) => c.id === view.coverId) ?? card
  return (
    <div className="publish">
      {shortId ? <section><h2>Ảnh bìa</h2><p className="dim">Short chưa cần ảnh bìa riêng: YouTube lấy một khung trong video. Ở đây chỉ có tiêu đề, mô tả và hashtag.</p></section> : (
        <section>
          <div className="line"><h2>Ảnh bìa</h2>
            <button onClick={() => act(async () => { const made = await api.addCover(slug, { at }); setOpen(made.id); await reload() })}>Thêm mẫu từ chỗ đang xem</button>
          </div>
          {!card ? <p className="dim">Chưa có mẫu nào. Dừng video ở một khoảnh khắc hay rồi bấm nút trên, hoặc nhờ AI: "Làm giúp tôi 3 mẫu ảnh bìa và tiêu đề cho tập {title}".</p> : <>
            <div className="samples">{view.covers.map((c) => (
              <button key={c.id} aria-current={c.id === card.id} onClick={() => { setOpen(c.id); setSaved(null) }}><SlowImage src={image(c)} alt="" loading="lazy" /><span>{c.name}{c.id === view.coverId && ' ✓ đang dùng'}</span></button>
            ))}</div>
            <CoverEditor key={card.id} slug={slug} card={card} seconds={seconds} meta={meta} act={act} onSaved={reload} />
            <div className="line actions">
              <button className="main" disabled={card.id === view.coverId} onClick={() => edit({ coverId: card.id })}>{card.id === view.coverId ? 'Đang dùng ảnh này' : 'Dùng ảnh này'}</button>
              <button aria-pressed={saving} onClick={() => { setSaving(!saving); setSaved(null) }}>Xuất ảnh bìa</button>
              <button onClick={() => act(async () => { put(await api.removeCover(slug, card.id, (await api.publish(slug)).rev)); setOpen(null) })}>Bỏ mẫu này</button>
            </div>
            {saving && <SaveTo usual={view.folder} what="ảnh bìa" close={() => setSaving(false)} save={(folder) => act(async () => { setSaved((await api.exportCover(slug, card.id, folder)).path); setSaving(false) })} />}
            {saved && <SavedAt path={saved} />}
          </>}
        </section>
      )}
      <section className="words" key={shortId ?? 'long'}>
        <h2>Chữ để đăng</h2>
        {cover && !shortId && <div className="phone" aria-label="Trông như trên điện thoại"><img src={image(cover)} alt="" /><p>{post.title || 'Chưa có tiêu đề'}</p></div>}
        <TitleField post={post} save={(x) => edit({ title: x })} />
        {post.issues.map((i) => <p key={i} className="warning">{i}</p>)}
        <Box label="Mô tả" rows={5} value={post.description} save={(description) => edit({ description })} />
        <Box label={`Hashtag của ${shortId ? 'short' : 'tập'} này`} rows={1} value={writeTags(post.hashtags)} save={(x) => edit({ hashtags: parseTags(x) })} />
        {profile && <Box label="Hashtag của kênh, dùng cho mọi video" rows={1} value={writeTags(profile.hashtags ?? [])} save={(x) => act(async () => { await api.saveProfile({ ...profile, hashtags: parseTags(x) }); await Promise.all([reloadProfile(), reload()]) })} />}
        <div className="line actions"><Copy text={post.title} name="Chép tiêu đề" /><Copy text={post.text} name="Chép mô tả" /></div>
        <details><summary>Xem chữ sẽ chép vào ô mô tả</summary><pre>{post.text || 'Chưa có gì'}</pre></details>
        <p className="dim">"Chép mô tả" đã kèm hashtag và phần ghi nguồn nhạc. App không tự đăng lên YouTube.</p>
      </section>
    </div>
  )
}

function TitleField({ post, save }: { post: PostView; save: (title: string) => Promise<boolean> }) {
  const [draft, setDraft] = useState<string | null>(null)
  useEffect(() => setDraft(null), [post.title])
  const now = draft ?? post.title
  const length = [...now].length
  return (
    <>
      <label>Tiêu đề <span className={length > LIMITS.title ? 'warning count' : 'count'}>{length}/{LIMITS.title}</span>
        <input value={now} placeholder={post.shortId ? post.name : undefined} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} onBlur={async () => { if (draft !== null && draft.trim() !== post.title) await save(draft); setDraft(null) }} />
      </label>
      {post.titles.length > 0 && <div className="ideas"><span className="dim">AI gợi ý, bấm để dùng</span>{post.titles.map((t) => (
        <button key={t.id} aria-pressed={t.text === post.title} onClick={() => void save(t.text)}>{t.text}<small>{[...t.text].length} ký tự{t.why && `. ${t.why}`}</small></button>
      ))}</div>}
    </>
  )
}

/** Ô chữ lưu khi rời ô. */
function Box({ label, value, rows, save }: { label: string; value: string; rows: number; save: (v: string) => Promise<boolean> }) {
  const [draft, setDraft] = useState<string | null>(null)
  return <label>{label}<textarea rows={rows} value={draft ?? value} onChange={(e) => setDraft(e.target.value)} onBlur={async () => { if (draft !== null && draft !== value && !(await save(draft))) return; setDraft(null) }} /></label>
}

export function Copy({ text, name }: { text: string; name: string }) {
  const [copied, setCopied] = useState(false)
  return <button disabled={!text} onClick={async () => { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000) }}>{copied ? 'Đã chép' : name}</button>
}
