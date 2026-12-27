import { useState } from 'react'
import type { ImageAsset, ItemKind, LibraryItem } from '../shared/schema.ts'
import type { Act, Data } from './App.tsx'
import { api, media, type Job } from './api.ts'
import { isPicture, useDrop } from './drop.ts'
import { SoundLibrary } from './sounds.tsx'
import { ItemKit } from './paper/Kit.tsx'
import { OwnPartsLibrary } from './paper/Parts.tsx'
import { GestureLibrary } from './paper/Gestures.tsx'
import { TurnLibrary } from './paper/Turns.tsx'
import { sizeOfProp } from '../shared/size.ts'
import { SizeField } from './SizeField.tsx'
import { useArrivals } from './useArrivals.ts'
import { useKept } from './useKept.ts'

const TITLE: Record<ItemKind, string> = { background: 'Nền', prop: 'Đạo cụ' }
const KINDS = Object.keys(TITLE) as ItemKind[]
const approved = (item: LibraryItem) => item.options.find((o) => o.status === 'approved')

export function LibraryTab(props: { data: Data; act: Act; active: Job[] }) {
  const [part, setPart] = useKept<'pictures' | 'parts' | 'turns' | 'gestures' | 'sounds'>('library-part', () => 'pictures')
  return (
    <>
      <nav className="subnav" aria-label="Phần của kho">
        <button aria-current={part === 'pictures'} onClick={() => setPart('pictures')}>Hình</button>
        <button aria-current={part === 'parts'} onClick={() => setPart('parts')}>Món của tôi</button>
        <button aria-current={part === 'turns'} onClick={() => setPart('turns')}>Kiểu quay</button>
        <button aria-current={part === 'gestures'} onClick={() => setPart('gestures')}>Cử chỉ</button>
        <button aria-current={part === 'sounds'} onClick={() => setPart('sounds')}>Âm thanh</button>
      </nav>
      {part === 'gestures' ? <main className="split"><GestureLibrary act={props.act} characters={props.data.characters} /></main> : part === 'turns' ? <main className="split"><TurnLibrary act={props.act} characters={props.data.characters} moods={props.data.meta.expressions} /></main> : part === 'sounds' ? <main className="split"><SoundLibrary act={props.act} /></main> : part === 'parts' ? <main className="split"><OwnPartsLibrary act={props.act} /></main> : <Pictures {...props} />}
    </>
  )
}

function Pictures({ data, act, active }: { data: Data; act: Act; active: Job[] }) {
  const [picked, setPicked] = useKept<{ kind: ItemKind; slug: string } | null>('library', () => null)
  const all = KINDS.flatMap((kind) => data.library[kind])
  const current = all.find((x) => x.kind === picked?.kind && x.slug === picked.slug) ?? all[0]
  if (!data.active) return <main className="empty"><p>Hãy chốt style trước. Nền và đạo cụ vẽ theo style đó để hợp với nhân vật.</p></main>
  return (
    <main className="split">
      <aside>
        {KINDS.map((kind) => (
          <div key={kind}>
            <h2>{TITLE[kind]}</h2>
            {data.library[kind].map((x) => (
              <button key={x.slug} className="item" aria-current={x === current} onClick={() => setPicked({ kind, slug: x.slug })}>
                {x.name}<small>{approved(x) ? 'Đã duyệt' : x.options.length ? 'Chờ duyệt' : 'Chưa vẽ'}</small>
              </button>
            ))}
            <NewItem kind={kind} act={act} onCreated={(slug) => setPicked({ kind, slug })} />
          </div>
        ))}
      </aside>
      {current
        ? <Detail key={`${current.kind}/${current.slug}`} item={current} act={act}
            drawing={active.filter((j) => j.target.kind === 'item' && j.target.itemKind === current.kind && j.target.item === current.slug).length} />
        : <div className="page"><p className="dim">Kho còn trống. Thêm nền hoặc đạo cụ ở bên trái, hoặc nhờ agent thêm theo mục "Cần vẽ" của storyboard.</p></div>}
    </main>
  )
}

