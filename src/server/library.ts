import { existsSync } from 'node:fs'
import { randomInt } from 'node:crypto'
import { LibraryItemSchema, type AssetStatus, type ImageAsset, type ItemKind, type LibraryItem } from '../shared/schema.ts'
import { sameName } from '../shared/names.ts'
import type { SceneRecipe } from '../shared/paper/scene.ts'
import { applySize, cutInto, mutate, saveAsset } from './assets.ts'
import { InvalidError, NotFoundError } from './errors.ts'
import { importImage } from './images.ts'
import type { Job, JobQueue } from './jobs.ts'
import { drawItem, planItem, savePaper, type PaperRequest } from './paper.ts'
import type { PartService } from './parts.ts'
import { ITEM_SIZE, itemPrompt } from './prompts.ts'
import { newId } from './script.ts'
import { uniqueSlug } from './slug.ts'
import { ConflictError, type Store } from './store.ts'
import { OTHER_STYLE, isPaper, type StyleService } from './styles.ts'

const MAX_OPTIONS = 8
const FOLDER: Record<ItemKind, string> = { background: 'library/backgrounds', prop: 'library/props' }

/** Hình chủ kênh tự thêm thì không thuộc style nào. */
export const isOwn = (item: LibraryItem) => item.options.some((o) => o.status === 'approved' && o.workflow === 'import')
/** Đã đổi style mà chưa duyệt hình mới. */
export const awaitsNewLook = (item: LibraryItem) => item.previousStyle !== undefined && !isOwn(item)

/** Kho nền và đạo cụ, dùng chung cho mọi tập. Tên trong kho khớp với chữ ghi trong storyboard. */
export class LibraryService {
  constructor(private readonly store: Store, private readonly queue: JobQueue, private readonly styles: StyleService, private readonly parts: PartService) {}

  async create(channel: string, kind: ItemKind, input: { name: string; description: string }): Promise<LibraryItem> {
    const style = await this.styles.active(channel)
    if (!style) throw new InvalidError('Kênh chưa chốt style. Hãy chốt style trước khi vẽ nền và đạo cụ.')
    const name = input.name.trim()
    if (!name || !input.description.trim()) throw new InvalidError('Cần có tên và mô tả để vẽ')
    if ((await this.list(kind)).some((x) => sameName(x.name, name))) throw new InvalidError(`Trong kho đã có "${name}"`)
    const slug = uniqueSlug(name, await this.store.list(FOLDER[kind]))
    return this.store.write<LibraryItem>(this.path(kind, slug), { rev: 0, channel, kind, slug, name, description: input.description.trim(), styleVersion: style.version, options: [] }, 0)
  }

  async list(kind: ItemKind): Promise<LibraryItem[]> {
    const found = await Promise.all((await this.store.list(FOLDER[kind])).map(async (slug) =>
      existsSync(this.store.mediaPath(this.path(kind, slug))) ? [await this.get(kind, slug)] : []))
    return found.flat()
  }

  async get(kind: ItemKind, slug: string): Promise<LibraryItem> {
    const found = await this.store.read(this.path(kind, slug), LibraryItemSchema)
    if (!found) throw new NotFoundError(`Trong kho không có "${slug}"`)
    return found
  }

  async draw(kind: ItemKind, slug: string, { note, count = 2 }: { note?: string; count?: number }): Promise<Job[]> {
    if (!Number.isInteger(count) || count < 1 || count > MAX_OPTIONS) throw new InvalidError(`Số phương án phải từ 1 đến ${MAX_OPTIONS}`)
    const item = await this.get(kind, slug)
    const style = await this.styles.version(item.channel, item.styleVersion)
    const jobs: Job[] = []
    for (let i = 0; i < count; i++) {
      jobs.push(await this.queue.add({
        workflow: style.workflows.edit,
        params: { prompt: itemPrompt(kind, style.prompt, item.description, note), seed: randomInt(1, 2 ** 47), ...ITEM_SIZE[kind], refs: [] },
        refFiles: style.refs,
        target: { kind: 'item', itemKind: kind, item: slug },
        styleVersion: style.version,
      }))
    }
    return jobs
  }

  async receive(job: Job, image: Buffer): Promise<void> {
    if (job.target.kind !== 'item') return
    const { itemKind, item: slug } = job.target
    const styleVersion = job.styleVersion ?? (await this.get(itemKind, slug)).styleVersion
    const asset = await saveAsset(this.store, `${FOLDER[itemKind]}/${slug}`, job, image, { styleVersion }, itemKind === 'prop')
    await mutate(this.store, this.path(itemKind, slug), LibraryItemSchema, ({ options }) => {
      if (!options.some((o) => o.id === asset.id)) options.push(asset)
    })
  }

