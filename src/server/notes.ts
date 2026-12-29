import { clock, marksOf, moveTime, type Moment } from '../shared/moment.ts'
import { VideoNotesSchema, type VideoNote, type VideoNoteBrief, type VideoNoteView, type VideoNotes, type VideoNotesView } from '../shared/notes.ts'
import { layoutTimes, totalSeconds, type Timeline } from '../shared/timeline.ts'
import { mutate } from './assets.ts'
import { InvalidError, NotFoundError } from './errors.ts'
import type { FrameService } from './frames.ts'
import type { MomentService } from './moments.ts'
import { newId, type ScriptService } from './script.ts'
import type { ShortService } from './shorts.ts'
import { ConflictError, type Store } from './store.ts'

const MAX_NOTES = 200
/** Một ghi chú dài nhiều cảnh thì chỉ kể kỹ bấy nhiêu cảnh đầu. */
const MAX_SCENES = 8
const LEAST = 0.1
const empty = (): VideoNotes => ({ rev: 0, notes: [] })
interface Span { shortId?: string; from: number; to: number }

/** Ghi chú của chủ kênh gắn vào một khoảng trong video. */
export class VideoNoteService {
  constructor(
    private readonly store: Store, private readonly script: ScriptService, private readonly shorts: ShortService,
    private readonly frames: FrameService, private readonly moments: MomentService,
  ) {}

  /** Xếp theo thứ tự trong video. */
  async get(slug: string): Promise<VideoNotesView> {
    const { rev, notes } = await this.read(slug)
    const cuts = new Map<string | undefined, Timeline | null>()
    for (const { shortId } of notes) if (!cuts.has(shortId)) cuts.set(shortId, await this.frames.timeline(slug, shortId).catch(() => null))
    return { rev, notes: notes.map((n) => place(n, cuts.get(n.shortId) ?? null)).sort((a, b) => a.from - b.from) }
  }

  /** `all`: cả ghi chú AI đã trả lời và đã xong. */
  async brief(slug: string, all: boolean): Promise<{ rev: number; notes: VideoNoteBrief[] }> {
    const [{ rev, notes }, { shorts }] = await Promise.all([this.get(slug), this.shorts.get(slug)])
    const wanted = notes.filter((n) => all || n.state === 'open')
    const scenes = new Map<string, Moment[]>()
    // Gom theo từng video, để hàng chục ghi chú không nạp lại cả tập hàng chục lần.
    for (const shortId of new Set(wanted.filter((n) => n.found !== 'gone').map((n) => n.shortId))) {
      const times = layoutTimes(await this.frames.timeline(slug, shortId))
      const spots = wanted.filter((n) => n.found !== 'gone' && n.shortId === shortId).flatMap((n) =>
        times.filter((t) => t.start < n.to && t.start + t.seconds > n.from + 0.001).slice(0, MAX_SCENES).map((t) => ({ id: n.id, at: Math.max(n.from, t.start) })))
      if (!spots.length) continue
      const moments = await this.moments.many(slug, spots.map((s) => s.at), shortId)
      spots.forEach(({ id }, i) => scenes.set(id, [...(scenes.get(id) ?? []), moments[i]!]))
    }
    return {
      rev, notes: wanted.map((n): VideoNoteBrief => {
        const short = n.shortId && shorts.find((s) => s.id === n.shortId)?.title
        return { ...n, clock: `${clock(n.from)} - ${clock(n.to)}`, ...(short && { short }), scenes: scenes.get(n.id) ?? [] }
      }),
    }
  }

  async add(slug: string, { text, ...span }: Span & { text: string }): Promise<VideoNotesView> {
    const note: VideoNote = { id: newId(), createdAt: new Date().toISOString(), ...(await this.anchor(slug, span)), text: words(text), state: 'open', replies: [] }
    await mutate(this.store, this.path(slug), VideoNotesSchema, ({ notes }) => {
      if (notes.length >= MAX_NOTES) throw new InvalidError(`Mỗi tập có tối đa ${MAX_NOTES} ghi chú. Hãy xóa bớt ghi chú đã xong`)
      notes.push(note)
    }, empty())
    return this.get(slug)
  }

