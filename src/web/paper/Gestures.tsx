import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { Loading } from '../Loading.tsx'
import { GESTURES, HANDS, LIMITS, MAX_FRAMES, TALK, flipElbow, framePose, gestureSeconds, handAt, keyFrom, reach, type ArmKey, type ArmPose, type Gesture, type GestureFrame, type Hand, type OwnGesture, type OwnGesturesView } from '../../shared/paper/gesture.ts'
import { MANNEQUIN } from '../../shared/paper/look.ts'
import type { PersonRecipe } from '../../shared/paper/person.ts'
import { armsAt, drawPuppet } from '../../shared/puppet.ts'
import type { Character } from '../../shared/schema.ts'
import type { Context2D } from '../../shared/sprite.ts'
import type { Act } from '../App.tsx'
import { api, type GestureInput } from '../api.ts'
import { NumberInput } from '../NumberInput.tsx'
import { useLive } from '../useLive.ts'
import { keepGesture, saveOver } from './keep.ts'
import { webPuppet, type WebPuppet } from './puppet.ts'
import { recipeOf } from './Turns.tsx'
import './paper.css'

const STATUS = { pending: 'chờ duyệt', approved: 'đang dùng', rejected: 'đã loại' }
const useAll = () => useLive(() => api.gestures(), 5000, []).value

/** Tên của mọi cử chỉ, và cử chỉ nào lặp. */
export function useGestures() {
  const mine = useAll()?.gestures ?? []
  const own = (id: string) => mine.find((g) => g.id === id)
  return {
    nameOf: (id: string) => GESTURES[id]?.name ?? own(id)?.name ?? 'Cử chỉ đã bỏ',
    loops: (id: string) => Boolean(GESTURES[id]?.gesture.loop ?? own(id)?.loop),
  }
}
/** Cử chỉ chọn được: có sẵn và đã duyệt, kèm `inUse` là cử chỉ đang dùng dù đã bị bỏ. */
export function GestureOptions({ inUse }: { inUse?: string }) {
  const value = useAll()
  const mine = (value?.gestures ?? []).filter((g) => g.status === 'approved')
  const listed = !inUse || inUse === 'khong' || Object.hasOwn(GESTURES, inUse) || mine.some((g) => g.id === inUse)
  return (
    <>
      {mine.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
      {Object.entries(GESTURES).map(([id, { name }]) => <option key={id} value={id}>{name}</option>)}
      {!listed && value && <option value={inUse}>Cử chỉ đã bỏ</option>}
    </>
  )
}

const VIEW = { x: -130, y: -40, w: 1100, h: 1300 }
/** Vẽ con rối kín khung, trả về số điểm ảnh cho một đơn vị vẽ. */
function paint(canvas: HTMLCanvasElement, { sheet, puppet }: WebPuppet, poses: [ArmPose, ArmPose], knobs?: { x: number; y: number; on: boolean }[]) {
  const wide = Math.round(canvas.clientWidth * Math.min(2, devicePixelRatio || 1))
  if (!wide) return
  const high = Math.round((wide * VIEW.h) / VIEW.w)
  if (canvas.width !== wide || canvas.height !== high) Object.assign(canvas, { width: wide, height: high })
  const ctx = canvas.getContext('2d')!
  const px = wide / VIEW.w
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, wide, high)
  ctx.setTransform(px, 0, 0, px, -VIEW.x * px, -VIEW.y * px)
  drawPuppet(ctx as unknown as Context2D, sheet as { source: CanvasImageSource }, puppet, poses, false)
  const color = getComputedStyle(canvas)
  for (const { x, y, on } of knobs ?? []) {
    ctx.beginPath()
    ctx.arc(x, y, 15, 0, Math.PI * 2)
    ctx.fillStyle = color.getPropertyValue(on ? '--red' : '--knob')
    ctx.strokeStyle = color.getPropertyValue('--red')
    ctx.lineWidth = 5
    ctx.fill()
    ctx.stroke()
  }
}
const SHOWN = { x: { start: 0, duration: 0, id: 'x' } }
/** Dáng ở giây `t` khi diễn đi diễn lại, nghỉ một nhịp giữa hai lần. */
const playing = (puppet: WebPuppet['puppet'], gesture: Gesture, t: number) => {
  const round = gesture.loop ? Infinity : gestureSeconds(gesture) + 0.5
  return armsAt(puppet, [SHOWN.x], { x: gesture }, round === Infinity ? t : t % round, Infinity)
}

