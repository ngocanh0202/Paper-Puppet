import { useMemo, useRef, useState, type PointerEvent } from 'react'
import { modelFor } from '../../shared/paper/look.ts'
import { MAX_OWN_SHEETS, OWN_KINDS, type OwnKind } from '../../shared/paper/own.ts'
import { COLORS } from '../../shared/paper/paint.ts'
import { DEFAULT_TURN, TURNS } from '../../shared/paper/turn.ts'
import { turnedSvg } from '../../shared/paper/turned.ts'
import { addPiece, roomFor, type Piece, type Point } from './pieces.ts'
import { picture } from './picture.ts'

const MIDDLE: Record<OwnKind, number> = { hair: 420, outfit: 420, hat: 420, mark: 420, over: 420, back: 420, hold: 0, thing: 400 }

/** Bảng cắt giấy: rê chuột một vòng là được một mảnh giấy. Tóc có hai lớp: `layer` là lớp đang vẽ, `other` là hình của lớp kia, chỉ để nhìn. Lớp `side` là món nhìn từ bên, vẽ trên người mẫu đã quay mặt. */
export function Pad({ kind, colors, pieces, layer = 'front', other = [], onPieces }: { kind: OwnKind; colors: [string, string]; pieces: Piece[]; layer?: 'front' | 'back' | 'side'; other?: Piece[]; onPieces: (all: Piece[]) => void }) {
  const [tool, setTool] = useState<Piece['tool']>('cut')
  const [ink, setInk] = useState('main')
  const [mirror, setMirror] = useState(false)
  // Chuột rê nhanh hơn trang vẽ lại, nên điểm được gom ở ref cho khỏi rơi.
  const points = useRef<Point[]>([])
  const [path, show] = useState<Point[]>([])
  const setPath = (all: Point[]) => { points.current = all; show(all) }
  const board = useRef<SVGSVGElement>(null)
  const { paper, look } = OWN_KINDS[kind]
  const worn = kind !== 'hold' && kind !== 'thing'
  const view = worn ? look : paper
  const model = useMemo(() => picture(turnedSvg(modelFor(kind), layer === 'side' ? TURNS[DEFAULT_TURN]!.turn : undefined, 500, 731, 'tinh-bo', 'closed', 0.2)), [kind, layer])
  const real = (c: string) => (c === 'main' ? colors[0] : c === 'trim' ? colors[1] : c)
  const at = (e: PointerEvent): Point => {
    const { x, y } = new DOMPoint(e.clientX, e.clientY).matrixTransform(board.current!.getScreenCTM()!.inverse())
    return [Math.round(x), Math.round(y)]
  }
  const finish = () => {
    if (points.current.length) onPieces(addPiece(pieces, { tool, color: ink, points: points.current, mirror: mirror ? MIDDLE[kind] : undefined }))
    setPath([])
  }
  const drawn = path.length ? addPiece(pieces, { tool, color: ink, points: path, mirror: mirror ? MIDDLE[kind] : undefined }) : pieces
  // Đang vẽ lớp sau đầu thì hình nằm dưới người mẫu, như lúc lên giấy.
  const [under, over] = layer === 'back' ? [drawn, other] : [other, drawn]
  const paint = (all: Piece[]) => all.map((s, i) => <path key={i} d={s.d} fill={s.tool === 'cut' ? real(s.color) : 'none'} stroke={s.tool === 'pen' ? real(s.color) : 'none'} strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" />)
  const room = roomFor(pieces, other)
  const full = !room[tool]
  return (
    <div className="pad">
      <svg ref={board} className="pad-board" viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} role="img" aria-label="Bảng cắt giấy"
        onPointerDown={(e) => { if (e.button !== 0 || full) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); setPath([at(e)]) }}
        onPointerMove={(e) => { if (points.current.length) setPath([...points.current, at(e)]) }}
        onPointerUp={finish} onPointerCancel={() => setPath([])}>
        {paint(under)}
        {worn && <image href={model} x={paper.x} y={paper.y} width={paper.w} height={paper.h} opacity="0.55" />}
        {kind === 'hold' && <circle className="pad-grip" r="36" />}
        {paint(over)}
      </svg>
      <div className="pad-tools">
        <div className="line" role="group" aria-label="Dụng cụ">
          <button type="button" aria-pressed={tool === 'cut'} onClick={() => setTool('cut')}>Kéo cắt mảnh giấy</button>
          <button type="button" aria-pressed={tool === 'pen'} onClick={() => setTool('pen')}>Bút vẽ nét</button>
          <button type="button" aria-pressed={mirror} title="Vẽ một nửa, nửa kia tự có" onClick={() => setMirror(!mirror)}>Đối xứng</button>
        </div>
        <div className="line" role="group" aria-label="Màu đổi được sau này">
          <button type="button" aria-pressed={ink === 'main'} onClick={() => setInk('main')}>Màu chính</button>
          <button type="button" aria-pressed={ink === 'trim'} onClick={() => setInk('trim')}>Màu phụ</button>
        </div>
        <div className="swatches" role="group" aria-label="Màu cố định">
          {Object.entries(COLORS).map(([id, c]) => <button type="button" key={id} aria-label={`Màu ${id}`} aria-pressed={ink === c} style={{ background: c }} onClick={() => setInk(c)} />)}
        </div>
        <div className="line">
          <button type="button" disabled={!pieces.length} onClick={() => onPieces(pieces.slice(0, -1))}>Bỏ nét cuối</button>
          <button type="button" disabled={!pieces.length} onClick={() => onPieces([])}>Xóa hết</button>
        </div>
        <p className="dim">{full && room.pen ? `Đã đủ ${MAX_OWN_SHEETS} mảnh giấy${other.length ? ', tính cả lớp kia' : ''}. Vẫn vẽ thêm nét lên mảnh cuối được.`
          : full ? (pieces.length ? 'Bản vẽ đã đầy. Cất được rồi, hoặc bỏ bớt nét cuối để vẽ tiếp.' : `Lớp kia đã dùng đủ ${MAX_OWN_SHEETS} mảnh giấy. Bỏ bớt ở đó để vẽ lớp này.`)
          : kind === 'hold' ? 'Rê chuột một vòng để cắt một mảnh. Vòng tròn mờ là chỗ bàn tay nắm.'
            : kind === 'outfit' ? 'Vẽ cổ áo, hoa văn, đai, tà. App tự lót vải màu chính, tự vẽ tay áo và nới cho từng dáng người.'
              : worn ? 'Rê chuột một vòng để cắt một mảnh, ngay trên người mẫu. Mảnh cắt sau nằm trên.' : 'Rê chuột một vòng để cắt một mảnh. Mảnh cắt sau nằm trên, đáy hình là chỗ chạm đất.'}</p>
      </div>
    </div>
  )
}
