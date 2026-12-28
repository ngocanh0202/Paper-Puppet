import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { z } from 'zod'
import { hasMood, likeness, readPerson, suggestPerson, tooAlike, type PersonInput, type PersonLayers, type PersonRecipe } from '../shared/paper/person.ts'
import { MOODS } from '../shared/paper/face.ts'
import { PROP_VIEW, propSvg, readProp, suggestProp, type PropRecipe } from '../shared/paper/prop.ts'
import { SCENE_VIEW, isIndoors, readScene, sceneSvg, suggestScene, type SceneInput, type SceneLayer, type SceneRecipe } from '../shared/paper/scene.ts'
import { FLAME_SHAPES, flameKey, hasFlame, withFlame } from '../shared/flame.ts'
import { GAIT_PIECES, type GaitPiece } from '../shared/gait.ts'
import { OwnsSchema, type Owns } from '../shared/paper/own.ts'
import { GRAIN, hash, svg } from '../shared/paper/paint.ts'
import type { Turn } from '../shared/paper/turn.ts'
import { layersFor } from '../shared/paper/turned.ts'
import { puppetParts, type Puppet } from '../shared/puppet.ts'
import type { FaceBox, ImageAsset, ItemKind } from '../shared/schema.ts'
import { InvalidError } from './errors.ts'
import { paperGrain } from './grain.ts'
import { KEY } from './images.ts'
import { ITEM_SIZE, SIZE } from './prompts.ts'
import type { Store } from './store.ts'

/** Bóng ngoài cùng của tờ giấy nhạt hơn mức này. Bỏ đi, vì lúc dựng video nhân vật đã có bóng riêng. */
const SHADOW = 0.66
const FACE_MARGIN = 14
const MIN_SOLID = 0.002
const VARIETY = 24

/** Dạng của phần gửi lên; tên món và màu do bộ khung tự kiểm tra để báo lỗi rõ hơn. */
const PersonShape = z.looseObject({ extras: z.array(z.object({ at: z.string(), svg: z.string() })).optional(), own: OwnsSchema.optional() })
const SceneShape = z.looseObject({
  own: OwnsSchema.optional(), clouds: z.number().optional(), seed: z.number().optional(), svg: z.string().optional(),
  things: z.array(z.object({ what: z.string(), x: z.number().optional(), y: z.number().optional(), size: z.number().optional(), flip: z.boolean().optional(), color: z.string().optional() })).optional(),
})
const PropShape = z.looseObject({ thing: z.string().optional(), color: z.string().optional(), trim: z.string().optional(), svg: z.string().optional(), own: OwnsSchema.optional() })

export interface Picture { file: Buffer; cutout?: Buffer }
export type PaperKind = 'person' | 'scene' | 'prop'
/** `recipe` chỉ cần ghi món muốn chọn. `seed` đổi các món không nói tới. */
export interface PaperRequest { recipe?: object; seed?: number }
type Size = { width: number; height: number }

