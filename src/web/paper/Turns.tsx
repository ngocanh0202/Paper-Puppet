import { useDeferredValue, useMemo, useRef, useState } from 'react'
import { Loading } from '../Loading.tsx'
import { MANNEQUIN } from '../../shared/paper/look.ts'
import type { PersonRecipe } from '../../shared/paper/person.ts'
import { BEHIND, ANGLE, DEFAULT_TURN, MAX_MOVE, TURNS, TURN_PARTS, type OwnTurn, type OwnTurnsView, type Turn, type TurnPart } from '../../shared/paper/turn.ts'
import { turnedSvg } from '../../shared/paper/turned.ts'
import type { Character } from '../../shared/schema.ts'
import type { Act } from '../App.tsx'
import { api } from '../api.ts'
import { useLive } from '../useLive.ts'
import { keepTurn, saveOver } from './keep.ts'
import { SOFT, picture } from './picture.ts'
import './paper.css'

const PARTS = Object.entries(TURN_PARTS) as [TurnPart, string][]
type Moods = Record<string, { name: string }>
const STATUS = { pending: 'Chờ duyệt', approved: 'Đang dùng', rejected: 'Đã loại' }
/** Hình gốc của nhân vật lắp từ bộ khung; hình ComfyUI thì không có công thức để quay. */
export const recipeOf = (c: Character) => c.options.find((o) => o.id === (c.previous?.baseId ?? c.baseId))?.recipe as unknown as PersonRecipe | undefined

