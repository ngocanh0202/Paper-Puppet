/** Phần chung của canvas trình duyệt và @napi-rs/canvas mà Paper Puppet dùng. */
export type Context2D = Pick<CanvasRenderingContext2D,
  'save' | 'restore' | 'getTransform' | 'setTransform' | 'transform' | 'translate' | 'rotate' | 'scale' | 'drawImage' | 'fillRect' | 'fillText' | 'strokeText' | 'measureText' | 'beginPath' | 'closePath'
  | 'arc' | 'ellipse' | 'moveTo' | 'lineTo' | 'quadraticCurveTo' | 'fill' | 'stroke' | 'clip' | 'createLinearGradient' | 'createRadialGradient' | 'clearRect' | 'getImageData'
  | 'fillStyle' | 'strokeStyle' | 'lineWidth' | 'lineJoin' | 'font' | 'textAlign' | 'textBaseline' | 'globalAlpha' | 'globalCompositeOperation' | 'shadowColor' | 'shadowBlur' | 'shadowOffsetY'>
export interface CanvasLike { width: number; height: number; getContext(kind: '2d'): Context2D | null }

/** Mượn một tờ phụ cỡ `w` x `h`. Theo số thì mỗi lần mượn là tờ trắng; theo tên thì vẽ một lần bằng `paint` rồi giữ lại. */
export type Layers = (key: number | string, w: number, h: number, paint?: (c: Context2D, w: number, h: number) => void) => CanvasLike
export function layersOf(create: (w: number, h: number) => CanvasLike): Layers {
  const kept = new Map<number | string, CanvasLike>()
  return (key, w, h, paint) => {
    let page = kept.get(key)
    const fits = page?.width === w && page.height === h
    if (!page || !fits) kept.set(key, (page = create(w, h)))
    const c = page.getContext('2d')!
    if (!paint && fits) c.clearRect(0, 0, w, h)
    if (paint && !fits) paint(c, w, h)
    return page
  }
}

/** Hình đã nạp: `box` là phần có hình thật, không tính viền trong suốt. */
export interface Sprite { source: CanvasImageSource; width: number; height: number; box: { x: number; y: number; w: number; h: number } }
interface Picture { width: number; height: number }

const SOLID = 40
/** Bóng giấy được vẽ sẵn một lần ở đây, để mỗi khung hình chỉ còn việc dán hình. */
export function cutoutSprite(image: Picture, create: (w: number, h: number) => CanvasLike): Sprite {
  const { width, height } = image
  const plain = create(width, height)
  const ctx = plain.getContext('2d')!
  ctx.drawImage(image as CanvasImageSource, 0, 0)
  const { data } = ctx.getImageData(0, 0, width, height)
  let [x0, y0, x1, y1] = [width, height, -1, -1]
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3]! < SOLID) continue
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      y1 = y
    }
  }
  if (x1 < 0) [x0, y0, x1, y1] = [0, 0, width - 1, height - 1]
  const pad = Math.ceil(height * 0.03)
  const canvas = create(width + pad * 2, height + pad * 2)
  const out = canvas.getContext('2d')!
  out.shadowColor = 'rgba(0,0,0,0.45)'
  out.shadowBlur = height * 0.012
  out.shadowOffsetY = height * 0.006
  out.drawImage(image as CanvasImageSource, pad, pad)
  return { source: canvas as unknown as CanvasImageSource, width: canvas.width, height: canvas.height, box: { x: x0 + pad, y: y0 + pad, w: x1 - x0 + 1, h: y1 - y0 + 1 } }
}

export const flatSprite = (image: Picture): Sprite =>
  ({ source: image as CanvasImageSource, width: image.width, height: image.height, box: { x: 0, y: 0, w: image.width, h: image.height } })