/** Trang tự tải lại dữ liệu vài giây một lần: nội dung như cũ thì trả về đúng món cũ, để đang diễn không bị bắt đầu lại. */
function useSame<T>(value: T): T {
  const kept = useRef(value)
  if (JSON.stringify(kept.current) !== JSON.stringify(value)) kept.current = value
  return kept.current
}

function usePuppet(recipe: PersonRecipe): { puppet?: WebPuppet; failed: boolean } {
  const [made, setMade] = useState<{ recipe: PersonRecipe; puppet?: WebPuppet }>()
  useEffect(() => {
    let live = true
    webPuppet(recipe).then((puppet) => { if (live) setMade({ recipe, puppet }) }, () => { if (live) setMade({ recipe }) })
    return () => { live = false }
  }, [recipe])
  return { puppet: made?.puppet, failed: made?.recipe === recipe && !made.puppet }
}

const SWORD: PersonRecipe = { ...MANNEQUIN, armRight: 'cam-ngang', holdRight: 'kiem' }
const FRESH: GestureInput = { name: '', frames: [{ at: 0 }, { at: 0.4, right: { shoulder: 130, elbow: 20, hand: 'xoe' } }, { at: 0.8 }] }
const SIDES = [['left', 'Tay bên trái hình'], ['right', 'Tay bên phải hình']] as const
const round = (v: number) => Math.round(v * 100) / 100

