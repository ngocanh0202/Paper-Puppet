import { z } from 'zod'
import type { Research, Script, Shorts, Storyboard } from './episode.ts'
import type { Publish } from './publish.ts'
import { TRACKS, type Clip, type Timeline, type Track } from './timeline.ts'
import { chosenTake, type VoiceDoc } from './voice.ts'

/** Những phần của tập được giữ trong một bản sao lưu, xếp theo thứ tự làm. */
export const COPY_PARTS = ['research', 'script', 'storyboard', 'voice', 'timeline', 'shorts', 'publish'] as const
export type CopyPart = (typeof COPY_PARTS)[number]
export const PART_NAMES: Record<CopyPart, string> = { research: 'Tư liệu', script: 'Lời', storyboard: 'Cảnh', voice: 'Giọng', timeline: 'Timeline', shorts: 'Short', publish: 'Bài đăng' }

export const EpisodeCopySchema = z.object({
  id: z.string(), at: z.string(),
  /** `app` là bản tự chụp, có thể bị tỉa; hai loại kia giữ tới khi chủ kênh xóa. */
  by: z.enum(['owner', 'agent', 'app']),
  name: z.string().optional(),
  bytes: z.number(),
  /** Băm nội dung: tập không đổi thì không chụp thêm. */
  hash: z.string(),
})
export type EpisodeCopy = z.infer<typeof EpisodeCopySchema>
export const EpisodeCopiesSchema = z.object({ rev: z.number(), copies: z.array(EpisodeCopySchema) })
export type CopyCard = Omit<EpisodeCopy, 'hash'>
/** Mới nhất đứng đầu. */
export interface CopiesView { copies: CopyCard[] }

/** Một chỗ khác nhau: `was` ở bản sao, `now` ở tập bây giờ. Thiếu một bên là thêm vào hoặc mất đi. */
export interface DiffRow { where: string; was?: string; now?: string }
/** `added`: lúc chụp chưa có; `missing`: bây giờ không còn; `broken`: file bây giờ hỏng; `unreadable`: phần này hỏng từ lúc chụp. */
export type PartState = 'same' | 'changed' | 'added' | 'missing' | 'broken' | 'unreadable'
export interface PartDiff { part: CopyPart; name: string; state: PartState; rows: DiffRow[] }
export interface CopyDiff { copy: CopyCard; parts: PartDiff[] }
/** `before` là bản vừa chụp ngay trước khi lấy lại; `kept` là phần bản sao không có nên để nguyên. */
export interface CopyRestored { restored: CopyPart[]; kept: CopyPart[]; before: string; /** Cảnh của timeline vừa đổi. */ sceneIds: string[] }

export interface CopyDocs { research?: Research; script?: Script; storyboard?: Storyboard; voice?: VoiceDoc; timeline?: Timeline; shorts?: Shorts; publish?: Publish }

const sorted = (x: unknown): unknown => Array.isArray(x) ? x.map(sorted)
  : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, sorted(v)])) : x
export const isSame = (a: unknown, b: unknown) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b))

/** Phần đáng so của một tài liệu: bỏ `rev`, bước hoàn tác, và những bản thu không dùng tới. */
export function essence(part: CopyPart, doc: object): unknown {
  const { rev, undo, redo, ...rest } = doc as Record<string, unknown>
  if (part !== 'voice') return rest
  const { lines, voices = {} } = doc as VoiceDoc
  return { voices, lines: Object.fromEntries(Object.entries(lines).flatMap(([id, l]) => (l.chosen ? [[id, l.chosen]] : []))) }
}

const MAX_TEXT = 400
const short = (text: string, max = MAX_TEXT) => (text.length > max ? `${text.slice(0, max)}…` : text)
const brief = (x: unknown): string => short(typeof x === 'string' ? x : Array.isArray(x) && x.every((v) => typeof v === 'string') ? x.join(', ') : JSON.stringify(x))

/** So hai danh sách theo id. `tell` viết một mục thành chữ; `deeper` kể kỹ hơn cho mục đổi. */
function byId<T extends { id: string }>(was: T[], now: T[], where: (x: T, i: number) => string, tell: (x: T) => string, deeper?: (a: T, b: T, where: string) => DiffRow[]): DiffRow[] {
  const rows = now.flatMap((b, i): DiffRow[] => {
    const a = was.find((x) => x.id === b.id)
    if (!a) return [{ where: where(b, i), now: tell(b) }]
    if (isSame(a, b)) return []
    if (deeper) return deeper(a, b, where(b, i))
    return tell(a) === tell(b) ? [] : [{ where: where(b, i), was: tell(a), now: tell(b) }]
  })
  const gone = was.flatMap((a, i): DiffRow[] => (now.some((b) => b.id === a.id) ? [] : [{ where: where(a, i), was: tell(a) }]))
  return [...rows, ...gone]
}
const inOrder = (was: { id: string }[], now: { id: string }[]) => {
  const ids = now.map((x) => x.id).filter((id) => was.some((x) => x.id === id))
  return isSame(ids, was.map((x) => x.id).filter((id) => ids.includes(id)))
}
/** Trường nào đổi thì một dòng. */
const fields = (a: object, b: object, where: string, names: Record<string, string>): DiffRow[] =>
  Object.entries(names).flatMap(([key, name]) => {
    const [was, now] = [(a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]]
    return isSame(was, now) ? [] : [{ where: `${where}, ${name}`, ...(was !== undefined && { was: brief(was) }), ...(now !== undefined && { now: brief(now) }) }]
  })

