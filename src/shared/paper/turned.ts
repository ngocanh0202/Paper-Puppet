import { cleanArt } from './art.ts'
import { behindLayers } from './behind.ts'
import { BACKS, BUILDS, LOWERS, OVERS, POSES, SHOES, armPieces, armRig, drawArm, neck } from './body.ts'
import { FACE_AREA, drawBrows, drawEyes, drawMouth } from './face.ts'
import { CX, EARS, NOSES } from './head.ts'
import { HELD, flexOf } from './held.ts'
import { ownArt, ownOf } from './own.ts'
import { legArt } from './legs.ts'
import { L, n, svg, type View } from './paint.ts'
import { VIEW, dress, heldPieces, legWear, lowerColorsOf, mendPerson, personLayers, type PersonLayers, type PersonRecipe, type Spot } from './person.ts'
import { slideOf, type Turn, type TurnPart } from './turn.ts'
import { warpArt } from './warp.ts'

const NEAR = `<clipPath id="near"><rect x="-400" y="-400" width="${CX + 400}" height="2000"/></clipPath>`
/** Nửa bên trái, phía người xem khi quay sang phải. */
const near = (s: string) => (s ? `${NEAR}<g clip-path="url(#near)">${s}</g>` : '')
const sheet = (s?: string) => (s ? L(s) : '')
const shift = (s: string, x: number, y = 0) => (s && (x || y) ? `<g transform="translate(${n(x)} ${n(y)})">${s}</g>` : s)

/**
 * Người quay chếch sang phải, cùng bốn lớp như `personLayers`. Đầu và thân coi như hình trụ: từng điểm của nét vẽ được dời theo mặt trụ,
 * nên món nào cũng quay được mà viền giấy không méo.
 */