  /** Lắp một phương án từ bộ khung giấy, có hình ngay. `from`: sửa tiếp từ một phương án cũ. */
  async addPaper(kind: ItemKind, slug: string, { from, ...request }: PaperRequest & { from?: string }): Promise<{ asset: ImageAsset; notes: string[] }> {
    const item = await this.get(kind, slug)
    const old = from === undefined ? undefined : item.options.find((o) => o.id === from)
    if (from !== undefined && !old) throw new NotFoundError('Không có hình này')
    if (old && !old.recipe) throw new InvalidError('Hình này không lắp từ bộ khung nên không sửa từng món được. Bỏ trống from để lắp mới')
    const recipe = planItem(kind, item, request, old?.recipe, item.options.flatMap((o) => (o.recipe ? [o.recipe as unknown as SceneRecipe] : [])), await this.parts.approved())
    const { picture, notes } = await drawItem(kind, recipe)
    const style = await this.styles.version(item.channel, item.styleVersion)
    const asset = await savePaper(this.store, `${FOLDER[kind]}/${slug}`, picture, { prompt: `Bộ khung giấy: ${item.name}`, styleVersion: item.styleVersion, recipe, ...(!isPaper(style) && { warning: OTHER_STYLE }) })
    await mutate(this.store, this.path(kind, slug), LibraryItemSchema, ({ options }) => void options.push(asset))
    return { asset, notes }
  }

  /** Thêm hình chủ kênh đã có sẵn. Vẫn phải duyệt như hình vẽ. */
  async addImage(kind: ItemKind, slug: string, data: Buffer): Promise<LibraryItem> {
    const { styleVersion } = await this.get(kind, slug)
    const { image, transparent } = await importImage(data)
    const id = newId()
    const file = `${FOLDER[kind]}/${slug}/${id}.png`
    const asset: ImageAsset = { id, file, status: 'pending', seed: 0, prompt: 'Hình có sẵn', workflow: 'import', styleVersion, createdAt: new Date().toISOString() }
    await this.store.saveMedia(file, image)
    if (kind === 'prop') {
      if (transparent) asset.cutoutFile = file
      else await cutInto(this.store, asset, `${FOLDER[kind]}/${slug}/${id}.cut.png`, image)
    }
    return mutate(this.store, this.path(kind, slug), LibraryItemSchema, ({ options }) => void options.push(asset))
  }

  /** Vẽ lại theo style khác. Hình đang dùng giữ nguyên tới khi hình mới được duyệt. */
  async restyle(kind: ItemKind, slug: string, version: number): Promise<void> {
    await mutate(this.store, this.path(kind, slug), LibraryItemSchema, (x) => {
      if (x.styleVersion === version) return
      x.previousStyle ??= x.styleVersion
      x.styleVersion = version
    })
  }

  /** Thôi đổi style, dùng tiếp hình đang duyệt. */
  async keepPrevious(kind: ItemKind, slug: string): Promise<void> {
    await mutate(this.store, this.path(kind, slug), LibraryItemSchema, (x) => {
      if (x.previousStyle === undefined) return
      x.styleVersion = x.options.find((o) => o.status === 'approved')?.styleVersion ?? x.previousStyle
      delete x.previousStyle
    })
  }

  /** Mỗi thứ chỉ có một hình đang dùng: duyệt hình khác thì hình cũ về lại chờ duyệt. */
  async review(kind: ItemKind, slug: string, assetId: string, status: AssetStatus, rev: number): Promise<LibraryItem> {
    const item = await this.get(kind, slug)
    if (item.rev !== rev) throw new ConflictError()
    const chosen = item.options.find((o) => o.id === assetId)
    if (!chosen) throw new NotFoundError('Không có hình này')
    if (status === 'approved') {
      if (kind === 'prop' && !chosen.cutoutFile) throw new InvalidError('Hình này chưa tách được nền nên không dùng được. Hãy vẽ lại.')
      for (const o of item.options) if (o.status === 'approved') o.status = 'pending'
      if (chosen.styleVersion === item.styleVersion || chosen.workflow === 'import') delete item.previousStyle
    }
    chosen.status = status
    return this.store.write(this.path(kind, slug), item, rev)
  }

  async setSize(kind: ItemKind, slug: string, size: number | null, by: 'owner' | 'agent', rev: number): Promise<LibraryItem> {
    if (kind !== 'prop') throw new InvalidError('Nền luôn phủ hết khung nên không có cỡ. Chỉ đặt cỡ cho đạo cụ và nhân vật')
    const item = await this.get(kind, slug)
    if (item.rev !== rev) throw new ConflictError()
    applySize(item, size, by)
    return this.store.write(this.path(kind, slug), item, rev)
  }

  async approved(kind: ItemKind, name: string): Promise<ImageAsset | undefined> {
    return (await this.list(kind)).find((x) => sameName(x.name, name))?.options.find((o) => o.status === 'approved')
  }

  /** Tên của mọi thứ đã có hình duyệt và không chờ vẽ lại theo style khác. */
  async approvedNames(kind: ItemKind): Promise<string[]> {
    return (await this.list(kind)).filter((x) => x.options.some((o) => o.status === 'approved') && !awaitsNewLook(x)).map((x) => x.name)
  }

  private path = (kind: ItemKind, slug: string) => `${FOLDER[kind]}/${slug}/item.json`
}
