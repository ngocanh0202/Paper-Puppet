import { useEffect, useRef, useState } from 'react'
import type { Scene } from '../../shared/episode.ts'

interface Draft { base: string; draft: string; saved: string; sent?: string }

const isOwn = (saved: string, sent?: string) => sent !== undefined && (saved === sent || saved === sent.trim())

/** `sent` là bản mình vừa gửi đi: server trả đúng bản đó (có thể đã bỏ khoảng trắng thừa) thì không phải xung đột. */
export function mergeDraft({ base, draft, saved, sent }: Draft): { value: string; conflict: boolean } {
  const origin = isOwn(saved, sent) ? saved : base
  if (draft === base || draft === saved) return { value: saved, conflict: false }
  if (draft.trim() === base.trim()) return { value: saved === base ? draft : saved, conflict: false }
  return { value: draft, conflict: origin !== saved }
}

const IDLE_MS = 1000

/** Giữ chữ đang gõ trong khi trang tải lại liên tục, và tự lưu khi dừng gõ hoặc rời ô. */
export function useDraft(key: string, saved: string, save: (text: string) => Promise<boolean>) {
  const [state, setState] = useState<{ key: string; base: string; draft: string; sent?: string }>({ key, base: saved, draft: saved })
  const [failed, setFailed] = useState(false)
  const current = state.key === key ? state : { key, base: saved, draft: saved }
  const { value, conflict } = mergeDraft({ ...current, saved })
  // Bản lưu đã bằng chữ trong ô: lấy nó làm gốc mới.
  if (state.key !== key || (value === saved && (state.base !== saved || state.draft !== saved))) setState({ key, base: saved, draft: saved })
  else if (state.base !== saved && isOwn(saved, state.sent)) setState({ ...state, base: saved })

  const dirty = value.trim() !== saved.trim()
  const inFlight = useRef<string | null>(null)
  const commit = async (force = false) => {
    if (!dirty || (conflict && !force) || inFlight.current === value) return
    inFlight.current = value
    setState((s) => ({ ...s, sent: value }))
    const ok = await save(value)
    if (inFlight.current === value) inFlight.current = null
    setFailed(!ok)
  }
  const latest = useRef(commit)
  latest.current = commit
  useEffect(() => {
    if (!dirty || conflict) return
    const timer = setTimeout(() => latest.current(), IDLE_MS)
    return () => clearTimeout(timer)
  }, [value, dirty, conflict])

  return {
    value, conflict, failed: failed && dirty, commit,
    change: (draft: string) => setState((s) => ({ ...s, key, draft, base: s.draft === s.base ? saved : s.base })),
    takeSaved: () => setState({ key, base: saved, draft: saved }),
  }
}

/** Xếp lại câu vào các cảnh sau khi lời đổi: câu cũ ở yên cảnh cũ nếu được, câu mới đi theo câu đứng trước. */
export function fitLines(scenes: Scene[], lineIds: string[]): Scene[] {
  const home = new Map(scenes.flatMap((s, i) => s.lineIds.map((id) => [id, i] as const)))
  const groups = scenes.map((): string[] => [])
  let at = 0
  for (const id of lineIds) {
    at = Math.max(at, home.get(id) ?? at)
    groups[at]!.push(id)
  }
  return scenes.map((s, i) => ({ ...s, lineIds: groups[i]! }))
}

/** Đưa câu cuối sang cảnh sau (step 1) hoặc câu đầu về cảnh trước (step -1). */
export function moveLine(scenes: Scene[], from: number, step: 1 | -1): Scene[] {
  const next = scenes.map((s) => ({ ...s, lineIds: [...s.lineIds] }))
  const [source, target] = [next[from]?.lineIds, next[from + step]?.lineIds]
  if (!source?.length || !target) return scenes
  if (step === 1) target.unshift(source.pop()!)
  else target.push(source.shift()!)
  return next
}
