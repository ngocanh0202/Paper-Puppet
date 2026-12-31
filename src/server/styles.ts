import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import {
  ChannelSchema, StyleCandidateSchema, StyleSetSchema, pickedImage,
  type Channel, type ImageAsset, type StyleCandidate, type StyleSet,
} from '../shared/schema.ts'
import { mutate, saveAsset } from './assets.ts'
import { InvalidError, NotFoundError } from './errors.ts'
import { dominantColors } from './images.ts'
import type { Job, JobQueue } from './jobs.ts'
import { drawPerson, planPerson, savePaper } from './paper.ts'
import type { PersonRecipe } from '../shared/paper/person.ts'
import { REFERENCE_SAMPLE, SAMPLES, SEED_STYLES, SIZE, characterPrompt } from './prompts.ts'
import { slugify, uniqueSlug } from './slug.ts'
import { ConflictError, type Store } from './store.ts'

const WORKFLOW_BY_REFS = ['create', 'edit-1ref', 'edit-2ref']
const FIRST_SEED = 938
/** Style của bộ khung giấy: app tự lắp hình, không cần ComfyUI. */
export const PAPER_STYLE = 'giay-xep-lop'
const PAPER_PROMPT = '2D paper cut-out puppet, layered cut paper with cream torn-edge rims, soft drop shadows and visible paper grain, flat muted colors, big head and small body, simple geometric shapes'
export const isPaper = (style: StyleSet) => Object.values(style.samples).every((s) => s.recipe)
export const OTHER_STYLE = 'Kênh đang khóa style khác, nên hình lắp từ bộ khung có thể lệch nét với các hình còn lại'

export class StyleService {
  constructor(private readonly store: Store, private readonly queue: JobQueue) {}

  async ensureChannel(slug: string, name: string): Promise<Channel> {
    return (await this.store.read(`channels/${slug}/channel.json`, ChannelSchema))
      ?? this.store.write(`channels/${slug}/channel.json`, { rev: 0, slug, name, activeStyle: null }, 0)
  }

  async seed(channel: string): Promise<StyleCandidate[]> {
    for (const { id, name, prompt } of SEED_STYLES) {
      if (!(await this.store.read(this.path(channel, id), StyleCandidateSchema))) {
        await this.store.write(this.path(channel, id), { rev: 0, id, name, prompt, refs: [], images: {}, picks: {} }, 0)
      }
    }
    return this.list(channel)
  }

  /** Style giấy xếp lớp kèm 3 nhân vật mẫu lắp từ bộ khung. Gọi lại chỉ bù hình còn thiếu. */
  async seedPaper(channel: string): Promise<StyleCandidate> {
    if (!(await this.store.read(this.path(channel, PAPER_STYLE), StyleCandidateSchema))) {
      await this.store.write(this.path(channel, PAPER_STYLE), { rev: 0, id: PAPER_STYLE, name: 'Giấy xếp lớp (bộ khung có sẵn)', prompt: PAPER_PROMPT, refs: [], images: {}, picks: {} }, 0)
    }
    const { images } = await this.get(channel, PAPER_STYLE)
    await this.addPaper(channel, Object.keys(SAMPLES).filter((s) => !images[s]?.length))
    return this.get(channel, PAPER_STYLE)
  }

  private async addPaper(channel: string, samples: string[]): Promise<void> {
    const { images } = await this.get(channel, PAPER_STYLE)
    await Promise.all(samples.map(async (sample) => {
      const { name, description } = SAMPLES[sample]!
      const before = (images[sample] ?? []).flatMap((a) => (a.recipe ? [a.recipe as unknown as PersonRecipe] : []))
      const recipe = planPerson(`${name}. ${description}`, before.length ? { seed: FIRST_SEED + before.length } : {})
      const { picture } = await drawPerson(recipe)
      const asset = await savePaper(this.store, `channels/${channel}/images/${PAPER_STYLE}`, picture, { prompt: `Bộ khung giấy: ${name}`, styleVersion: null, recipe })
      await mutate(this.store, this.path(channel, PAPER_STYLE), StyleCandidateSchema, (style) => void (style.images[sample] ??= []).push(asset))
    }))
  }

  async add(channel: string, input: { name: string; prompt: string; refs: string[] }): Promise<StyleCandidate> {
    slugify(input.name)
    if (!input.prompt.trim()) throw new InvalidError('Style cần có mô tả')
    if (input.refs.length > 2) throw new InvalidError('Chỉ trộn được tối đa 2 hình mẫu')
    for (const ref of input.refs) {
      if (!existsSync(this.store.mediaPath(ref))) throw new InvalidError(`Không có hình "${ref}"`)
    }
    const id = uniqueSlug(input.name, (await this.list(channel)).map((s) => s.id))
    return this.store.write(this.path(channel, id), { rev: 0, id, ...input, images: {}, picks: {} }, 0)
  }

  async list(channel: string): Promise<StyleCandidate[]> {
    const files = (await this.store.list(`channels/${channel}/candidates`)).filter((f) => f.endsWith('.json'))
    return Promise.all(files.map((f) => this.get(channel, f.replace(/\.json$/, ''))))
  }

  async get(channel: string, id: string): Promise<StyleCandidate> {
    const found = await this.store.read(this.path(channel, id), StyleCandidateSchema)
    if (!found) throw new NotFoundError(`Không có style "${id}"`)
    return found
  }