const SCENE_FIELDS = { background: 'nền', props: 'đạo cụ', actors: 'nhân vật', lineIds: 'câu trong cảnh', motion: 'mô tả chuyển động', shot: 'cỡ cảnh', cuts: 'cắt khung', sounds: 'tiếng động', fx: 'hiệu ứng', light: 'ánh sáng' }
const TRACK_NAMES: Record<Track, string> = { camera: 'camera', background: 'nền', prop: 'đạo cụ', actor: 'nhân vật', fx: 'hiệu ứng', caption: 'chữ', voice: 'giọng', sound: 'tiếng' }

function clipsOf(was: Clip[], now: Clip[]): string {
  const count = (list: Clip[]) => TRACKS.flatMap((t) => { const n = list.filter((c) => c.track === t).length; return n ? [`${n} ${TRACK_NAMES[t]}`] : [] }).join(', ')
  const changed = now.filter((c) => { const old = was.find((x) => x.id === c.id); return old && !isSame(old, c) })
  return [['đổi', changed], ['thêm', now.filter((c) => !was.some((x) => x.id === c.id))], ['mất', was.filter((c) => !now.some((x) => x.id === c.id))]]
    .flatMap(([verb, list]) => ((list as Clip[]).length ? [`${verb} ${count(list as Clip[])}`] : [])).join('; ')
}