function Editor({ start, characters, busy, save, cancel }: { start: GestureInput & { id?: string }; characters: Character[]; busy: boolean; save: (g: GestureInput) => void; cancel?: () => void }) {
  const [name, setName] = useState(start.name)
  const [frames, setFrames] = useState(start.frames)
  const [how, setHow] = useState({ loop: Boolean(start.loop), item: Boolean(start.item), empty: Boolean(start.empty) })
  const [index, setIndex] = useState(Math.min(1, start.frames.length - 1))
  const [play, setPlay] = useState(false)
  const [who, setWho] = useState('')
  const cast = characters.filter(recipeOf)
  const chosen = cast.find((c) => c.slug === who)
  const recipe = useSame(who === 'kiem' ? SWORD : (chosen && recipeOf(chosen)) || MANNEQUIN)
  const { puppet, failed } = usePuppet(recipe)
  const canvas = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ side: 0 | 1; joint: 'elbow' | 'hand' } | null>(null)
  const frame = frames[index]!
  const gesture = useMemo<Gesture>(() => ({ frames, ...how }), [frames, how])
  const body = puppet?.puppet.body
  const poses = useMemo(() => body && framePose(body, frame), [body, frame])
  const knobs = body && poses ? body.arms.flatMap((rig, i) => {
    const out = i ? 1 : -1
    const a = (poses[i]!.shoulder * Math.PI) / 180
    const [hx, hy] = handAt(rig, poses[i]!)
    return [
      { side: i as 0 | 1, joint: 'elbow' as const, x: rig.x + out * Math.sin(a) * rig.upper, y: rig.y + Math.cos(a) * rig.upper },
      { side: i as 0 | 1, joint: 'hand' as const, x: rig.x + out * hx, y: rig.y + hy },
    ]
  }) : []

  useEffect(() => {
    if (play || !puppet || !canvas.current) return
    const draw = () => { if (poses && canvas.current) paint(canvas.current, puppet, poses, knobs.map((k) => ({ ...k, on: drag.current?.side === k.side && drag.current.joint === k.joint }))) }
    draw()
    const watch = new ResizeObserver(draw)
    watch.observe(canvas.current)
    return () => watch.disconnect()
  })
  useEffect(() => {
    if (!play || !puppet) return
    const from = performance.now()
    let id = requestAnimationFrame(function step(now) {
      if (canvas.current) paint(canvas.current, puppet, playing(puppet.puppet, gesture, Math.max(0, now - from) / 1000))
      id = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(id)
  }, [play, puppet, gesture])

  const setArm = (side: 0 | 1, key: ArmKey | undefined) => setFrames(frames.map((f, i) => {
    if (i !== index) return f
    const next: GestureFrame = { ...f }
    const column = SIDES[side][0]
    if (key) next[column] = key
    else delete next[column]
    return next
  }))
  const point = (e: PointerEvent): [number, number] => {
    const r = canvas.current!.getBoundingClientRect()
    return [VIEW.x + ((e.clientX - r.x) / r.width) * VIEW.w, VIEW.y + ((e.clientY - r.y) / r.height) * VIEW.h]
  }
  const grab = (e: PointerEvent) => {
    if (play || !body) return
    const [x, y] = point(e)
    const near = knobs.map((k) => ({ ...k, far: Math.hypot(k.x - x, k.y - y) - (k.joint === 'hand' ? 12 : 0) })).sort((a, b) => a.far - b.far)[0]
    if (!near || near.far > 90) return
    drag.current = near
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const pull = (e: PointerEvent) => {
    if (!drag.current || !body || !poses) return
    const { side, joint } = drag.current
    const rig = body.arms[side]
    const [x, y] = point(e)
    const [dx, dy] = [(side ? 1 : -1) * (x - rig.x), y - rig.y]
    const pose = poses[side]
    const column = frame[SIDES[side][0]]
    const next = joint === 'hand' ? reach(rig.upper, rig.fore, dx, dy, pose.elbow < 0 ? 'down' : 'up') : { shoulder: Math.atan2(dx, dy) * (180 / Math.PI), elbow: pose.elbow }
    setArm(side, keyFrom(body, side, next, { hand: column?.hand ?? pose.hand, wrist: column?.wrist }))
  }
  const drop = () => { if (drag.current) { drag.current = null; setFrames([...frames]) } }

  const gap = index ? round(frame.at - frames[index - 1]!.at) : 0
  const setGap = (v: number) => {
    const by = v - gap
    setFrames(frames.map((f, i) => (i >= index ? { ...f, at: round(f.at + by) } : f)))
  }
  const add = () => {
    setFrames([...frames.slice(0, index + 1), { ...frame, at: round(frame.at + 0.4) }, ...frames.slice(index + 1).map((f) => ({ ...f, at: round(f.at + 0.4) }))])
    setIndex(index + 1)
  }
  const cut = () => {
    const left = frames.filter((_, i) => i !== index)
    const shift = left[0]!.at
    setFrames(left.map((f) => ({ ...f, at: round(f.at - shift) })))
    setIndex(Math.max(0, index - 1))
  }
  const tick = (key: keyof typeof how, label: string) => <label className="check"><input type="checkbox" checked={how[key]} onChange={(e) => setHow({ ...how, [key]: e.target.checked })} />{label}</label>
  return (
    <form className="turnform" onSubmit={(e) => { e.preventDefault(); save({ name, frames, ...how }) }}>
      <div className="gesturestage">
        {failed ? <p className="warning">Không tách được tay của nhân vật này</p>
          : <canvas ref={canvas} className={play ? 'playing' : ''} role="img" aria-label="Kéo bàn tay hoặc khuỷu để bẻ tay" onPointerDown={grab} onPointerMove={pull} onPointerUp={drop} onPointerCancel={drop} />}
        <div className="line">
          <button type="button" className="main" aria-pressed={play} onClick={() => setPlay(!play)}>{play ? 'Dừng để chỉnh' : 'Diễn thử'}</button>
          <label>Xem trên <select value={who} onChange={(e) => setWho(e.target.value)}><option value="">Người mẫu</option><option value="kiem">Người mẫu cầm kiếm</option>{cast.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}</select></label>
        </div>
      </div>
      <div className="turnfields">
        <div className="kit-row"><label>Tên<input required value={name} placeholder="Giơ tay phát biểu" onChange={(e) => setName(e.target.value)} /></label></div>
        <div className="line" role="group" aria-label="Các mốc">
          {frames.map((f, i) => <button type="button" key={i} aria-pressed={i === index && !play} onClick={() => { setPlay(false); setIndex(i) }}>{f.at} giây</button>)}
        </div>
        <div className="line">
          <button type="button" disabled={frames.length >= MAX_FRAMES} onClick={() => { setPlay(false); add() }}>Thêm mốc sau mốc này</button>
          <button type="button" disabled={frames.length <= 2} onClick={() => { setPlay(false); cut() }}>Bỏ mốc này</button>
          {index > 0 && <label>Sau mốc trước (giây) <NumberInput value={gap} min={0.05} max={10} step={0.05} save={setGap} /></label>}
        </div>
        {!play && SIDES.map(([column, label], side) => {
          const key = frame[column]
          const change = (more: ArmKey) => body && poses && setArm(side as 0 | 1, { ...(key ?? keyFrom(body, side as 0 | 1, poses[side]!, {})), ...more })
          return (
            <div key={column} className="gesturearm">
              <b>{label}{key ? '' : ': dáng gốc của nhân vật'}</b>
              <label>Bàn tay<select value={key?.hand ?? 'nam'} onChange={(e) => change({ hand: e.target.value as Hand })}>{Object.entries(HANDS).map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select></label>
              <label>Xoay cổ tay: {key?.wrist ?? 0}°<input type="range" min={LIMITS.wrist[0] / 2} max={LIMITS.wrist[1] / 2} step="5" value={key?.wrist ?? 0} onChange={(e) => change({ wrist: Number(e.target.value) || undefined })} /></label>
              <button type="button" title="Bàn tay ở nguyên chỗ, khuỷu lật sang phía kia" onClick={() => body && poses && setArm(side as 0 | 1, keyFrom(body, side as 0 | 1, flipElbow(body.arms[side]!, poses[side]!), { hand: key?.hand ?? poses[side]!.hand, wrist: key?.wrist }))}>Lật khuỷu</button>
              <button type="button" disabled={!key} onClick={() => setArm(side as 0 | 1, undefined)}>Về dáng gốc</button>
            </div>
          )
        })}
        {tick('loop', 'Lặp lại tới hết khối')}
        {tick('item', 'Làm bằng tay đang cầm đồ')}
        {tick('empty', 'Cất đồ cầm tay trong lúc làm')}
        <div className="line">
          <button className="main" disabled={busy || !name.trim() || !frames.some((f) => f.left || f.right)}>{busy ? 'Đang lưu' : start.id ? 'Lưu thay đổi' : 'Lưu cử chỉ'}</button>
          {cancel && <button type="button" onClick={cancel}>Thôi</button>}
        </div>
        {start.id && <p className="dim">Mọi cảnh đang dùng cử chỉ này sẽ đổi theo.</p>}
      </div>
    </form>
  )
}

/** Người mẫu diễn cử chỉ; để yên thì hiện một lúc giữa chừng, rê chuột hoặc chọn vào thì diễn. */
function Show({ gesture: given, puppet, name }: { gesture: Gesture; puppet?: WebPuppet; name: string }) {
  const gesture = useSame(given)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [on, setOn] = useState(false)
  useEffect(() => {
    if (!puppet || !canvas.current) return
    const at = (t: number) => { if (canvas.current) paint(canvas.current, puppet, playing(puppet.puppet, gesture, t)) }
    if (!on) {
      const draw = () => at(gestureSeconds(gesture) * (gesture.loop ? 1.5 : 0.5))
      draw()
      const watch = new ResizeObserver(draw)
      watch.observe(canvas.current)
      return () => watch.disconnect()
    }
    const from = performance.now()
    let id = requestAnimationFrame(function step(now) { at(Math.max(0, now - from) / 1000); id = requestAnimationFrame(step) })
    return () => cancelAnimationFrame(id)
  }, [puppet, gesture, on])
  return <canvas ref={canvas} role="img" aria-label={`${name}: rê chuột để xem`} tabIndex={0} onPointerEnter={() => setOn(true)} onPointerLeave={() => setOn(false)} onFocus={() => setOn(true)} onBlur={() => setOn(false)} />
}

type Open = GestureInput & { n: number; id?: string }
const shape = ({ name, frames, loop, item, empty }: GestureInput) => ({ name, frames, loop, item, empty })
function Card({ gesture, rev, puppet, act, onAll, edit }: { gesture: OwnGesture; rev: number; puppet?: WebPuppet; act: Act; onAll: (all: OwnGesturesView) => void; edit: () => void }) {
  const [asking, setAsking] = useState(false)
  const run = (work: () => Promise<OwnGesturesView>) => act(async () => onAll(await work()))
  return (
    <figure className={`partcard turncard gesturecard${gesture.status === 'approved' ? ' chosen' : ''}`}>
      <Show gesture={gesture} puppet={puppet} name={gesture.name} />
      <figcaption><b>{gesture.name}</b><small className="dim">{gesture.loop ? 'lặp, ' : ''}{STATUS[gesture.status]}</small></figcaption>
      <div className="line">
        {gesture.status !== 'approved' && <button className="main" onClick={() => run(() => api.reviewGesture(gesture.id, 'approved', rev))}>Duyệt</button>}
        {gesture.status !== 'rejected' && <button onClick={() => run(() => api.reviewGesture(gesture.id, 'rejected', rev))}>Loại</button>}
        <button onClick={edit}>Sửa</button>
        {asking ? <button onClick={() => run(() => api.removeGesture(gesture.id, rev))}>Chắc chắn bỏ</button>
          : <button title="Cảnh đang dùng cử chỉ này vẫn giữ nguyên" onClick={() => setAsking(true)}>Bỏ</button>}
      </div>
    </figure>
  )
}

/** Phần Cử chỉ của tab Kho. */
export function GestureLibrary({ act, characters }: { act: Act; characters: Character[] }) {
  const { value, put } = useLive(() => api.gestures(), 3000, [])
  // Đổi `n` là mở lại khung chỉnh với giá trị mới.
  const [open, setOpen] = useState<Open>({ n: 0, ...FRESH })
  /** Cử chỉ đang sửa như lúc mở ra, để biết có ai sửa nó trong lúc đó. */
  const opened = useRef<object>({})
  const [busy, setBusy] = useState(false)
  const { puppet } = usePuppet(MANNEQUIN)
  if (!value) return <Loading text="Đang mở các cử chỉ" />
  const start = (from: Omit<Open, 'n'>) => {
    opened.current = shape(from)
    setOpen({ ...from, n: open.n + 1 })
  }
  const save = async (gesture: GestureInput) => {
    setBusy(true)
    if (await act(async () => put(open.id ? await saveOver(opened.current, { view: api.gestures, find: (v) => v.gestures.find((g) => g.id === open.id), send: (rev) => api.editGesture(open.id!, gesture, rev) }) : await keepGesture(gesture, api)))) start(FRESH)
    setBusy(false)
  }
  return (
    <div className="page scroll">
      <p className="dim">Tay nhân vật cử động khi nói và khi diễn. Một cử chỉ dùng được cho mọi nhân vật lắp từ bộ khung giấy, ở mọi tập. Chọn cho từng người ở bước Cảnh hoặc ở tab Dựng video.</p>
      <h2>{open.id ? `Sửa cử chỉ "${open.name}"` : 'Tạo cử chỉ mới'}</h2>
      <p className="dim">Chọn một mốc, kéo bàn tay hoặc khuỷu tới dáng muốn có, rồi thêm mốc sau.</p>
      <Editor key={open.n} start={open} characters={characters} busy={busy} save={save} cancel={open.id ? () => start(FRESH) : undefined} />
      <h2>Cử chỉ đang có</h2>
      <div className="partgrid">
        {value.gestures.toReversed().map((g) => <Card key={g.id} gesture={g} rev={value.rev} puppet={puppet} act={act} onAll={put} edit={() => start({ ...shape(g), id: g.id })} />)}
        {Object.entries(GESTURES).map(([id, { name, when, gesture }]) => (
          <figure key={id} className="partcard turncard gesturecard">
            <Show gesture={gesture} puppet={puppet} name={name} />
            <figcaption><b>{name}</b><small className="dim">Hợp lúc {when}</small></figcaption>
            {id !== TALK && <div className="line"><button onClick={() => start(shape({ ...gesture, name: '' }))}>Tạo cử chỉ mới từ đây</button></div>}
          </figure>
        ))}
      </div>
    </div>
  )
}
