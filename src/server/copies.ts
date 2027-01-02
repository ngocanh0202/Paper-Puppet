import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile, rm } from 'node:fs/promises'
import { promisify } from 'node:util'
import { gunzip, gzip } from 'node:zlib'
import { z, type ZodType } from 'zod'
import { COPY_PARTS, EpisodeCopiesSchema, PART_NAMES, compareDocs, essence, isSame, type CopiesView, type CopyCard, type CopyDiff, type CopyDocs, type CopyPart, type CopyRestored, type EpisodeCopy } from '../shared/copies.ts'
import { ResearchSchema, ScriptSchema, ShortsSchema, StoryboardSchema } from '../shared/episode.ts'
import { PublishSchema } from '../shared/publish.ts'
import { VoiceSchema, type VoiceDoc } from '../shared/voice.ts'
import { mutate } from './assets.ts'
import type { EpisodeService } from './episodes.ts'
import { InvalidError, NotFoundError } from './errors.ts'
import type { RenderService } from './render.ts'
import { newId } from './script.ts'
import type { Store } from './store.ts'
import { TimelineDocSchema } from './timeline.ts'
import type { TtsQueue } from './tts.ts'

const SCHEMAS: Record<CopyPart, ZodType<any>> = { research: ResearchSchema, script: ScriptSchema, storyboard: StoryboardSchema, voice: VoiceSchema, timeline: TimelineDocSchema, shorts: ShortsSchema, publish: PublishSchema }
/** Nguyên văn từng file, nên file đang hỏng cũng giữ được. */
const BoxSchema = z.object({ parts: z.partialRecord(z.enum(COPY_PARTS), z.string()) })
type Parts = z.infer<typeof BoxSchema>['parts']
const MAX_NAME = 80
/** Agent làm liền một mạch thì cách bấy nhiêu lâu mới chụp thêm. */
const ROUND_MS = 30 * 60_000
const KEEP_NEWEST = 20
const [zip, unzip] = [promisify(gzip), promisify(gunzip)]

/** Tỉa bản tự chụp: giữ `newest` bản mới nhất và bản đầu tiên của mỗi ngày. Bản do người chụp thì luôn giữ. `copies` xếp cũ trước. */
export function newestAndDaily<T extends Pick<EpisodeCopy, 'at' | 'by'>>(copies: T[], newest = KEEP_NEWEST): T[] {
  const auto = copies.filter((c) => c.by === 'app')
  const days = new Set<string>()
  const first = auto.filter((c) => { const day = new Date(c.at).toDateString(); return !days.has(day) && days.add(day) })
  const keep = new Set([...first, ...auto.slice(-newest)])
  return copies.filter((c) => c.by !== 'app' || keep.has(c))
}

const card = ({ hash, ...copy }: EpisodeCopy): CopyCard => copy

/** Bản sao lưu của từng tập: chụp, so với bây giờ, lấy lại. Hình và tiếng không bao giờ bị ghi đè nên chỉ cần giữ tài liệu. */
export class CopyService {
  /** Lần cuối chụp cho agent của từng tập. Chủ kênh vừa sửa thì bỏ, để lần agent ghi tiếp theo chụp lại. */
  private readonly rounds = new Map<string, number>()
  private readonly queue = new Map<string, Promise<unknown>>()
  constructor(
    private readonly store: Store, private readonly episodes: EpisodeService,
    private readonly renders: Pick<RenderService, 'busyWith'>, private readonly speech: Pick<TtsQueue, 'busyWith'>,
  ) {}

  async list(slug: string): Promise<CopiesView> {
    await this.known(slug)
    return { copies: (await this.read(slug)).copies.toReversed().map(card) }
  }

  make(slug: string, input: { name?: string; by: EpisodeCopy['by'] }): Promise<CopyCard> {
    return this.alone(slug, () => this.take(slug, input))
  }

  /** Gọi trước khi agent ghi vào tập. Không chụp được thì agent vẫn làm tiếp. */
  beforeAgent(slug: string): Promise<void> {
    return this.alone(slug, async () => {
      if (Date.now() - (this.rounds.get(slug) ?? -Infinity) < ROUND_MS || !(await this.episodes.has(slug))) return
      await this.take(slug, { by: 'app' })
      this.rounds.set(slug, Date.now())
    }).catch((e) => console.error(`Không tự sao lưu được tập "${slug}":`, e))
  }
  ownerTouched = (slug: string): void => void this.rounds.delete(slug)

  async compare(slug: string, id: string): Promise<CopyDiff> {
    const [copy, old] = await this.open(slug, id)
    const current = await this.current(slug)
    const [was, now] = [this.parse(old), this.parse(current)]
    return {
      copy: card(copy),
      parts: COPY_PARTS.flatMap((part) => {
        const [hadFile, hasFile] = [old[part] !== undefined, current[part] !== undefined]
        if (!hadFile && !hasFile) return []
        const rows = compareDocs(part, was, now)
        const state = hadFile && !was[part] ? 'unreadable' : hasFile && !now[part] ? 'broken' : !hadFile ? 'added' : !hasFile ? 'missing' : rows.length ? 'changed' : 'same'
        return [{ part, name: PART_NAMES[part], state, rows }]
      }),
    }
  }