/** Kiểu chọn được: có sẵn và đã duyệt, kèm `inUse` là kiểu đang dùng dù đã bị bỏ. */
export function TurnOptions({ inUse }: { inUse?: string }) {
  const { value } = useLive(() => api.turns(), 5000, [])
  const mine = (value?.turns ?? []).filter((t) => t.status === 'approved')
  const listed = !inUse || Object.hasOwn(TURNS, inUse) || mine.some((t) => t.id === inUse)
  return (
    <>
      {Object.entries(TURNS).filter(([id]) => id !== BEHIND || id === inUse).map(([id, { name }]) => <option key={id} value={id}>{name}</option>)}
      {mine.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      {!listed && value && <option value={inUse}>Kiểu đã bỏ</option>}
    </>
  )
}

/** Cả người, và riêng phần mặt cho thẻ nhỏ. */
const WHOLE = { x: 20, y: -60, w: 800, h: 1260 }
const HEAD = { x: 130, y: 90, w: 600, h: 640 }
function Face({ turn, recipe = MANNEQUIN, mood, name, crop = HEAD }: { crop?: typeof HEAD; turn?: Turn; recipe?: PersonRecipe; mood?: string; name: string }) {
  const image = useMemo(() => {
    try { return picture(turnedSvg(recipe, turn, 400, Math.round((400 * crop.h) / crop.w), mood, 'closed', SOFT, crop)) } catch { return '' }
  }, [turn, recipe, mood, crop])
  return image ? <img src={image} alt={name} /> : <p className="warning">Không vẽ được hình của nhân vật này</p>
}

function Editor({ start, characters, moods, busy, save, cancel }: { start: { id?: string; name: string; turn: Turn }; characters: Character[]; moods: Moods; busy: boolean; save: (turn: { name: string; angle: number; move: NonNullable<Turn['move']> }) => void; cancel?: () => void }) {
  const [name, setName] = useState(start.name)
  const [angle, setAngle] = useState(start.turn.angle)
  const [move, setMove] = useState(start.turn.move ?? {})
  const [part, setPart] = useState<TurnPart>('mui')
  const [who, setWho] = useState('')
  const [mood, setMood] = useState('tinh-bo')
  const turn = useDeferredValue(useMemo(() => ({ angle, move }), [angle, move]))
  const cast = characters.filter(recipeOf)
  const chosen = cast.find((c) => c.slug === who)
  const recipe = chosen && recipeOf(chosen)
  const [x, y] = move[part] ?? [0, 0]
  const shift = (next: [number, number]) => setMove({ ...move, [part]: next })
  return (
    <form className="turnform" onSubmit={(e) => { e.preventDefault(); save({ name, angle, move }) }}>
      <div className="turnlook">
        <figure><Face crop={WHOLE} recipe={recipe} mood={mood} name="Nhìn thẳng" /><figcaption>Nhìn thẳng</figcaption></figure>
        <figure><Face crop={WHOLE} turn={turn} recipe={recipe} mood={mood} name="Đang chỉnh" /><figcaption>Quay sang phải</figcaption></figure>
      </div>
      <div className="turnfields">
        <div className="kit-row">
          <label>Tên<input required value={name} placeholder="Liếc sang" onChange={(e) => setName(e.target.value)} /></label>
          <label>Xem trên<select value={who} onChange={(e) => setWho(e.target.value)}><option value="">Người mẫu</option>{cast.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}</select></label>
          <label>Biểu cảm<select value={mood} onChange={(e) => setMood(e.target.value)}>{Object.entries(moods).map(([id, m]) => <option key={id} value={id}>{m.name}</option>)}</select></label>
        </div>
        <label className="slide">Góc quay: {angle}°<input type="range" min={ANGLE.min} max={ANGLE.max} value={angle} onChange={(e) => setAngle(Number(e.target.value))} /></label>
        <div className="line" role="group" aria-label="Phần muốn dời">
          {PARTS.map(([id, label]) => <button type="button" key={id} aria-pressed={part === id} onClick={() => setPart(id)}>{label}{move[id]?.some(Boolean) ? ' •' : ''}</button>)}
        </div>
        <label className="slide">{TURN_PARTS[part]}, sang ngang: {x}<input type="range" min={-MAX_MOVE} max={MAX_MOVE} value={x} onChange={(e) => shift([Number(e.target.value), y])} /></label>
        <label className="slide">{TURN_PARTS[part]}, lên xuống: {y}<input type="range" min={-MAX_MOVE} max={MAX_MOVE} value={y} onChange={(e) => shift([x, Number(e.target.value)])} /></label>
        <div className="line">
          <button className="main" disabled={busy || !name.trim()}>{busy ? 'Đang lưu' : start.id ? 'Lưu thay đổi' : 'Lưu kiểu quay'}</button>
          <button type="button" onClick={() => setMove({})} disabled={!Object.values(move).some((m) => m?.some(Boolean))}>Trả các phần về chỗ cũ</button>
          {cancel && <button type="button" onClick={cancel}>Thôi</button>}
        </div>
        {start.id && <p className="dim">Mọi cảnh đang dùng kiểu này sẽ đổi theo.</p>}
      </div>
    </form>
  )
}

function Card({ turn, rev, act, onTurns, edit }: { turn: OwnTurn; rev: number; act: Act; onTurns: (all: OwnTurnsView) => void; edit: () => void }) {
  const [asking, setAsking] = useState(false)
  const run = (work: () => Promise<OwnTurnsView>) => act(async () => onTurns(await work()))
  return (
    <figure className={`partcard turncard${turn.status === 'approved' ? ' chosen' : ''}`}>
      <Face turn={turn} name={turn.name} />
      <figcaption><b>{turn.name}</b><small className="dim">{turn.angle}°, {STATUS[turn.status].toLowerCase()}</small></figcaption>
      <div className="line">
        {turn.status !== 'approved' && <button className="main" onClick={() => run(() => api.reviewTurn(turn.id, 'approved', rev))}>Duyệt</button>}
        {turn.status !== 'rejected' && <button onClick={() => run(() => api.reviewTurn(turn.id, 'rejected', rev))}>Loại</button>}
        <button onClick={edit}>Sửa</button>
        {asking ? <button onClick={() => run(() => api.removeTurn(turn.id, rev))}>Chắc chắn bỏ</button>
          : <button title="Cảnh đang dùng kiểu này vẫn giữ nguyên hình" onClick={() => setAsking(true)}>Bỏ</button>}
      </div>
    </figure>
  )
}

const FRESH = { name: '', turn: TURNS[DEFAULT_TURN]!.turn }
/** Phần Kiểu quay của tab Kho. */
export function TurnLibrary({ act, characters, moods }: { act: Act; characters: Character[]; moods: Moods }) {
  const { value, put } = useLive(() => api.turns(), 3000, [])
  // Đổi `n` là mở lại khung chỉnh với giá trị mới.
  const [open, setOpen] = useState<{ n: number; id?: string; name: string; turn: Turn }>({ n: 0, ...FRESH })
  /** Kiểu đang sửa như lúc mở ra, để biết có ai sửa nó trong lúc đó. */
  const opened = useRef<object>({})
  const [busy, setBusy] = useState(false)
  if (!value) return <Loading text="Đang mở các kiểu quay" />
  const start = (from: { id?: string; name: string; turn: Turn }) => {
    opened.current = { name: from.name, ...from.turn }
    setOpen({ n: open.n + 1, ...from })
  }
  const save = async (turn: { name: string; angle: number; move: NonNullable<Turn['move']> }) => {
    setBusy(true)
    if (await act(async () => put(open.id ? await saveOver(opened.current, { view: api.turns, find: (v) => v.turns.find((t) => t.id === open.id), send: (rev) => api.editTurn(open.id!, turn, rev) }) : await keepTurn(turn, api)))) start(FRESH)
    setBusy(false)
  }
  return (
    <div className="page scroll">
      <p className="dim">Cách nhân vật quay mặt sang bên. Một kiểu dùng được cho mọi nhân vật lắp từ bộ khung giấy, ở mọi tập. Chọn kiểu cho từng người ở bước Cảnh hoặc ở tab Dựng video. Quay sang trái là lật ngược lại.</p>
      <h2>{open.id ? `Sửa kiểu "${open.name}"` : 'Tạo kiểu mới'}</h2>
      <Editor key={open.n} start={open} characters={characters} moods={moods} busy={busy} save={save} cancel={open.id ? () => start(FRESH) : undefined} />
      <h2>Kiểu đang có</h2>
      <div className="partgrid">
        {value.turns.toReversed().map((t) => <Card key={t.id} turn={t} rev={value.rev} act={act} onTurns={put} edit={() => start({ id: t.id, name: t.name, turn: { angle: t.angle, move: t.move } })} />)}
        {Object.entries(TURNS).map(([id, { name, turn }]) => (
          <figure key={id} className="partcard turncard">
            <Face turn={turn} name={name} />
            <figcaption><b>{name}</b><small className="dim">{turn.behind ? 'có sẵn' : `${turn.angle}°, có sẵn`}</small></figcaption>
            {!turn.behind && <div className="line"><button onClick={() => start({ name: '', turn })}>Tạo kiểu mới từ đây</button></div>}
          </figure>
        ))}
      </div>
    </div>
  )
}
