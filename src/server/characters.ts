import { approvedInUse, approvedNow, stillToRedo } from '../shared/takes.ts'
import { randomInt } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import sharp from 'sharp'
import { CharacterSchema, type AssetStatus, type Character, type Expression, type FaceBox, type ImageAsset, type StyleSet } from '../shared/schema.ts'
import { applySize, mutate, saveAsset } from './assets.ts'
import { partName, tooAlike, type PersonRecipe } from '../shared/paper/person.ts'
import { InvalidError, NotFoundError } from './errors.ts'
import { compositeFace, validateFaceBox } from './images.ts'
import { drawPair, drawPerson, planPerson, savePaper, type PaperRequest } from './paper.ts'
import type { PartService } from './parts.ts'
import type { Job, JobQueue } from './jobs.ts'
import { EXPRESSIONS, SAMPLES, SIZE, characterPrompt, expressionPrompt } from './prompts.ts'
import { slugify, uniqueSlug } from './slug.ts'
import { ConflictError, type Store } from './store.ts'
import { OTHER_STYLE, isPaper, type StyleService } from './styles.ts'

const MAX_SEAM_DIFF = 25
const MAX_OPTIONS = 8
/** Cất mọi biểu cảm trừ của hình gốc `keep`; chọn lại hình gốc của chúng thì chúng lại chờ duyệt. */
const shelve = (c: Character, keep?: string) => {
  for (const e of Object.values(c.expressions).flat()) if (e.baseId !== keep && e.status !== 'rejected') Object.assign(e, { status: 'rejected', shelved: true })
}
const newSeed = () => randomInt(1, 2 ** 47)

export type ReviewTarget = { assetId: string } | { expression: string; index: number }