export function turnedLayers(recipe: PersonRecipe, { angle, move = {} }: Turn): PersonLayers {
  const q = mendPerson(recipe)
  const b = BUILDS[q.build]!
  const k = angle / 30
  const m = { ...b, sh: b.sh * (1 - 0.14 * k), w: b.w * (1 - 0.08 * k), hem: b.hem * (1 - 0.05 * k), turned: true }
  const { head, hat, hair, hairFront, hairBack, ownMark, ownOver, backItem, beard, mark, outfit, sided } = dress(q, true)
  const w = head.w
  const to = (part: TurnPart, s: string) => shift(s, ...(move[part] ?? [0, 0]))

  /** Hộp sọ: gáy phồng hơn, mặt phẳng hơn, cằm đưa tới. */
  const skull = (x: number, y: number): [number, number] => {
    const dx = x - CX
    return [CX + dx * (dx > 0 ? 1 - 0.07 * k : 1 + 0.03 * k) + 20 * k * Math.min(1, Math.max(0, (y - 420) / 150)), y]
  }
  const around = (most: number) => { const slide = slideOf(angle, w + 12, most); return (s?: string) => (s ? warpArt(s, (x, y) => skull(CX + slide(x - CX), y)) : '') }
  const [face, cap, bone] = [around(56), around(42), around(0)]
  const slideBody = slideOf(angle, m.sh + 20, 34)
  const body = (s: string) => (s ? warpArt(s, (x, y) => [CX + slideBody(x - CX), y]) : '')

  const x0 = CX + (b.lean ?? 0) - CX * b.head + 8 * k
  const y0 = b.top - 590 * b.head
  const onHead = (s: string) => (s ? `<g transform="translate(${n(x0)} ${n(y0)}) scale(${b.head})">${s}</g>` : '')
  const bodyScale = (1150 - b.top) / 560
  const onBody = (s: string) => (s ? `<g transform="translate(${n(CX - CX * bodyScale)} ${n(1150 - 1150 * bodyScale)}) scale(${n(bodyScale)})">${s}</g>` : '')
  const extra = (spot: Spot) => q.extras.filter((v) => v.at === spot).map((v) => cleanArt(v.svg, { w: 840, h: 1200 })).join('')

  const bare = q.outfit === 'coi-tran'
  const cloth = bare ? q.skin : q.outfitColor
  const hold = (id: string, spot: Spot) => { const art = ownOf(q.own, id); return (art ? ownArt(art, ...art.colors) : id === 'khong' ? '' : HELD[id]!.draw(...HELD[id]!.colors)) + extra(spot) }
  const held = [hold(q.holdLeft, 'tay-trai'), hold(q.holdRight, 'tay-phai')] as const
  const armOf = (side: -1 | 1) => (side < 0
    ? { m: { ...m, sh: b.sh * (1 - 0.3 * k) }, pose: POSES[q.armLeft]!, held: held[0], part: 'tayGan' as const, dx: 18 * k }
    : { m: { ...m, sh: b.sh * (1 - 0.28 * k) }, pose: POSES[q.armRight]!, held: held[1], part: 'taySau' as const, dx: 16 * k })
  const arm = (side: -1 | 1) => {
    const a = armOf(side)
    const { behind, front } = drawArm(a.m, side, a.pose, outfit.sleeve, cloth, q.skin, a.held)
    return to(a.part, shift(behind + front, a.dx))
  }
  const rigOf = (side: -1 | 1) => {
    const a = armOf(side)
    const [x, y] = move[a.part] ?? [0, 0]
    return armRig(a.m, side, a.pose, Boolean(a.held), a.dx + x, y, flexOf(side < 0 ? q.holdLeft : q.holdRight))
  }
  const shirt = outfit.lining && sided.has('outfit') ? body(outfit.lining(m, cloth)) + outfit.art(m, cloth, q.outfitTrim) : body(outfit.draw(m, cloth, q.outfitTrim))
  const over = to('than', ownOver ? (sided.has('over') ? onBody(ownOver.art) : body(onBody(ownOver.art))) : body(OVERS[q.over]!.draw(m, q.overColor, q.outfitTrim)))
  const onTop = q.over === 'giap-vai' || q.over === 'khan-quang'
  const back = backItem ? shift(onBody(backItem.art), sided.has('back') ? 0 : -34 * k) : shift(BACKS[q.back]!.draw(m, q.backColor, q.outfitTrim), -34 * k)
  const behindHead = onHead(to('toc', shift(hairBack || bone(sheet(hair.back?.(q.hairColor, q.hatTrim, w))), -22 * k)))
  const trailing = Boolean(hairBack) || q.hair === 'xoa-dai'

  const style = { skin: q.skin, hair: q.hairColor, eyes: q.eyes, brows: q.brows, ...(head.cut && { cut: head.w }) }
  const lowerColors = lowerColorsOf(q)
  const behind = [
    back, shift(onBody(extra('lung')), -34 * k), trailing ? behindHead : '', onHead(to('mu', shift(bone(sheet(hat.back?.(q.hatColor, q.hatTrim, w))), -14 * k))),
  ].join('')
  const trunk = [shift(neck(b, q.skin), 6 * k), to('than', shirt), onTop ? '' : over, body(onBody(extra('than')))].join('')
  const middle = shift(SHOES[q.shoes]!.draw(m, q.shoesColor, q.skin), 22 * k) + body(LOWERS[q.lower]!.draw(m, ...lowerColors, q.skin)) + trunk
  const legs = () => {
    const { rig, pieces, skirt, lap } = legArt(m, legWear(q), lowerColors)
    return { rig: { ...rig, hips: rig.hips.map((x) => x + 14 * k) as [number, number] }, pieces, skirt: body(skirt), lap: body(lap) }
  }
  const front = [
    onTop ? over : '',
    trailing || (hair.up && hat.covers) ? '' : behindHead,
    onHead(bone(L(head.draw(q.skin))) + face(sheet(mark.under?.(q.skin))) + to('mieng', face(sheet(beard.under?.(q.hairColor)))) + to('mui', shift(face(L(NOSES[q.nose]!.draw(q.skin))), 16 * k))),
  ].join('')
  const under = behind + arm(1) + middle + arm(-1) + front
  const top = onHead([
    to('mieng', face(sheet(beard.over?.(q.hairColor)))), face(sheet(mark.over?.(q.skin))), ownMark ? (sided.has('mark') ? ownMark.art : face(ownMark.art)) : '', face(extra('mat')),
    to('tai', shift(near(EARS[q.ears]!.draw(q.skin, w)), 70 * k)), to('toc', shift(near(sheet(hair.side?.(q.hairColor, q.hatTrim, w))), 34 * k)),
    hat.covers ? '' : to('toc', cap(sheet(hair.front?.(q.hairColor, q.hatTrim, w))) + (sided.has('hair') ? hairFront : cap(hairFront))),
    to('mu', sided.has('hat') ? hat.draw(q.hatColor, q.hatTrim, w) : cap(hat.draw(q.hatColor, q.hatTrim, w))), cap(extra('mu')),
  ].join(''))
  // Mặt dồn sang phải và có thể bị kéo thêm, nên khung phải rộng hơn lúc nhìn thẳng.
  const far = Math.max(0, ...[...(move.mat ?? []), ...(move.mieng ?? [])].map(Math.abs))
  const area = { x: FACE_AREA.x - far, y: FACE_AREA.y - far, w: FACE_AREA.w + 90 * k + far * 2, h: FACE_AREA.h + far * 2 }
  return {
    view: VIEW, under, over: top,
    face: (mood, mouth, shut) => onHead(to('mat', face(drawEyes(style, mood, shut))) + to('mieng', face(drawMouth(style, mood, mouth)))),
    brows: (mood) => onHead(to('mat', face(drawBrows(style, mood)))),
    faceArea: { x: x0 + area.x * b.head, y: y0 + area.y * b.head, w: area.w * b.head, h: area.h * b.head },
    rig: () => ({
      back: behind, middle, front, legged: { back: behind, trunk, art: legs() }, pieces: { ...armPieces(m, outfit.sleeve, cloth, q.skin), ...heldPieces(held) },
      body: { cx: CX + (b.lean ?? 0) * 0.6 + 40 * k * b.head, chin: b.top - 60, head: b.head, turned: true, arms: [rigOf(-1), rigOf(1)] },
    }),
  }
}

export const layersFor = (recipe: PersonRecipe, turn?: Turn) => (turn?.behind ? behindLayers(recipe) : turn ? turnedLayers(recipe, turn) : personLayers(recipe))
export function turnedSvg(recipe: PersonRecipe, turn: Turn | undefined, width: number, height: number, mood = 'tinh-bo', mouth: 'closed' | 'open' = 'closed', grain?: number, crop?: View): string {
  const v = layersFor(recipe, turn)
  return svg(crop ?? v.view, width, height, v.under + v.face(mood, mouth) + v.over + v.brows(mood), grain)
}
