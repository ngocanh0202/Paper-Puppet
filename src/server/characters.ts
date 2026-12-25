import { randomInt } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import sharp from 'sharp'
import { CharacterSchema, type AssetStatus, type Character, type Expression, type FaceBox } from '../shared/schema.ts'
import { mutate, saveAsset } from './assets.ts'
import { InvalidError, NotFoundError } from './errors.ts'
import { compositeFace, validateFaceBox } from './images.ts'
import type { Job, JobQueue } from './jobs.ts'
import { EXPRESSIONS, SAMPLES, SIZE, characterPrompt, expressionPrompt } from './prompts.ts'
import { slugify, uniqueSlug } from './slug.ts'
import { ConflictError, type Store } from './store.ts'
import type { StyleService } from './styles.ts'

const MAX_SEAM_DIFF = 25
const MAX_OPTIONS = 8
const newSeed = () => randomInt(1, 2 ** 47)

export type ReviewTarget = { assetId: string } | { expression: string; index: number }

export class CharacterService {
  constructor(private readonly store: Store, private readonly queue: JobQueue, private readonly styles: StyleService) {}

  async create(channel: string, input: { name: string; description?: string }): Promise<Character> {
    const style = await this.styles.active(channel)
    if (!style) throw new InvalidError('Kênh chưa chốt style. Hãy chọn style trước khi tạo nhân vật.')
    const sampleSlug = slugify(input.name)
    const sample = style.samples[sampleSlug]
    const description = input.description?.trim() || SAMPLES[sampleSlug]?.description
    if (!description) throw new InvalidError('Nhân vật mới cần có mô tả')
    const slug = uniqueSlug(input.name, await this.store.list('library/characters'))
    return this.store.write<Character>(this.path(slug), {
      rev: 0, channel, slug, name: input.name, description, styleVersion: style.version,
      options: sample ? [{ ...sample, status: 'pending', styleVersion: style.version }] : [], expressions: {},
    }, 0)
  }

  async list(): Promise<Character[]> {
    const found = await Promise.all((await this.store.list('library/characters')).map(async (slug) =>
      existsSync(this.store.mediaPath(this.path(slug))) ? [await this.get(slug)] : []))
    return found.flat()
  }

  async get(slug: string): Promise<Character> {
    const found = await this.store.read(this.path(slug), CharacterSchema)
    if (!found) throw new NotFoundError(`Không có nhân vật "${slug}"`)
    return found
  }

  async generateOptions(slug: string, { note, count = 4 }: { note?: string; count?: number }): Promise<Job[]> {
    if (!Number.isInteger(count) || count < 1 || count > MAX_OPTIONS) throw new InvalidError(`Số phương án phải từ 1 đến ${MAX_OPTIONS}`)
    const character = await this.get(slug)
    const style = await this.styles.version(character.channel, character.styleVersion)
    const jobs: Job[] = []
    for (let i = 0; i < count; i++) {
      jobs.push(await this.queue.add({
        workflow: style.workflows.edit,
        params: { prompt: characterPrompt(style.prompt, character.description, true, note), seed: newSeed(), ...SIZE, refs: [] },
        refFiles: style.refs,
        target: { kind: 'option', character: slug },
      }))
    }
    return jobs
  }

  chooseBase(slug: string, assetId: string, rev: number): Promise<Character> {
    return this.change(slug, rev, (c) => {
      const chosen = c.options.find((o) => o.id === assetId)
      if (!chosen) throw new NotFoundError('Không có phương án này')
      if (!chosen.cutoutFile) throw new InvalidError('Hình này chưa tách được nền nên không dùng được. Hãy vẽ lại.')
      if (c.baseId === assetId) return
      const drawn = Object.values(c.expressions).flat()
      if (drawn.some((e) => e.status === 'approved')) {
        throw new InvalidError('Nhân vật này đã duyệt biểu cảm nên không đổi được hình gốc. Hãy tạo nhân vật mới.')
      }
      for (const e of drawn) e.status = 'rejected'
      for (const o of c.options) if (o.id === c.baseId) o.status = 'pending'
      chosen.status = 'approved'
      c.baseId = assetId
      delete c.faceBox
    })
  }

  setFaceBox(slug: string, box: FaceBox, rev: number): Promise<Character> {
    return this.change(slug, rev, async (c) => {
      const { width, height } = await sharp(await this.readBase(c)).metadata()
      try {
        validateFaceBox(box, width, height)
      } catch (e) {
        throw new InvalidError((e as Error).message)
      }
      c.faceBox = box
    })
  }

