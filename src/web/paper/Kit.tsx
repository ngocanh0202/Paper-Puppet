import { useDeferredValue, useMemo, useState, type ReactNode } from 'react'
import { Loading } from '../Loading.tsx'
import { MOODS } from '../../shared/paper/face.ts'
import { COLORS, toHex } from '../../shared/paper/paint.ts'
import { OWN_GROUP, ownParts, ownThings, type OwnKind, type Owns } from '../../shared/paper/own.ts'
import { OWN_FIELDS, PERSON_COLORS, PERSON_PARTS, SKINS, personSvg, randomPerson, readPerson, suggestPerson, type PersonColor, type PersonPart, type PersonRecipe, type Spot } from '../../shared/paper/person.ts'
import { propSvg, readProp, suggestProp, type PropRecipe } from '../../shared/paper/prop.ts'
import { SCENE_PARTS, readScene, sceneSvg, suggestScene, type Placed, type ScenePart, type SceneRecipe } from '../../shared/paper/scene.ts'
import { THINGS } from '../../shared/paper/things.ts'
import type { ItemKind } from '../../shared/schema.ts'
import type { Act } from '../App.tsx'
import { api } from '../api.ts'
import { useLive } from '../useLive.ts'
import { KeepPart } from './Parts.tsx'
import { SOFT, picture } from './picture.ts'
import './paper.css'

const seed = () => Math.floor(Math.random() * 1e9)
type Save = (recipe: object) => Promise<{ notes: string[] }>

/** Khung chung: hình xem thử bên trái, các món bên phải. */
function Panel({ image, alt, wide, act, save, onSaved, onShuffle, onClose, children }: {
  image: string; alt: string; wide?: boolean; act: Act; save: () => Promise<{ notes: string[] }>; onSaved: () => void; onShuffle: () => void; onClose: () => void; children: ReactNode
}) {
  const [busy, setBusy] = useState(false)
  const [notes, setNotes] = useState<string[]>([])
  const store = async () => {
    setBusy(true)
    let found: string[] = []
    const ok = await act(async () => { found = (await save()).notes })
    setBusy(false)
    setNotes(found)
    if (ok && !found.length) onSaved()
  }
  return (
    <div className={wide ? 'kit wide' : 'kit'}>
      <div className="kit-look">
        <img src={image} alt={alt} />
        <div className="line">
          <button className="main" disabled={busy} onClick={store}>{busy ? 'Đang vẽ' : 'Lưu thành phương án'}</button>
          <button disabled={busy} onClick={onShuffle}>Đổi ngẫu nhiên</button>
          <button onClick={onClose}>Đóng</button>
        </div>
        {notes.length > 0 && <p className="warning" role="status">Đã lưu. {notes.join('. ')}.</p>}
      </div>
      <div className="kit-parts" inert={busy}>{children}</div>
    </div>
  )
}

/** Kho Món của tôi đã duyệt, hoặc null khi chưa tải xong. */
function useOwns(): Owns | null {
  const { value } = useLive(() => api.parts(), 5000, [])
  return useMemo(() => value && Object.fromEntries(value.parts.filter((p) => p.status === 'approved').map((p) => [p.id, p])), [value?.rev])
}