type Both = { [P in CopyPart]: (was: NonNullable<CopyDocs[P]>, now: NonNullable<CopyDocs[P]>, all: { was: CopyDocs; now: CopyDocs }) => DiffRow[] }
const ROWS: Both = {
  research: (a, b) => [
    ...byId(a.sources, b.sources, (x) => `Nguồn ${x.id}`, (x) => `${x.title} (${x.url})`),
    ...byId(a.facts, b.facts, (x) => `Sự kiện ${x.id}`, (x) => [x.text, ...x.citations.map((c) => `“${c.quote}”`)].join(' ')),
    ...byId(a.angles, b.angles, (x) => `Góc kể ${x.id}`, (x) => `${x.title}: ${x.hook} ${x.summary}`),
    ...fields(a, b, 'Tư liệu', { chosenAngle: 'góc kể đã chọn' }),
  ],
  script: (a, b) => {
    const speaker = (s: Script) => (slug: string) => s.cast.find((c) => c.slug === slug)?.name ?? slug
    const line = (s: Script) => (l: Script['beats'][number]['lines'][number]) => `${speaker(s)(l.speaker)}: ${l.text}`
    const where = (x: { idea: string }, i: number) => `Ý ${i + 1} (${short(x.idea, 60)})`
    return [
      ...byId(a.beats, b.beats, where, (x) => `${x.lines.length} câu: ${short(x.lines.map((l) => l.text).join(' '))}`, (x, y, at) => [
        ...fields(x, y, at, { idea: 'nội dung ý', factIds: 'sự kiện', note: 'nhận xét' }),
        ...y.lines.flatMap((l): DiffRow[] => {
          const old = x.lines.find((o) => o.id === l.id)
          const [was, now] = [old && line(a)(old), line(b)(l)]
          return was === now ? [] : [{ where: at, ...(was && { was }), now }]
        }),
        ...x.lines.filter((o) => !y.lines.some((l) => l.id === o.id)).map((o) => ({ where: at, was: line(a)(o) })),
        ...(inOrder(x.lines, y.lines) ? [] : [{ where: at, now: 'Các câu bị đổi thứ tự' }]),
      ]),
      ...(inOrder(a.beats, b.beats) ? [] : [{ where: 'Kịch bản', now: 'Các ý bị đổi thứ tự' }]),
      ...a.cast.filter((c) => !b.cast.some((x) => x.slug === c.slug)).map((c) => ({ where: 'Nhân vật của tập', was: c.name })),
      ...b.cast.flatMap((c): DiffRow[] => { const old = a.cast.find((x) => x.slug === c.slug); return old ? fields(old, c, `Nhân vật ${c.name}`, { name: 'tên', description: 'ngoại hình', manner: 'cách nói', of: 'là bản khác của' }) : [{ where: 'Nhân vật của tập', now: c.name }] }),
    ]
  },
  storyboard: (a, b, { was, now }) => {
    const order = [...new Set([...(now.script?.beats ?? []), ...(was.script?.beats ?? [])].map((x) => x.id).concat(Object.keys(b.beats), Object.keys(a.beats)))]
    const number = (id: string) => { const i = (now.script ?? was.script)?.beats.findIndex((x) => x.id === id) ?? -1; return i < 0 ? `Ý ${id}` : `Ý ${i + 1}` }
    return order.flatMap((id) => {
      const [x, y] = [a.beats[id], b.beats[id]]
      return [
        ...byId(x?.current?.scenes ?? [], y?.current?.scenes ?? [], (_, i) => `${number(id)}, cảnh ${i + 1}`, (s) => `${s.background}; ${s.actors.map((p) => p.character).join(', ') || 'không có người'}; ${s.lineIds.length} câu`, (s, t, at) => fields(s, t, at, SCENE_FIELDS)),
        ...(inOrder(x?.current?.scenes ?? [], y?.current?.scenes ?? []) ? [] : [{ where: number(id), now: 'Các cảnh bị đổi thứ tự' }]),
      ]
    })
  },
  voice: (a, b, { was, now }) => {
    const lines = [...(now.script?.beats ?? []), ...(was.script?.beats ?? [])].flatMap((x) => x.lines)
    const tell = (doc: VoiceDoc, id: string) => {
      const take = doc.lines[id] && chosenTake(doc.lines[id])
      return take && `${take.source === 'record' ? 'tự thu' : take.source === 'upload' ? 'file đưa vào' : `giọng AI ${take.voice ?? ''}`.trim()}, ${take.seconds.toFixed(1)} giây, đọc “${short(take.text, 120)}”`
    }
    return [
      ...[...new Set([...Object.keys(a.lines), ...Object.keys(b.lines)])].flatMap((id): DiffRow[] => {
        if (a.lines[id]?.chosen === b.lines[id]?.chosen) return []
        const [old, next] = [tell(a, id), tell(b, id)]
        return [{ where: `Câu “${short(lines.find((l) => l.id === id)?.text ?? id, 60)}”`, ...(old && { was: old }), ...(next && { now: next }) }]
      }),
      ...fields({ voices: a.voices ?? {} }, { voices: b.voices ?? {} }, 'Giọng', { voices: 'giọng của từng vai' }),
    ]
  },
  timeline: (a, b) => [
    ...byId(a.scenes, b.scenes, (_, i) => `Cảnh ${i + 1}`, (s) => `${s.clips.length} khối`, (x, y, at) => {
      const clips = clipsOf(x.clips, y.clips)
      return [...fields(x, y, at, { tail: 'khoảng nghỉ cuối', light: 'ánh sáng' }), ...(clips ? [{ where: at, now: clips }] : [])]
    }),
    ...(inOrder(a.scenes, b.scenes) ? [] : [{ where: 'Timeline', now: 'Các cảnh bị đổi thứ tự' }]),
    ...fields({ ...a, music: a.music ?? [] }, { ...b, music: b.music ?? [] }, 'Cả video', { music: 'nhạc nền', lively: 'hình sống động', pause: 'khoảng nghỉ giữa câu' }),
  ],
  shorts: (a, b) => byId(a.shorts, b.shorts, (x) => `Short “${x.title}”`, (x) => `${x.title}, ${x.lineIds.length} câu`, (x, y, at) => fields(x, y, at, { title: 'tên', lineIds: 'các câu', reason: 'lý do' })),
  publish: (a, b) => [
    ...[...new Set([...Object.keys(a.posts), ...Object.keys(b.posts)])].flatMap((id) => fields(a.posts[id] ?? {}, b.posts[id] ?? {}, id === 'long' ? 'Video dài' : `Short ${id}`, { title: 'tiêu đề', description: 'mô tả', hashtags: 'hashtag' })),
    ...byId(a.covers, b.covers, (x) => `Ảnh bìa “${x.name}”`, (x) => x.name, (_, y, at) => [{ where: at, now: `Ảnh bìa “${y.name}” đã được sửa` }]),
    ...fields(a, b, 'Ảnh bìa', { coverId: 'mẫu đang chọn' }),
  ],
}

/** Một phần có cả hai bên: khác ở đâu. */
export function compareDocs<P extends CopyPart>(part: P, was: CopyDocs, now: CopyDocs): DiffRow[] {
  const [a, b] = [was[part], now[part]]
  if (!a || !b || isSame(essence(part, a), essence(part, b))) return []
  const rows = ROWS[part](a as never, b as never, { was, now })
  return rows.length ? rows : [{ where: PART_NAMES[part], now: 'Chỉ khác ở trạng thái duyệt, đề xuất đang chờ hoặc ghi chú' }]
}
