import { sameName } from '../shared/names.ts'
import type { Look } from '../shared/episode.ts'
import { ITEM_KINDS } from '../shared/schema.ts'
import type { CharacterService } from './characters.ts'
import { InvalidError } from './errors.ts'
import type { Job, JobQueue } from './jobs.ts'
import { awaitsNewLook, isOwn, type LibraryService } from './library.ts'
import { suggestProp } from '../shared/paper/prop.ts'
import type { PartService } from './parts.ts'
import { EXPRESSIONS, SAMPLES } from './prompts.ts'
import type { StoryboardService } from './storyboard.ts'
import { isPaper, type StyleService } from './styles.ts'
import { DEFAULT_CHANNEL } from './channel.ts'

export type DrawSource = 'paper' | 'comfy'
export interface Filled {
  /** Số hình đã có ngay, chờ duyệt. */
  drawn: number
  /** Số lượt đã xếp hàng cho ComfyUI. */
  queued: number
  skipped: { name: string; reason: string }[]
}
const VARIANTS = 2
const DRAWING = 'Đang vẽ'
const CHOOSE = 'Chờ chủ kênh chọn hình gốc, rồi mới vẽ biểu cảm được'
const ACTIVE = ['queued', 'waiting', 'running']
const WAITING = 'Đã có hình, chờ chủ kênh chọn hoặc duyệt'

/** Vẽ hết những thứ storyboard cần mà chưa có. Chỉ vẽ, không chọn và không duyệt thay. */
export class FillService {
  constructor(private readonly board: StoryboardService, private readonly characters: CharacterService, private readonly library: LibraryService, private readonly styles: StyleService, private readonly queue: JobQueue, private readonly parts: PartService) {}

  private last: Promise<unknown> = Promise.resolve()
  private readonly running = new Map<string, Promise<Filled>>()

  /** Mỗi lúc một lượt: bấm lại khi đang vẽ thì chờ chung lượt đó, tập khác thì xếp sau. */
  all(slug: string, source: DrawSource): Promise<Filled> {
    return this.once(`${source} ${slug}`, () => this.fill(slug, source))
  }

  /** Đổi cả tập sang style kênh đang chốt: vẽ lại mọi thứ, còn video dùng hình cũ cho tới khi hình mới được duyệt. */
  restyle(slug: string): Promise<Filled> {
    return this.once(`restyle ${slug}`, () => this.redo(slug))
  }

  /** Thôi đổi style: thứ nào chưa thay xong thì dùng tiếp hình cũ. */
  keepDraft(slug: string): Promise<Look> {
    return this.next(async () => {
      const { characters, items } = await this.cast(slug)
      for (const c of characters) await this.characters.keepPrevious(c.slug)
      for (const x of items) await this.library.keepPrevious(x.kind, x.slug)
      return this.look(slug)
    })
  }

  /** Tập này đang theo style nào, còn bao nhiêu thứ theo style khác và bao nhiêu thứ đang đổi dở. */
  async look(slug: string): Promise<Look> {
    const [style, { characters, items }] = await Promise.all([this.styles.active(DEFAULT_CHANNEL.slug), this.cast(slug)])
    const behind = style ? [...characters, ...items.filter((x) => !isOwn(x))].filter((x) => x.styleVersion !== style.version).length : 0
    return { style: style?.name ?? null, paper: Boolean(style && isPaper(style)), behind, changing: characters.filter((c) => c.previous).length + items.filter(awaitsNewLook).length }
  }

  private async cast(slug: string) {
    const [used, characters, ...items] = await Promise.all([this.board.used(slug), this.characters.list(), ...ITEM_KINDS.map((k) => this.library.list(k))])
    return {
      characters: characters.filter((c) => used.characters.has(c.slug)),
      items: items.flat().filter((x) => used[x.kind].some((name) => sameName(name, x.name))),
    }
  }

