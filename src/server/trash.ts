import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { EpisodeSchema } from '../shared/episode.ts'
import type { TrashCard } from '../shared/studio.ts'
import { VoiceSchema } from '../shared/voice.ts'
import { mutate } from './assets.ts'
import type { EpisodeService } from './episodes.ts'
import { InvalidError, NotFoundError } from './errors.ts'
import type { RenderService } from './render.ts'
import type { Store } from './store.ts'
import type { TransferService } from './transfer/service.ts'
import type { TtsQueue } from './tts.ts'

const DatesSchema = z.object({ rev: z.number(), at: z.record(z.string(), z.string()) })
const DATES = 'trash/dates.json'
const isSlug = (name: string) => /^[a-z0-9-]+$/.test(name)

/** Xóa một tập là dời nguyên thư mục của nó vào `trash/`. Nhân vật, nền, tiếng dùng chung không bị đụng tới. */
export class TrashService {
  constructor(
    private readonly store: Store, private readonly episodes: EpisodeService, private readonly renders: Pick<RenderService, 'busyWith'>,
    private readonly speech: Pick<TtsQueue, 'busyWith'>, private readonly transfer: Pick<TransferService, 'busyWith'>,
  ) {}

  async trash(slug: string): Promise<void> {
    if (!(await this.episodes.has(slug))) throw new NotFoundError(`Không có tập "${slug}"`)
    // Việc chạy nền còn ghi tiếp vào tập. Từ chỗ kiểm tra tới lúc Store chặn ghi không được có `await` nào.
    if (this.renders.busyWith(slug)) throw new InvalidError('Tập này đang xuất video. Chờ xuất xong hoặc bấm hủy ở phần Xuất video, rồi xóa')
    if (this.speech.busyWith(slug)) throw new InvalidError('Tập này đang đọc giọng AI. Chờ đọc xong hoặc bấm dừng ở bước Giọng, rồi xóa')
    if (this.transfer.busyWith(slug)) throw new InvalidError('Tập này đang chia sẻ sang máy khác. Bấm dừng chia sẻ rồi xóa')
    await this.store.moveEpisode(slug, 'trash')
    await this.dated((at) => void (at[slug] = new Date().toISOString()))
  }

  async restore(slug: string): Promise<void> {
    this.check(slug)
    await this.store.moveEpisode(slug, 'episodes')
    await this.dated((at) => void delete at[slug])
  }

  /** Xóa hẳn, không lấy lại được nữa. */
  async remove(slug: string): Promise<void> {
    this.check(slug)
    await this.store.dropTrash(slug)
    await this.dated((at) => void delete at[slug])
  }

  /** Mới bỏ vào đứng trước. Tập có file hỏng vẫn hiện, để còn lấy lại hay xóa hẳn được. */
  async list(): Promise<TrashCard[]> {
    const slugs = (await this.store.list('trash')).filter(isSlug)
    if (!slugs.length) return []
    const dates = (await this.store.read(DATES, DatesSchema).catch(() => null))?.at ?? {}
    const cards = await Promise.all(slugs.map(async (slug): Promise<TrashCard> => {
      const [episode, voice, renders, bytes] = await Promise.all([
        this.store.read(`trash/${slug}/episode.json`, EpisodeSchema).catch(() => null), this.store.read(`trash/${slug}/voice.json`, VoiceSchema).catch(() => null),
        this.store.list(`trash/${slug}/renders`), weigh(this.store.mediaPath(`trash/${slug}`)),
      ])
      return {
        slug, title: episode?.title ?? slug, ...(dates[slug] && { at: dates[slug] }), bytes, renders: renders.filter((f) => f.endsWith('.mp4')).length,
        recorded: Object.values(voice?.lines ?? {}).filter((l) => l.takes.some((t) => t.source === 'record' || t.source === 'upload')).length,
      }
    }))
    return cards.sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''))
  }

  private check(slug: string): void {
    if (!isSlug(slug)) throw new NotFoundError('Tập này không có trong Thùng rác')
  }
  /** Ngày chỉ để hiện cho biết: ghi không được thì việc dời tập vẫn tính là xong. */
  private dated = (edit: (at: Record<string, string>) => void) =>
    mutate(this.store, DATES, DatesSchema, (doc) => edit(doc.at), { rev: 0, at: {} }).catch((e) => console.error('Không ghi được ngày bỏ vào Thùng rác:', e))
}

async function weigh(dir: string): Promise<number> {
  const files = (await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => [])).filter((f) => f.isFile())
  const sizes = await Promise.all(files.map((f) => stat(join(f.parentPath, f.name)).then((s) => s.size, () => 0)))
  return sizes.reduce((sum, n) => sum + n, 0)
}
