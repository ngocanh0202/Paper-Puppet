import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Loading, SlowImage } from '../Loading.tsx'
import { COVER_COLORS, COVER_LAYOUTS, COVER_LOOKS, COVER_TONES, type CoverColor, type CoverLayoutKind, type CoverLook, type CoverTone, type CoverPart, type CoverPartView, type CoverText, type CoverView } from '../../shared/cover.ts'
import type { Box } from '../../shared/draw.ts'
import type { CoverCard } from '../../shared/publish.ts'
import { clock } from '../../shared/moment.ts'
import type { Act } from '../App.tsx'
import { api, type CoverChange, type Meta } from '../api.ts'

const [W, H] = [1280, 720]
const within = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v))
/** Thứ đang chọn trên ảnh bìa: id của người, đồ vật, hoặc số thứ tự dòng chữ. */
type Picked = string | number | null
interface Drag { what: Picked; grow: boolean; x: number; y: number; dx: number; dy: number; times: number }

/** Chỉnh một mẫu ảnh bìa. Mỗi lần thả tay là server vẽ lại, nên thứ nhìn thấy đúng là thứ sẽ xuất. */
export function CoverEditor({ slug, card, seconds, meta, act, onSaved }: { slug: string; card: CoverCard; seconds: number; meta: Meta; act: Act; onSaved: () => Promise<void> }) {
  const [cover, setCover] = useState<CoverView | null>(null)
  const [picked, pick] = useState<Picked>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    setFailed(false)
    void act(async () => { const next = await api.cover(slug, card.id); if (live) setCover(next) }).then((ok) => { if (live) setFailed(!ok) })
    return () => { live = false }
  }, [slug, card.id, card.version])
  // Lần sửa sau luôn tính trên kết quả của lần trước.
  const latest = useRef(cover)
  latest.current = cover
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const change = (make: (now: CoverView) => CoverChange) => {
    const work = queue.current.then(async () => {
      setBusy(true)
      await act(async () => {
        const { rev } = await api.publish(slug)
        const next = await api.editCover(slug, card.id, make(latest.current!), rev)
        latest.current = next
        setCover(next)
      })
      await onSaved()
      setBusy(false)
    })
    queue.current = work
    return work
  }
  if (!cover) return failed ? <p className="warning">Chưa mở được mẫu này. Chọn mẫu khác, hoặc đóng phần Đăng video rồi mở lại.</p> : <div className="coverstage"><Loading text="Đang mở mẫu ảnh bìa" /></div>
  const part = typeof picked === 'string' ? cover.parts.find((p) => p.id === picked) : undefined
  const text = typeof picked === 'number' ? cover.texts[picked] : undefined
  const setPart = (id: string, set: CoverPart | null) => change(() => ({ parts: { [id]: set } }))
  const setText = (i: number, set: Partial<CoverText>) => change((now) => ({ texts: now.texts.map((t, k) => (k === i ? { ...t, ...set } : t)) }))
  return (
    <div className="covered">
      <CoverStage cover={cover} src={api.coverImage(slug, card.id, cover.version)} busy={busy} picked={picked} pick={pick} change={change} />
      <div className="covertools">
        <TimeField key={cover.at} at={cover.at} seconds={seconds} save={(at) => void change(() => ({ at }))} />
        <Layouts cover={cover} change={change} />
        <Light cover={cover} change={change} />
        <Slide label="Khung hình gần hay xa" value={cover.view.scale} min={1} max={4} save={(scale) => void change(({ view }) => ({ view: { ...view, scale } }))} />
        <div className="line">
          <select aria-label="Chọn thứ cần chỉnh" value={picked === null ? '' : String(picked)} onChange={(e) => pick(e.target.value === '' ? null : cover.parts.some((p) => p.id === e.target.value) ? e.target.value : Number(e.target.value))}>
            <option value="">Chọn thứ cần chỉnh</option>
            {cover.texts.map((t, i) => <option key={i} value={i}>Chữ: {t.text}</option>)}
            {cover.parts.map((p) => <option key={p.id} value={p.id}>{p.name}{p.hidden ? ' (đang ẩn)' : ''}</option>)}
          </select>
          <button disabled={cover.texts.length >= 6} onClick={async () => { const i = cover.texts.length; await change((now) => ({ texts: [...now.texts, { text: 'CHỮ MỚI', x: 0.5, y: within(0.2 + now.texts.length * 0.22, 0, 0.8) }] })); pick(i) }}>Thêm chữ</button>
        </div>
        {part && <PartFields key={part.id} part={part} meta={meta} set={(x) => void setPart(part.id, x)} />}
        {text && typeof picked === 'number' && <TextFields key={picked} text={text} set={(x) => void setText(picked, x)} remove={() => { pick(null); void change((now) => ({ texts: now.texts.filter((_, k) => k !== picked) })) }} />}
        {!part && !text && <p className="dim">Bấm vào người, đồ vật hay chữ trên hình để chỉnh. Kéo để dời, kéo chấm tròn để phóng. Kéo chỗ trống để dời cả khung hình.</p>}
        {cover.issues.map((i) => <p key={i} className="warning">{i}</p>)}
        {cover.missing.length > 0 && <p className="warning">Chưa xuất được vì thiếu hình đã duyệt: {cover.missing.join(', ')}</p>}
      </div>
      {cover.beside.length > 0 && <figure className="besides">
        <figcaption className="dim">Cỡ trên điện thoại: mẫu này, rồi ảnh bìa của {cover.beside.join(', ')}</figcaption>
        <img src={api.coverRow(slug, card.id, cover.version)} alt="Mẫu này đặt cạnh ảnh bìa các tập gần nhất" style={{ width: (cover.beside.length + 1) * 174 - 6 }} />
      </figure>}
    </div>
  )
}