function Pick({ label, value, options, own = {}, onChange }: { label: string; value: string; options: Record<string, { name: string }>; own?: Record<string, { name: string }>; onChange: (v: string) => void }) {
  return <label>{label}<select value={value} onChange={(e) => onChange(e.target.value)}>{Object.keys(own).length > 0 && <optgroup label={OWN_GROUP}>{Object.entries(own).map(([id, { name }]) => <option key={id} value={id}>{name}</option>)}</optgroup>}{Object.entries(options).map(([id, { name }]) => <option key={id} value={id}>{name}</option>)}</select></label>
}
function Tint({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return <label className="tint">{label}<input type="color" list="paper-colors" value={value} onChange={(e) => onChange(e.target.value)} /></label>
}
const Swatches = () => <datalist id="paper-colors">{Object.values(COLORS).map((c) => <option key={c} value={c} />)}</datalist>

const GROUPS: { name: string; parts: PersonPart[]; colors: PersonColor[] }[] = [
  { name: 'Dáng và mặt', parts: ['build', 'head', 'ears', 'nose', 'eyes', 'brows', 'beard', 'mark'], colors: ['skin'] },
  { name: 'Tóc, mũ', parts: ['hair', 'hat'], colors: ['hairColor', 'hatColor', 'hatTrim'] },
  { name: 'Quần áo', parts: ['outfit', 'lower', 'over', 'back', 'shoes'], colors: ['outfitColor', 'outfitTrim', 'lowerColor', 'overColor', 'backColor', 'shoesColor'] },
  { name: 'Tay', parts: ['armLeft', 'holdLeft', 'armRight', 'holdRight'], colors: [] },
]

/** Lắp nhân vật từng món. `from` là công thức của phương án muốn sửa tiếp. */
interface PersonProps { name: string; description: string; from?: PersonRecipe; moods: Record<string, { name: string }>; act: Act; save: Save; onClose: () => void }
export function PersonKit(props: PersonProps) {
  const mine = useOwns()
  return mine ? <PersonEditor {...props} mine={mine} /> : <Loading small text="Đang mở bộ khung giấy" />
}
const KIND_AT: Record<Spot, OwnKind> = { mu: 'hat', mat: 'mark', than: 'over', lung: 'back', 'tay-trai': 'hold', 'tay-phai': 'hold' }
function PersonEditor({ name, description, from, moods, act, save, onClose, mine }: PersonProps & { mine: Owns }) {
  const about = `${name}. ${description}`
  const [recipe, setRecipe] = useState(() => from ?? suggestPerson(about, undefined, mine))
  // Món đã bỏ khỏi kho mà hình này còn dùng thì vẫn hiện để chọn.
  const owns = { ...recipe.own, ...mine }
  const [mood, setMood] = useState('tinh-bo')
  const shown = useDeferredValue(recipe)
  const image = useMemo(() => picture(personSvg(shown, 832, 1216, mood, 'closed', SOFT)), [shown, mood])
  const set = (key: PersonPart | PersonColor, value: string) => {
    // Kéo ô màu có thể đi qua màu dành riêng để tách nền: bỏ qua màu đó.
    try { setRecipe(readPerson({ [key]: value }, recipe, mine)) } catch { /* giữ màu cũ */ }
  }
  return (
    <Panel image={image} alt={`Xem thử ${name}`} act={act} save={() => save(recipe)} onSaved={onClose} onClose={onClose}
      onShuffle={() => setRecipe({ ...randomPerson(seed()), extras: recipe.extras })}>
      <Swatches />
      <div className="kit-row"><Pick label="Xem với nét mặt" value={mood} options={Object.fromEntries(Object.keys(MOODS).map((id) => [id, { name: moods[id]?.name ?? id }]))} onChange={setMood} />
        <button onClick={() => setRecipe({ ...suggestPerson(about, seed(), mine), extras: recipe.extras })}>Gợi ý khác theo mô tả</button>
        {recipe.extras.length > 0 && <button onClick={() => setRecipe({ ...recipe, extras: [] })}>Bỏ {recipe.extras.length} món AI vẽ thêm</button>}</div>
      {recipe.extras.map((v, i) => <div key={i} className="line"><KeepPart key={v.svg} kind={KIND_AT[v.at]} svg={v.svg} act={act} /></div>)}
      {GROUPS.map((g) => (
        <fieldset key={g.name}>
          <legend>{g.name}</legend>
          <div className="kit-row">
            {g.parts.map((part) => <Pick key={part} label={PERSON_PARTS[part].name} value={recipe[part]} options={PERSON_PARTS[part].of} own={OWN_FIELDS[part] && ownParts(owns, OWN_FIELDS[part])} onChange={(v) => set(part, v)} />)}
            {g.colors.map((c) => <Tint key={c} label={PERSON_COLORS[c]} value={recipe[c]} onChange={(v) => set(c, v)} />)}
          </div>
          {g.colors.includes('skin') && <div className="swatches" role="group" aria-label="Màu da có sẵn">{Object.entries(SKINS).map(([id, c]) => <button key={id} aria-label={`Da ${id}`} aria-pressed={recipe.skin === c} style={{ background: c }} onClick={() => set('skin', c)} />)}</div>}
        </fieldset>
      ))}
    </Panel>
  )
}

const THING_GROUPS = [...new Set(Object.values(THINGS).map((t) => t.group))]
function PickThing({ label, value, empty, owns, onChange }: { label: string; value: string; empty?: string; owns: Owns; onChange: (v: string) => void }) {
  const own = ownThings(owns)
  return (
    <label>{label}<select value={value} onChange={(e) => onChange(e.target.value)}>
      {empty && <option value="">{empty}</option>}
      {Object.keys(own).length > 0 && <optgroup label={OWN_GROUP}>{Object.entries(own).map(([id, t]) => <option key={id} value={id}>{t.name}</option>)}</optgroup>}
      {THING_GROUPS.map((g) => <optgroup key={g} label={g}>{Object.entries(THINGS).filter(([, t]) => t.group === g).map(([id, t]) => <option key={id} value={id}>{t.name}</option>)}</optgroup>)}
    </select></label>
  )
}

interface ItemProps { item: { name: string; description: string }; from?: object; act: Act; save: Save; onClose: () => void }
export function ItemKit({ kind, ...props }: ItemProps & { kind: ItemKind }) {
  const mine = useOwns()
  if (!mine) return <Loading small text="Đang mở bộ khung giấy" />
  return kind === 'background' ? <SceneKit {...props} mine={mine} /> : <PropKit {...props} mine={mine} />
}

const MAX_THINGS = 16
function SceneKit({ item, from, act, save, onClose, mine }: ItemProps & { mine: Owns }) {
  const about = `${item.name}. ${item.description}`
  const [recipe, setRecipe] = useState<SceneRecipe>(() => (from as SceneRecipe | undefined) ?? suggestScene(about, undefined, mine))
  const owns = { ...recipe.own, ...mine }
  const shown = useDeferredValue(recipe)
  const image = useMemo(() => picture(sceneSvg(shown, 1344, 768, SOFT)), [shown])
  const place = (i: number, change: Partial<Placed>) => setRecipe({ ...recipe, things: recipe.things.map((t, k) => (k === i ? { ...t, ...change } : t)) })
  const slide = (i: number, label: string, key: 'x' | 'y' | 'size', min: number, max: number, step = 1) =>
    <label>{label}<input type="range" min={min} max={max} step={step} value={recipe.things[i]![key]} onChange={(e) => place(i, { [key]: Number(e.target.value) })} /></label>
  const indoors = recipe.room !== 'khong'
  return (
    <Panel wide image={image} alt={`Xem thử nền ${item.name}`} act={act} save={() => save(recipe)} onSaved={onClose} onClose={onClose}
      onShuffle={() => { const { svg } = recipe; setRecipe({ ...suggestScene(about, seed(), mine), ...(svg && { svg }) }) }}>
      <fieldset>
        <legend>Khung cảnh</legend>
        <div className="kit-row">
          {(Object.keys(SCENE_PARTS) as ScenePart[]).filter((p) => !indoors || p === 'room' || p === 'sky').map((p) => <Pick key={p} label={SCENE_PARTS[p].name} value={recipe[p]} options={SCENE_PARTS[p].of} onChange={(v) => setRecipe({ ...recipe, [p]: v })} />)}
          {!indoors && <label>Số đám mây<input type="number" min={0} max={5} value={recipe.clouds} onChange={(e) => setRecipe({ ...recipe, clouds: Math.min(5, Math.max(0, Math.round(Number(e.target.value)))) })} /></label>}
        </div>
      </fieldset>
      <fieldset>
        <legend>Đồ bày trong cảnh</legend>
        {recipe.things.map((t, i) => (
          <div key={i} className="kit-row thing">
            <PickThing label={`Món ${i + 1}`} value={t.what} owns={owns} onChange={(what) => setRecipe(readScene({ things: recipe.things.map((x, k) => (k === i ? { ...x, what } : x)) }, recipe, mine))} />
            {slide(i, 'Ngang', 'x', -10, 110)}{slide(i, 'Dọc', 'y', 20, 115)}{slide(i, 'Cỡ', 'size', 0.1, 4, 0.05)}
            <button aria-pressed={t.flip} onClick={() => place(i, { flip: !t.flip })}>Lật</button>
            <button onClick={() => setRecipe({ ...recipe, things: recipe.things.filter((_, k) => k !== i) })}>Bỏ</button>
          </div>
        ))}
        <button disabled={recipe.things.length >= MAX_THINGS} onClick={() => setRecipe({ ...recipe, things: [...recipe.things, { what: 'cay-tron', x: 50, y: 80, size: 0.6, flip: false }] })}>Thêm món</button>
      </fieldset>
    </Panel>
  )
}

function PropKit({ item, from, act, save, onClose, mine }: ItemProps & { mine: Owns }) {
  const ids = Object.keys(THINGS)
  const [recipe, setRecipe] = useState<PropRecipe>(() => (from as PropRecipe | undefined) ?? suggestProp(item.name, item.description, mine) ?? { thing: ids[0]! })
  const owns = { ...recipe.own, ...mine }
  const image = useMemo(() => picture(propSvg(recipe, 832, SOFT)), [recipe])
  const t = recipe.thing ? { ...THINGS, ...ownThings(owns) }[recipe.thing] : undefined
  const tint = (key: 'color' | 'trim', v: string) => setRecipe({ ...recipe, [key]: toHex(v) })
  return (
    <Panel image={image} alt={`Xem thử đạo cụ ${item.name}`} act={act} save={() => save(recipe)} onSaved={onClose} onClose={onClose}
      onShuffle={() => setRecipe({ ...recipe, color: pickColor(), trim: pickColor() })}>
      <Swatches />
      <fieldset>
        <legend>Món đồ</legend>
        <div className="kit-row">
          <PickThing label="Món có sẵn" value={recipe.thing ?? ''} {...(recipe.svg && { empty: 'Chỉ hình AI vẽ' })} owns={owns} onChange={(thing) => setRecipe(readProp({ ...(recipe.svg && { svg: recipe.svg }), ...(thing && { thing, own: recipe.own }) }, mine))} />
          {t && <Tint label="Màu chính" value={recipe.color ?? t.colors[0]} onChange={(v) => tint('color', v)} />}
          {t && <Tint label="Màu phụ" value={recipe.trim ?? t.colors[1]} onChange={(v) => tint('trim', v)} />}
        </div>
        {recipe.svg && <KeepPart key={recipe.svg} kind="thing" svg={recipe.svg} act={act} />}
        <p className="dim">Không có món cần tìm thì tự vẽ ở Kho, Món của tôi, nhờ agent vẽ, hoặc thêm hình có sẵn.</p>
      </fieldset>
    </Panel>
  )
}
const pickColor = () => { const all = Object.values(COLORS); return all[Math.floor(Math.random() * all.length)]! }
