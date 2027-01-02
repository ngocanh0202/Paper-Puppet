import { useDeferredValue, useMemo, useState } from 'react'
import { Loading } from '../Loading.tsx'
import { partLook, roughBox } from '../../shared/paper/look.ts'
import { LOWERS } from '../../shared/paper/body.ts'
import { OWN_COLORS, OWN_KINDS, SLEEVES, hasSide, whyNotKeep, type OwnArt, type OwnKind, type OwnPart, type OwnPartsView } from '../../shared/paper/own.ts'
import { toHex } from '../../shared/paper/paint.ts'
import type { Act } from '../App.tsx'
import { api } from '../api.ts'
import { useLive } from '../useLive.ts'
import { keepPart } from './keep.ts'
import { Pad } from './Pad.tsx'
import { SOFT, picture } from './picture.ts'
import { artOf, type Piece } from './pieces.ts'
import './paper.css'

const KINDS = Object.entries(OWN_KINDS) as [OwnKind, { name: string }][]
const STATUS = { pending: 'Chờ duyệt', approved: 'Đang dùng', rejected: 'Đã loại' }
const ORDER = { pending: 0, approved: 1, rejected: 2 }
const split = (text: string) => text.split(',').map((w) => w.trim()).filter(Boolean)

function Look({ art }: { art: Omit<OwnArt, 'box'> & { box?: OwnArt['box'] } }) {
  const { kind, svg, colors, box, covers, back, sleeve, lower, side } = art
  const image = useMemo(() => {
    try { return picture(partLook({ kind, name: '', svg, colors, box: box ?? roughBox({ kind, svg }), covers, back, sleeve, lower, side }, kind === 'outfit' || side ? 460 : 300, SOFT)) } catch { return '' }
  }, [kind, svg, String(colors), String(box), covers, back, sleeve, lower, side])
  return image ? <img src={image} alt={`Hình của ${art.name || 'món đang vẽ'}`} loading="lazy" /> : <p className="warning">Bản vẽ chưa đọc được</p>
}