  /** Nội dung cũ của một phần. `only` là id của ý hoặc cảnh. */
  async content(slug: string, id: string, part: CopyPart, only?: string): Promise<object> {
    const [, parts] = await this.open(slug, id)
    if (parts[part] === undefined) throw new NotFoundError(`Lúc sao lưu, tập chưa có phần ${PART_NAMES[part]}`)
    const doc = this.parse(parts)[part]
    if (!doc) throw new InvalidError(`Phần ${PART_NAMES[part]} trong bản sao này đã hỏng từ lúc chụp`)
    const { undo, redo, ...rest } = doc as Record<string, any>
    if (!only) return rest
    const found = Array.isArray(rest.scenes) ? { scenes: rest.scenes.filter((s: any) => s.id === only || s.beatId === only) }
      : Array.isArray(rest.beats) ? { beats: rest.beats.filter((b: any) => b.id === only) }
        : part === 'storyboard' ? { beats: Object.fromEntries(Object.entries<any>(rest.beats).filter(([beat, b]) => beat === only || b.current?.scenes.some((s: any) => s.id === only))) } : undefined
    if (!found) throw new InvalidError('Chỉ lọc theo ý hoặc cảnh được ở phần script, storyboard và timeline')
    if (!Object.values(Object.values(found)[0] as object).length) throw new NotFoundError(`Bản sao này không có ý hay cảnh "${only}"`)
    return found
  }

  restore(slug: string, id: string, only?: CopyPart[]): Promise<CopyRestored> {
    return this.alone(slug, async () => {
      const [copy, old] = await this.open(slug, id)
      if (this.renders.busyWith(slug)) throw new InvalidError('Tập này đang xuất video. Chờ xuất xong hoặc bấm hủy, rồi lấy lại')
      if (this.speech.busyWith(slug)) throw new InvalidError('Tập này đang đọc giọng AI. Chờ đọc xong hoặc bấm dừng ở bước Giọng, rồi lấy lại')
      const wanted = COPY_PARTS.filter((p) => !only || only.includes(p))
      const ready = wanted.filter((p) => old[p] !== undefined)
      if (!ready.length) throw new InvalidError('Lúc sao lưu, tập chưa có phần này nên không có gì để lấy lại')
      const was = this.parse(old)
      const bad = ready.filter((p) => !was[p])
      if (bad.length) throw new InvalidError(`Trong bản sao này, phần ${bad.map((p) => PART_NAMES[p]).join(', ')} đã hỏng từ lúc chụp. Chọn bản khác, hoặc chỉ lấy lại những phần còn lại`)
      // Chụp trước khi ghi: lấy lại nhầm, hay dở giữa chừng, thì vẫn còn đường về.
      const before = await this.take(slug, { by: 'app', name: short(`Trước khi lấy lại ${copy.name ? `“${copy.name}”` : 'bản cũ'}`) })
      const current = await this.current(slug)
      const now = this.parse(current)
      const restored: CopyPart[] = []
      for (const part of ready) {
        const doc = part === 'voice' ? withNewTakes(was.voice!, now.voice) : was[part]!
        if (now[part] && isSame(essence(part, now[part]), essence(part, doc))) continue
        await this.store.replace(`episodes/${slug}/${part}.json`, doc, now[part] ? 0 : await this.lastVersion(slug, part))
        restored.push(part)
      }
      const scenes = now.timeline?.scenes ?? []
      return {
        restored, kept: wanted.filter((p) => old[p] === undefined && current[p] !== undefined), before: before.id,
        sceneIds: restored.includes('timeline') ? scenes.filter((s) => !isSame(s, was.timeline!.scenes.find((x) => x.id === s.id))).map((s) => s.id) : [],
      }
    })
  }

  remove(slug: string, id: string): Promise<CopiesView> {
    return this.alone(slug, async () => {
      await this.find(slug, id)
      await this.save(slug, (copies) => copies.filter((c) => c.id !== id))
      return { copies: (await this.read(slug)).copies.toReversed().map(card) }
    })
  }

