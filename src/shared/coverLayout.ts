import { FACE, sceneOf, textBox, type Cover, type CoverLayout, type CoverPart, type CoverText, type CoverTone } from './cover.ts'
import { boundsOf, type Box } from './draw.ts'
import { mountOf, type Sizes } from './layout.ts'
import { nameKey } from './names.ts'
import type { Context2D } from './sprite.ts'
import type { Clip, TimelineScene } from './timeline.ts'

/** Thấy hết nền: khi đó tọa độ của cảnh trùng với tọa độ trên khung. */
const WIDE = { x: 0.5, y: 0.5, scale: 1 }
type Spot = { x: number; y: number }
/** Miệng của người có id này đang ở đâu trên khung, đo trên hình thật. Ngồi, nằm trong nôi thì mặt không còn ở chỗ ước lượng. */
export type MouthAt = (scene: TimelineScene, id: string) => Spot | undefined
/** Mặt cao bấy nhiêu, miệng ở đây. Hoặc cả hình nằm gọn trong khung `w` x `h`, tâm ngang `x`, chân ở `foot`. */
type Aim = { face: number } & Spot | { w: number; h: number; x: number; foot: number }
/** Chỗ dành cho chữ, tính theo khung; đã chừa góc phải dưới của YouTube. */
const ROOM = { beside: { x: 0.52, y: 0.16, w: 0.45, h: 0.62 }, above: { x: 0.04, y: 0.03, w: 0.92, h: 0.29 }, corner: { x: 0.03, y: 0.03, w: 0.58, h: 0.27 }, left: { x: 0.03, y: 0.16, w: 0.45, h: 0.62 } } satisfies Record<string, Box>
const TONES: Record<CoverLayout['kind'], CoverTone> = { 'can-mat': 'dem', 'doi-dau': 'lua', 'to-nho': 'dem', 'mon-la': 'rung' }
/** Miệng ở khoảng này của người đang đứng, tính từ đỉnh đầu. */
const MOUTH_PART = 0.36
const TEXT = { most: 0.27, least: 0.08, step: 0.01 }

export class LayoutError extends Error {}
export interface Arranged { view: Cover['view']; parts: Cover['parts']; texts: CoverText[]; on: string[]; tone: CoverTone }