  /** Đổi yêu cầu thì ghi chú quay về chờ AI làm. */
  async edit(slug: string, id: string, { text, from, to }: { text?: string; from?: number; to?: number }, rev: number): Promise<VideoNotesView> {
    const now = (await this.get(slug)).notes.find((n) => n.id === id)
    const moved = now && (from !== undefined || to !== undefined) ? await this.anchor(slug, { shortId: now.shortId, from: from ?? now.from, to: to ?? now.to }) : {}
    return this.change(slug, id, rev, (note) => void Object.assign(note, moved, text !== undefined && { text: words(text) }, { state: 'open' }))
  }

  /** Chủ kênh xem phần AI đã sửa: được rồi, hoặc chưa được và AI làm lại. */
  settle(slug: string, id: string, ok: boolean, rev: number): Promise<VideoNotesView> {
    return this.change(slug, id, rev, (note) => { note.state = ok ? 'done' : 'open' })
  }

  remove(slug: string, id: string, rev: number): Promise<VideoNotesView> {
    return this.change(slug, id, rev, (note, doc) => { doc.notes = doc.notes.filter((n) => n !== note) })
  }

  async answer(slug: string, id: string, reply: string): Promise<VideoNotesView> {
    if (!reply.trim()) throw new InvalidError('Cần nói rõ đã sửa gì')
    await mutate(this.store, this.path(slug), VideoNotesSchema, (doc) => {
      const note = find(doc, id)
      if (note.state === 'done') throw new InvalidError('Chủ kênh đã đánh dấu ghi chú này là xong')
      note.replies.push(reply.trim())
      note.state = 'answered'
    }, empty())
    return this.get(slug)
  }

  private async anchor(slug: string, { shortId, from, to }: Span): Promise<Pick<VideoNote, 'shortId' | 'from' | 'to' | 'marks'>> {
    const timeline = await this.frames.timeline(slug, shortId)
    const total = totalSeconds(timeline)
    if (from >= total) throw new InvalidError(`Video này chỉ dài ${clock(total)}, không có chỗ ${clock(from)}`)
    const end = Math.min(to, total)
    if (end - from < LEAST - 0.001) throw new InvalidError('Giờ kết thúc phải sau giờ bắt đầu')
    const script = await this.script.get(slug)
    const said = Object.fromEntries((script?.beats ?? []).flatMap((b) => b.lines.map(({ id, text, speaker }) => [id, { text, speaker }])))
    return { ...(shortId && { shortId }), from, to: end, marks: marksOf(timeline, said).filter((m) => m.start <= end && m.start + m.seconds >= from) }
  }

  private async change(slug: string, id: string, rev: number, edit: (note: VideoNote, doc: VideoNotes) => void): Promise<VideoNotesView> {
    const doc = await this.read(slug)
    if (doc.rev !== rev) throw new ConflictError()
    edit(find(doc, id), doc)
    await this.store.write(this.path(slug), doc, rev)
    return this.get(slug)
  }

  private read = async (slug: string): Promise<VideoNotes> => (await this.store.read(this.path(slug), VideoNotesSchema)) ?? empty()
  private path = (slug: string) => `episodes/${slug}/video-notes.json`
}

function words(text: string): string {
  if (!text.trim()) throw new InvalidError('Hãy viết ghi chú: bạn muốn đổi gì ở đoạn này')
  return text.trim()
}
function find({ notes }: VideoNotes, id: string): VideoNote {
  const note = notes.find((n) => n.id === id)
  if (!note) throw new NotFoundError('Không có ghi chú này')
  return note
}
function place({ marks, ...note }: VideoNote, timeline: Timeline | null): VideoNoteView {
  const from = timeline && moveTime(marks, timeline, note.from)
  if (!timeline || !from) return { ...note, found: 'gone' }
  const length = note.to - note.from
  const to = moveTime(marks, timeline, note.to)?.at ?? 0
  return { ...note, from: from.at, to: Math.min(totalSeconds(timeline), to > from.at ? to : from.at + length), found: from.how }
}
