import { createHash } from 'node:crypto'
import { sameName } from '../shared/names.ts'
import { ArtError } from '../shared/paper/art.ts'
import { GESTURES, GESTURE_PREFIX, OwnGesturesSchema, STILL, gestureSeconds, readGesture, type Gesture, type OwnGesture, type OwnGesturesView } from '../shared/paper/gesture.ts'
import { MANNEQUIN } from '../shared/paper/look.ts'
import type { PersonRecipe } from '../shared/paper/person.ts'
import { PuppetSchema, armsAt, drawPuppet, type Puppet } from '../shared/puppet.ts'
import type { AssetStatus } from '../shared/schema.ts'
import { mutate } from './assets.ts'
import { contextOf, loadSprite, newCanvas } from './canvas.ts'
import type { DrawLine } from './drawLine.ts'
import { InvalidError, NotFoundError } from './errors.ts'
import { drawPuppetSheet } from './paper.ts'
import { uniqueSlug } from './slug.ts'
import { ConflictError, type Store } from './store.ts'
import type { TurnService } from './turns.ts'

const PATH = 'library/gestures.json'
/** Đổi cách chia mảnh hoặc cách vẽ bộ khung thì tăng số này, để bộ rối đã cất được vẽ lại. */
const RIG = 1
/** Như trên, cho riêng bộ rối có chân. */
const LEGS = 2
/** Tấm xem trước: số hình liên tiếp và cỡ mỗi hình. */
const STRIP = { count: 6, width: 260, height: 340 }

export interface GestureInput { frames: unknown; loop?: boolean; item?: boolean; empty?: boolean }
export type NamedGestures = Record<string, { name: string; loop: boolean }>

/** Cử chỉ của tay: có sẵn và tự tạo, và bộ rối tay rời của từng nhân vật, vẽ khi video cần tới. */
export class GestureService {
  constructor(private readonly store: Store, private readonly turns: TurnService, private readonly line: DrawLine) {}

  /** Số liệu của các bộ rối đã đọc: trang hỏi lại vài giây một lần, mà file này không bao giờ đổi. */
  private readonly kept = new Map<string, Puppet>()

  async view(): Promise<OwnGesturesView> {
    const { rev, gestures } = await this.read()
    return { rev, gestures: gestures.filter((g) => !g.removed) }
  }

  /** Những cử chỉ chọn được cho cảnh. */
  async usable(): Promise<NamedGestures> {
    const mine = (await this.view()).gestures.filter((g) => g.status === 'approved')
    return Object.fromEntries([...Object.entries(GESTURES).map(([id, { name, gesture }]) => [id, { name, loop: Boolean(gesture.loop) }] as const), ...mine.map((g) => [g.id, { name: g.name, loop: Boolean(g.loop) }] as const)])
  }

  /** Mọi cử chỉ tự tạo, kể cả đã bỏ, vì cảnh cũ có thể còn dùng. */
  async all(): Promise<Record<string, Gesture>> {
    return Object.fromEntries((await this.read()).gestures.map((g) => [g.id, bare(g)]))
  }

  async add(input: GestureInput & { name: string }): Promise<{ gesture: OwnGesture; image: string }> {
    const name = nameOf(input.name)
    const shape = readGesture(input)
    const image = await this.strip(shape, MANNEQUIN)
    let gesture!: OwnGesture
    await mutate(this.store, PATH, OwnGesturesSchema, ({ gestures }) => {
      unique(gestures, name)
      gesture = { ...shape, id: GESTURE_PREFIX + uniqueSlug(name, gestures.map((g) => g.id.slice(GESTURE_PREFIX.length))), name, status: 'pending', createdAt: new Date().toISOString() }
      gestures.push(gesture)
    }, { rev: 0, gestures: [] })
    return { gesture, image }
  }

  /** Tấm hình các mốc liên tiếp của một cử chỉ đã có (`id`) hoặc chưa lưu, trên người mẫu hay một nhân vật lắp từ bộ khung. */
  async preview({ id, character, ...shape }: Partial<GestureInput> & { id?: string; character?: string }): Promise<{ image: string; seconds: number }> {
    const gesture = id === undefined ? readGesture({ ...shape, frames: shape.frames ?? [] }) : Object.hasOwn(GESTURES, id) ? GESTURES[id]!.gesture : (await this.all())[id]
    if (!gesture) throw new NotFoundError(`Không có cử chỉ "${id}"`)
    const recipe = character === undefined ? MANNEQUIN : await this.turns.recipeOf(character)
    if (!recipe) throw new InvalidError('Nhân vật này chưa có hình gốc lắp từ bộ khung giấy. Bỏ trống character để xem trên người mẫu')
    return { image: await this.strip(gesture, recipe), seconds: gestureSeconds(gesture) }
  }

  review(id: string, status: AssetStatus, rev: number): Promise<OwnGesturesView> {
    return this.change(id, rev, (gesture) => { gesture.status = status })
  }

  edit(id: string, { name, ...shape }: Partial<GestureInput> & { name?: string }, rev: number): Promise<OwnGesturesView> {
    return this.change(id, rev, (gesture, gestures) => {
      if (name !== undefined) {
        gesture.name = nameOf(name)
        unique(gestures.filter((g) => g !== gesture), gesture.name)
      }
      if (Object.values(shape).every((v) => v === undefined)) return
      const { frames, loop, item, empty } = gesture
      const next = readGesture({ frames: shape.frames ?? frames, loop: shape.loop ?? loop, item: shape.item ?? item, empty: shape.empty ?? empty })
      delete gesture.loop
      delete gesture.item
      delete gesture.empty
      Object.assign(gesture, next)
    })
  }

