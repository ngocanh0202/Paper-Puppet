import { MOODS } from './face.ts'
import type { Part } from './paint.ts'
import { COLORS } from './paint.ts'
import { PERSON_COLORS, PERSON_PARTS, SKINS, SPOTS } from './person.ts'
import { SCENE_PARTS } from './scene.ts'
import { THINGS } from './things.ts'

const names = (parts: Record<string, Part>) => Object.fromEntries(Object.entries(parts).map(([id, { name }]) => [id, name]))
const groups = (all: Record<string, { name: string; of: Record<string, Part> }>) => Object.fromEntries(Object.entries(all).map(([field, { name, of }]) => [field, { name, options: names(of) }]))

/** Mọi món của bộ khung, viết cho agent đọc: id để điền vào recipe, kèm tên tiếng Việt. */
export function paperCatalog() {
  const things: Record<string, Record<string, string>> = {}
  for (const [id, { group, name }] of Object.entries(THINGS)) (things[group] ??= {})[id] = name
  return {
    colors: COLORS,
    person: { parts: groups(PERSON_PARTS), colorFields: PERSON_COLORS, skins: SKINS, moods: Object.keys(MOODS), extras: { spots: SPOTS, max: 6 } },
    scene: { parts: groups(SCENE_PARTS), frame: '1344x768', clouds: '0-5', things: 'danh sách { what, x: 0-100 theo bề ngang, y: chỗ chân món 20-115 theo bề cao, size: 0.1-4, flip, color }, tối đa 16; what lấy ở things. Chừa giữa nền cho nhân vật' },
    prop: { fields: { thing: 'id ở things', color: 'màu chính', trim: 'màu phụ', svg: 'tự vẽ, khung 800x800' } },
    things,
    svg: 'Chỉ dùng g, path, circle, ellipse, rect, line, polyline, polygon; thuộc tính hình học, fill, stroke, stroke-width, opacity, transform; màu ghi #rrggbb. Mỗi g hay hình ngoài cùng là một tờ giấy: app tự thêm viền trắng, bóng, hạt giấy. Vẽ mảng to, ít chi tiết, không viền đen. Lớp sau nằm trên.',
  }
}
