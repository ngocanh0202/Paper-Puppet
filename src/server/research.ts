import { ResearchSchema, type Angle, type Fact, type Research, type Source } from '../shared/episode.ts'
import { mutate } from './assets.ts'
import type { EpisodeService } from './episodes.ts'
import { InvalidError, NotFoundError } from './errors.ts'
import type { ProfileService } from './profile.ts'
import { ConflictError, type Store } from './store.ts'

const MAX_QUOTE = 300
const [MIN_IDEAS, MAX_IDEAS] = [3, 15]

/** Trang hiện nguồn thành link bấm được, nên chỉ nhận địa chỉ web. */
const isWebLink = (url: string) => URL.canParse(url) && ['http:', 'https:'].includes(new URL(url).protocol)

function checkFact(fact: Fact, { sources }: Research): void {
  const bad = (why: string) => new InvalidError(`Sự kiện "${fact.id}" ${why}`)
  if (!fact.text.trim()) throw bad('chưa có nội dung')
  if (!fact.citations.length) throw bad('chưa có nguồn. Mỗi sự kiện cần ít nhất một trích dẫn')
  for (const { sourceId, quote } of fact.citations) {
    if (!sources.some((s) => s.id === sourceId)) throw bad(`dẫn nguồn không tồn tại: "${sourceId}"`)
    if (!quote.trim() || quote.length > MAX_QUOTE) throw bad(`cần câu trích nguyên văn từ nguồn, dài 1-${MAX_QUOTE} ký tự`)
  }
}

export function checkFactIds(owner: string, factIds: string[], { facts }: Research): void {
  for (const id of factIds) if (!facts.some((f) => f.id === id)) throw new InvalidError(`${owner} dẫn sự kiện không tồn tại: "${id}"`)
}

function checkAngle(angle: Angle, research: Research): void {
  const { id, title, outline } = angle
  if (!title.trim()) throw new InvalidError(`Góc kể "${id}" chưa có tên`)
  if (outline.length < MIN_IDEAS || outline.length > MAX_IDEAS) throw new InvalidError(`Góc kể "${id}" cần từ ${MIN_IDEAS} đến ${MAX_IDEAS} ý`)
  checkIds(outline)
  for (const o of outline) {
    if (!o.idea.trim()) throw new InvalidError(`Ý "${o.id}" chưa có nội dung`)
    if (!o.factIds.length) throw new InvalidError(`Ý "${o.id}" cần dẫn ít nhất một sự kiện`)
    checkFactIds(`Ý "${o.id}"`, o.factIds, research)
  }
}

function checkIds(items: { id: string }[]): void {
  const seen = new Set<string>()
  for (const { id } of items) {
    if (!/^[a-z0-9-]+$/.test(id)) throw new InvalidError(`Id "${id}" không hợp lệ: chỉ dùng chữ thường không dấu, số và dấu gạch ngang`)
    if (seen.has(id)) throw new InvalidError(`Id "${id}" bị trùng. Hãy đặt id khác`)
    seen.add(id)
  }
}

export class ResearchService {
  constructor(private readonly store: Store, private readonly episodes: EpisodeService, private readonly profiles: ProfileService) {}

  async get(slug: string): Promise<Research> {
    await this.episodes.get(slug)
    const found = await this.store.read(this.path(slug), ResearchSchema)
    if (!found) throw new NotFoundError(`Tập "${slug}" chưa có tư liệu`)
    return found
  }

  /** Chỉ thêm, không sửa mục đã có. Sai một mục thì cả lô không được ghi. */
  async add(slug: string, batch: { sources?: Source[]; facts?: Fact[]; angles?: Angle[] }): Promise<Research> {
    const { sources = [], facts = [], angles = [] } = batch
    const { host } = await this.profiles.get((await this.episodes.get(slug)).channel)
    const idle = host && angles.find((a) => !a.role?.trim())
    if (idle) throw new InvalidError(`Góc kể "${idle.id}" chưa nói ${host.name} đóng vai gì. Hỏi chủ kênh muốn đứng phe nào, làm vai gì, rồi ghi vào role`)
    return mutate(this.store, this.path(slug), ResearchSchema, (r) => {
      r.sources.push(...sources)
      r.facts.push(...facts)
      r.angles.push(...angles)
      for (const items of [r.sources, r.facts, r.angles]) checkIds(items)
      for (const s of sources) {
        if (!s.title.trim()) throw new InvalidError(`Nguồn "${s.id}" chưa có tên`)
        if (!isWebLink(s.url)) throw new InvalidError(`Nguồn "${s.id}" cần địa chỉ web bắt đầu bằng http:// hoặc https://`)
      }
      for (const f of facts) checkFact(f, r)
      for (const a of angles) checkAngle(a, r)
    })
  }

  async correctFact(slug: string, factId: string, change: Partial<Omit<Fact, 'id'>>): Promise<Research> {
    await this.episodes.get(slug)
    return mutate(this.store, this.path(slug), ResearchSchema, (r) => {
      const fact = r.facts.find((f) => f.id === factId)
      if (!fact) throw new NotFoundError(`Không có sự kiện "${factId}"`)
      if (change.text !== undefined) fact.text = change.text
      if (change.citations !== undefined) fact.citations = change.citations
      if (change.disputed !== undefined) fact.disputed = change.disputed
      checkFact(fact, r)
    })
  }

  async chooseAngle(slug: string, angleId: string, rev: number): Promise<Research> {
    const research = await this.get(slug)
    if (research.rev !== rev) throw new ConflictError()
    if (!research.angles.some((a) => a.id === angleId)) throw new NotFoundError(`Không có góc kể "${angleId}"`)
    return this.store.write(this.path(slug), { ...research, chosenAngle: angleId }, rev)
  }

  private path = (slug: string) => `episodes/${slug}/research.json`
}
