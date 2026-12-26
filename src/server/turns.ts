import { createHash } from 'node:crypto'
import sharp from 'sharp'
import { sameName } from '../shared/names.ts'
import { ArtError } from '../shared/paper/art.ts'
import { MOODS } from '../shared/paper/face.ts'
import { MANNEQUIN } from '../shared/paper/look.ts'
import { hasMood, type PersonRecipe } from '../shared/paper/person.ts'
import { OwnTurnsSchema, TURNS, TURN_PREFIX, readTurn, type OwnTurn, type OwnTurnsView, type Turn } from '../shared/paper/turn.ts'
import { FRONT } from '../shared/timeline.ts'
import type { AssetStatus } from '../shared/schema.ts'
import { mutate } from './assets.ts'
import type { CharacterService } from './characters.ts'
import { InvalidError, NotFoundError } from './errors.ts'
import { drawPair, drawPerson } from './paper.ts'
import type { PartService } from './parts.ts'
import { uniqueSlug } from './slug.ts'
import { ConflictError, type Store } from './store.ts'

const PATH = 'library/turns.json'
/** Đổi cách quay trong `turned.ts` thì tăng số này, để hình đã cất được vẽ lại. */
const ENGINE = 1
const LOOK = 768

export interface TurnInput { angle: number; move?: Record<string, readonly number[]> }
export type NamedTurns = Record<string, { name: string; turn: Turn }>
type Pair = { closed: string; open: string }

/** Kiểu quay mặt: có sẵn và tự tạo, và hình quay của từng nhân vật, vẽ khi video cần tới. */
export class TurnService {
  constructor(private readonly store: Store, private readonly characters: CharacterService, private readonly parts: PartService) {}

  private readonly drawing = new Map<string, Promise<void>>()
  /** Mở một tập lớn lần đầu cần hàng chục hình: vẽ lần lượt để trang không bị đứng, việc có người chờ thì làm trước. */
  private readonly line: { place: string; run: () => Promise<void> }[] = []
  private busy = false

  private queued(place: string, work: () => Promise<void>): Promise<void> {
    return new Promise((done, fail) => {
      this.line.push({ place, run: () => work().then(done, fail) })
      void this.next()
    })
  }
  private async next(): Promise<void> {
    if (this.busy) return
    this.busy = true
    for (let job = this.line.shift(); job; job = this.line.shift()) await job.run()
    this.busy = false
  }
  private hurry(place: string): void {
    const at = this.line.findIndex((j) => j.place === place)
    if (at > 0) this.line.unshift(...this.line.splice(at, 1))
  }

  async view(): Promise<OwnTurnsView> {
    const { rev, turns } = await this.read()
    return { rev, turns: turns.filter((t) => !t.removed) }
  }

  /** Những kiểu chọn được cho cảnh. */
  async usable(): Promise<NamedTurns> {
    const mine = (await this.view()).turns.filter((t) => t.status === 'approved')
    return { ...TURNS, ...Object.fromEntries(mine.map((t) => [t.id, { name: t.name, turn: bare(t) }])) }
  }

  /** Kể cả kiểu đã bỏ, vì cảnh cũ có thể còn dùng. */
  async known(id: string): Promise<Turn | undefined> {
    if (Object.hasOwn(TURNS, id)) return TURNS[id]!.turn
    const mine = (await this.read()).turns.find((t) => t.id === id)
    return mine && bare(mine)
  }

  async add(input: TurnInput & { name: string }): Promise<{ turn: OwnTurn; image: string }> {
    const name = nameOf(input.name)
    const shape = readTurn(input)
    const image = await this.picture(shape)
    let turn!: OwnTurn
    await mutate(this.store, PATH, OwnTurnsSchema, ({ turns }) => {
      unique(turns, name)
      turn = { ...shape, id: TURN_PREFIX + uniqueSlug(name, turns.map((t) => t.id.slice(TURN_PREFIX.length))), name, status: 'pending', createdAt: new Date().toISOString() }
      turns.push(turn)
    }, { rev: 0, turns: [] })
    return { turn, image }
  }

  /** Xem một kiểu, hoặc thử một kiểu chưa lưu, trên người mẫu hay trên một nhân vật lắp từ bộ khung. */
  async preview({ id, character, mood = 'tinh-bo', ...shape }: Partial<TurnInput> & { id?: string; character?: string; mood?: string }): Promise<{ image: string }> {
    if (!hasMood(mood)) throw new InvalidError(`Không có biểu cảm "${mood}". Chọn một trong: ${Object.keys(MOODS).join(', ')}`)
    const turn = id === undefined ? readTurn({ angle: NaN, ...shape }) : await this.known(id)
    if (!turn) throw new NotFoundError(`Không có kiểu quay "${id}"`)
    let recipe = MANNEQUIN
    if (character !== undefined) {
      const found = await this.characters.paperRecipe(character)
      if (!found) throw new InvalidError('Nhân vật này chưa có hình gốc lắp từ bộ khung giấy. Bỏ trống character để xem trên người mẫu')
      recipe = await this.dressed(found)
    }
    return { image: await this.picture(turn, recipe, mood) }
  }

  review(id: string, status: AssetStatus, rev: number): Promise<OwnTurnsView> {
    return this.change(id, rev, (turn) => { turn.status = status })
  }

  edit(id: string, { name, ...shape }: Partial<TurnInput> & { name?: string }, rev: number): Promise<OwnTurnsView> {
    return this.change(id, rev, (turn, turns) => {
      if (name !== undefined) {
        turn.name = nameOf(name)
        unique(turns.filter((t) => t !== turn), turn.name)
      }
      if (shape.angle === undefined && shape.move === undefined) return
      const next = readTurn({ angle: shape.angle ?? turn.angle, move: shape.move ?? turn.move })
      delete turn.move
      Object.assign(turn, next)
    })
  }