function NewPart({ act, onParts }: { act: Act; onParts: (all: OwnPartsView) => void }) {
  const [kind, setKind] = useState<OwnKind>('hat')
  const [name, setName] = useState('')
  const [words, setWords] = useState('')
  const [colors, setColors] = useState<[string, string]>(OWN_COLORS)
  const [covers, setCovers] = useState(false)
  const [pieces, setPieces] = useState<Piece[]>([])
  const [backPieces, setBackPieces] = useState<Piece[]>([])
  const [layer, setLayer] = useState<'front' | 'back' | 'side'>('front')
  const [sidePieces, setSidePieces] = useState<Piece[]>([])
  const [sleeve, setSleeve] = useState<keyof typeof SLEEVES>('gon')
  const [lower, setLower] = useState('ta-ngan')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const svg = code.trim() || artOf(pieces)
  const back = kind === 'hair' && !code.trim() ? artOf(backPieces) : ''
  const side = hasSide(kind) && !code.trim() ? artOf(sidePieces) : ''
  const extras = { ...(kind === 'hat' && covers && { covers }), ...(kind === 'hair' && back && { back }), ...(kind === 'outfit' && { sleeve, lower }), ...(side && { side }) }
  const shown = useDeferredValue(svg)
  const shownBack = useDeferredValue(back)
  const shownSide = useDeferredValue(side)
  const clear = () => { setPieces([]); setBackPieces([]); setSidePieces([]); setLayer('front') }
  const tint = (i: 0 | 1, c: string) => setColors(i ? [colors[0], toHex(c)!] : [toHex(c)!, colors[1]])
  return (
    <details className="partform">
      <summary>Vẽ món mới</summary>
      <form onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        if (await act(async () => onParts(await keepPart({ kind, name, words: split(words), svg, colors, ...extras }, api)))) {
          setName(''); setWords(''); clear(); setCode('')
        }
        setBusy(false)
      }}>
        <div className="kit-row">
          <label>Loại món<select value={kind} onChange={(e) => { setKind(e.target.value as OwnKind); clear() }}>{KINDS.map(([id, k]) => <option key={id} value={id}>{k.name}</option>)}</select></label>
          <label>Tên<input required value={name} placeholder="Mũ da sói" onChange={(e) => setName(e.target.value)} /></label>
          <label>Từ khóa, cách bằng phẩy<input value={words} placeholder="wolf hat, thợ săn" onChange={(e) => setWords(e.target.value)} /></label>
          <label className="tint">Màu chính<input type="color" value={colors[0]} onChange={(e) => tint(0, e.target.value)} /></label>
          <label className="tint">Màu phụ<input type="color" value={colors[1]} onChange={(e) => tint(1, e.target.value)} /></label>
        </div>
        {kind === 'hat' && <label className="check"><input type="checkbox" checked={covers} onChange={(e) => setCovers(e.target.checked)} />Mũ trùm kín, giấu tóc trên đỉnh đầu</label>}
        {kind === 'outfit' && <div className="kit-row">
          <label>Tay áo<select value={sleeve} onChange={(e) => setSleeve(e.target.value as keyof typeof SLEEVES)}>{Object.entries(SLEEVES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
          <label>Phần dưới đi kèm<select value={lower} onChange={(e) => setLower(e.target.value)}>{Object.entries(LOWERS).map(([id, l]) => <option key={id} value={id}>{l.name}</option>)}</select></label>
        </div>}
        {hasSide(kind) && !code.trim() && <div className="line" role="group" aria-label="Hình đang vẽ">
          <button type="button" aria-pressed={layer === 'front'} onClick={() => setLayer('front')}>{kind === 'hair' ? 'Lớp trước mặt' : 'Nhìn thẳng'}</button>
          {kind === 'hair' && <button type="button" aria-pressed={layer === 'back'} title="Tóc xõa, đuôi tóc: nằm dưới đầu và thân" onClick={() => setLayer('back')}>Lớp sau đầu</button>}
          <button type="button" aria-pressed={layer === 'side'} title="Không bắt buộc. Bỏ trống thì app tự uốn từ hình nhìn thẳng" onClick={() => setLayer('side')}>Nhìn từ bên</button>
        </div>}
        <div className="partdraw">
          {!code.trim() && (layer === 'side' ? <Pad key="side" kind={kind} colors={colors} layer="side" pieces={sidePieces} onPieces={setSidePieces} /> : layer === 'back'
            ? <Pad key="back" kind={kind} colors={colors} layer="back" pieces={backPieces} other={pieces} onPieces={setBackPieces} />
            : <Pad key="front" kind={kind} colors={colors} pieces={pieces} other={backPieces} onPieces={setPieces} />)}
          {(shown || shownBack || kind === 'outfit') && <figure className={kind === 'outfit' || shownSide ? 'partlook wide' : 'partlook'}><Look art={{ ...extras, kind, name, svg: shown, colors, back: shownBack, side: shownSide || undefined }} /><figcaption>Lên giấy sẽ như này</figcaption></figure>}
        </div>
        <details><summary>Đã có mã SVG</summary><textarea aria-label="Mã SVG" rows={4} value={code} placeholder={'<path d="M250 300 L420 90 L590 300 Z" fill="main"/>'} onChange={(e) => setCode(e.target.value)} /></details>
        <button className="main" disabled={busy || !name.trim() || !(svg || back)}>{busy ? 'Đang cất' : 'Cất vào Món của tôi'}</button>
      </form>
    </details>
  )
}

