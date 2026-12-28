/** Đầu thẻ của một ngọn lửa; gốc tọa độ là chân lửa. */
export const FLAME = '<g class="lua">'
/** Hình gốc là dáng 0; mỗi dòng ở đây là một dáng nữa của ngọn lửa. */
const SHAPES = ['skewX(-11) scale(0.9 1.2)', 'skewX(12) scale(1.1 0.84)']
export const FLAME_SHAPES = SHAPES.map((_, i) => i + 1)
export const hasFlame = (svg: string) => svg.includes(FLAME)
/** Vẽ lại mọi ngọn lửa ở dáng `shape`. Hai ngọn cạnh nhau không ngả giống nhau. */
export function withFlame(svg: string, shape: number): string {
  let i = shape
  return shape ? svg.replaceAll(FLAME, () => `<g transform="${SHAPES[i++ % SHAPES.length]}">`) : svg
}
/** Khóa của hình có lửa ở dáng khác; `key` là khóa của hình gốc. */
export const flameKey = (key: string, shape: number) => `${key}~lua${shape}`
export const flameKeys = (key: string) => [key, ...FLAME_SHAPES.map((n) => flameKey(key, n))]
/** Lửa giấy bập bùng bằng cách đổi tờ, không đều tay. */
const ORDER = [0, 1, 0, 2, 1, 2, 0, 2, 1]
const PER_SECOND = 7
export const flameAt = (t: number) => ORDER[Math.floor(Math.max(0, t) * PER_SECOND + 1e-6) % ORDER.length]!
/** Hình ở giây `t`: có hình lửa khác thì đổi, không thì hình gốc. */
export const burning = <T>(images: { get: (key: string) => T | undefined }, key: string, t: number): T | undefined => {
  const shape = flameAt(t)
  return (shape ? images.get(flameKey(key, shape)) : undefined) ?? images.get(key)
}
