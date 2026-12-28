import { createHash } from 'node:crypto'
import { posix } from 'node:path'
import { FLAME_SHAPES, flameKey } from '../shared/flame.ts'
import { GAIT_PIECES, type GaitPiece } from '../shared/gait.ts'
import { hasGait, type PropRecipe } from '../shared/paper/prop.ts'
import { isIndoors, type SceneRecipe } from '../shared/paper/scene.ts'
import type { ImageAsset } from '../shared/schema.ts'
import type { DrawLine } from './drawLine.ts'
import { drawGaitPieces, drawProp, drawSheets, propBurns, sceneBurns } from './paper.ts'
import type { Store } from './store.ts'

/** Đổi cách tách tờ thì tăng số này, để tờ đã cất được vẽ lại. */
const ENGINE = 1
/** Như trên, cho chân rời của con vật. */
const GAIT = 1
const FIRE = 1
/** Tên tờ là `far`, `near`, `side` hoặc `whole`, và các dáng lửa của tờ gần (`flameKey`). */
export type Sheets = Record<string, string>

/** Nền vẽ to và tách tờ cho camera, vẽ khi video cần tới. Hình đã duyệt không đổi. */
export class BackdropService {
  constructor(private readonly store: Store, private readonly line: DrawLine) {}

  /** Các mảnh chân rời của con vật lắp từ bộ khung; không có khi hình không tách được chân. */
  async gait({ file, recipe }: Pick<ImageAsset, 'file' | 'recipe'>, wait: boolean): Promise<Record<GaitPiece, string> | undefined> {
    if (!recipe || !hasGait(recipe as PropRecipe)) return undefined
    const dir = `${posix.dirname(file)}/gait`
    const key = createHash('sha256').update(JSON.stringify([GAIT, recipe])).digest('hex').slice(0, 24)
    const files = Object.fromEntries(GAIT_PIECES.map((p) => [p, `${dir}/${key}.${p}.png`])) as Record<GaitPiece, string>
    const have = await this.store.list(dir)
    if (GAIT_PIECES.every((p) => have.includes(`${key}.${p}.png`))) return files
    await this.line.draw(`${dir}/${key}`, async () => {
      for (const [piece, image] of Object.entries(await drawGaitPieces(recipe as PropRecipe))) await this.store.saveMedia(files[piece as GaitPiece], image).catch((e) => { if (e.code !== 'EEXIST') throw e })
    }, wait)
    return wait ? files : undefined
  }

  /** Đạo cụ có lửa: hình ở từng dáng lửa. */
  async fire({ file, recipe }: Pick<ImageAsset, 'file' | 'recipe'>, wait: boolean): Promise<Record<number, string> | undefined> {
    if (!recipe || !propBurns(recipe as PropRecipe)) return undefined
    const dir = `${posix.dirname(file)}/fire`
    const key = createHash('sha256').update(JSON.stringify([FIRE, recipe])).digest('hex').slice(0, 24)
    const files = Object.fromEntries(FLAME_SHAPES.map((n) => [n, `${dir}/${key}.${n}.png`])) as Record<number, string>
    const have = await this.store.list(dir)
    if (FLAME_SHAPES.every((n) => have.includes(`${key}.${n}.png`))) return files
    await this.line.draw(`${dir}/${key}`, async () => {
      for (const n of FLAME_SHAPES) await this.store.saveMedia(files[n]!, (await drawProp(recipe as PropRecipe, n)).picture.cutout).catch((e) => { if (e.code !== 'EEXIST') throw e })
    }, wait)
    return wait ? files : undefined
  }

  /** Không có khi nền không lắp từ bộ khung giấy, hoặc khi chưa vẽ xong mà không chờ (`wait`): khi đó dùng hình đã duyệt. */
  async files({ file, recipe }: Pick<ImageAsset, 'file' | 'recipe'>, wait: boolean): Promise<Sheets | undefined> {
    if (!recipe) return undefined
    const scene = recipe as SceneRecipe
    const dir = `${posix.dirname(file)}/sheets`
    const key = createHash('sha256').update(JSON.stringify([ENGINE, recipe])).digest('hex').slice(0, 24)
    const names = isIndoors(scene) ? ['whole'] : ['far', 'near', 'side']
    if (sceneBurns(scene)) names.push(...FLAME_SHAPES.map((n) => flameKey(names.includes('near') ? 'near' : 'whole', n)))
    const sheets = Object.fromEntries(names.map((n) => [n, `${dir}/${key}.${n}.png`])) as Sheets
    const have = await this.store.list(dir)
    if (names.every((n) => have.includes(`${key}.${n}.png`))) return sheets
    await this.line.draw(`${dir}/${key}`, async () => {
      for (const [name, image] of Object.entries(await drawSheets(scene))) {
        // Lần trước tắt máy giữa chừng thì một file có thể đã có, và nó giống hệt.
        await this.store.saveMedia(sheets[name]!, image).catch((e) => { if (e.code !== 'EEXIST') throw e })
      }
    }, wait)
    return wait ? sheets : undefined
  }
}