  remove(id: string, rev: number): Promise<OwnTurnsView> {
    return this.change(id, rev, (turn) => { turn.removed = true })
  }

  /**
   * Hình quay của một biểu cảm đã duyệt. Không có khi nhân vật không lắp từ bộ khung (hình ComfyUI vốn đã vẽ hơi quay),
   * hoặc khi chưa vẽ xong mà không chờ (`wait`): khi đó dùng tạm hình nhìn thẳng.
   */
  async files(who: string, expression: string, id: string, wait: boolean): Promise<Pair | undefined> {
    const [turn, found] = await Promise.all([this.known(id), this.characters.paperRecipe(who, expression)])
    if (!turn || !found) return undefined
    const recipe = await this.dressed(found)
    const key = createHash('sha256').update(JSON.stringify([ENGINE, recipe, expression, turn])).digest('hex').slice(0, 24)
    const file = (mouth: string) => `library/characters/${who}/turned/${key}.${mouth}.png`
    const pair = { closed: file('closed'), open: file('open') }
    const have = await this.store.list(`library/characters/${who}/turned`)
    if (have.includes(`${key}.closed.png`) && have.includes(`${key}.open.png`)) return pair
    const place = `${who}/${key}`
    let made = this.drawing.get(place)
    if (!made) {
      made = this.queued(place, () => this.draw(recipe, expression, turn, pair)).finally(() => this.drawing.delete(place))
      this.drawing.set(place, made)
      // Trang không chờ: lỗi sẽ hiện ra ở lần xuất hoặc chụp khung, là lúc có người chờ.
      made.catch(() => {})
    }
    if (!wait) return undefined
    this.hurry(place)
    await made.catch((e) => {
      if (e instanceof ArtError) throw new InvalidError(`Không vẽ được hình quay mặt của nhân vật "${who}". ${e.message}`)
      throw e
    })
    return pair
  }

  private async draw(recipe: PersonRecipe, mood: string, turn: Turn, pair: Pair): Promise<void> {
    const pictures = await drawPair(recipe, mood, turn)
    for (const mouth of ['closed', 'open'] as const) {
      // Lần trước tắt máy giữa chừng thì một trong hai file đã có, và nó giống hệt.
      await this.store.saveMedia(pair[mouth], pictures[mouth].cutout).catch((e) => { if (e.code !== 'EEXIST') throw e })
    }
  }

  /** Công thức giữ bản vẽ của lúc lắp hình; hình nhìn từ bên có thể được thêm về sau nên lấy bản mới nhất trong kho. */
  private async dressed(recipe: PersonRecipe): Promise<PersonRecipe> {
    if (!recipe.own) return recipe
    const sides = await this.parts.sides()
    const own = Object.fromEntries(Object.entries(recipe.own).map(([id, { side, ...art }]) => {
      const now = sides.has(id) ? sides.get(id) : side
      return [id, { ...art, ...(now && { side: now }) }]
    }))
    return { ...recipe, own }
  }

  private async picture(turn: Turn, recipe = MANNEQUIN, mood = 'tinh-bo'): Promise<string> {
    const { picture } = await drawPerson(recipe, mood, 'closed', turn)
    return (await sharp(picture.cutout).flatten({ background: '#cfc4a8' }).resize(LOOK, LOOK, { fit: 'inside' }).png().toBuffer()).toString('base64')
  }

  private async change(id: string, rev: number, edit: (turn: OwnTurn, turns: OwnTurn[]) => void): Promise<OwnTurnsView> {
    const doc = await this.read()
    if (doc.rev !== rev) throw new ConflictError()
    const turn = doc.turns.find((t) => t.id === id && !t.removed)
    if (!turn) throw new NotFoundError(Object.hasOwn(TURNS, id) ? 'Kiểu quay có sẵn không sửa được. Hãy tạo kiểu mới từ nó' : `Không có kiểu quay "${id}"`)
    edit(turn, doc.turns)
    await this.store.write(PATH, doc, rev)
    return this.view()
  }

  private read = async (): Promise<OwnTurnsView> => (await this.store.read(PATH, OwnTurnsSchema)) ?? { rev: 0, turns: [] }
}

const bare = ({ angle, move }: OwnTurn): Turn => ({ angle, ...(move && { move }) })
function nameOf(name: string): string {
  if (!name.trim()) throw new InvalidError('Kiểu quay cần có tên')
  return name.trim()
}
function unique(turns: OwnTurn[], name: string): void {
  const names = [...Object.values(TURNS).map((t) => t.name), ...turns.filter((t) => !t.removed).map((t) => t.name)]
  if (names.some((n) => sameName(n, name))) throw new InvalidError(`Kiểu quay "${name}" đã có. Đặt tên khác`)
}

/** `inUse`: kiểu mà cảnh hoặc khối đang dùng sẵn thì giữ được, dù đã bị bỏ khỏi danh sách. */
export function checkTurn(id: string | undefined, usable: NamedTurns, inUse: Set<string | undefined>, front = false): void {
  if (id === undefined || Object.hasOwn(usable, id) || inUse.has(id) || (front && id === FRONT)) return
  throw new InvalidError(`Không có kiểu quay "${id}", hoặc nó chưa được duyệt. Chọn một trong: ${[...(front ? [FRONT] : []), ...Object.keys(usable)].join(', ')}`)
}
