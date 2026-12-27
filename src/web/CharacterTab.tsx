import { useState, type PointerEvent } from 'react'
import type { Character, Expression, FaceBox, ImageAsset } from '../shared/schema.ts'
import type { PersonRecipe } from '../shared/paper/person.ts'
import { approvedInUse, approvedNow, currentTake, stillToRedo } from '../shared/takes.ts'
import type { Act, Data } from './App.tsx'
import { api, media, type Job } from './api.ts'
import { sizeOfCharacter } from '../shared/size.ts'
import { SizeField } from './SizeField.tsx'
import { PersonKit } from './paper/Kit.tsx'
import { useArrivals } from './useArrivals.ts'
import { useKept } from './useKept.ts'

const ROUND = 4
const picture = (a: ImageAsset) => media(a.cutoutFile ?? a.file)
const inUse = (c: Character) => Object.values(approvedInUse(c))

const coreProgress = (c: Character, { meta }: Data) => {
  const core = Object.keys(meta.expressions).filter((id) => meta.expressions[id]!.core)
  return `${core.filter((id) => approvedNow(c)[id]).length}/${core.length} biểu cảm chính đã duyệt`
}

export function CharacterTab({ data, act, active }: { data: Data; act: Act; active: Job[] }) {
  const [slug, setSlug] = useKept<string | null>('character', () => null)
  const { characters } = data
  const current = characters.find((c) => c.slug === slug) ?? characters[0]
  if (!data.active) return <main className="empty"><p>Hãy chốt style trước. Nhân vật nào cũng vẽ theo style đó nên mới đồng nhất.</p></main>
  return (
    <main className="split">
      <aside>
        <h2>Nhân vật</h2>
        {characters.map((c) => (
          <button key={c.slug} className="item" aria-current={c.slug === current?.slug} onClick={() => setSlug(c.slug)}>
            {c.name}
            <small>{c.previous && 'Đang đổi style. '}{c.baseId ? coreProgress(c, data) : 'Chờ chọn hình gốc'}</small>
          </button>
        ))}
        <NewCharacter act={act} samples={Object.values(data.meta.samples).map((s) => s.name).filter((n) => !characters.some((c) => c.name === n))} onCreated={setSlug} />
      </aside>
      {current
        ? <Detail key={current.slug} character={current} data={data} act={act} active={active} />
        : <div className="page"><p className="dim">Chưa có nhân vật nào. Bấm tên một nhân vật mẫu bên trái, hoặc nhờ agent tạo.</p></div>}
    </main>
  )
}

function NewCharacter({ act, samples, onCreated }: { act: Act; samples: string[]; onCreated: (slug: string) => void }) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const create = (n: string, d?: string) => act(async () => onCreated((await api.createCharacter(n, d)).slug))
  return (
    <>
      {samples.map((n) => <button key={n} className="item add" onClick={() => create(n)}>+ {n}</button>)}
      <details>
        <summary>Nhân vật khác</summary>
        <form onSubmit={async (e) => {
          e.preventDefault()
          if (await create(name, description)) {
            setName('')
            setDescription('')
          }
        }}>
          <label>Tên<input required value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label>Mô tả, nên viết tiếng Anh<textarea required value={description} onChange={(e) => setDescription(e.target.value)} /></label>
          <button>Tạo</button>
        </form>
      </details>
    </>
  )
}