  remove(id: string, rev: number): Promise<OwnGesturesView> {
    return this.change(id, rev, (gesture) => { gesture.removed = true })
  }

  /**
   * Bộ rối của một biểu cảm đã duyệt. Không có khi nhân vật không lắp từ bộ khung (tay dính liền trong ảnh),
   * hoặc khi chưa vẽ xong mà không chờ (`wait`): khi đó người ấy đứng yên tay.
   */
  async puppet(who: string, expression: string, turnId: string | undefined, wait: boolean, legs = false, blink = false): Promise<{ file: string; puppet: Puppet } | undefined> {
    const [recipe, turn] = await Promise.all([this.turns.recipeOf(who, expression), turnId === undefined ? undefined : this.turns.known(turnId)])
    if (!recipe || (turnId !== undefined && !turn)) return undefined
    const key = createHash('sha256').update(JSON.stringify([RIG, recipe, expression, turn, ...(legs ? ['chan', LEGS] : []), ...(blink ? ['mat'] : [])])).digest('hex').slice(0, 24)
    const base = `library/characters/${who}/puppet/${key}`
    // Tờ hình được ghi trước, nên có file số liệu là đã đủ cả hai.
    const have = async () => {
      const puppet = this.kept.get(base) ?? await this.store.read(`${base}.json`, PuppetSchema)
      if (!puppet) return undefined
      this.kept.set(base, puppet)
      return { file: `${base}.png`, puppet }
    }
    const known = await have()
    if (known) return known
    await this.line.draw(base, async () => {
      const { sheet, puppet } = await drawPuppetSheet(recipe, expression, turn, legs, blink)
      await this.store.saveMedia(`${base}.png`, sheet).catch((e) => { if (e.code !== 'EEXIST') throw e })
      await this.store.write(`${base}.json`, puppet, 0)
    }, wait).catch((e) => {
      if (e instanceof ArtError) throw new InvalidError(`Không tách được tay của nhân vật "${who}". ${e.message}`)
      throw e
    })
    return wait ? have() : undefined
  }

  private async strip(gesture: Gesture, recipe: PersonRecipe): Promise<string> {
    const { sheet, puppet } = await drawPuppetSheet(recipe, 'tinh-bo')
    const sprite = await loadSprite(sheet, false)
    const { count, width, height } = STRIP
    const canvas = newCanvas(width * count, height)
    const ctx = contextOf(canvas)
    ctx.fillStyle = '#cfc4a8'
    ctx.fillRect(0, 0, width * count, height)
    const seconds = gestureSeconds(gesture)
    // Lặp thì xem ở vòng thứ hai, khi đã rời hẳn dáng gốc.
    const from = gesture.loop ? seconds : 0
    const zoom = height / 1330
    for (let i = 0; i < count; i++) {
      const t = from + (seconds * (i + 0.5)) / count
      ctx.save()
      ctx.translate((i + 0.5) * width, height * 0.985)
      ctx.scale(zoom, zoom)
      ctx.translate(-420, -1170)
      drawPuppet(ctx, sprite, puppet, armsAt(puppet, [{ id: 'xem', start: 0, duration: 0 }], { xem: gesture }, t, from + seconds * 2), false)
      ctx.restore()
    }
    return (await canvas.encode('png')).toString('base64')
  }

  private async change(id: string, rev: number, edit: (gesture: OwnGesture, gestures: OwnGesture[]) => void): Promise<OwnGesturesView> {
    const doc = await this.read()
    if (doc.rev !== rev) throw new ConflictError()
    const gesture = doc.gestures.find((g) => g.id === id && !g.removed)
    if (!gesture) throw new NotFoundError(Object.hasOwn(GESTURES, id) ? 'Cử chỉ có sẵn không sửa được. Hãy tạo cử chỉ mới từ nó' : `Không có cử chỉ "${id}"`)
    edit(gesture, doc.gestures)
    await this.store.write(PATH, doc, rev)
    return this.view()
  }

  private read = async (): Promise<OwnGesturesView> => (await this.store.read(PATH, OwnGesturesSchema)) ?? { rev: 0, gestures: [] }
}

const bare = ({ frames, loop, item, empty }: OwnGesture): Gesture => ({ frames, ...(loop && { loop }), ...(item && { item }), ...(empty && { empty }) })
function nameOf(name: string): string {
  if (!name.trim()) throw new InvalidError('Cử chỉ cần có tên')
  return name.trim()
}
function unique(gestures: OwnGesture[], name: string): void {
  const names = [...Object.values(GESTURES).map((g) => g.name), ...gestures.filter((g) => !g.removed).map((g) => g.name)]
  if (names.some((n) => sameName(n, name))) throw new InvalidError(`Cử chỉ "${name}" đã có. Đặt tên khác`)
}

/** `inUse`: cử chỉ mà cảnh hoặc khối đang dùng sẵn thì giữ được, dù đã bị bỏ khỏi danh sách. `still`: nhận cả `khong`. */
export function checkGesture(id: string | undefined, usable: NamedGestures, inUse: Set<string | undefined>, still = false): void {
  if (id === undefined || Object.hasOwn(usable, id) || inUse.has(id) || (still && id === STILL)) return
  throw new InvalidError(`Không có cử chỉ "${id}", hoặc nó chưa được duyệt. Chọn một trong: ${[...(still ? [STILL] : []), ...Object.keys(usable)].join(', ')}`)
}