type Change = (make: (now: CoverView) => CoverChange) => Promise<unknown>
/** Bấm là người và chữ được xếp lại một lần, sau đó vẫn kéo tay như thường. */
function Layouts({ cover, change }: { cover: CoverView; change: Change }) {
  const [last, setLast] = useState<{ kind: CoverLayoutKind; flip: boolean } | null>(null)
  const put = (kind: CoverLayoutKind, flip: boolean) => { setLast({ kind, flip }); void change(() => ({ layout: { kind, flip } })) }
  const things = cover.parts.filter((p) => p.track !== 'fx').length
  return (
    <fieldset className="coverpick">
      <legend>Bố cục có sẵn</legend>
      {Object.entries(COVER_LAYOUTS).map(([id, x]) => <button key={id} title={x.words} disabled={!things} onClick={() => put(id as CoverLayoutKind, last?.kind === id && last.flip)}>{x.name}</button>)}
      <button disabled={!last} title="Xếp lại bố cục vừa bấm, người và chữ đổi bên cho nhau" onClick={() => last && put(last.kind, !last.flip)}>Đổi bên trái phải</button>
    </fieldset>
  )
}

/** Nền tối và mờ đi, sau lưng người được chọn có quầng sáng. */
function Light({ cover, change }: { cover: CoverView; change: Change }) {
  const { light } = cover
  const shown = cover.parts.filter((p) => p.track !== 'fx' && !p.hidden)
  const first = shown.find((p) => p.track === 'actor') ?? shown[0]
  const set = (more: Partial<NonNullable<CoverView['light']>>) => change((now) => ({ light: { on: first ? [first.id] : [], ...now.light, ...more } }))
  if (!light) return <button disabled={!first} onClick={() => void set({})}>Làm nổi người đứng trước</button>
  const toggle = (id: string) => { const on = light.on.includes(id) ? light.on.filter((x) => x !== id) : [...light.on, id]; if (on.length && on.length <= 4) void set({ on }) }
  return (
    <fieldset className="coverpick">
      <legend>Làm nổi</legend>
      {shown.map((p) => <label className="check" key={p.id}><input type="checkbox" checked={light.on.includes(p.id)} onChange={() => toggle(p.id)} /> {p.name}</label>)}
      <div className="tones">{Object.entries(COVER_TONES).map(([id, x]) => <button key={id} title={x.words} aria-pressed={light.tone === id} onClick={() => void set({ tone: id as CoverTone })}>{x.name}</button>)}</div>
      <Slide label="Mạnh hay nhẹ" value={light.strength} min={0} max={1} save={(strength) => void set({ strength })} />
      <button onClick={() => void change(() => ({ light: null }))}>Thôi làm nổi</button>
    </fieldset>
  )
}

