import { useEffect, useRef, useState } from 'react'
import type { Scene, SceneCut } from '../../shared/episode.ts'
import { sameProp } from '../../shared/seats.ts'
import { isWider, moveProblem } from '../../shared/shot.ts'

/** Cách server dọn chữ trước khi lưu. Hai bản dọn xong giống nhau thì coi là một. */
export type Clean = (text: string) => string
const trim: Clean = (text) => text.trim()

interface Draft { base: string; draft: string; saved: string; sent?: string; clean?: Clean }

/** `sent` là bản mình vừa gửi đi: server trả đúng bản đó thì không phải xung đột. */
export function mergeDraft({ base, draft, saved, sent, clean = trim }: Draft): { value: string; conflict: boolean } {
  if (draft === saved) return { value: saved, conflict: false }
  if (saved !== base && isOwn(saved, sent, clean)) return { value: clean(draft) === clean(saved) || draft !== sent ? draft : saved, conflict: false }
  if (draft === base) return { value: saved, conflict: false }
  if (clean(draft) === clean(base)) return { value: saved === base ? draft : saved, conflict: false }
  return { value: draft, conflict: base !== saved }
}

const isOwn = (saved: string, sent: string | undefined, clean: Clean) => sent !== undefined && (saved === sent || saved === clean(sent))

const IDLE_MS = 1000
const STORAGE = 'paper-puppet-draft:'
interface Kept { base: string; draft: string; group: string }

/** Chữ chưa lưu được giữ lại khi ô chữ bị đóng, đổi bước hay tải lại trang. */
const kept = {
  get(id: string): Kept | null {
    const text = sessionStorage.getItem(STORAGE + id)
    return text ? JSON.parse(text) : null
  },
  set: (id: string, value: Kept) => sessionStorage.setItem(STORAGE + id, JSON.stringify(value)),
  drop: (id: string) => sessionStorage.removeItem(STORAGE + id),
  groups: () => Object.keys(sessionStorage).filter((k) => k.startsWith(STORAGE)).map((k) => (JSON.parse(sessionStorage.getItem(k)!) as Kept).group),
}

interface Field { group: string; dirty: boolean; conflict: boolean; commit: () => void }
/** Các ô chữ đang mở. */
const fields = new Map<string, Field>()
/** Số lần lưu đang chạy, kể cả của ô đã đóng. */
let saving = 0

export const hasKept = (group: string) => kept.groups().includes(group)

/** Gọi trước khi duyệt hoặc thay nội dung: gửi nốt chữ đang gõ. Trả về lời báo nếu có ô đang xung đột, vì khi đó chữ trên màn hình chưa được lưu. */
export function settle(...groups: string[]): string | null {
  const open = [...fields.values()].filter((f) => groups.includes(f.group) && f.dirty)
  if (open.some((f) => f.conflict)) return 'Có ô chữ chưa lưu vì bản lưu vừa đổi. Hãy chọn giữ bản nào trước.'
  for (const f of open) f.commit()
  return null
}

/** Lưu nốt chữ đang gõ trước khi app đóng. Trả về true nếu vẫn còn chữ chưa lưu được. */
export async function flush(ms = 3000): Promise<boolean> {
  const dirty = () => [...fields.values()].filter((f) => f.dirty)
  for (const f of dirty()) if (!f.conflict) f.commit()
  for (const end = Date.now() + ms; (saving > 0 || dirty().some((f) => !f.conflict)) && Date.now() < end;) await new Promise((r) => setTimeout(r, 50))
  // Tính cả chữ của ô đã đóng: nó chỉ nằm trong bộ nhớ của trang, đóng app là mất.
  return dirty().length > 0 || kept.groups().length > 0
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (e) => {
    if ([...fields.values()].some((f) => f.dirty)) e.preventDefault()
  })
}