  private async redo(slug: string): Promise<Filled> {
    const style = await this.styles.active(DEFAULT_CHANNEL.slug)
    if (!style) throw new InvalidError('Kênh chưa chốt style. Hãy chốt một style ở tab Style trước')
    const look = await this.look(slug)
    if (!look.behind && !look.changing) throw new InvalidError(`Cả tập đã theo style "${style.name}". Muốn đổi thì chốt style khác ở tab Style trước, rồi quay lại đây`)
    const { characters, items } = await this.cast(slug)
    const source: DrawSource = isPaper(style) ? 'paper' : 'comfy'
    const first: Filled = { drawn: 0, queued: 0, skipped: [] }
    const started = new Set<string>()
    const busy = new Set<string>()
    const jobs = this.queue.list().filter((j) => ACTIVE.includes(j.state))
    const change = async (name: string, drawing: boolean, work: () => Promise<void>) => {
      if (drawing) {
        busy.add(name)
        first.skipped.push({ name, reason: 'Đang vẽ dở. Đợi vẽ xong hoặc dừng lại, rồi bấm lại' })
        return
      }
      started.add(name)
      try {
        await work()
      } catch (e) {
        first.skipped.push({ name, reason: e instanceof Error ? e.message : String(e) })
      }
    }
    for (const c of characters.filter((x) => x.styleVersion !== style.version)) {
      await change(c.name, jobs.some((j) => 'character' in j.target && j.target.character === c.slug), async () => {
        if (!(await this.characters.restyle(c.slug, style))) return
        // Lần đổi trước có thể đã vẽ sẵn phương án theo style này.
        const { options } = await this.characters.get(c.slug)
        if (options.some((o) => o.status === 'pending' && o.styleVersion === style.version && o.id !== style.samples[c.slug]?.id)) return
        if (source === 'comfy') first.queued += (await this.characters.generateOptions(c.slug, {})).length
        else for (let i = 0; i < VARIANTS; i++, first.drawn++) await this.characters.addPaper(c.slug, {})
      })
    }
    for (const x of items.filter((i) => i.styleVersion !== style.version)) {
      if (isOwn(x)) first.skipped.push({ name: x.name, reason: 'Hình bạn tự thêm nên giữ nguyên' })
      else await change(x.name, jobs.some((j) => j.target.kind === 'item' && j.target.itemKind === x.kind && j.target.item === x.slug), () => this.library.restyle(x.kind, x.slug, style.version))
    }
    // Phần còn lại giống "vẽ hết": nền, đạo cụ, và biểu cảm của nhân vật đã chọn hình gốc mới.
    const rest = await this.fill(slug, source)
    const skipped = rest.skipped.filter((s) => !busy.has(s.name) && !(started.has(s.name) && [DRAWING, CHOOSE].includes(s.reason)))
    return { drawn: first.drawn + rest.drawn, queued: first.queued + rest.queued, skipped: [...first.skipped, ...skipped] }
  }

  private once(key: string, work: () => Promise<Filled>): Promise<Filled> {
    const going = this.running.get(key)
    if (going) return going
    const run = this.next(work).finally(() => this.running.delete(key))
    this.running.set(key, run)
    return run
  }

  /** Xếp sau việc đang làm, để đổi, giữ và vẽ hết không chen vào nhau. */
  private next<T>(work: () => Promise<T>): Promise<T> {
    const run = this.last.then(work)
    this.last = run.catch(() => undefined)
    return run
  }