function Detail({ character: c, data, act, active }: { character: Character; data: Data; act: Act; active: Job[] }) {
  const [note, setNote] = useState('')
  /** Công thức đang sửa trong bộ khung; {} là lắp mới. */
  const [kit, setKit] = useState<{ from?: PersonRecipe; key: string } | null>(null)
  const [filling, setFilling] = useState(false)
  const base = c.options.find((o) => o.id === c.baseId)
  const locked = !c.previous && inUse(c).length > 0
  const left = stillToRedo(c)
  const drawing = active.filter((j) => j.target.kind === 'option' && j.target.character === c.slug).length
  const recent = c.options.slice(-ROUND)
  const older = c.options.slice(0, -ROUND)
  const undrawn = Object.keys(data.meta.expressions).filter((id) => !c.expressions[id]?.some((t) => t.baseId === c.baseId && t.closed && t.open))
  const arrived = useArrivals(c.options.map((o) => o.id))
  const option = (o: ImageAsset) => (
    <figure key={o.id} className={`${o.id === c.baseId ? 'chosen' : ''} ${arrived(o.id)}`}>
      <img src={picture(o)} alt={`Phương án của ${c.name}`} />
      {o.warning && <p className="warning">{o.warning}</p>}
      {o.id === c.baseId
        ? <figcaption>Hình gốc</figcaption>
        : o.id === c.previous?.baseId
        ? <figcaption>Đang dùng trong video</figcaption>
        : <button disabled={!o.cutoutFile || locked} title={locked ? 'Đã duyệt biểu cảm nên không đổi hình gốc được' : ''} onClick={() => act(() => api.chooseBase(c, o.id))}>Chọn làm hình gốc</button>}
      {o.recipe && <button onClick={() => setKit({ from: o.recipe as unknown as PersonRecipe, key: o.id })}>Sửa từng món</button>}
    </figure>
  )
  return (
    <div className="page">
      <section>
        <h2>1. Chọn hình gốc cho {c.name}</h2>
        {c.previous && <p role="status">Đang đổi sang style mới. {left.length > 0 ? `Video vẫn dùng bản cũ cho tới khi bạn duyệt đủ ${left.length} biểu cảm nữa: ${left.map((id) => data.meta.expressions[id]?.name ?? id).join(', ')}.` : 'Duyệt biểu cảm đầu tiên của bản mới là đổi xong.'}{' '}<button onClick={() => act(() => api.chooseBase(c, c.previous!.baseId))}>Thôi đổi, giữ bản cũ</button></p>}
        <div className="row">{recent.map(option)}</div>
        {older.length > 0 && <details><summary>{older.length} phương án cũ hơn</summary><div className="row">{older.map(option)}</div></details>}
        <div className="line">
          <input aria-label="Nhận xét để vẽ thêm" placeholder="Nhận xét, ví dụ: bigger hat, smug face" value={note} onChange={(e) => setNote(e.target.value)} />
          <button disabled={drawing > 0} onClick={async () => (await act(() => api.options(c.slug, note))) && setNote('')}>{drawing ? `Đang vẽ ${drawing} hình` : 'Vẽ 4 phương án bằng ComfyUI'}</button>
          <button aria-pressed={kit !== null} onClick={() => setKit(kit ? null : { key: 'new' })}>Lắp từ bộ khung giấy</button>
        </div>
        {kit && <PersonKit key={kit.key} name={c.name} description={c.description} from={kit.from} moods={data.meta.expressions} act={act} save={(recipe) => api.paperCharacter(c.slug, recipe)} onClose={() => setKit((open) => (open?.key === kit.key ? null : open))} />}
      </section>
      {base && !base.recipe && (
        <section>
          <h2>2. Khoanh vùng mặt</h2>
          <FacePicker key={base.id} character={c} image={base} act={act} />
        </section>
      )}
      {base && c.faceBox && (
        <section>
          <h2>{base.recipe ? '2' : '3'}. Duyệt biểu cảm</h2>
          {base.recipe && undrawn.length > 0 && <div className="line"><button disabled={filling} onClick={async () => {
            setFilling(true)
            await act(async () => { for (const id of undrawn) await api.express(c.slug, id) })
            setFilling(false)
          }}>{filling ? 'Đang vẽ' : `Vẽ ${undrawn.length} biểu cảm còn thiếu`}</button><span className="dim">Có hình ngay, không cần ComfyUI.</span></div>}
          <div className="row">
            {Object.entries(data.meta.expressions).map(([id, { name }]) => (
              <ExpressionCard key={id} character={c} id={id} name={name} act={act}
                drawing={active.some((j) => j.target.kind === 'expression' && j.target.character === c.slug && j.target.expression === id)} />
            ))}
          </div>
        </section>
      )}
      {base && <SizeField name={c.name} picture={picture(base)} size={sizeOfCharacter(c)} by={c.sizeBy} save={(size) => act(() => api.sizeCharacter(c, size))} />}
      <Lineup current={c} characters={data.characters} />
    </div>
  )
}

function FacePicker({ character: c, image, act }: { character: Character; image: ImageAsset; act: Act }) {
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [draft, setDraft] = useState<FaceBox | null>(null)
  const [start, setStart] = useState<{ x: number; y: number } | null>(null)
  const box = draft ?? c.faceBox
  const point = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const clamp = (v: number, max: number) => Math.round(Math.min(max, Math.max(0, v)))
    return { x: clamp(((e.clientX - r.left) / r.width) * size.w, size.w), y: clamp(((e.clientY - r.top) / r.height) * size.h, size.h) }
  }
  const percent = (v: number, max: number) => `${(v / max) * 100}%`
  return (
    <div className="line top">
      <div className="face" onPointerDown={(e) => {
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        setStart(point(e))
      }} onPointerMove={(e) => {
        if (!start) return
        const p = point(e)
        setDraft({ x: Math.min(p.x, start.x), y: Math.min(p.y, start.y), w: Math.abs(p.x - start.x), h: Math.abs(p.y - start.y) })
      }} onPointerUp={() => setStart(null)} onPointerCancel={() => setStart(null)}>
        <img src={picture(image)} alt={`Hình gốc của ${c.name}`} draggable={false} onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} />
        {box && size.w > 0 && <i style={{ left: percent(box.x, size.w), top: percent(box.y, size.h), width: percent(box.w, size.w), height: percent(box.h, size.h) }} />}
      </div>
      <div>
        <p className="dim">Kéo chuột quanh mắt, lông mày và miệng. Chỉ phần trong khung thay đổi theo biểu cảm, phần còn lại giữ nguyên hình gốc.</p>
        <button className="main" disabled={!draft || draft.w < 20 || draft.h < 20} onClick={async () => (await act(() => api.setFaceBox(c, draft!))) && setDraft(null)}>Lưu khung mặt</button>
        {draft && <button onClick={() => setDraft(null)}>Bỏ</button>}
      </div>
    </div>
  )
}