/** Giữ chữ đang gõ trong khi trang tải lại liên tục, và tự lưu khi dừng gõ hoặc rời ô. */
export function useDraft({ id, group, saved, save, clean = trim }: { id: string; group: string; saved: string; save: (text: string) => Promise<boolean>; clean?: Clean }) {
  const [state, setState] = useState<{ base: string; draft: string; sent?: string }>(() => kept.get(id) ?? { base: saved, draft: saved })
  const [failed, setFailed] = useState(false)
  const { value, conflict } = mergeDraft({ ...state, saved, clean })
  if (value === saved) {
    // Bản lưu đã bằng chữ trong ô: lấy nó làm gốc mới.
    if (state.base !== saved || state.draft !== saved) setState({ base: saved, draft: saved })
  } else if (state.base !== saved && isOwn(saved, state.sent, clean)) setState({ ...state, base: saved })

  const dirty = clean(value) !== clean(saved)
  const inFlight = useRef<string | null>(null)
  const commit = async (force = false) => {
    if (!dirty || (conflict && !force) || inFlight.current === value) return
    inFlight.current = value
    setState((s) => ({ ...s, sent: value }))
    saving++
    const ok = await save(value).finally(() => { saving-- })
    // Ô đã đóng thì không còn ai dọn bản giữ tạm.
    if (ok && !fields.has(id) && kept.get(id)?.draft === value) kept.drop(id)
    if (inFlight.current === value) inFlight.current = null
    setFailed(!ok)
  }
  const latest = useRef(commit)
  useEffect(() => {
    latest.current = commit
    fields.set(id, { group, dirty, conflict, commit: () => void latest.current() })
    if (dirty) kept.set(id, { base: state.base, draft: value, group })
    else kept.drop(id)
  })
  // Đổi bước bằng phím thì ô đóng mà không có sự kiện rời ô: lưu nốt lúc đóng.
  useEffect(() => () => {
    fields.delete(id)
    void latest.current()
  }, [id])
  useEffect(() => {
    if (!dirty || conflict) return
    const timer = setTimeout(() => latest.current(), IDLE_MS)
    return () => clearTimeout(timer)
  }, [value, dirty, conflict])

  return {
    value, conflict, failed: failed && dirty, commit,
    change: (draft: string) => setState((s) => ({ ...s, draft })),
    takeSaved: () => setState({ base: saved, draft: saved }),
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
  return followLines(scenes.map((s, i) => ({ ...s, lineIds: groups[i]! })))
}

/** Tiếng động và hiệu ứng theo câu của nó sang cảnh khác; câu không còn thì về đầu cảnh. */
function followLines(scenes: Scene[]): Scene[] {
  /** Xếp lại mọi mục của một loại, trả về phần của từng cảnh. */
  const share = <T extends { lineId?: string; at?: 'start' | 'end' }>(of: (s: Scene) => T[] | undefined) => {
    const all = scenes.flatMap((s) => (of(s) ?? []).map(({ lineId, at, ...item }) => {
      const home = lineId === undefined ? undefined : scenes.find((x) => x.lineIds.includes(lineId))
      return { sceneId: home?.id ?? s.id, item: (home ? { ...item, lineId, ...(at && { at }) } : item) as unknown as T }
    }))
    return (id: string) => all.filter((x) => x.sceneId === id).map((x) => x.item)
  }
  const soundsOf = share((s) => s.sounds)
  const fxOf = share((s) => s.fx)
  const cutsOf = share((s) => s.cuts)
  return scenes.map(({ sounds: _, fx: __, cuts: ___, ...s }) => {
    const cuts = cutsOf(s.id)
    const sounds = soundsOf(s.id)
    // Người được nhấn không có ở cảnh này thì để máy tự chọn người.
    const fx = fxOf(s.id).map(({ who, ...f }) => (who && s.actors.some((a) => a.character === who) ? { ...f, who } : f))
    return tidy({ ...s, ...(sounds.length && { sounds }), ...(fx.length && { fx }), ...(cuts.length && { cuts }) })
  })
}

/** Giữ những chỗ cắt còn đúng: câu còn trong cảnh, còn hình sau nó, và người được nhìn còn đó. */
function goodCuts(scene: Scene): SceneCut[] {
  const { cuts = [], lineIds, actors, props } = scene
  const here = (who?: string) => actors.some((a) => a.character === who)
  return cuts.filter((c) => lineIds.includes(c.lineId) && !(c.at === 'end' && c.lineId === lineIds.at(-1))).map(({ who, size, ...c }) => {
    const seen = here(who) || ((size === 'can' || size === 'dac-ta') && props.some((p) => sameProp(p, who)))
    return { ...c, size: size === 'qua-vai' && (actors.length < 2 || !here(who)) ? 'can' as const : size, ...(who && seen && { who }) }
    // Không còn đi liền từ khung trước được thì thành cắt thường.
  }).map(({ move, ...c }, _, all) => ({ ...c, ...(move && !moveProblem({ ...scene, cuts: all }, { ...c, move }) && { move }) }))
}

/** Bỏ những chỗ trỏ tới người hoặc câu không còn trong cảnh: camera về người nói trước, người đi từ đầu cảnh. */
export function tidy({ cuts: _, ...scene }: Scene): Scene {
  const { shot, actors, lineIds } = scene
  const cuts = shot?.move === 'theo' ? [] : goodCuts({ ...scene, cuts: _ })
  const { who, ...look } = shot ?? {}
  return {
    ...scene,
    ...(cuts.length && { cuts }),
    ...(shot && { shot: { ...shot, ...look, who: actors.some((a) => a.character === who) ? who : undefined, ...((!actors.length && shot.move === 'theo') || (shot.move === 'lo-ra' && (!actors.length || !isWider(shot.size, 'can'))) || shot.move === 'lia-sang' ? { move: 'yen' as const } : {}) } }),
    actors: actors.map((a) => (a.goAt !== undefined && (!a.go || !lineIds.includes(a.goAt)) ? { ...a, goAt: undefined } : a)).map((a) => (a.gestureAt !== undefined && (!a.gesture || !lineIds.includes(a.gestureAt)) ? { ...a, gestureAt: undefined } : a)).map((a) => {
        // Hết lần nào thì về tự quay: danh sách trống lại có nghĩa là đầu đứng yên.
        const heads = a.heads?.filter((h) => lineIds.includes(h.lineId))
        return heads?.length === a.heads?.length ? a : { ...a, heads: heads?.length ? heads : undefined }
      }).map((a) => { const reacts = a.reacts?.filter((r) => lineIds.includes(r.lineId)); return reacts?.length === a.reacts?.length ? a : { ...a, reacts: reacts?.length ? reacts : undefined } }),
  }
}

/** Thêm một cảnh trống lời ở cuối, giống cảnh trước nhưng không chép tiếng động, hiệu ứng, camera và đường đi. */
export function newScene(scenes: Scene[], id: string): Scene[] {
  const { sounds, fx, shot, cuts, ...last } = scenes.at(-1)!
  return [...scenes, { ...last, id, lineIds: [], actors: last.actors.map(({ go, goAt, gestureAt, enter, run, heads, reacts, ...a }) => a) }]
}

/** Bỏ một cảnh; câu của nó, kèm tiếng và hiệu ứng gắn vào câu, sang cảnh ngay trước, hoặc ngay sau nếu nó đứng đầu. */
export function dropScene(scenes: Scene[], id: string): Scene[] {
  const at = scenes.findIndex((s) => s.id === id)
  const gone = scenes[at]
  if (!gone || scenes.length === 1) return scenes
  const home = scenes[at - 1] ?? scenes[at + 1]!
  const cues = [...(home.sounds ?? []), ...(gone.sounds ?? []).filter((c) => c.lineId !== undefined)]
  const fx = [...(home.fx ?? []), ...(gone.fx ?? []).filter((c) => c.lineId !== undefined)]
  const cuts = [...(home.cuts ?? []), ...(gone.cuts ?? [])]
  const lineIds = at ? [...home.lineIds, ...gone.lineIds] : [...gone.lineIds, ...home.lineIds]
  return scenes.filter((s) => s !== gone).map((s) => (s === home ? { ...s, lineIds, ...(cues.length && { sounds: cues }), ...(fx.length && { fx }), ...(cuts.length && { cuts }) } : s))
}

/** Những trường khác với lúc mở mẫu sửa. */
export const changedFields = <T extends object>(opened: T, now: T): Partial<T> =>
  Object.fromEntries(Object.entries(now).filter(([k, v]) => v !== opened[k as keyof T])) as Partial<T>

/** Đưa câu cuối sang cảnh sau (step 1) hoặc câu đầu về cảnh trước (step -1). */
export function moveLine(scenes: Scene[], from: number, step: 1 | -1): Scene[] {
  const next = scenes.map((s) => ({ ...s, lineIds: [...s.lineIds] }))
  const [source, target] = [next[from]?.lineIds, next[from + step]?.lineIds]
  if (!source?.length || !target) return scenes
  if (step === 1) target.unshift(source.pop()!)
  else target.push(source.shift()!)
  return next
}
