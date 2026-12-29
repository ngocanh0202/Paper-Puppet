import { DIALOGUE_KINDS, checkDialogue, type DialogueIssue } from '../../shared/dialogue.ts'
import type { ScriptView } from '../../shared/episode.ts'

const quote = (text: string) => (text.length > 70 ? `${text.slice(0, 70)}…` : text)

/** Những chỗ app đếm ra là dễ nghe như AI viết. `beatId`: chỉ của một ý; bỏ trống là cả tập. Chỉ nhắc, không chặn duyệt. */
export function DialogueNotes({ script, beatId, ask }: { script: ScriptView; beatId?: string; ask?: string }) {
  const issues = checkDialogue(script).filter((x) => beatId === undefined || x.beatId === beatId)
  const lines = script.beats.flatMap((b) => b.lines)
  const item = (x: DialogueIssue, i: number) => (
    <li key={i}><b>{DIALOGUE_KINDS[x.kind]}.</b> {beatId ? x.message.replace(/^Ý \d+: /, '') : x.message}
      {x.lineIds && <details><summary>Xem câu</summary>{x.lineIds.map((id) => <blockquote key={id}>{quote(lines.find((l) => l.id === id)?.text ?? '')}</blockquote>)}</details>}
    </li>
  )
  if (beatId) return issues.length ? <details className="soat"><summary className="busy">App soát lời: {issues.length} chỗ nên xem lại</summary><ul>{issues.map(item)}</ul></details> : null
  if (!lines.some((l) => l.text.trim())) return null
  return (
    <section className="needs soat">
      <h2>App soát lời</h2>
      {issues.length ? <><p className="dim">App đếm số câu, số chữ nên chỉ là lời nhắc. Hay hay dở thì đọc to lên mới biết.{ask && <> Muốn sửa thì nhắn agent: <code>{ask}</code></>}</p><ul>{issues.map(item)}</ul></>
        : <p className="dim">Chưa thấy dấu hiệu máy móc nào đếm được. Bạn vẫn nên đọc to lên một lượt.</p>}
    </section>
  )
}

/** Cách nói của từng người, do agent ghi khi viết lời. */
export function Manners({ script }: { script: ScriptView }) {
  const people = script.cast.filter((c) => c.manner)
  if (!people.length) return null
  return (
    <section className="needs">
      <h2>Cách nói của từng người</h2>
      <ul>{people.map(({ slug, name, manner: m }) => <li key={slug}><b>{name}:</b> {m!.address}; {m!.habit}.{m!.hides && <> <span className="dim">Đang giấu: {m!.hides}.</span></>}</li>)}</ul>
    </section>
  )
}