function CoverStage({ cover, src, busy, picked, pick, change }: { cover: CoverView; src: string; busy: boolean; picked: Picked; pick: (p: Picked) => void; change: (make: (now: CoverView) => CoverChange) => Promise<unknown> }) {
  const [drag, setDrag] = useState<Drag | null>(null)
  const svg = useRef<SVGSVGElement>(null)
  const point = (e: PointerEvent) => { const r = svg.current!.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height } }
  const boxOf = (what: Picked): Box | undefined => (typeof what === 'number' ? cover.boxes[what] : cover.parts.find((p) => p.id === what)?.box)
  const has = (b: Box | undefined, x: number, y: number) => b && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h
  const down = (e: PointerEvent) => {
    if (e.button !== 0) return
    const { x, y } = point(e)
    const grow = (e.target as SVGElement).dataset.mode === 'scale'
    const words = cover.boxes.findLastIndex((b) => has(b, x, y))
    // Người đứng trước đồ vật; đồ vật lớn thường phủ cả khung.
    const hits = cover.parts.filter((p) => p.track !== 'fx' && has(p.box, x, y)).sort((a, b) => a.box!.w * a.box!.h - b.box!.w * b.box!.h)
    const what = grow ? picked : words >= 0 ? words : hits.find((p) => p.id === picked)?.id ?? hits.find((p) => p.track === 'actor')?.id ?? hits[0]?.id ?? null
    pick(what)
    svg.current!.setPointerCapture(e.pointerId)
    setDrag({ what, grow, x, y, dx: 0, dy: 0, times: 1 })
  }
  const move = (e: PointerEvent) => {
    if (!drag || busy) return
    const { x, y } = point(e)
    const box = boxOf(drag.what)
    if (!drag.grow || !box) return setDrag({ ...drag, dx: x - drag.x, dy: y - drag.y })
    // Người thì phóng từ chân, chữ thì phóng từ giữa.
    const [cx, cy] = [box.x + box.w / 2, box.y + (typeof drag.what === 'number' ? box.h / 2 : box.h)]
    const far = (px: number, py: number) => Math.hypot((px - cx) * W, (py - cy) * H)
    setDrag({ ...drag, times: within(far(x, y) / Math.max(1, far(drag.x, drag.y)), 0.1, 10) })
  }
  const up = async () => {
    if (!drag) return
    const { what, grow, dx, dy, times } = drag
    if (grow ? Math.abs(times - 1) < 0.01 : Math.hypot(dx * W, dy * H) < 4) return setDrag(null)
    await change((now) => {
      const zoom = now.view.scale
      if (what === null) return { view: { ...now.view, x: within(now.view.x - dx / zoom, -1, 2), y: within(now.view.y - dy / zoom, 0, 1) } }
      if (typeof what === 'number') return { texts: now.texts.map((t, i) => (i !== what ? t : grow ? { ...t, size: within(t.size * times, 0.04, 0.5) } : { ...t, x: within(t.x + dx, 0, 1), y: within(t.y + dy, 0, 1) })) }
      const me = now.parts.find((p) => p.id === what)!
      // Người ở trên đồ vật thì dời đồ vật, và cả hai cùng to nhỏ.
      const base = now.parts.find((p) => p.id === me.on) ?? me
      const riders = now.parts.filter((p) => p.on === base.id)
      return { parts: grow ? Object.fromEntries([base, ...riders].map((p) => [p.id, { scale: within(p.place!.scale * times, 0.02, 4) }]))
        : { [base.id]: { x: within(base.place!.x + dx / zoom, -1, 2), y: within(base.place!.y + dy / zoom, -1, 2) } } }
    })
    setDrag(null)
  }
  const box = boxOf(picked)
  const shift = drag && !drag.grow && drag.what === picked ? drag : { dx: 0, dy: 0 }
  const times = drag?.grow ? drag.times : 1
  const foot = typeof picked === 'number' ? 0.5 : 1
  const [cx, cy] = box ? [box.x + box.w / 2 + shift.dx, box.y + box.h * foot + shift.dy] : [0, 0]
  const shown = box && { x: cx - (box.w * times) / 2, y: cy - box.h * times * foot, w: box.w * times, h: box.h * times }
  const pan = drag && drag.what === null ? `translate(${drag.dx * 100}%, ${drag.dy * 100}%)` : undefined
  return (
    <div className={busy ? 'coverstage busyimage' : 'coverstage'}>
      <SlowImage src={src} alt={`Ảnh bìa ${cover.name}`} draggable={false} style={{ transform: pan }} />
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} onPointerDown={down} onPointerMove={move} onPointerUp={() => void up()} onPointerCancel={() => setDrag(null)}>
        {shown && <>
          <rect x={shown.x * W} y={shown.y * H} width={shown.w * W} height={shown.h * H} />
          <circle data-mode="scale" cx={within((shown.x + shown.w) * W, 14, W - 14)} cy={within(shown.y * H, 14, H - 14)} r={14}><title>Phóng to, thu nhỏ</title></circle>
        </>}
      </svg>
    </div>
  )
}

