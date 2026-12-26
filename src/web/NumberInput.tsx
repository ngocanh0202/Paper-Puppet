import { useState } from 'react'

const shown = (v: number) => String(Math.round(v * 100) / 100)
/** Lưu khi rời ô hoặc nhấn Enter, để mỗi lần sửa là một bước hoàn tác. */
export function NumberInput({ value, save, step, min, max }: { value: number; save: (v: number) => void; step: number; min?: number; max?: number }) {
  const [draft, setDraft] = useState<string | null>(null)
  const done = () => {
    const v = Number(draft)
    if (draft !== null && draft.trim() !== '' && Number.isFinite(v) && draft !== shown(value)) save(Math.max(min ?? -Infinity, Math.min(max ?? Infinity, v)))
    setDraft(null)
  }
  return <input type="number" step={step} min={min} max={max} value={draft ?? shown(value)} onChange={(e) => setDraft(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') done() }} />
}
