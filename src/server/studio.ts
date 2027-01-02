import { stat } from 'node:fs/promises'
import { RenderSchema } from '../shared/render.ts'
import type { EpisodeCard, EpisodeMark, StudioView } from '../shared/studio.ts'
import type { Timeline } from '../shared/timeline.ts'
import type { EpisodeService } from './episodes.ts'
import type { FrameService } from './frames.ts'
import type { PublishService } from './publish.ts'
import type { ResearchService } from './research.ts'
import { hash, type ScriptService } from './script.ts'
import type { ShortService } from './shorts.ts'
import type { Store } from './store.ts'
import type { StoryboardService } from './storyboard.ts'
import type { TimelineService } from './timeline.ts'
import type { TrashService } from './trash.ts'
import type { VoiceService } from './voice.ts'

/** Số liệu còn phụ thuộc vài thứ ngoài tập (nhịp đọc của kênh), nên lâu lâu tính lại. */
const FRESH_MS = 60_000
/** Việc của agent và của app, không phải nội dung tập. */
const ASIDE = new Set(['scene-review.json', 'copies.json'])
/** Khung làm hình thẻ: người trượt vào xong rồi mới chụp. */
const PEEK = 1.5
type Counted = Omit<EpisodeCard, 'mark' | 'markRev'>
interface Kept { key: string; at: number; card: EpisodeCard }

/** Gom số liệu của mọi tập cho tab Tập phim. Tập không đổi file nào thì dùng lại thẻ đã tính. */
export class StudioService {
  private readonly kept = new Map<string, Kept>()
  constructor(
    private readonly store: Store, private readonly episodes: EpisodeService, private readonly research: ResearchService, private readonly script: ScriptService,
    private readonly board: StoryboardService, private readonly voice: VoiceService, private readonly timeline: TimelineService, private readonly shorts: ShortService,
    private readonly publish: PublishService, private readonly trash: TrashService, private readonly frames: Pick<FrameService, 'assets'>,
  ) {}

  /** Vừa sửa thì đứng trước. */
  async view(): Promise<StudioView> {
    const slugs = (await this.store.list('episodes')).filter((x) => /^[a-z0-9-]+$/.test(x))
    for (const slug of this.kept.keys()) if (!slugs.includes(slug)) this.kept.delete(slug)
    const [cards, trash] = await Promise.all([Promise.all(slugs.map((slug) => this.card(slug))), this.trash.list()])
    return { episodes: cards.flatMap((c) => c ?? []).sort((a, b) => b.changedAt.localeCompare(a.changedAt)), trash }
  }

  private async card(slug: string): Promise<EpisodeCard | null> {
    const { key, changed } = await this.marks(slug)
    // Thư mục chưa có tài liệu nào: tập đang nhận về, hoặc không phải tập.
    if (!key.includes('episode.json')) return null
    const old = this.kept.get(slug)
    if (old?.key === key && Date.now() - old.at < FRESH_MS) return old.card
    const changedAt = new Date(changed).toISOString()
    // Nhãn hỏng thì coi như chưa đánh dấu, đừng báo hỏng cả tập.
    const { mark, rev: markRev } = await this.episodes.mark(slug).catch((): EpisodeMark => ({ rev: 0, mark: 'doing' }))
    const card: EpisodeCard = { mark, markRev, ...(await this.count(slug, changedAt).catch((e: Error): Counted =>
      ({ slug, rev: 0, title: slug, seconds: null, estimated: false, stage: 'File bị hỏng', built: false, shorts: 0, changedAt, broken: e.message }))) }
    this.kept.set(slug, { key, at: Date.now(), card })
    return card
  }

  /** Giờ sửa của từng tài liệu. Trạng thái bản xuất nằm trong file riêng nên cũng phải tính vào. Đổi nhãn thì tính lại thẻ, nhưng không phải là sửa tập. */
  private async marks(slug: string): Promise<{ key: string; changed: number }> {
    const files = [...(await this.store.list(`episodes/${slug}`)), ...(await this.store.list(`episodes/${slug}/renders`)).map((f) => `renders/${f}`)].filter((f) => f.endsWith('.json') && !ASIDE.has(f))
    const times = await Promise.all(files.map(async (f) => [f, await stat(this.store.mediaPath(`episodes/${slug}/${f}`)).then((s) => s.mtimeMs, () => 0)] as const))
    return { key: times.map((t) => t.join(':')).join('|'), changed: Math.max(0, ...times.map(([f, t]) => (f === 'mark.json' ? 0 : t))) }
  }

  private async count(slug: string, changedAt: string): Promise<Counted> {
    const [episode, script, { shorts }, cut, post] = await Promise.all([this.episodes.get(slug), this.script.get(slug), this.shorts.get(slug), this.timeline.get(slug), this.publish.view(slug)])
    const silent = script ? (await this.voice.get(slug)).lines.filter((l) => !l.chosen).length : 0
    const cover = post.covers.find((c) => c.id === post.coverId)
    const at = `/api/episodes/${slug}`
    const name = post.posts.find((p) => !p.shortId)?.title.trim()
    const image = cover ? `${at}/publish/covers/${cover.id}/image?v=${cover.version}` : cut ? `${at}/frame?at=${Math.min(PEEK, cut.seconds / 2)}&width=480&v=${await this.look(slug, cut.timeline, episode.title + episode.topic)}` : undefined
    return {
      slug, rev: episode.rev, title: episode.title, ...(name && { name }), seconds: cut?.seconds ?? (script?.seconds || null), estimated: !cut || silent > 0,
      stage: await this.stage(slug, script, silent, cut !== null), built: cut !== null, shorts: shorts.length, ...(image && { image }), changedAt,
    }
  }

  /** Đổi khi timeline đổi, và cả khi hình trong cảnh đầu được duyệt hay thay. */
  private async look(slug: string, timeline: Timeline, about: string): Promise<string> {
    const { images } = await this.frames.assets(slug, { ...timeline, scenes: timeline.scenes.slice(0, 2) })
    return `${timeline.rev}-${hash([about, Object.entries(images).sort()]).slice(0, 12)}`
  }

  private async stage(slug: string, script: Awaited<ReturnType<ScriptService['get']>>, silent: number, built: boolean): Promise<string> {
    if (!script) return (await this.research.get(slug)).angles.length ? 'Chọn góc kể' : 'Tìm tư liệu'
    if (script.beats.some((b) => !b.approved)) return 'Đang viết lời'
    if ((await this.board.get(slug)).beats.some((b) => !b.approved)) return 'Đang chia cảnh'
    if (silent) return `Chờ giọng ${silent} câu`
    if (!built) return 'Chưa dựng'
    return (await this.exported(slug)) ? 'Đã xuất' : 'Chưa xuất'
  }

  /** Đã xuất video dài (bản nháp từ app cũ không tính). */
  private async exported(slug: string): Promise<boolean> {
    const files = (await this.store.list(`episodes/${slug}/renders`)).filter((f) => f.endsWith('.json'))
    const renders = await Promise.all(files.map((f) => this.store.read(`episodes/${slug}/renders/${f}`, RenderSchema)))
    return renders.some((r) => r?.state === 'done' && !r.draft && !r.shortId)
  }
}