  /** Vẽ cả 3 nhân vật mẫu, hoặc chỉ một nếu có `only`. */
  async generate(channel: string, id: string, only?: string): Promise<Job[]> {
    const style = await this.get(channel, id)
    if (only !== undefined && !Object.hasOwn(SAMPLES, only)) throw new InvalidError(`Không có nhân vật mẫu "${only}"`)
    if (id === PAPER_STYLE) {
      await this.addPaper(channel, only === undefined ? Object.keys(SAMPLES) : [only])
      return []
    }
    const jobs: Job[] = []
    for (const [sample, { description }] of Object.entries(SAMPLES)) {
      if (only !== undefined && sample !== only) continue
      const waiting = this.queue.list().filter((j) =>
        j.target.kind === 'style' && j.target.channel === channel && j.target.candidateId === id && j.target.sample === sample && j.state !== 'done')
      jobs.push(await this.queue.add({
        workflow: WORKFLOW_BY_REFS[style.refs.length]!,
        params: {
          prompt: characterPrompt(style.prompt, description, style.refs.length > 0),
          seed: FIRST_SEED + (style.images[sample]?.length ?? 0) + waiting.length,
          ...SIZE, refs: [],
        },
        refFiles: style.refs,
        target: { kind: 'style', channel, candidateId: id, sample },
      }))
    }
    return jobs
  }

  async receive(job: Job, image: Buffer): Promise<void> {
    if (job.target.kind !== 'style') return
    const { channel, candidateId, sample } = job.target
    const asset = await saveAsset(this.store, `channels/${channel}/images/${candidateId}`, job, image, { styleVersion: null })
    await mutate(this.store, this.path(channel, candidateId), StyleCandidateSchema, (style) => {
      const list = (style.images[sample] ??= [])
      if (!list.some((a) => a.id === asset.id)) list.push(asset)
    })
  }

  async pick(channel: string, id: string, sample: string, assetId: string, rev: number): Promise<StyleCandidate> {
    const style = await this.get(channel, id)
    if (style.rev !== rev) throw new ConflictError()
    const asset = style.images[sample]?.find((a) => a.id === assetId)
    if (!asset) throw new NotFoundError('Không có hình này trong style')
    if (!asset.cutoutFile) throw new InvalidError('Hình này chưa tách được nền nên không dùng được')
    return this.store.write(this.path(channel, id), { ...style, picks: { ...style.picks, [sample]: assetId } }, rev)
  }

  async lock(channel: string, id: string, info: { palette?: string[]; lineWeight?: string; headBodyRatio?: string }): Promise<StyleSet> {
    const style = await this.get(channel, id)
    const samples: Record<string, ImageAsset> = {}
    for (const [slug, { name }] of Object.entries(SAMPLES)) {
      const latest = pickedImage(style, slug)
      if (!latest) throw new InvalidError(`Style "${style.name}" chưa đủ hình: thiếu ${name}`)
      if (!latest.cutoutFile) throw new InvalidError(`Hình ${name} chưa tách được nền, hãy vẽ lại trước khi chốt`)
      samples[slug] = latest
    }
    const version = 1 + Math.max(0, ...(await this.versions(channel)))
    const locked = await this.store.write<StyleSet>(this.versionPath(channel, version), {
      rev: 0, version, name: style.name, prompt: style.prompt,
      palette: info.palette ?? await this.paletteOf(Object.values(samples)),
      lineWeight: info.lineWeight ?? 'theo hình mẫu', headBodyRatio: info.headBodyRatio ?? 'theo hình mẫu',
      refs: [samples[REFERENCE_SAMPLE]!.file], samples,
      workflows: { create: 'create', edit: 'edit-1ref' }, lockedAt: new Date().toISOString(),
    }, 0)
    await mutate(this.store, `channels/${channel}/channel.json`, ChannelSchema, (c) => void (c.activeStyle = version))
    return locked
  }

  async channel(channel: string): Promise<Channel> {
    const found = await this.store.read(`channels/${channel}/channel.json`, ChannelSchema)
    if (!found) throw new NotFoundError(`Không có kênh "${channel}"`)
    return found
  }

  /** Mọi phiên bản đã khóa, cũ trước mới sau. */
  locked = async (channel: string): Promise<StyleSet[]> =>
    Promise.all((await this.versions(channel)).sort((a, b) => a - b).map((v) => this.version(channel, v)))

  /** Đổi style của kênh sang một phiên bản đã khóa. Không vẽ lại hay sửa hình nào. */
  async use(channel: string, version: number, rev: number): Promise<Channel> {
    await this.version(channel, version)
    return this.store.write(`channels/${channel}/channel.json`, { ...(await this.channel(channel)), activeStyle: version }, rev)
  }

  async active(channel: string): Promise<StyleSet | null> {
    const found = await this.store.read(`channels/${channel}/channel.json`, ChannelSchema)
    return found?.activeStyle ? this.version(channel, found.activeStyle) : null
  }

  async version(channel: string, version: number): Promise<StyleSet> {
    const found = await this.store.read(this.versionPath(channel, version), StyleSetSchema)
    if (!found) throw new NotFoundError(`Không có style phiên bản ${version}`)
    return found
  }

  private async paletteOf(images: ImageAsset[]): Promise<string[]> {
    return dominantColors(await Promise.all(images.map((a) => readFile(this.store.mediaPath(a.cutoutFile!)))), 8)
  }

  private async versions(channel: string): Promise<number[]> {
    return (await this.store.list(`channels/${channel}/styles`)).flatMap((f) => /^v(\d+)\.json$/.exec(f)?.[1] ?? []).map(Number)
  }

  private path = (channel: string, id: string) => `channels/${channel}/candidates/${id}.json`
  private versionPath = (channel: string, version: number) => `channels/${channel}/styles/v${version}.json`
}
