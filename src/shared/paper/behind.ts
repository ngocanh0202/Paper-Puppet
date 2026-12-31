import { cleanArt } from './art.ts'
import { BACKS, BUILDS, LOWERS, OVERS, POSES, SHOES, armPieces, armRig, drawArm, neck, torso, type Build } from './body.ts'
import { FACE_AREA } from './face.ts'
import { CX, EARS, fitW } from './head.ts'
import { HELD, flexOf } from './held.ts'
import { ownArt, ownOf } from './own.ts'
import { legArt } from './legs.ts'
import { L, line, n, p, shade } from './paint.ts'
import { VIEW, dress, heldPieces, legWear, lowerColorsOf, mendPerson, type PersonLayers, type PersonRecipe, type Spot } from './person.ts'

/** Đồ đeo lệch một bên thì từ sau nhìn sang bên kia. */
const mirrored = (s: string) => (s ? `<g transform="translate(${CX * 2} 0) scale(-1 1)">${s}</g>` : '')
const sheet = (s?: string) => (s ? L(s) : '')
/** Tóc phủ kín gáy, kéo từ đỉnh đầu xuống chân tóc. */
const NAPE = 'M238 404 Q220 196 420 196 Q620 196 602 404 Q604 484 566 512 Q420 548 274 512 Q236 484 238 404 Z'
/** Nhìn từ sau vẫn thấy da đầu. */
const SHAVED = new Set(['troc', 'hai-chom', 'hoi-dau', 'bom-ngua', 'duoi-sam'])
/** Tóc dựng cao hơn đỉnh đầu nên phía sau cũng thấy ngọn. */
const TALL = new Set(['dau-xu', 'xoan', 'bom-ngua'])
/** Đồ mặc thêm vòng ra sau lưng; thứ khác chỉ có ở trước ngực. */
const AROUND = new Set(['giap-vai', 'day-cheo'])
/** Áo không có đai. */
const LOOSE = new Set(['ao-ba-ba', 'ao-thun', 'ao-dai', 'ao-gi-le'])

/** Lưng áo: đường sống lưng, cổ sau và đai. Hoa văn trước ngực thì không có ở đây. */
function shirt(m: Build, cloth: string, trim: string, belted: boolean, bare: boolean): string {
  const low = m.belt - (m.belly ?? 0)
  const seam = L(p(torso(m), cloth)) + line(`M${CX} ${m.top + 30} Q${CX - 6} ${(m.top + low) / 2} ${CX} ${low - 16}`, shade(cloth, -0.25), 6)
  if (bare) return seam + line(`M${CX - m.sh * 0.6} ${m.top + 70} q${n(m.sh * 0.3)} 34 ${n(m.sh * 0.36)} 66 M${CX + m.sh * 0.6} ${m.top + 70} q${n(-m.sh * 0.3)} 34 ${n(-m.sh * 0.36)} 66`, shade(cloth, -0.25), 6)
  const collar = L(p(`M${CX - 82} ${m.top - 24} Q${CX} ${m.top + 22} ${CX + 82} ${m.top - 24} L${CX + 74} ${m.top + 8} Q${CX} ${m.top + 50} ${CX - 74} ${m.top + 8} Z`, trim, 6))
  return seam + collar + (belted ? L(p(`M${CX - m.w - 4} ${low - 22} Q${CX} ${low + 28} ${CX + m.w + 4} ${low - 22} L${CX + m.w + 4} ${low + 14} Q${CX} ${low + 64} ${CX - m.w - 4} ${low + 14} Z`, trim, 6)) : '')
}

/**
 * Người quay lưng về phía khán giả, cùng bốn lớp như `personLayers` nhưng không có mặt. Tay trái, tay phải đổi bên, và tay nằm khuất sau thân
 * vì lúc này chúng ở phía xa. Món đeo lưng thì nằm trên áo.
 */