  async generateExpression(slug: string, name: string, { note }: { note?: string }): Promise<Job[]> {
    if (!Object.hasOwn(EXPRESSIONS, name)) throw new InvalidError(`Không có biểu cảm "${name}". Chọn một trong: ${Object.keys(EXPRESSIONS).join(', ')}`)
    let index = 0
    const character = await mutate(this.store, this.path(slug), CharacterSchema, (c) => {
      const base = this.base(c)
      if (!c.faceBox) throw new InvalidError(`Chưa đặt khung mặt cho ${c.name} trên hình ${base.id}`)
      const takes = (c.expressions[name] ??= [])
      index = takes.push({ status: 'pending', baseId: base.id, faceBox: c.faceBox, ...(note && { note }) }) - 1
    })
    const style = await this.styles.version(character.channel, character.styleVersion)
    const { width, height } = await sharp(await this.readBase(character)).metadata()
    const seed = newSeed()
    const jobs: Job[] = []
    for (const mouth of ['closed', 'open'] as const) {
      jobs.push(await this.queue.add({
        workflow: style.workflows.edit,
        params: { prompt: expressionPrompt(name, mouth, note), seed, width, height, refs: [] },
        refFiles: [this.base(character).file],
        target: { kind: 'expression', character: slug, expression: name, mouth, index },
      }))
    }
    return jobs
  }

  async receive(job: Job, image: Buffer): Promise<void> {
    if (job.target.kind === 'option') {
      const { character: slug } = job.target
      const { styleVersion } = await this.get(slug)
      const asset = await saveAsset(this.store, this.dir(slug), job, image, { styleVersion })
      await mutate(this.store, this.path(slug), CharacterSchema, (c) => {
        if (!c.options.some((o) => o.id === asset.id)) c.options.push(asset)
      })
    } else if (job.target.kind === 'expression') {
      const { character: slug, expression, mouth, index } = job.target
      const { styleVersion, expressions } = await this.get(slug)
      const { faceBox } = this.take({ expressions }, expression, index)
      const base = await readFile(this.store.mediaPath(job.refFiles[0]!))
      const { image: merged, seamDiff } = await compositeFace(base, image, faceBox)
      const warning = seamDiff > MAX_SEAM_DIFF ? 'Mặt có thể bị lệch, xem kỹ mép' : undefined
      const asset = await saveAsset(this.store, this.dir(slug), job, merged, { styleVersion, warning })
      await mutate(this.store, this.path(slug), CharacterSchema, (c) => void (this.take(c, expression, index)[mouth] = asset))
    }
  }

  review(slug: string, target: ReviewTarget, status: AssetStatus, note: string | undefined, rev: number): Promise<Character> {
    return this.change(slug, rev, (c) => {
      if ('assetId' in target) {
        const option = c.options.find((o) => o.id === target.assetId)
        if (!option) throw new NotFoundError('Không có phương án này')
        if (status === 'approved') throw new InvalidError('Muốn duyệt một phương án, hãy chọn nó làm hình gốc')
        if (option.id === c.baseId) throw new InvalidError('Đây đang là hình gốc. Hãy chọn hình gốc khác trước.')
        Object.assign(option, { status, note })
        return
      }
      const take = this.take(c, target.expression, target.index)
      if (status === 'approved') {
        if (!take.closed || !take.open) throw new InvalidError('Biểu cảm này chưa đủ cặp miệng đóng và mở')
        if (!take.closed.cutoutFile || !take.open.cutoutFile) throw new InvalidError('Biểu cảm này chưa tách được nền. Hãy vẽ lại.')
        if (take.baseId !== c.baseId) throw new InvalidError('Biểu cảm này vẽ từ hình gốc cũ')
      }
      take.status = status
      take.note = note
    })
  }

  async approvedFiles(slug: string): Promise<Record<string, { closed: string; open: string }>> {
    const { expressions } = await this.get(slug)
    return Object.fromEntries(Object.entries(expressions).flatMap(([name, takes]) => {
      const take = takes.findLast((t) => t.status === 'approved')
      return take ? [[name, { closed: take.closed!.cutoutFile!, open: take.open!.cutoutFile! }]] : []
    }))
  }

  private async change(slug: string, rev: number, edit: (c: Character) => void | Promise<void>): Promise<Character> {
    const character = await this.get(slug)
    if (character.rev !== rev) throw new ConflictError()
    await edit(character)
    return this.store.write(this.path(slug), character, rev)
  }

  private base(c: Character) {
    const base = c.options.find((o) => o.id === c.baseId)
    if (!base) throw new InvalidError(`Chưa chọn hình gốc cho ${c.name}`)
    return base
  }

  private readBase(c: Character): Promise<Buffer> {
    return readFile(this.store.mediaPath(this.base(c).file))
  }

  private take(c: Pick<Character, 'expressions'>, name: string, index: number): Expression {
    const take = c.expressions[name]?.[index]
    if (!take) throw new NotFoundError('Không có lượt vẽ biểu cảm này')
    return take
  }

  private dir = (slug: string) => `library/characters/${slug}`
  private path = (slug: string) => `${this.dir(slug)}/character.json`
}