function PartFields({ part, meta, set }: { part: CoverPartView; meta: Meta; set: (x: CoverPart | null) => void }) {
  return (
    <div className="fields">
      <b>{part.name}</b>
      {part.track === 'actor' && <>
        <label>Biểu cảm<select value={part.expression} onChange={(e) => set({ expression: e.target.value })}>{Object.entries(meta.expressions).map(([id, x]) => <option key={id} value={id}>{x.name}</option>)}</select></label>
        <label>Nhìn sang<select value="" onChange={(e) => set({ face: e.target.value as 'trai' })}><option value="" disabled>Như đang thấy</option><option value="trai">Trái</option><option value="thang">Thẳng</option><option value="phai">Phải</option></select></label>
        <label className="check"><input type="checkbox" checked={part.talking} onChange={(e) => set({ talking: e.target.checked })} /> Há miệng</label>
      </>}
      {part.place && !part.on && <>
        <Slide label="Cỡ" value={part.place.scale} min={0.1} max={2} save={(scale) => set({ scale })} />
        <Slide label="Nghiêng" value={part.place.rotate} min={-45} max={45} unit="°" save={(rotate) => set({ rotate })} />
      </>}
      <div className="line">
        <button onClick={() => set({ hidden: !part.hidden })}>{part.hidden ? 'Hiện lại' : 'Ẩn đi'}</button>
        <button onClick={() => set(null)}>Trả về như trong video</button>
      </div>
    </div>
  )
}

/** Từng từ, rồi từng cặp từ liền nhau; và đoạn đang tô nếu dài hơn. */
function wordsOf({ text, hot }: CoverText): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  return [...new Set([...words, ...words.slice(1).map((w, i) => `${words[i]} ${w}`), ...(hot ? [hot] : [])])]
}

function TextFields({ text, set, remove }: { text: CoverText; set: (x: Partial<CoverText>) => void; remove: () => void }) {
  const [draft, setDraft] = useState(text.text)
  return (
    <div className="fields">
      <label>Chữ, xuống dòng bằng Enter<textarea rows={2} maxLength={120} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={() => { if (draft.trim() && draft.trim() !== text.text) set({ text: draft }); else setDraft(text.text) }} /></label>
      <label>Màu<select value={text.color} onChange={(e) => set({ color: e.target.value as CoverColor })}>{Object.entries(COVER_COLORS).map(([id, x]) => <option key={id} value={id}>{x.name}</option>)}</select></label>
      <label>Tô riêng một từ<select value={text.hot ?? ''} onChange={(e) => set({ hot: e.target.value || undefined })}><option value="">Không tô</option>{wordsOf(text).map((w) => <option key={w} value={w}>{w}</option>)}</select></label>
      {text.hot && <label>Màu của từ đó<select value={text.hotColor} onChange={(e) => set({ hotColor: e.target.value as CoverColor })}>{Object.entries(COVER_COLORS).map(([id, x]) => <option key={id} value={id}>{x.name}</option>)}</select></label>}
      <label>Kiểu<select value={text.look} onChange={(e) => set({ look: e.target.value as CoverLook })}>{Object.entries(COVER_LOOKS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
      <Slide label="Cỡ chữ" value={text.size} min={0.06} max={0.4} save={(size) => set({ size })} />
      <Slide label="Nghiêng" value={text.rotate} min={-30} max={30} unit="°" save={(rotate) => set({ rotate })} />
      <button onClick={remove}>Bỏ dòng chữ này</button>
    </div>
  )
}

/** Thanh kéo, lưu khi thả tay. */
function Slide({ label, value, min, max, unit = '%', save }: { label: string; value: number; min: number; max: number; unit?: '%' | '°'; save: (v: number) => void }) {
  const [draft, setDraft] = useState<number | null>(null)
  const done = () => { if (draft !== null && draft !== value) save(draft); setDraft(null) }
  const now = draft ?? value
  return <label>{label}<span className="line slide"><input type="range" min={min} max={max} step={unit === '°' ? 1 : 0.01} value={now} onChange={(e) => setDraft(Number(e.target.value))} onPointerUp={done} onKeyUp={done} onBlur={done} /><span>{unit === '°' ? `${Math.round(now)}°` : `${Math.round(now * 100)}%`}</span></span></label>
}

function TimeField({ at, seconds, save }: { at: number; seconds: number; save: (at: number) => void }) {
  const [draft, setDraft] = useState(at)
  const done = (v = draft) => { if (Math.abs(v - at) > 0.01) save(v) }
  const step = (by: number) => { const v = within(at + by, 0, seconds); setDraft(v); done(v) }
  return (
    <label>Lấy hình ở {clock(draft)}
      <span className="line slide">
        <button type="button" aria-label="Lùi nửa giây" onClick={() => step(-0.5)}>−</button>
        <input type="range" aria-label="Lấy hình ở giây nào của video" min={0} max={seconds} step={0.1} value={draft} onChange={(e) => setDraft(Number(e.target.value))} onPointerUp={() => done()} onKeyUp={() => done()} />
        <button type="button" aria-label="Tới nửa giây" onClick={() => step(0.5)}>+</button>
      </span>
    </label>
  )
}
