import { existsSync } from 'node:fs'
import { EpisodeSchema, type Episode, type Research } from '../shared/episode.ts'
import { EpisodeMarkSchema, type EpisodeMark, type Mark } from '../shared/studio.ts'
import { InvalidError, NotFoundError } from './errors.ts'
import { uniqueSlug } from './slug.ts'
import type { Store } from './store.ts'

const MAX_TITLE = 120

export class EpisodeService {
  constructor(private readonly store: Store) {}

  async create(channel: string, input: { title: string; topic: string }): Promise<Episode> {
    const { title, topic } = input
    if (!topic.trim()) throw new InvalidError('Tập phim cần có chủ đề')
    const slug = uniqueSlug(title, await this.store.episodeNames())
    await this.store.write<Research>(`episodes/${slug}/research.json`, { rev: 0, sources: [], facts: [], angles: [] }, 0)
    return this.store.write<Episode>(this.path(slug), { rev: 0, slug, channel, title: title.trim(), topic: topic.trim() }, 0)
  }

  async get(slug: string): Promise<Episode> {
    const found = /^[a-z0-9-]+$/.test(slug) ? await this.store.read(this.path(slug), EpisodeSchema) : null
    if (!found) throw new NotFoundError(`Không có tập "${slug}"`)
    return found
  }

  /** Thư mục của tập còn đó, kể cả khi file bên trong bị hỏng. */
  has = async (slug: string) => /^[a-z0-9-]+$/.test(slug) && (await this.store.list('episodes')).includes(slug)

  /** Chỉ đổi tên hiển thị: thư mục và tiêu đề video lúc đăng giữ nguyên. */
  async rename(slug: string, title: string, rev: number): Promise<Episode> {
    const name = title.trim().replace(/\s+/g, ' ')
    if (!name) throw new InvalidError('Tên tập không được để trống')
    if (name.length > MAX_TITLE) throw new InvalidError(`Tên tập dài quá ${MAX_TITLE} ký tự. Hãy rút ngắn lại`)
    return this.store.write<Episode>(this.path(slug), { ...(await this.get(slug)), title: name }, rev)
  }

  /** Tập chưa đánh dấu là đang làm. */
  mark = async (slug: string): Promise<EpisodeMark> => (await this.store.read(this.markPath(slug), EpisodeMarkSchema)) ?? { rev: 0, mark: 'doing' }

  /** Tập hỏng file vẫn đánh dấu được. */
  async setMark(slug: string, mark: Mark, rev: number): Promise<EpisodeMark> {
    if (!(await this.has(slug))) throw new NotFoundError(`Không có tập "${slug}"`)
    return this.store.write<EpisodeMark>(this.markPath(slug), { rev, mark }, rev)
  }

  async list(): Promise<Episode[]> {
    const found = await Promise.all((await this.store.list('episodes')).map(async (slug) =>
      existsSync(this.store.mediaPath(this.path(slug))) ? [await this.get(slug)] : []))
    return found.flat()
  }

  private markPath = (slug: string) => `episodes/${slug}/mark.json`
  private path = (slug: string) => `episodes/${slug}/episode.json`
}