export function behindLayers(recipe: PersonRecipe): PersonLayers {
  const q = mendPerson(recipe)
  const b = BUILDS[q.build]!
  const m: Build = { ...b, lean: -(b.lean ?? 0) }
  const { head, hat, hair, hairFront, hairBack, backItem, outfit } = dress(q)
  const w = head.w
  const x = CX + m.lean! - CX * m.head
  const y = m.top - 590 * m.head
  const onHead = (s: string) => (s ? `<g transform="translate(${n(x)} ${n(y)}) scale(${m.head})">${s}</g>` : '')
  const bodyScale = (1150 - m.top) / 560
  const onBody = (s: string) => (s ? `<g transform="translate(${n(CX - CX * bodyScale)} ${n(1150 - 1150 * bodyScale)}) scale(${n(bodyScale)})">${s}</g>` : '')
  const extra = (spot: Spot) => q.extras.filter((v) => v.at === spot).map((v) => cleanArt(v.svg, { w: 840, h: 1200 })).join('')

  const bare = q.outfit === 'coi-tran'
  const cloth = bare ? q.skin : q.outfitColor
  const hold = (id: string, spot: Spot) => { const art = ownOf(q.own, id); return (art ? ownArt(art, ...art.colors) : id === 'khong' ? '' : HELD[id]!.draw(...HELD[id]!.colors)) + extra(spot) }
  const held = [hold(q.holdRight, 'tay-phai'), hold(q.holdLeft, 'tay-trai')] as const
  const poses = [POSES[q.armRight]!, POSES[q.armLeft]!] as const
  const arms = ([-1, 1] as const).map((s, i) => drawArm(m, s, poses[i]!, outfit.sleeve, cloth, q.skin, held[i]!))

  const shaved = q.hair === 'hoi-dau' ? L(fitW(w, p('M246 356 Q420 410 594 356 Q604 476 566 512 Q420 548 274 512 Q236 476 246 356 Z', q.hairColor)))
    : SHAVED.has(q.hair) ? '' : L(fitW(w, p(NAPE, q.hairColor)))
  const lowerColors = lowerColorsOf(q)
  const back = SHOES[q.shoes]!.draw(m, q.shoesColor, q.skin) + LOWERS[q.lower]!.draw(m, ...lowerColors, q.skin)
  const front = [
    neck(m, q.skin), shirt(m, cloth, q.outfitTrim, !LOOSE.has(q.outfit), bare),
    q.over === 'khan-quang' ? scarf(m, q.overColor) : AROUND.has(q.over) ? mirrored(OVERS[q.over]!.draw(m, q.overColor, q.outfitTrim)) : '',
    backItem ? onBody(backItem.art) : mirrored(BACKS[q.back]!.draw(m, q.backColor, q.outfitTrim)), onBody(extra('lung')),
    onHead(L(EARS[q.ears]!.draw(q.skin, w)) + L(head.draw(q.skin))),
  ].join('')
  const over = onHead([
    TALL.has(q.hair) && !hat.covers ? sheet(hair.front?.(q.hairColor, q.hatTrim, w)) : '', shaved, hat.covers ? '' : hairFront,
    hair.up && hat.covers ? '' : sheet(hair.back?.(q.hairColor, q.hatTrim, w)), hairBack,
    sheet(hat.back?.(q.hatColor, q.hatTrim, w)), hat.draw(q.hatColor, q.hatTrim, w), extra('mu'),
  ].join(''))
  return {
    view: VIEW, under: back + arms.map((a) => a.behind + a.front).join('') + front, over,
    face: () => '', brows: () => '',
    faceArea: { x: x + FACE_AREA.x * m.head, y: y + FACE_AREA.y * m.head, w: FACE_AREA.w * m.head, h: FACE_AREA.h * m.head },
    rig: () => ({
      back, middle: '', front, legged: { back: '', trunk: '', art: legArt(m, legWear(q), lowerColors) }, pieces: { ...armPieces(m, outfit.sleeve, cloth, q.skin), ...heldPieces(held) },
      body: { cx: CX + m.lean! * 0.6, chin: m.top - 60, head: m.head, turned: false, behind: true, arms: [armRig(m, -1, poses[0], Boolean(held[0]), 0, 0, flexOf(q.holdRight)), armRig(m, 1, poses[1], Boolean(held[1]), 0, 0, flexOf(q.holdLeft))] },
    }),
  }
}

/** Khăn quàng nhìn từ sau: một vòng quanh cổ và nút buộc thả đuôi. */
const scarf = (m: Build, c: string) =>
  L(p(`M${CX - 20} ${m.top + 16} L${CX - 62} ${m.top + 128} L${CX - 16} ${m.top + 142} L${CX + 8} ${m.top + 34} Z M${CX + 4} ${m.top + 20} L${CX + 40} ${m.top + 150} L${CX + 78} ${m.top + 130} L${CX + 34} ${m.top + 14} Z`, shade(c, -0.12)))
  + L(p(`M${CX - 116} ${m.top - 20} Q${CX} ${m.top + 40} ${CX + 116} ${m.top - 20} L${CX + 108} ${m.top + 24} Q${CX} ${m.top + 82} ${CX - 108} ${m.top + 24} Z`, c))
