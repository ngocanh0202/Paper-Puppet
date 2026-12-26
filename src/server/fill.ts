import { sameName } from '../shared/names.ts'
import { ITEM_KINDS } from '../shared/schema.ts'
import type { CharacterService } from './characters.ts'
import { InvalidError } from './errors.ts'
import type { Job, JobQueue } from './jobs.ts'
import type { LibraryService } from './library.ts'
import { suggestProp } from '../shared/paper/prop.ts'
import { EXPRESSIONS, SAMPLES } from './prompts.ts'
import type { StoryboardService } from './storyboard.ts'
import type { StyleService } from './styles.ts'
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
const WAITING = 'Đã có hình, chờ chủ kênh chọn hoặc duyệt'

/** Vẽ hết những thứ storyboard cần mà chưa có. Chỉ vẽ, không chọn và không duyệt thay. */
export class FillService {
  constructor(private readonly board: StoryboardService, private readonly characters: CharacterService, private readonly library: LibraryService, private readonly styles: StyleService, private readonly queue: JobQueue) {}

  private last: Promise<unknown> = Promise.resolve()
  private readonly running = new Map<string, Promise<Filled>>()

  /** Mỗi lúc một lượt: bấm lại khi đang vẽ thì chờ chung lượt đó, tập khác thì xếp sau. */
  all(slug: string, source: DrawSource): Promise<Filled> {
    const key = `${source} ${slug}`
    const going = this.running.get(key)
    if (going) return going
    const run = this.last.then(() => this.fill(slug, source)).finally(() => this.running.delete(key))
    this.running.set(key, run)
    this.last = run.catch(() => undefined)
    return run
  }

  private async fill(slug: string, source: DrawSource): Promise<Filled> {
    const needs = await this.board.needs(slug)
    if (!(await this.styles.active(DEFAULT_CHANNEL.slug))) throw new InvalidError('Kênh chưa chốt style. Hãy chốt một style ở tab Chọn style trước; style giấy xếp lớp có hình ngay, không cần ComfyUI')
    const done: Filled = { drawn: 0, queued: 0, skipped: [] }
    const skip = (name: string, reason: string) => void done.skipped.push({ name, reason })
    const active = this.queue.list().filter((j) => ['queued', 'waiting', 'running'].includes(j.state))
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
        if (c.options.some((o) => o.status === 'pending') || drawing) skip(c.name, drawing ? 'Đang vẽ' : 'Chờ chủ kênh chọn hình gốc, rồi mới vẽ biểu cảm được')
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
      else if (active.some((j) => j.target.kind === 'expression' && j.target.character === character && j.target.expression === expression)) skip(label, 'Đang vẽ')
      else queued(await this.characters.generateExpression(character, expression, {}))
    })

    for (const kind of ITEM_KINDS) {
      for (const { description: name } of kind === 'background' ? needs.backgrounds : needs.props) await attempt(name, async () => {
        const item = (await this.library.list(kind)).find((x) => sameName(x.name, name)) ?? await this.library.create(DEFAULT_CHANNEL.slug, kind, { name, description: name })
        if (item.options.some((o) => o.status === 'pending')) skip(name, WAITING)
        else if (active.some((j) => j.target.kind === 'item' && j.target.itemKind === kind && j.target.item === item.slug)) skip(name, 'Đang vẽ')
        else if (source === 'comfy') queued(await this.library.draw(kind, item.slug, {}))
        else if (kind === 'prop' && item.options.some((o) => o.recipe && o.status === 'rejected')) skip(name, 'Hình của bộ khung đã bị loại. Đổi màu hoặc chọn món khác ở tab Kho, nhờ agent vẽ riêng, hoặc dùng ComfyUI')
        else if (kind === 'prop' && !suggestProp(item.name, item.description)) skip(name, 'Bộ khung chưa có món này. Nhờ agent vẽ riêng (draw_paper_item), hoặc dùng ComfyUI')
        else for (let i = 0; i < (kind === 'background' ? VARIANTS : 1); i++, done.drawn++) await this.library.addPaper(kind, item.slug, {})
      })
    }
    return done
  }
}