  private async fill(slug: string, source: DrawSource): Promise<Filled> {
    const needs = await this.board.needs(slug)
    if (!(await this.styles.active(DEFAULT_CHANNEL.slug))) throw new InvalidError('Kênh chưa chốt style. Hãy chốt một style ở tab Chọn style trước; style giấy xếp lớp có hình ngay, không cần ComfyUI')
    const done: Filled = { drawn: 0, queued: 0, skipped: [] }
    const skip = (name: string, reason: string) => void done.skipped.push({ name, reason })
    const active = this.queue.list().filter((j) => ACTIVE.includes(j.state))
    /** Một món hỏng thì ghi lại rồi vẽ tiếp món sau. */
    const attempt = async (name: string, work: () => Promise<void>) => {
      try {
        await work()
      } catch (e) {
        skip(name, e instanceof Error ? e.message : String(e))
      }
    }
    const queued = (jobs: Job[]) => void (done.queued += jobs.length)

    for (const { slug: who, name, description } of needs.characters) await attempt(name, async () => {
      if (!description?.trim() && !SAMPLES[who]) return skip(name, 'Chưa có mô tả ngoại hình. Nhờ agent bổ sung')
      // Có thể vừa được tạo tay trong lúc đang vẽ.
      if ((await this.characters.list()).some((c) => c.slug === who)) return skip(name, WAITING)
      const made = await this.characters.create(DEFAULT_CHANNEL.slug, { name, description })
      if (source === 'comfy') queued(await this.characters.generateOptions(made.slug, {}))
      else for (let i = 0; i < VARIANTS; i++, done.drawn++) await this.characters.addPaper(made.slug, {})
    })

    const waiting = new Set<string>()
    for (const { character, expression } of needs.expressions) await attempt(`${character}: ${EXPRESSIONS[expression]?.name ?? expression}`, async () => {
      const c = await this.characters.get(character)
      const base = c.options.find((o) => o.id === c.baseId)
      if (!base) {
        if (waiting.has(character)) return
        waiting.add(character)
        const drawing = active.some((j) => j.target.kind === 'option' && j.target.character === character)
        if (c.options.some((o) => o.status === 'pending' && o.styleVersion === c.styleVersion) || drawing) skip(c.name, drawing ? DRAWING : CHOOSE)
        else if (source === 'comfy') queued(await this.characters.generateOptions(character, {}))
        else for (let i = 0; i < VARIANTS; i++, done.drawn++) await this.characters.addPaper(character, {})
        return
      }
      const label = `${c.name}: ${EXPRESSIONS[expression]?.name ?? expression}`
      const last = c.expressions[expression]?.findLast((t) => t.baseId === c.baseId)
      if (last?.closed && last.open && last.status === 'pending') skip(label, WAITING)
      else if (base.recipe) {
        if (last) skip(label, 'Đã bị trả lại. Đổi mắt hoặc lông mày ở hình gốc rồi vẽ lại')
        else {
          await this.characters.generateExpression(character, expression, {})
          done.drawn++
        }
      } else if (source === 'paper') skip(label, 'Hình gốc vẽ bằng ComfyUI, nên biểu cảm cũng phải vẽ bằng ComfyUI')
      else if (!c.faceBox) skip(label, 'Chưa khoanh khung mặt')
      else if (active.some((j) => j.target.kind === 'expression' && j.target.character === character && j.target.expression === expression)) skip(label, DRAWING)
      else queued(await this.characters.generateExpression(character, expression, {}))
    })

    for (const kind of ITEM_KINDS) {
      for (const { description: name } of kind === 'background' ? needs.backgrounds : needs.props) await attempt(name, async () => {
        const item = (await this.library.list(kind)).find((x) => sameName(x.name, name)) ?? await this.library.create(DEFAULT_CHANNEL.slug, kind, { name, description: name })
        if (item.options.some((o) => o.status === 'pending' && o.styleVersion === item.styleVersion)) skip(name, WAITING)
        else if (active.some((j) => j.target.kind === 'item' && j.target.itemKind === kind && j.target.item === item.slug)) skip(name, DRAWING)
        else if (source === 'comfy') queued(await this.library.draw(kind, item.slug, {}))
        else if (kind === 'prop' && item.options.some((o) => o.recipe && o.status === 'rejected')) skip(name, 'Hình của bộ khung đã bị loại. Đổi màu hoặc chọn món khác ở tab Kho, nhờ agent vẽ riêng, hoặc dùng ComfyUI')
        else if (kind === 'prop' && !suggestProp(item.name, item.description, await this.parts.approved())) skip(name, 'Bộ khung chưa có món này. Nhờ agent vẽ riêng (draw_paper_item), hoặc dùng ComfyUI')
        else for (let i = 0; i < (kind === 'background' ? VARIANTS : 1); i++, done.drawn++) await this.library.addPaper(kind, item.slug, {})
      })
    }
    return done
  }
}
