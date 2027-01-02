import { useState } from 'react'
import { MAX_RULE, RULE_ABOUT, type RuleAbout } from '../../shared/rules.ts'

/** Viết hoặc sửa một luật của kênh. `save` trả về `true` khi ghi được. */
export function RuleForm({ text: first = '', about: where = 'canh', save, close, name }: { text?: string; about?: RuleAbout; save: (rule: { text: string; about: RuleAbout }) => Promise<boolean>; close: () => void; name: string }) {
  const [text, setText] = useState(first)
  const [about, setAbout] = useState<RuleAbout>(where)
  return (
    <div className="ruleform">
      <label>Lần sau phải làm gì, viết gọn một câu<textarea autoFocus rows={2} maxLength={MAX_RULE} value={text} onChange={(e) => setText(e.target.value)} /></label>
      <label>AI đọc khi làm<select value={about} onChange={(e) => setAbout(e.target.value as RuleAbout)}>{Object.entries(RULE_ABOUT).map(([id, x]) => <option key={id} value={id}>{x}</option>)}</select></label>
      <div className="line"><button type="button" className="main" disabled={!text.trim()} onClick={async () => { if (await save({ text, about })) close() }}>{name}</button><button type="button" onClick={close}>Thôi</button></div>
    </div>
  )
}