export class CharacterService {
  constructor(private readonly store: Store, private readonly queue: JobQueue, private readonly styles: StyleService, private readonly parts: PartService) {}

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
        styleVersion: style.version,
      }))
    }
    return jobs
  }

  /** Lắp một phương án từ bộ khung giấy, có hình ngay. `from`: sửa tiếp từ một phương án cũ, giữ mọi món không nhắc tới. */
  async addPaper(slug: string, { from, ...request }: PaperRequest & { from?: string }): Promise<{ asset: ImageAsset; notes: string[] }> {
    const character = await this.get(slug)
    const old = from === undefined ? undefined : character.options.find((o) => o.id === from)
    if (from !== undefined && !old) throw new NotFoundError('Không có phương án này')
    if (old && !old.recipe) throw new InvalidError('Phương án này không lắp từ bộ khung nên không sửa từng món được. Bỏ trống from để lắp mới')
    const others = (await this.list()).filter((c) => c.slug !== slug).flatMap((c) => {
      const recipe = (c.options.find((o) => o.id === c.baseId) ?? c.options.findLast((o) => o.recipe && o.status === 'pending'))?.recipe
      return recipe ? [{ name: c.name, recipe: recipe as unknown as PersonRecipe }] : []
    })
    const mine = character.options.flatMap((o) => (o.recipe ? [o.recipe as unknown as PersonRecipe] : []))
    const about = `${character.name}. ${character.description}`
    const recipe = planPerson(about, request, others.map((o) => o.recipe), mine, old?.recipe as unknown as PersonRecipe | undefined, await this.parts.approved())
    const { picture, notes } = await drawPerson(recipe)
    const style = await this.styles.version(character.channel, character.styleVersion)
    const asset = await savePaper(this.store, this.dir(slug), picture, {
      prompt: `Bộ khung giấy: ${partName(recipe, 'hat')}`, styleVersion: character.styleVersion, recipe, ...(!isPaper(style) && { warning: OTHER_STYLE }),
    })
    await mutate(this.store, this.path(slug), CharacterSchema, (c) => void c.options.push(asset))
    const twins = others.filter((o) => tooAlike(recipe, o.recipe).length).map((o) => o.name)
    return { asset, notes: [...notes, ...(twins.length ? [`Dễ nhầm với ${twins.join(', ')}. Đổi mũ, màu áo hoặc dáng người`] : [])] }
  }

  /** Chuyển sang style khác để vẽ lại. Hình gốc và biểu cảm cũ vẫn dùng trong video cho tới khi bản mới đủ. Trả về false nếu đã theo style đó. */
  async restyle(slug: string, style: StyleSet): Promise<boolean> {
    let changed = false
    await mutate(this.store, this.path(slug), CharacterSchema, (c) => {
      changed = c.styleVersion !== style.version
      if (!changed) return
      if (!c.previous && c.baseId) c.previous = { styleVersion: c.styleVersion, baseId: c.baseId, ...(c.faceBox && { faceBox: c.faceBox }) }
      shelve(c, c.previous?.baseId)
      for (const o of c.options) if (o.id === c.baseId) o.status = 'pending'
      delete c.baseId
      delete c.faceBox
      c.styleVersion = style.version
      const sample = style.samples[slug]
      if (sample && !c.options.some((o) => o.id === sample.id)) c.options.push({ ...sample, status: 'pending', styleVersion: style.version })
    })
    return changed
  }

  /** Thôi đổi style, dùng tiếp bản cũ. */
  async keepPrevious(slug: string): Promise<void> {
    for (let tries = 0; ; tries++) {
      const { previous, rev } = await this.get(slug)
      if (!previous) return
      try {
        await this.chooseBase(slug, previous.baseId, rev)
        return
      } catch (e) {
        // Một hình vừa vẽ xong đúng lúc này: đọc lại rồi làm tiếp.
        if (!(e instanceof ConflictError) || tries >= 5) throw e
      }
    }
  }

  chooseBase(slug: string, assetId: string, rev: number): Promise<Character> {
    return this.change(slug, rev, async (c) => {
      const chosen = c.options.find((o) => o.id === assetId)
      if (!chosen) throw new NotFoundError('Không có phương án này')
      if (!chosen.cutoutFile) throw new InvalidError('Hình này chưa tách được nền nên không dùng được. Hãy vẽ lại.')
      if (c.baseId === assetId) return
      const { previous } = c
      if (!previous && Object.keys(approvedNow(c)).length) {
        throw new InvalidError('Nhân vật này đã duyệt biểu cảm nên không đổi được hình gốc. Hãy tạo nhân vật mới.')
      }
      // Bộ biểu cảm video đang dùng thì để nguyên.
      shelve(c, previous?.baseId)
      for (const e of Object.values(c.expressions).flat()) {
        if (e.baseId === assetId && e.shelved) {
          e.status = 'pending'
          delete e.shelved
        }
      }
      for (const o of c.options) if (o.id === c.baseId) o.status = 'pending'
      chosen.status = 'approved'
      c.baseId = assetId
      c.styleVersion = chosen.styleVersion ?? c.styleVersion
      delete c.faceBox
      if (previous?.baseId === assetId) {
        // Chọn lại hình gốc của bản đang dùng: thôi đổi style.
        c.styleVersion = previous.styleVersion
        if (previous.faceBox) c.faceBox = previous.faceBox
        delete c.previous
        return
      }
      // Bộ khung biết sẵn mặt nằm ở đâu nên không cần khoanh.
      if (chosen.recipe) c.faceBox = (await drawPerson(chosen.recipe as unknown as PersonRecipe)).faceBox
    })
  }

  setSize(slug: string, size: number | null, by: 'owner' | 'agent', rev: number): Promise<Character> {
    return this.change(slug, rev, (c) => applySize(c, size, by))
  }

  setFaceBox(slug: string, box: FaceBox, rev: number): Promise<Character> {
    return this.change(slug, rev, async (c) => {
      if (this.base(c).recipe) throw new InvalidError('Hình lắp từ bộ khung đã có sẵn khung mặt, không cần đặt')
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
    const known = await this.get(slug)
    const kitBase = this.base(known)
    if (kitBase.recipe) return this.addPaperExpression(known, kitBase, name)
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
        styleVersion: style.version,
      }))
    }
    return jobs
  }

  /** Vẽ ngay, không qua hàng đợi. Cùng hình gốc thì ra đúng hình cũ, nên đã có rồi thì không thêm. */
  private async addPaperExpression({ slug, name: who, expressions, styleVersion }: Character, base: ImageAsset, name: string): Promise<Job[]> {
    const have = expressions[name]?.findLast((t) => t.baseId === base.id && t.closed && t.open)
    if (have?.status === 'rejected') throw new InvalidError(`Biểu cảm lắp từ bộ khung vẽ lại vẫn ra hình cũ. Muốn ${who} có nét mặt khác thì đổi mắt hoặc lông mày ở hình gốc`)
    if (have) return []
    const recipe = base.recipe as unknown as PersonRecipe
    const [{ faceBox }, pair] = await Promise.all([drawPerson(recipe), drawPair(recipe, name)])
    const save = (mouth: 'closed' | 'open') => savePaper(this.store, this.dir(slug), pair[mouth], { prompt: `Bộ khung giấy: ${EXPRESSIONS[name]!.name}, miệng ${mouth === 'open' ? 'mở' : 'đóng'}`, styleVersion })
    const [closed, open] = await Promise.all([save('closed'), save('open')])
    await mutate(this.store, this.path(slug), CharacterSchema, (c) => {
      const takes = (c.expressions[name] ??= [])
      if (!takes.some((t) => t.baseId === base.id && t.closed && t.open)) takes.push({ status: 'pending', baseId: base.id, faceBox, closed, open })
    })
    return []
  }

  async receive(job: Job, image: Buffer): Promise<void> {
    if (job.target.kind === 'option') {
      const { character: slug } = job.target
      const styleVersion = job.styleVersion ?? (await this.get(slug)).styleVersion
      const asset = await saveAsset(this.store, this.dir(slug), job, image, { styleVersion })
      await mutate(this.store, this.path(slug), CharacterSchema, (c) => {
        if (!c.options.some((o) => o.id === asset.id)) c.options.push(asset)
      })
    } else if (job.target.kind === 'expression') {
      const { character: slug, expression, mouth, index } = job.target
      const { expressions, ...now } = await this.get(slug)
      const styleVersion = job.styleVersion ?? now.styleVersion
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
      if (c.previous && take.baseId === c.previous.baseId && take.status === 'approved') {
        throw new InvalidError('Biểu cảm này của bản cũ, video đang dùng trong lúc đổi style. Muốn sửa bản cũ thì bấm "Thôi đổi, giữ bản cũ" trước')
      }
      if (status === 'approved') {
        if (!take.closed || !take.open) throw new InvalidError('Biểu cảm này chưa đủ cặp miệng đóng và mở')
        if (!take.closed.cutoutFile || !take.open.cutoutFile) throw new InvalidError('Biểu cảm này chưa tách được nền. Hãy vẽ lại.')
        if (take.baseId !== c.baseId) throw new InvalidError('Biểu cảm này vẽ từ hình gốc cũ')
      }
      take.status = status
      take.note = note
      delete take.shelved
      if (status === 'approved' && c.previous && !stillToRedo(c).length) {
        // Bản mới đã đủ: từ đây video dùng bản mới, cả bộ một lần.
        shelve(c, c.baseId)
        delete c.previous
      }
    })
  }

  async approvedFiles(slug: string): Promise<Record<string, { closed: string; open: string }>> {
    return Object.fromEntries(Object.entries(approvedInUse(await this.get(slug))).map(([name, { closed, open }]) => [name, { closed: closed!.cutoutFile!, open: open!.cutoutFile! }]))
  }

  /** Công thức của hình gốc video đang dùng. Có `expression` thì chỉ khi biểu cảm đó đã duyệt và cũng lắp từ bộ khung. */
  async paperRecipe(slug: string, expression?: string): Promise<PersonRecipe | undefined> {
    const c = await this.get(slug)
    if (expression !== undefined && approvedInUse(c)[expression]?.closed?.workflow !== 'paper') return undefined
    const baseId = c.previous?.baseId ?? c.baseId
    return c.options.find((o) => o.id === baseId)?.recipe as unknown as PersonRecipe | undefined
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
