import type { PersonRecipe } from '../../shared/paper/person.ts'
import { svg } from '../../shared/paper/paint.ts'
import { layersFor } from '../../shared/paper/turned.ts'
import { puppetParts, type Puppet } from '../../shared/puppet.ts'
import { SOFT, picture } from './picture.ts'

const WIDTH = 500
const COLUMNS = 4
export interface WebPuppet { puppet: Puppet; sheet: { source: CanvasImageSource } }

/** Bộ rối vẽ ngay trong trang, để kéo khớp và xem cử chỉ mà không phải chờ máy chủ. */
export async function webPuppet(recipe: PersonRecipe): Promise<WebPuppet> {
  const layers = layersFor(recipe)
  const { view } = layers
  const { body, parts } = puppetParts(layers, 'tinh-bo')
  const height = Math.round((WIDTH * view.h) / view.w)
  const page = Object.assign(document.createElement('canvas'), { width: WIDTH * COLUMNS, height: height * Math.ceil(parts.length / COLUMNS) })
  const ctx = page.getContext('2d')!
  const pieces: Puppet['pieces'] = {}
  await Promise.all(parts.map(async ({ name, art, at }, i) => {
    const image = new Image()
    image.src = picture(svg(view, WIDTH, height, art, SOFT))
    await image.decode()
    const [x, y] = [(i % COLUMNS) * WIDTH, Math.floor(i / COLUMNS) * height]
    ctx.drawImage(image, x, y)
    pieces[name] = [x, y, WIDTH, height, view.x - at[0], view.y - at[1]]
  }))
  return { sheet: { source: page }, puppet: { rev: 0, view: { x: view.x, y: view.y }, width: WIDTH, scale: WIDTH / view.w, body, pieces } }
}
