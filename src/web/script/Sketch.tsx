import { useEffect, useState } from 'react'
import { Loading } from '../Loading.tsx'
import type { Take } from '../../server/moments.ts'
import { checkStaging, type StagingIssue } from '../../shared/staging.ts'
import type { BoardView, ScriptView } from '../../shared/episode.ts'
import { api } from '../api.ts'

const PAGE = 12

/** Hình phác thảo của một ý. `version` đổi thì vẽ lại. */
export function Sketch({ slug, beatId, version }: { slug: string; beatId: string; version: string }) {
  const [found, setFound] = useState<{ version: string; takes: Take[] } | null>(null)
  const [drawn, setDrawn] = useState(0)
  const [error, setError] = useState('')
  useEffect(() => {
    let left = false
    setError('')
    setDrawn(0)
    api.sketch(slug, beatId).then(({ takes }) => { if (!left) setFound({ version, takes }) }, (e: Error) => { if (!left) setError(e.message) })
    return () => { left = true }
  }, [slug, beatId, version])
  if (error) return <p className="warning" role="alert">{error}</p>
  if (!found) return <Loading small text="Đang phác thảo" />
  const sheets = Math.ceil(found.takes.length / PAGE)
  return (
    <div className="sketch">
      <p className="dim">Mỗi lần cắt khung một hình, nhãn là số cảnh và giờ trong ý. Thứ chưa vẽ thì là hình trơn có tên.</p>
      {drawn < sheets && <Loading small text="Đang vẽ thử, lần đầu có thể mất nửa phút" />}
      {Array.from({ length: sheets }, (_, i) => (
        <img key={`${found.version}.${i}`} onLoad={() => setDrawn((n) => n + 1)} onError={() => setError('Chưa vẽ được phác thảo. Bấm Phác thảo hai lần để thử lại.')} src={api.sketchSheet(slug, beatId, i * PAGE + 1, PAGE, found.version)} alt={`Phác thảo khung ${i * PAGE + 1} đến ${Math.min(found.takes.length, (i + 1) * PAGE)}`} />
      ))}
    </div>
  )
}

/** Chỗ dàn cảnh nên xem lại. `beatId`: chỉ của một ý. Chỉ nhắc, không chặn duyệt. */
export function StagingNotes({ script, board, beatId }: { script: ScriptView; board: BoardView; beatId?: string }) {
  const issues = checkStaging(script, board.beats.map((b) => ({ beatId: b.beatId, scenes: b.current?.scenes ?? [] })))
    .map((x) => ({ ...x, places: x.places.filter((p) => !beatId || p.beatId === beatId) })).filter((x) => x.places.length)
  const list = <ul>{issues.map(({ kind, message, places }: StagingIssue) => <li key={kind}>{message}. <span className="dim">{places.map((p) => `${beatId ? p.where.replace(/^Ý \d+ c/, 'C') : p.where}${p.note ? ` (${p.note})` : ''}`).join(', ')}</span></li>)}</ul>
  if (beatId) return issues.length ? <details className="soat"><summary className="busy">App soát cảnh: {issues.length} điều nên xem lại</summary>{list}</details> : null
  return issues.length ? <section className="needs soat"><h3>App soát cảnh</h3><p className="dim">Chỉ là lời nhắc. Cố ý thì bỏ qua.</p>{list}</section> : null
}