const STATUS = { pending: 'Chờ duyệt', approved: 'Đã duyệt', rejected: 'Đã trả lại' }

function ExpressionCard({ character: c, id, name, act, drawing }: { character: Character; id: string; name: string; act: Act; drawing: boolean }) {
  const [note, setNote] = useState('')
  const takes = c.expressions[id] ?? []
  const index = currentTake(c, id)
  const take: Expression | undefined = takes[index]
  const ready = take?.closed && take.open
  const arrived = useArrivals(ready ? [take.open!.id] : [])
  // Lắp từ bộ khung thì vẽ lại vẫn ra đúng hình đó.
  const settled = ready && take.baseId === c.baseId && Boolean(c.options.find((o) => o.id === c.baseId)?.recipe)
  const blocked = ready && !(take.closed!.cutoutFile && take.open!.cutoutFile)
  const warning = take?.closed?.warning ?? take?.open?.warning
  const draw = async () => (await act(() => api.express(c.slug, id, note))) && setNote('')
  const review = async (status: 'approved' | 'rejected') => (await act(() => api.review(c, { expression: id, index }, status, note || undefined))) && setNote('')
  return (
    <figure className={take?.status === 'approved' ? 'chosen' : ''}>
      {ready
        ? <div key={take.open!.id} className={`talk ${arrived(take.open!.id)}`}><img src={picture(take.closed!)} alt={`${name}, miệng đóng`} /><img src={picture(take.open!)} alt={`${name}, miệng mở`} /></div>
        : <div className="blank">{drawing ? 'Đang vẽ' : 'Chưa vẽ'}</div>}
      <figcaption>{name}{ready && <small>{STATUS[take.status]}{take.note ? `: ${take.note}` : ''}</small>}</figcaption>
      {warning && <p className="warning">{warning}{blocked && '. Hãy vẽ lại.'}</p>}
      <input aria-label={`Nhận xét cho ${name}`} placeholder="Nhận xét" value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="line">
        {ready && take.status !== 'approved' && <button className="main" disabled={blocked} onClick={() => review('approved')}>Duyệt</button>}
        {ready && take.status !== 'rejected' && <button onClick={() => review('rejected')}>Trả lại</button>}
        {!settled && <button disabled={drawing} onClick={draw}>{take ? 'Vẽ lại' : 'Vẽ'}</button>}
      </div>
    </figure>
  )
}

const BACKDROPS = { Kem: '#f5ecd6', Trắng: '#ffffff', Đậm: '#2d4a52' }

function Lineup({ current, characters }: { current: Character; characters: Character[] }) {
  const [backdrop, setBackdrop] = useState<keyof typeof BACKDROPS>('Kem')
  const base = current.options.find((o) => o.id === current.baseId)
  const shown = characters.flatMap((c) => {
    const drawn = inUse(c)[0]?.closed ?? (c.slug === current.slug ? base : undefined)
    return drawn ? [{ c, drawn }] : []
  })
  if (shown.length === 0) return null
  return (
    <section>
      <div className="line"><h2>Soi cạnh nhau</h2>
        {(Object.keys(BACKDROPS) as (keyof typeof BACKDROPS)[]).map((b) => <button key={b} aria-pressed={b === backdrop} onClick={() => setBackdrop(b)}>{b}</button>)}
      </div>
      <div className="lineup" style={{ background: BACKDROPS[backdrop], color: backdrop === 'Đậm' ? '#fff' : '#222' }}>
        {shown.map(({ c, drawn }) => <figure key={c.slug}><img src={picture(drawn)} alt={c.name} style={{ height: 320 * Math.min(1.4, sizeOfCharacter(c)) }} /><figcaption>{c.name}</figcaption></figure>)}
      </div>
    </section>
  )
}