/** Xếp người, đồ vật và chữ theo một bố cục có sẵn. Biểu cảm, lời và màu chữ giữ nguyên. */
export function arrangeCover({ kind, who, other, flip = false }: CoverLayout, cover: Pick<Cover, 'scene' | 'local' | 'parts' | 'texts'>, input: Sizes, ctx: Context2D, mouthAt: MouthAt = () => undefined): Arranged {
  const { scene, local } = cover
  const parts: Record<string, CoverPart> = structuredClone(cover.parts)
  const things = scene.clips.filter((c) => c.track === 'actor' || c.track === 'prop')
  // Chỗ đã kéo tay thì bỏ, để bố cục luôn bắt đầu từ cùng một chỗ.
  for (const id of Object.keys(parts)) { const { x: _x, y: _y, scale: _s, rotate: _r, ...kept } = parts[id]!; parts[id] = kept }
  const set = (c: Clip, more: CoverPart) => { parts[c.id] = { ...parts[c.id], ...more } }
  for (const c of things) set(c, { hidden: false })
  const drawn = (): TimelineScene => sceneOf({ scene, local, view: WIDE, parts })
  const now = (c: Clip, at = drawn()) => at.clips.find((x) => x.id === c.id)!
  const boxOf = (c: Clip): Box => { const at = drawn(); const b = boundsOf(now(c, at), at, input, local); return { x: b.x / input.width, y: b.y / input.height, w: b.w / input.width, h: b.h / input.height } }
  const sizes = new Map(things.map((c) => [c, boxOf(c)]))
  const big = (list: Clip[]) => list.toSorted((a, b) => sizes.get(b)!.h * sizes.get(b)!.w - sizes.get(a)!.h * sizes.get(a)!.w)
  const find = (name: string | undefined) => {
    if (name === undefined) return undefined
    const found = things.find((c) => c.id === name) ?? things.find((c) => c.ref && nameKey(c.ref) === nameKey(name))
    if (!found) throw new LayoutError(`Ảnh bìa này không có "${name}" để xếp bố cục. Đang có: ${things.map((c) => c.ref).join(', ') || 'chỉ có nền'}`)
    return found
  }
  const people = big(things.filter((c) => c.track === 'actor'))
  const props = big(things.filter((c) => c.track === 'prop'))
  const [asked, second] = [find(who), find(other)]
  const same = (a: Clip, b: Clip) => a === b || mountOf(a, scene) === b || mountOf(b, scene) === a

  /** Dời và phóng một người cùng thứ họ ở trên, để hình chiếm đúng chỗ đã định. */
  const put = (c: Clip, aim: Aim) => {
    const base = mountOf(c, scene) ?? c
    const group = [base, ...things.filter((x) => mountOf(x, scene) === base)]
    const box = boxOf(c)
    const k = 'face' in aim ? aim.face / (FACE.bottom - FACE.top) / box.h : Math.min(aim.w / box.w, aim.h / box.h)
    const clips = drawn()
    for (const x of group) set(x, { scale: Math.min(4, Math.max(0.02, (now(x, clips).place?.scale ?? 0.5) * k)) })
    const after = boxOf(c)
    const middle = after.x + after.w / 2
    const goal = flip ? 1 - aim.x : aim.x
    const dy = 'face' in aim ? aim.y - (after.y + after.h * MOUTH_PART) : aim.foot - (after.y + after.h)
    const from = now(base).place ?? { x: 0.5, y: 0.95 }
    set(base, { x: Math.min(2, Math.max(-1, from.x + goal - middle)), y: Math.min(2, Math.max(-1, from.y + dy)) })
    if (!('face' in aim)) return
    const seen = mouthAt(drawn(), c.id)
    const here = now(base).place!
    if (seen) set(base, { x: Math.min(2, Math.max(-1, here.x + goal - seen.x)), y: Math.min(2, Math.max(-1, here.y + aim.y - seen.y)) })
  }
  const look = (c: Clip, right: boolean) => { if (c.track === 'actor' && !mountOf(c, scene)) set(c, { face: right !== flip ? 'phai' : 'trai' }) }
  const need = <T>(x: T | undefined, what: string): T => { if (!x) throw new LayoutError(`Bố cục này cần ${what}. Lấy hình ở giây khác, hoặc chọn bố cục khác`); return x }

  let on: Clip[]
  let room: Box
  if (kind === 'can-mat') {
    const hero = need(asked ?? people[0], 'một người')
    put(hero, { face: 0.45, x: 0.26, y: 0.62 })
    on = [hero]
    room = ROOM.beside
  } else if (kind === 'doi-dau') {
    const left = need(asked ?? people.find((c) => !second || !same(c, second)), 'hai người')
    const right = need(second ?? people.find((c) => !same(c, left)), 'hai người')
    put(left, { face: 0.33, x: 0.24, y: 0.72 })
    put(right, { face: 0.33, x: 0.76, y: 0.72 })
    look(left, true)
    look(right, false)
    on = [left, right]
    room = ROOM.above
  } else if (kind === 'to-nho') {
    const small = need(asked ?? people.findLast((c) => !second || !same(c, second)), 'một người')
    const large = need(second ?? big(things.filter((c) => !same(c, small)))[0], 'thêm một người hoặc đồ vật to')
    // Thứ to là người thì mặt họ phải còn trong khung; là đồ vật thì mặt người nhỏ phải đủ to để nhận ra.
    const giant = large.track === 'actor'
    put(large, giant ? { w: 0.9, h: 1.15, x: 0.74, foot: 1.18 } : { w: 0.66, h: 1.05, x: 0.69, foot: 1.02 })
    put(small, giant ? { w: 0.3, h: 0.56, x: 0.2, foot: 0.97 } : { w: 0.36, h: 0.76, x: 0.19, foot: 1.07 })
    look(small, true)
    on = [large, small]
    room = ROOM.corner
  } else {
    const thing = need(second ?? props.find((c) => !asked || !same(c, asked)), 'một đồ vật')
    const face = asked ?? people.find((c) => !same(c, thing))
    put(thing, { w: 0.5, h: 0.86, x: face ? 0.7 : 0.73, foot: 0.97 })
    if (face) {
      put(face, { face: 0.33, x: 0.2, y: 0.72 })
      look(face, true)
    }
    on = face ? [thing, face] : [thing]
    room = face ? ROOM.corner : ROOM.left
  }
  const kept = new Set(on.flatMap((c) => { const base = mountOf(c, scene) ?? c; return [base, ...things.filter((x) => mountOf(x, scene) === base)] }))
  for (const c of scene.clips) {
    if (c.track === 'background') continue
    const stays = kept.has(c) || (c.track === 'fx' && c.who && [...kept].some((x) => x.ref && nameKey(x.ref) === nameKey(c.who!)))
    if (stays) delete parts[c.id]?.hidden
    else set(c, { hidden: true })
  }
  const side = flip ? { ...room, x: 1 - room.x - room.w } : room
  return { view: WIDE, parts, texts: fitTexts(ctx, cover.texts, side, input), on: on.map((c) => c.id), tone: TONES[kind] }
}

/** Chia chỗ cho từng dòng chữ, chữ to hết mức còn vừa. Chỉ đổi chỗ xuống dòng, không đổi lời. */
function fitTexts(ctx: Context2D, texts: CoverText[], room: Box, { width, height }: Pick<Sizes, 'width' | 'height'>): CoverText[] {
  const tall = room.h / Math.max(1, texts.length)
  return texts.map((t, i) => {
    const words = t.text.split(/\s+/)
    const center = { x: room.x + room.w / 2, y: room.y + tall * (i + 0.5) }
    const fits = (text: string, size: number) => { const b = textBox(ctx, { ...t, text, size, ...center }, width, height); return b.w <= room.w && b.h <= tall }
    for (let size = TEXT.most; size >= TEXT.least; size -= TEXT.step) {
      const lines: string[] = []
      for (const word of words) {
        const longer = lines.length ? `${lines.at(-1)} ${word}` : word
        if (lines.length && fits(longer, size)) lines[lines.length - 1] = longer
        else lines.push(word)
      }
      if (fits(lines.join('\n'), size)) return { ...t, ...center, size, text: lines.join('\n') }
    }
    return { ...t, ...center, size: TEXT.least }
  })
}