function Card({ part, rev, act, onParts }: { part: OwnPart; rev: number; act: Act; onParts: (all: OwnPartsView) => void }) {
  const [editing, setEditing] = useState(false)
  const [asking, setAsking] = useState(false)
  const [name, setName] = useState(part.name)
  const [words, setWords] = useState(part.words.join(', '))
  const [siding, setSiding] = useState<Piece[] | null>(null)
  const side = siding ? artOf(siding) : ''
  const shownSide = useDeferredValue(side)
  const run = (work: () => Promise<OwnPartsView>) => act(async () => onParts(await work()))
  return (
    <figure className={`partcard${part.status === 'approved' ? ' chosen' : ''}${part.kind === 'outfit' ? ' wide' : part.side ? ' sided' : ''}${siding ? ' drawing' : ''}`}>
      <Look art={siding ? { ...part, side: shownSide || undefined } : part} />
      <figcaption><b>{part.name}</b><small className="dim">{OWN_KINDS[part.kind].name}, {STATUS[part.status].toLowerCase()}</small></figcaption>
      {siding ? (
        <>
          <p className="dim">Vẽ món này lúc người quay sang phải. Hình nhìn thẳng giữ nguyên.</p>
          <Pad kind={part.kind} colors={part.colors} layer="side" pieces={siding} onPieces={setSiding} />
          <div className="line">
            <button className="main" disabled={!side} onClick={async () => { if (await run(() => api.editPart(part.id, { side }, rev))) setSiding(null) }}>Lưu hình nhìn từ bên</button>
            <button onClick={() => setSiding(null)}>Thôi</button>
          </div>
        </>
      ) : editing ? (
        <form onSubmit={async (e) => { e.preventDefault(); if (await run(() => api.editPart(part.id, { name, words: split(words) }, rev))) setEditing(false) }}>
          <label>Tên<input required value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label>Từ khóa<input value={words} onChange={(e) => setWords(e.target.value)} /></label>
          <div className="line">
            <button className="main">Lưu</button><button type="button" onClick={() => setEditing(false)}>Thôi</button>
            {asking ? <button type="button" onClick={() => run(() => api.removePart(part.id, rev))}>Chắc chắn bỏ</button>
              : <button type="button" title="Hình đã vẽ bằng món này vẫn giữ nguyên" onClick={() => setAsking(true)}>Bỏ khỏi kho</button>}
          </div>
        </form>
      ) : (
        <>
          {part.words.length > 0 && <small className="dim">{part.words.join(', ')}</small>}
          <div className="line">
            {part.status !== 'approved' && <button className="main" onClick={() => run(() => api.reviewPart(part.id, 'approved', rev))}>Duyệt</button>}
            {part.status !== 'rejected' && <button onClick={() => run(() => api.reviewPart(part.id, 'rejected', rev))}>Loại</button>}
            <button onClick={() => { setName(part.name); setWords(part.words.join(', ')); setAsking(false); setEditing(true) }}>Sửa</button>
            {hasSide(part.kind) && <button title="Dùng khi nhân vật quay mặt sang bên. Chưa có thì app tự uốn từ hình nhìn thẳng" onClick={() => setSiding([])}>{part.side ? 'Vẽ lại hình nhìn từ bên' : 'Vẽ hình nhìn từ bên'}</button>}
            {part.side && <button title="App sẽ tự uốn từ hình nhìn thẳng" onClick={() => run(() => api.editPart(part.id, { side: '' }, rev))}>Bỏ hình nhìn từ bên</button>}
          </div>
        </>
      )}
    </figure>
  )
}

/** Phần Món của tôi của tab Kho. */
export function OwnPartsLibrary({ act }: { act: Act }) {
  const { value, put } = useLive(() => api.parts(), 3000, [])
  if (!value) return <Loading text="Đang mở Món của tôi" />
  const parts = value.parts.toSorted((a, b) => ORDER[a.status] - ORDER[b.status] || b.createdAt.localeCompare(a.createdAt))
  return (
    <div className="page scroll">
      <p className="dim">Món bạn hoặc AI tự vẽ. Duyệt rồi thì món nằm chung danh sách của bộ khung giấy, dùng được cho mọi nhân vật, nền và đạo cụ ở mọi tập. App tự lấy món khi mô tả có tên hoặc từ khóa của nó.</p>
      <NewPart act={act} onParts={put} />
      <div className="partgrid">{parts.map((p) => <Card key={p.id} part={p} rev={value.rev} act={act} onParts={put} />)}</div>
      {!parts.length && <p className="dim">Chưa có món nào. Vẽ ở trên, hoặc nhờ AI: "vẽ cho tôi cái mũ da sói rồi cất vào Món của tôi".</p>}
    </div>
  )
}

/** Cất hình AI vẽ riêng cho một phương án để dùng lại chỗ khác. */
export function KeepPart({ kind, svg, act }: { kind: OwnKind; svg: string; act: Act }) {
  const [name, setName] = useState<string | null>(null)
  const [done, setDone] = useState('')
  const label = OWN_KINDS[kind].name.toLowerCase()
  const blocked = useMemo(() => whyNotKeep(kind, svg), [kind, svg])
  if (done) return <p className="dim" role="status">Đã cất "{done}" vào Món của tôi.</p>
  if (blocked) return <p className="dim">Chưa cất {label} AI vẽ vào Món của tôi được. {blocked}</p>
  if (name === null) return <button type="button" onClick={() => setName('')}>Cất {label} AI vẽ vào Món của tôi</button>
  return (
    <div className="line">
      <input autoFocus aria-label={`Tên của ${label}`} placeholder="Đặt tên cho món" value={name} onChange={(e) => setName(e.target.value)} />
      <button type="button" disabled={!name.trim()} onClick={async () => { if (await act(() => keepPart({ kind, name, svg }, api))) setDone(name.trim()) }}>Cất</button>
      <button type="button" onClick={() => setName(null)}>Thôi</button>
    </div>
  )
}
