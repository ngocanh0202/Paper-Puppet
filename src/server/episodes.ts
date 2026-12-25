import { existsSync } from 'node:fs'
import { EpisodeSchema, type Episode, type Research } from '../shared/episode.ts'
import { InvalidError, NotFoundError } from './errors.ts'
import { uniqueSlug } from './slug.ts'
import type { Store } from './store.ts'

export class EpisodeService {
  constructor(private readonly store: Store) {}

  async create(channel: string, input: { title: string; topic: string; minMinutes?: number; maxMinutes?: number }): Promise<Episode> {
    const { title, topic, minMinutes = 3, maxMinutes = 5 } = input
    if (!topic.trim()) throw new InvalidError('Tập phim cần có chủ đề')
    if (!(minMinutes > 0) || !(maxMinutes >= minMinutes)) throw new InvalidError('Thời lượng không hợp lệ: số phút ít nhất phải lớn hơn 0 và không vượt số phút nhiều nhất')
    const slug = uniqueSlug(title, await this.store.list('episodes'))
    await this.store.write<Research>(`episodes/${slug}/research.json`, { rev: 0, sources: [], facts: [], angles: [] }, 0)
    return this.store.write<Episode>(this.path(slug), { rev: 0, slug, channel, title: title.trim(), topic: topic.trim(), minMinutes, maxMinutes }, 0)
  }

  async get(slug: string): Promise<Episode> {
    const found = /^[a-z0-9-]+$/.test(slug) ? await this.store.read(this.path(slug), EpisodeSchema) : null
    if (!found) throw new NotFoundError(`Không có tập "${slug}"`)
    return found
  }

  async list(): Promise<Episode[]> {
    const found = await Promise.all((await this.store.list('episodes')).map(async (slug) =>
      existsSync(this.store.mediaPath(this.path(slug))) ? [await this.get(slug)] : []))
    return found.flat()
  }

  private path = (slug: string) => `episodes/${slug}/episode.json`
}
