import { fileURLToPath } from 'node:url'
import { GlobalFonts, createCanvas, loadImage, type Canvas } from '@napi-rs/canvas'
import { FONT, isCutout } from '../shared/draw.ts'
import { cutoutSprite, flatSprite, layersOf, type CanvasLike, type Context2D, type Sprite } from '../shared/sprite.ts'

for (const weight of ['SemiBold', 'Bold']) GlobalFonts.registerFromPath(fileURLToPath(new URL(`../../assets/fonts/BeVietnamPro-${weight}.ttf`, import.meta.url)), FONT)

export const newCanvas = (w: number, h: number): Canvas => createCanvas(w, h)
export const layers = () => layersOf((w, h) => newCanvas(w, h) as unknown as CanvasLike)
export const contextOf = (canvas: Canvas) => canvas.getContext('2d') as unknown as Context2D
export async function loadSprite(image: Buffer | string, cut: boolean): Promise<Sprite> {
  const picture = await loadImage(image)
  return cut ? cutoutSprite(picture, (w, h) => newCanvas(w, h) as unknown as CanvasLike) : flatSprite(picture)
}
/** Nạp hình cho các khóa cần dùng, lấy lại hình đã có trong `known`; khóa không có file thì bỏ qua. */
export async function loadSprites(files: Record<string, string>, keys: string[], known = new Map<string, Sprite>()): Promise<Map<string, Sprite>> {
  const loaded = await Promise.all(keys.filter((k) => files[k]).map(async (k) => [k, known.get(k) ?? (await loadSprite(files[k]!, isCutout(k)))] as const))
  return new Map(loaded)
}
