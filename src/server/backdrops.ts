import { createHash } from 'node:crypto'
import { posix } from 'node:path'
import { isIndoors, type SceneRecipe } from '../shared/paper/scene.ts'
import type { ImageAsset } from '../shared/schema.ts'
import type { DrawLine } from './drawLine.ts'
import { drawSheets } from './paper.ts'
import type { Store } from './store.ts'

/** Đổi cách tách tờ thì tăng số này, để tờ đã cất được vẽ lại. */
const ENGINE = 1
export type Sheets = { far: string; near: string; side: string } | { whole: string }

/** Nền vẽ to và tách tờ cho camera, vẽ khi video cần tới. Hình đã duyệt không đổi. */
export class BackdropService {
  constructor(private readonly store: Store, private readonly line: DrawLine) {}

  /** Không có khi nền không lắp từ bộ khung giấy, hoặc khi chưa vẽ xong mà không chờ (`wait`): khi đó dùng hình đã duyệt. */
  async files({ file, recipe }: Pick<ImageAsset, 'file' | 'recipe'>, wait: boolean): Promise<Sheets | undefined> {
    if (!recipe) return undefined
    const scene = recipe as SceneRecipe
    const dir = `${posix.dirname(file)}/sheets`
    const key = createHash('sha256').update(JSON.stringify([ENGINE, recipe])).digest('hex').slice(0, 24)
    const names = isIndoors(scene) ? ['whole'] : ['far', 'near', 'side']
    const sheets = Object.fromEntries(names.map((n) => [n, `${dir}/${key}.${n}.png`])) as Sheets
    const have = await this.store.list(dir)
    if (names.every((n) => have.includes(`${key}.${n}.png`))) return sheets
    await this.line.draw(`${dir}/${key}`, async () => {
      for (const [name, image] of Object.entries(await drawSheets(scene))) {
        // Lần trước tắt máy giữa chừng thì một file có thể đã có, và nó giống hệt.
        await this.store.saveMedia(sheets[name as keyof Sheets], image).catch((e) => { if (e.code !== 'EEXIST') throw e })
      }
    }, wait)
    return wait ? sheets : undefined
  }
}