/** Vẽ hình dùng chung các luồng với việc đọc ghi file, nên chừa chỗ để trang không bị đứng. */
const MAX_AT_ONCE = 2
let running = 0
const line: (() => void)[] = []
async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  if (running >= MAX_AT_ONCE) await new Promise<void>((go) => line.push(go))
  else running++
  try {
    return await work()
  } finally {
    const next = line.shift()
    if (next) next()
    else running--
  }
}
const render = (source: string) => inTurn(() => sharp(Buffer.from(source)).png().toBuffer())
const renderRaw = (source: string) => inTurn(() => sharp(Buffer.from(source)).ensureAlpha().raw().toBuffer())
interface Layer { input: Buffer; left: number; top: number }
const stack = async (layers: Layer[], { width, height }: Size) => sharp({ create: { width, height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite(layers).raw().toBuffer()

/** Bỏ bóng mờ ngoài cùng, kèm nhận xét về chỗ có thể hỏng. */
async function cut(raw: Buffer, { width, height }: Size): Promise<{ picture: Required<Picture>; notes: string[] }> {
  let solid = 0
  let touching = 0
  let [top, bottom, left, right] = [height, 0, width, 0]
  for (let i = 0; i < width * height; i++) {
    const at = i * 4
    const alpha = Math.max(0, (raw[at + 3]! / 255 - SHADOW) / (1 - SHADOW))
    if (alpha === 0) {
      raw.fill(0, at, at + 4)
      continue
    }
    raw[at + 3] = Math.round(alpha * 255)
    if (alpha < 0.5) continue
    solid++
    const [x, y] = [i % width, Math.floor(i / width)]
    if (x < 2 || y < 2 || x >= width - 2 || y >= height - 2) touching++
    top = Math.min(top, y); bottom = Math.max(bottom, y); left = Math.min(left, x); right = Math.max(right, x)
  }
  if (solid < width * height * MIN_SOLID) throw new InvalidError('Vẽ xong không thấy gì trong khung. Xem lại tọa độ và màu của hình tự vẽ')
  const notes: string[] = []
  if (touching > 4) notes.push('Hình bị cắt ở mép khung. Thu nhỏ hoặc dời món tự vẽ vào trong')
  if (Math.max((bottom - top) / height, (right - left) / width) < 0.3) notes.push('Hình rất nhỏ so với khung. Phóng to lên cho rõ nét')
  const image = sharp(raw, { raw: { width, height, channels: 4 } })
  const [cutout, file] = await Promise.all([image.clone().png().toBuffer(), image.clone().flatten({ background: KEY }).png().toBuffer()])
  return { picture: { file, cutout }, notes }
}

interface Body { layers: PersonLayers; under: Buffer; over: Buffer }
const bodies = new Map<string, Promise<Body>>()
/** Thân và mũ vẽ một lần cho mỗi công thức, mọi biểu cảm dùng lại, nên thân giống nhau từng pixel. */
function bodyOf(recipe: PersonRecipe, turn?: Turn): Promise<Body> {
  const key = JSON.stringify([Object.entries(recipe).sort(([a], [b]) => (a < b ? -1 : 1)), turn])
  const known = bodies.get(key)
  if (known) return known
  const layers = layersFor(recipe, turn)
  const made = Promise.all([layers.under, layers.over].map((body) => render(svg(layers.view, SIZE.width, SIZE.height, body, null))))
    .then(([under, over]) => ({ layers, under: under!, over: over! }))
  bodies.set(key, made)
  made.catch(() => bodies.delete(key))
  if (bodies.size > 4) bodies.delete(bodies.keys().next().value!)
  return made
}

export async function drawPerson(recipe: PersonRecipe, mood = 'tinh-bo', mouth: 'closed' | 'open' = 'closed', turn?: Turn) {
  const { layers, under, over } = await bodyOf(recipe, turn)
  const { view, faceArea: a } = layers
  const scale = SIZE.width / view.w
  const x = Math.floor((a.x - FACE_MARGIN - view.x) * scale)
  const y = Math.floor((a.y - FACE_MARGIN - view.y) * scale)
  const faceBox: FaceBox = { x, y, w: Math.ceil((a.w + FACE_MARGIN * 2) * scale), h: Math.ceil((a.h + FACE_MARGIN * 2) * scale) }
  // Chỉ vẽ đúng khung mặt, còn thân lấy lại lớp đã vẽ.
  const window = { x: view.x + x / scale, y: view.y + y / scale, w: faceBox.w / scale, h: faceBox.h / scale }
  const part = async (body: string) => ({ input: await render(svg(window, faceBox.w, faceBox.h, body, null)), left: x, top: y })
  const [face, brows] = await Promise.all([part(layers.face(mood, mouth)), part(layers.brows(mood))])
  const whole = (input: Buffer) => ({ input, left: 0, top: 0 })
  const flat = await stack([whole(under), face, whole(over), brows], SIZE)
  return { ...(await cut(await paperGrain(flat, view, SIZE.width, SIZE.height, GRAIN.person), SIZE)), faceBox }
}

export async function drawPair(recipe: PersonRecipe, mood: string, turn?: Turn) {
  const [closed, open] = await Promise.all((['closed', 'open'] as const).map((mouth) => drawPerson(recipe, mood, mouth, turn)))
  return { closed: closed!.picture, open: open!.picture }
}

/** Chừa giữa các mảnh trên tờ, để phóng to thu nhỏ không lấy nhầm màu của mảnh bên cạnh. */
const GUTTER = 4
const SHEET_WIDTH = 2048
/** Bộ rối của một biểu cảm: thân thiếu tay và các mảnh tay, xếp chung một tờ. Các mảnh thân dùng cùng khung nhìn với hình liền nên khớp từng điểm ảnh. */
export async function drawPuppetSheet(recipe: PersonRecipe, mood: string, turn?: Turn, legs = false, blink = false): Promise<{ sheet: Buffer; puppet: Puppet }> {
  const layers = layersFor(recipe, turn)
  const { view } = layers
  const { body, parts } = puppetParts(layers, mood, legs, blink)
  const scale = SIZE.width / view.w
  const cuts = (await Promise.all(parts.map(async ({ name, art, at }) => {
    const raw = await paperGrain(await renderRaw(svg(view, SIZE.width, SIZE.height, art, null)), view, SIZE.width, SIZE.height, GRAIN.person)
    const box = boxOf(raw, SIZE)
    if (!box) return []
    const input = await sharp(raw, { raw: { ...SIZE, channels: 4 } }).extract(box).raw().toBuffer()
    return [{ name, input, ...box, x: view.x + box.left / scale - at[0], y: view.y + box.top / scale - at[1] }]
  }))).flat().sort((a, b) => b.height - a.height)
  const placed: Puppet['pieces'] = {}
  let [left, top, shelf] = [0, 0, 0]
  const layersOnSheet = cuts.map(({ name, input, width, height, x, y }) => {
    if (left && left + width > SHEET_WIDTH) [left, top, shelf] = [0, top + shelf + GUTTER, 0]
    placed[name] = [left, top, width, height, x, y]
    const layer = { input, raw: { width, height, channels: 4 as const }, left, top }
    left += width + GUTTER
    shelf = Math.max(shelf, height)
    return layer
  })
  const sheet = await sharp({ create: { width: SHEET_WIDTH, height: top + shelf, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(layersOnSheet).png().toBuffer()
  return { sheet, puppet: { rev: 0, view: { x: view.x, y: view.y }, width: SIZE.width, scale, body, pieces: placed } }
}
/** Khung bao của phần có hình. */
function boxOf(raw: Buffer, { width, height }: Size): { left: number; top: number; width: number; height: number } | null {
  let [left, top, right, bottom] = [width, height, -1, -1]
  for (let y = 0, i = 3; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      if (raw[i]! < 3) continue
      left = Math.min(left, x); right = Math.max(right, x)
      top = Math.min(top, y); bottom = y
    }
  }
  return right < 0 ? null : { left, top, width: right - left + 1, height: bottom - top + 1 }
}

export const drawScene = async (recipe: SceneRecipe): Promise<{ picture: Picture; notes: string[] }> => {
  const { width, height } = ITEM_SIZE.background
  const flat = await renderRaw(sceneSvg(recipe, width, height, null))
  const raw = await paperGrain(flat, SCENE_VIEW, width, height, GRAIN.scene)
  return { picture: { file: await sharp(raw, { raw: { width, height, channels: 4 } }).flatten({ background: '#cfc4a8' }).png().toBuffer() }, notes: [] }
}
/** Vẽ to hơn hình đã duyệt, để camera phóng vào không mờ. */
const SHEET = { width: 2016, height: 1152 }
/** Nền vẽ lại từ công thức cho camera: tờ xa, tờ gần và tờ nối hai bên, hoặc một tờ liền nếu là trong nhà. */
export async function drawSheets(recipe: SceneRecipe): Promise<Record<string, Buffer>> {
  const { width, height } = SHEET
  const draw = async (only?: SceneLayer, flame = 0) => {
    const raw = await paperGrain(await renderRaw(withFlame(sceneSvg(recipe, width, height, null, only), flame)), SCENE_VIEW, width, height, GRAIN.scene)
    const image = sharp(raw, { raw: { width, height, channels: 4 } })
    return (only === 'near' ? image : image.flatten({ background: '#cfc4a8' })).png().toBuffer()
  }
  const sheets: Record<string, Buffer> = isIndoors(recipe) ? { whole: await draw() } : { far: await draw('far'), near: await draw('near'), side: await draw('side') }
  const front = isIndoors(recipe) ? undefined : 'near'
  if (sceneBurns(recipe)) for (const n of FLAME_SHAPES) sheets[flameKey(front ?? 'whole', n)] = await draw(front, n)
  return sheets
}
/** Những hình có lửa thì cần thêm vài tờ để lửa bập bùng. */
export const sceneBurns = (recipe: SceneRecipe) => hasFlame(sceneSvg(recipe, 100, 100, null))
export const propBurns = (recipe: PropRecipe) => hasFlame(propSvg(recipe, 100, null))
/** `flame`: dáng của lửa trong món đồ, nếu có. */
export const drawProp = async (recipe: PropRecipe, flame = 0) => {
  const size = ITEM_SIZE.prop
  const flat = await renderRaw(withFlame(propSvg(recipe, size.width, null), flame))
  return cut(await paperGrain(flat, PROP_VIEW, size.width, size.height, GRAIN.person), size)
}

/** Các mảnh của con vật có chân rời, trên cùng khung với hình liền. */
export async function drawGaitPieces(recipe: PropRecipe): Promise<Record<GaitPiece, Buffer>> {
  const size = ITEM_SIZE.prop
  const draw = async (piece: GaitPiece) => sharp(await paperGrain(await renderRaw(propSvg(recipe, size.width, null, piece)), PROP_VIEW, size.width, size.height, GRAIN.person), { raw: { ...size, channels: 4 } }).png().toBuffer()
  return Object.fromEntries(await Promise.all(GAIT_PIECES.map(async (piece) => [piece, await draw(piece)] as const))) as Record<GaitPiece, Buffer>
}

/** Lần 0 là cách chọn chuẩn theo mô tả; các lần sau trộn cả mô tả vào, để hai thứ khác nhau không ra cùng một hình. */
const variant = (about: string, n = 0) => (n ? hash(`${about}#${n}`) : hash(about)) % 1_000_000

/** Công thức cho một nhân vật: bám mô tả, tránh giống những người đã có và những phương án đã vẽ. */
export function planPerson(about: string, { recipe = {}, seed }: PaperRequest, others: PersonRecipe[] = [], mine: PersonRecipe[] = [], from?: PersonRecipe, parts: Owns = {}): PersonRecipe {
  const wanted = PersonShape.parse(recipe) as PersonInput
  if (from) return readPerson(wanted, from, parts)
  if (seed !== undefined) return readPerson(wanted, suggestPerson(about, variant(about, seed), parts), parts)
  const tries = Array.from({ length: VARIETY }, (_, i) => readPerson(wanted, suggestPerson(about, variant(about, i), parts), parts))
  const score = (r: PersonRecipe) => others.filter((o) => tooAlike(r, o).length).length * 100 + Math.max(0, ...mine.map((m) => likeness(r, m)))
  return tries.map((r) => ({ r, score: score(r) })).reduce((best, t) => (t.score < best.score ? t : best)).r
}
/** `mine` là các phương án đã vẽ của cùng món này, để hình mới không trùng. */
export function planItem(kind: ItemKind, item: { name: string; description: string }, { recipe = {}, seed }: PaperRequest, from?: object, mine: SceneRecipe[] = [], parts: Owns = {}): SceneRecipe | PropRecipe {
  if (kind === 'background') {
    const wanted = SceneShape.parse(recipe) as SceneInput
    if (from) return readScene(wanted, from as SceneRecipe, parts)
    const plan = (n: number) => readScene(wanted, suggestScene(`${item.name}. ${item.description}`, variant(item.name, n), parts), parts)
    if (seed !== undefined) return plan(seed)
    const look = (q: SceneRecipe) => sceneSvg(q, SCENE_VIEW.w, SCENE_VIEW.h)
    const seen = new Set(mine.map(look))
    const tries = Array.from({ length: VARIETY }, (_, i) => plan(mine.length + i))
    return tries.find((q) => !seen.has(look(q))) ?? tries[0]!
  }
  const wanted: PropRecipe = PropShape.parse(recipe)
  // Có hình tự vẽ mà không nêu món có sẵn thì chỉ lấy hình tự vẽ.
  return readProp(from ? { ...from, ...wanted } : { ...(wanted.svg ? {} : suggestProp(item.name, item.description, parts)), ...wanted }, parts)
}
export const drawItem = (kind: ItemKind, recipe: SceneRecipe | PropRecipe) => (kind === 'background' ? drawScene(recipe as SceneRecipe) : drawProp(recipe as PropRecipe))

/** Lưu hình của bộ khung, luôn ở trạng thái chờ duyệt. */
export async function savePaper(store: Store, dir: string, { file, cutout }: Picture, about: { prompt: string; styleVersion: number | null; recipe?: object; warning?: string }): Promise<ImageAsset> {
  const id = randomUUID()
  const { recipe, warning, ...rest } = about
  const asset: ImageAsset = {
    id, file: `${dir}/${id}.png`, status: 'pending', seed: 0, workflow: 'paper', createdAt: new Date().toISOString(), ...rest,
    ...(cutout && { cutoutFile: `${dir}/${id}.cut.png` }), ...(warning && { warning }), ...(recipe && { recipe: { ...recipe } }),
  }
  await Promise.all([store.saveMedia(asset.file, file), ...(cutout ? [store.saveMedia(asset.cutoutFile!, cutout)] : [])])
  return asset
}

/** Vẽ thử, không ghi gì vào kho. */
export async function previewPaper({ kind, about = '', recipe = {}, seed, mood = 'tinh-bo', mouth = 'closed' }: PaperRequest & { kind: PaperKind; about?: string; mood?: string; mouth?: 'closed' | 'open' }, parts: Owns = {}) {
  if (!hasMood(mood)) throw new InvalidError(`Không có biểu cảm "${mood}". Chọn một trong: ${Object.keys(MOODS).join(', ')}`)
  const item = kind === 'scene' ? 'background' : 'prop'
  const plan = kind === 'person' ? planPerson(about, { recipe, seed }, [], [], undefined, parts) : planItem(item, { name: about, description: '' }, { recipe, seed }, undefined, [], parts)
  const { picture, notes } = kind === 'person' ? await drawPerson(plan as PersonRecipe, mood, mouth) : await drawItem(item, plan as SceneRecipe | PropRecipe)
  const image = await sharp(picture.cutout ?? picture.file).flatten({ background: '#cfc4a8' }).resize(768, 768, { fit: 'inside' }).png().toBuffer()
  return { recipe: plan, notes, image: image.toString('base64') }
}