function NewItem({ kind, act, onCreated }: { kind: ItemKind; act: Act; onCreated: (slug: string) => void }) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  return (
    <details>
      <summary>Thêm {TITLE[kind].toLowerCase()}</summary>
      <form onSubmit={async (e) => {
        e.preventDefault()
        if (await act(async () => onCreated((await api.createItem(kind, name, description)).slug))) {
          setName('')
          setDescription('')
        }
      }}>
        <label>Tên, đúng như trong storyboard<input required value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>Mô tả, nên viết tiếng Anh<textarea required value={description} onChange={(e) => setDescription(e.target.value)} /></label>
        <button>Thêm</button>
      </form>
    </details>
  )
}

function Detail({ item, act, drawing }: { item: LibraryItem; act: Act; drawing: number }) {
  const [note, setNote] = useState('')
  const [kit, setKit] = useState<{ from?: object; key: string } | null>(null)
  const arrived = useArrivals(item.options.map((o) => o.id))
  const add = (file: File) => void act(() => api.addItemImage(item, file))
  const drop = useDrop(isPicture, add)
  const shown = item.options.find((o) => o.status === 'approved') ?? item.options.at(-1)
  const review = (o: ImageAsset, status: 'approved' | 'rejected') => act(() => api.reviewItem(item, o.id, status))
  return (
    <div className={drop.over ? 'page over' : 'page'} {...drop.target}>
      <section>
        <h2>{TITLE[item.kind]}: {item.name}</h2>
        <p className="dim">{item.description}</p>
        <div className={item.kind === 'background' ? 'row wide' : 'row'}>
          {item.options.toReversed().map((o) => (
            <figure key={o.id} className={`${o.status === 'approved' ? 'chosen' : ''} ${arrived(o.id)}`}>
              <img src={media(o.cutoutFile ?? o.file)} alt={`Phương án của ${item.name}`} />
              {o.warning && <p className="warning">{o.warning}</p>}
              {o.status !== 'pending' && <figcaption>{o.status === 'approved' ? 'Đang dùng' : 'Đã loại'}</figcaption>}
              <div className="line">
                {o.status !== 'approved' && <button className="main" disabled={item.kind === 'prop' && !o.cutoutFile} onClick={() => review(o, 'approved')}>Duyệt</button>}
                {o.status !== 'rejected' && <button onClick={() => review(o, 'rejected')}>Loại</button>}
                {o.recipe && <button onClick={() => setKit({ from: o.recipe, key: o.id })}>Sửa từng món</button>}
              </div>
            </figure>
          ))}
        </div>
        <div className="line">
          <input aria-label="Nhận xét để vẽ thêm" placeholder="Nhận xét, ví dụ: darker sky, fewer trees" value={note} onChange={(e) => setNote(e.target.value)} />
          <button disabled={drawing > 0} onClick={async () => (await act(() => api.drawItem(item, note))) && setNote('')}>{drawing ? `Đang vẽ ${drawing} hình` : 'Vẽ 2 phương án bằng ComfyUI'}</button>
          <button aria-pressed={kit !== null} onClick={() => setKit(kit ? null : { key: 'new' })}>Lắp từ bộ khung giấy</button>
          <label className="file" title={item.kind === 'prop' ? 'Đạo cụ cần nền trong suốt, hoặc nền hồng dành riêng để tách' : ''}>Thêm hình có sẵn<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => {
            const [file] = e.target.files ?? []
            e.target.value = ''
            if (file) add(file)
          }} /></label>
        </div>
        {kit && <ItemKit key={kit.key} kind={item.kind} item={item} from={kit.from} act={act} save={(recipe) => api.paperItem(item, recipe)} onClose={() => setKit((open) => (open?.key === kit.key ? null : open))} />}
      </section>
      {item.kind === 'prop' && shown && <SizeField name={item.name} picture={media(shown.cutoutFile ?? shown.file)} size={sizeOfProp(item.name, item)} by={item.sizeBy} save={(size) => act(() => api.sizeItem(item, size))} />}
    </div>
  )
}
