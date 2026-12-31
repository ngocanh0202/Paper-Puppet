import { StoryReviewsSchema, type PointInput, type Script, type ScriptView, type StoryPoint, type StoryReviews, type StoryReviewsView } from '../shared/episode.ts'
import { mutate } from './assets.ts'
import type { EpisodeService } from './episodes.ts'
import { InvalidError, NotFoundError } from './errors.ts'
import { hash, newId, type ScriptService } from './script.ts'
import { ConflictError, type Store } from './store.ts'

const MAX_POINTS = 30
const empty = (): StoryReviews => ({ rev: 0, reviews: [] })
export const reviewBasis = (script: Pick<Script, 'beats'> | null) => hash((script?.beats ?? []).map((b) => [b.id, b.idea, b.lines]))

/** Góp ý cho cả tập: agent đọc một mạch rồi gửi, chủ kênh chọn sửa điểm nào. */
export class StoryReviewService {
  constructor(private readonly store: Store, private readonly episodes: EpisodeService, private readonly script: ScriptService) {}

  /** Lượt mới nhất đứng đầu. */
  async get(slug: string): Promise<StoryReviewsView> {
    const [script, { rev, reviews }] = await Promise.all([this.script.get(slug), this.read(slug)])
    const now = reviewBasis(script)
    return { rev, reviews: reviews.map(({ basis, ...r }) => ({ ...r, stale: basis !== now })).reverse() }
  }

  async propose(slug: string, { summary, points }: { summary: string; points: PointInput[] }): Promise<StoryReviewsView> {
    await this.episodes.get(slug)
    const script = await this.script.get(slug)
    if (!script?.beats.some((b) => b.lines.length)) throw new InvalidError('Tập này chưa có lời nên chưa góp ý được')
    if (!summary.trim()) throw new InvalidError('Cần một nhận xét chung về cả tập')
    if (!points.length || points.length > MAX_POINTS) throw new InvalidError(`Mỗi lượt cần ít nhất một góp ý, nhiều nhất ${MAX_POINTS}`)
    for (const { beatId, lineIds, problem, suggestion } of points) {
      if (!problem.trim() || !suggestion.trim()) throw new InvalidError('Mỗi góp ý cần nêu vấn đề và cách sửa')
      const beat = script.beats.find((b) => b.id === beatId)
      if (beatId !== undefined && !beat) throw new InvalidError(`Không có ý "${beatId}" trong kịch bản`)
      const lines = (beat ? [beat] : script.beats).flatMap((b) => b.lines)
      const lost = lineIds?.find((id) => !lines.some((l) => l.id === id))
      if (lost) throw new InvalidError(`Không có câu "${lost}" trong ${beat ? 'ý này' : 'kịch bản'}`)
    }
    const review = { id: newId(), at: new Date().toISOString(), basis: reviewBasis(script), summary: summary.trim(), points: points.map((p): StoryPoint => ({ ...p, id: newId(), decision: 'open' })) }
    await mutate(this.store, this.path(slug), StoryReviewsSchema, ({ reviews }) => void reviews.push(review), empty())
    return this.get(slug)
  }

  async decide(slug: string, id: string, decision: StoryPoint['decision'], rev: number): Promise<StoryReviewsView> {
    const doc = await this.read(slug)
    if (doc.rev !== rev) throw new ConflictError()
    const point = find(doc, id)
    point.decision = decision
    delete point.reply
    await this.store.write(this.path(slug), doc, rev)
    return this.get(slug)
  }

  async finish(slug: string, id: string, reply: string): Promise<StoryReviewsView> {
    if (!reply.trim()) throw new InvalidError('Cần nói rõ đã sửa gì')
    await mutate(this.store, this.path(slug), StoryReviewsSchema, (doc) => {
      const point = find(doc, id)
      if (point.decision !== 'fix') throw new InvalidError('Chủ kênh chưa chọn sửa góp ý này')
      point.reply = reply.trim()
    }, empty())
    return this.get(slug)
  }

  private read = async (slug: string): Promise<StoryReviews> => (await this.store.read(this.path(slug), StoryReviewsSchema)) ?? empty()
  private path = (slug: string) => `episodes/${slug}/story-review.json`
}

function find({ reviews }: StoryReviews, id: string): StoryPoint {
  const point = reviews.flatMap((r) => r.points).find((p) => p.id === id)
  if (!point) throw new NotFoundError('Không có góp ý này')
  return point
}
