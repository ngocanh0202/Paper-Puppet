import { ShortsSchema, type Line, type ScriptView, type Short, type Shorts, type ShortsView } from '../shared/episode.ts'
import { mutate } from './assets.ts'
import { InvalidError, NotFoundError } from './errors.ts'
import { hash, newId, type ScriptService } from './script.ts'
import { ConflictError, type Store } from './store.ts'

/** Giới hạn của YouTube Shorts. */
const MAX_SECONDS = 180
const empty = (): Shorts => ({ rev: 0, shorts: [] })
export const shortBasis = (title: string, lines: Line[]) => hash([title, lines])

/** Bản short dọc cắt từ video dài: chỉ ghi lấy những câu nào, lời luôn là lời của kịch bản. */
export class ShortService {
  constructor(private readonly store: Store, private readonly script: ScriptService) {}

  async get(slug: string): Promise<ShortsView> {
    const [script, { rev, shorts }] = await Promise.all([this.script.get(slug), this.read(slug)])
    return {
      rev,
      shorts: shorts.map((short) => {
        const { lines, seconds, unapproved } = pick(script, short.lineIds)
        const missing = short.lineIds.length - lines.length
        const matches = short.approvedBasis === shortBasis(short.title, lines) && !missing && !unapproved
        return { ...short, seconds, missing, approved: matches, stale: missing > 0 || (short.approvedBasis !== undefined && !matches) }
      }),
    }
  }

  async propose(slug: string, { title, reason, lineIds }: { title: string; reason?: string; lineIds: string[] }): Promise<ShortsView> {
    const ordered = check(await this.script.get(slug), title, lineIds)
    await mutate(this.store, this.path(slug), ShortsSchema, ({ shorts }) => {
      shorts.push({ id: newId(), title: title.trim(), lineIds: ordered, ...(reason && { reason }) })
    }, empty())
    return this.get(slug)
  }

  async edit(slug: string, id: string, change: { title?: string; lineIds?: string[] }, rev: number): Promise<ShortsView> {
    const script = await this.script.get(slug)
    return this.change(slug, rev, (doc) => {
      const short = find(doc, id)
      if (change.title !== undefined) {
        if (!change.title.trim()) throw new InvalidError('Bản short cần có tên')
        short.title = change.title.trim()
      }
      if (change.lineIds) short.lineIds = check(script, short.title, change.lineIds)
    })
  }

  async approve(slug: string, id: string, approved: boolean, rev: number): Promise<ShortsView> {
    const script = await this.script.get(slug)
    return this.change(slug, rev, (doc) => {
      const short = find(doc, id)
      if (!approved) return void delete short.approvedBasis
      const { lines, unapproved } = pick(script, short.lineIds)
      if (lines.length !== short.lineIds.length) throw new InvalidError('Có câu đã bị bỏ khỏi kịch bản. Hãy chọn lại câu cho bản short này')
      if (unapproved) throw new InvalidError(`Lời của ý "${unapproved}" chưa được duyệt`)
      short.approvedBasis = shortBasis(short.title, lines)
    })
  }

  remove(slug: string, id: string, rev: number): Promise<ShortsView> {
    return this.change(slug, rev, (doc) => {
      find(doc, id)
      doc.shorts = doc.shorts.filter((s) => s.id !== id)
    })
  }

  private async change(slug: string, rev: number, edit: (doc: Shorts) => void): Promise<ShortsView> {
    const doc = await this.read(slug)
    if (doc.rev !== rev) throw new ConflictError()
    edit(doc)
    await this.store.write(this.path(slug), doc, rev)
    return this.get(slug)
  }

  private read = async (slug: string): Promise<Shorts> => (await this.store.read(this.path(slug), ShortsSchema)) ?? empty()
  private path = (slug: string) => `episodes/${slug}/shorts.json`
}

function find({ shorts }: Shorts, id: string): Short {
  const short = shorts.find((s) => s.id === id)
  if (!short) throw new NotFoundError('Không có bản short này')
  return short
}

/** Các câu còn trong kịch bản, theo thứ tự của kịch bản. */
function pick(script: ScriptView | null, lineIds: string[]) {
  const beats = (script?.beats ?? []).map((beat) => ({ beat, lines: beat.lines.filter((l) => lineIds.includes(l.id)) })).filter((x) => x.lines.length)
  return {
    lines: beats.flatMap((x) => x.lines),
    seconds: beats.reduce((sum, x) => sum + x.lines.reduce((n, l) => n + (x.beat.lineSeconds[l.id] ?? 0), 0), 0),
    unapproved: beats.find((x) => !x.beat.approved)?.beat.idea,
  }
}

function check(script: ScriptView | null, title: string, lineIds: string[]): string[] {
  if (!title.trim()) throw new InvalidError('Bản short cần có tên')
  const wanted = [...new Set(lineIds)]
  if (!wanted.length) throw new InvalidError('Bản short cần ít nhất một câu')
  const { lines, seconds, unapproved } = pick(script, wanted)
  const unknown = wanted.find((id) => !lines.some((l) => l.id === id))
  if (unknown) throw new InvalidError(`Câu "${unknown}" không có trong kịch bản`)
  if (unapproved) throw new InvalidError(`Lời của ý "${unapproved}" chưa được duyệt, nên chưa cắt short được`)
  if (seconds > MAX_SECONDS) throw new InvalidError(`Bản short dài khoảng ${Math.round(seconds)} giây. YouTube Shorts chỉ nhận tối đa 3 phút`)
  return lines.map((l) => l.id)
}