  private async take(slug: string, { name, by }: { name?: string; by: EpisodeCopy['by'] }): Promise<CopyCard> {
    await this.known(slug)
    const title = name?.trim().replace(/\s+/g, ' ')
    if (title && title.length > MAX_NAME) throw new InvalidError(`Tên bản sao lưu dài quá ${MAX_NAME} ký tự. Hãy rút ngắn lại`)
    const parts = await this.current(slug)
    const text = JSON.stringify({ parts })
    const hash = createHash('sha256').update(text).digest('hex')
    const last = (await this.read(slug)).copies.at(-1)
    if (last?.hash === hash && existsSync(this.file(slug, last.id))) {
      // Người bảo chụp thì bản tự động đang có thành bản được giữ.
      if (by !== 'app') await this.save(slug, (copies) => copies.map((c) => (c.id === last.id ? { ...c, by: c.by === 'app' ? by : c.by, ...(title && { name: title }) } : c)))
      return card((await this.find(slug, last.id)))
    }
    const data = await zip(text)
    const copy: EpisodeCopy = { id: newId(), at: new Date().toISOString(), by, ...(title && { name: title }), bytes: data.length, hash }
    // File trước, danh sách sau: danh sách không bao giờ kể tới bản không có.
    await this.store.saveMedia(this.rel(slug, copy.id), data)
    await this.save(slug, (copies) => newestAndDaily([...copies, copy]))
    return card(copy)
  }

  private async current(slug: string): Promise<Parts> {
    const files = await this.store.list(`episodes/${slug}`)
    const parts: Parts = {}
    for (const part of COPY_PARTS) if (files.includes(`${part}.json`)) parts[part] = (await this.store.readBytes(`episodes/${slug}/${part}.json`)).toString('utf8')
    return parts
  }

  /** Phần nào không đọc được thì bỏ trống. */
  private parse(parts: Parts): CopyDocs {
    return Object.fromEntries(COPY_PARTS.flatMap((part) => {
      if (parts[part] === undefined) return []
      try { return [[part, SCHEMAS[part].parse(JSON.parse(parts[part]))]] } catch { return [] }
    }))
  }

  private async open(slug: string, id: string): Promise<[EpisodeCopy, Parts]> {
    const copy = await this.find(slug, id)
    try {
      return [copy, BoxSchema.parse(JSON.parse((await unzip(await readFile(this.file(slug, id)))).toString('utf8'))).parts]
    } catch (e) {
      throw new InvalidError('Bản sao lưu này bị hỏng hoặc mất file, không đọc được. Hãy chọn bản khác', { cause: e })
    }
  }
  private async find(slug: string, id: string): Promise<EpisodeCopy> {
    await this.known(slug)
    const copy = (await this.read(slug)).copies.find((c) => c.id === id)
    if (!copy) throw new NotFoundError('Không có bản sao lưu này. Xem lại danh sách')
    return copy
  }
  /** File hỏng thì không còn `rev`: lấy số lớn nhất đã cất, để bản mới không trùng số với bản cũ trong `versions/`. */
  private async lastVersion(slug: string, part: CopyPart): Promise<number> {
    const found = (await this.store.list(`episodes/${slug}/versions`)).map((f) => Number(new RegExp(`^${part}-(\\d+)\\.json$`).exec(f)?.[1] ?? 0))
    return Math.max(0, ...found)
  }
  private async known(slug: string): Promise<void> {
    if (!(await this.episodes.has(slug))) throw new NotFoundError(`Không có tập "${slug}"`)
  }

  private async save(slug: string, edit: (copies: EpisodeCopy[]) => EpisodeCopy[]): Promise<void> {
    let gone: EpisodeCopy[] = []
    await mutate(this.store, this.path(slug), EpisodeCopiesSchema, (doc) => {
      const next = edit(doc.copies)
      gone = doc.copies.filter((c) => !next.some((x) => x.id === c.id))
      doc.copies = next
    }, { rev: 0, copies: [] })
    for (const { id } of gone) await this.store.inside(slug, () => rm(this.file(slug, id), { force: true, maxRetries: 5, retryDelay: 100 }))
  }
  /** Mỗi tập mỗi lúc một việc. */
  private alone<T>(slug: string, work: () => Promise<T>): Promise<T> {
    const run = (this.queue.get(slug) ?? Promise.resolve()).then(work, work)
    this.queue.set(slug, run.catch(() => {}))
    return run
  }
  private read = async (slug: string) => (await this.store.read(this.path(slug), EpisodeCopiesSchema)) ?? { rev: 0, copies: [] as EpisodeCopy[] }
  private path = (slug: string) => `episodes/${slug}/copies.json`
  private rel = (slug: string, id: string) => `episodes/${slug}/copies/${id}.json.gz`
  private file = (slug: string, id: string) => this.store.mediaPath(this.rel(slug, id))
}

const short = (name: string) => (name.length > MAX_NAME ? `${name.slice(0, MAX_NAME - 2)}…”` : name)

/** Bản thu có sau khi chụp vẫn nằm trong danh sách; câu mà bản sao chưa có giọng thì giữ giọng đang dùng. */
function withNewTakes(was: VoiceDoc, now: VoiceDoc | undefined): VoiceDoc {
  const lines = { ...was.lines }
  for (const [id, entry] of Object.entries(now?.lines ?? {})) {
    const old = lines[id]
    lines[id] = old?.chosen ? { ...old, takes: [...old.takes, ...entry.takes.filter((t) => !old.takes.some((x) => x.id === t.id))] } : entry
  }
  return { ...was, lines }
}
