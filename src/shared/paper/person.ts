import { ArtError, MAX_SHEETS, cleanArt, countSheets } from './art.ts'
import { BACKS, BUILDS, LOWERS, OUTFITS, OVERS, POSES, SHOES, armPieces, armRig, drawArm, neck, torso, type Build } from './body.ts'
import type { RigBody } from './gesture.ts'
import { FACE_AREA, MOODS, drawBrows, drawFace } from './face.ts'
import { BEARDS, BROWS, CX, EARS, EYES, HAIR, HATS, HEADS, MARKS, NOSES, fitW, sideburns } from './head.ts'
import { HELD, flexOf } from './held.ts'
import { legArt, type LegArt } from './legs.ts'
import { hasWord, matchPart } from './match.ts'
import { gatherOwns, keepOwns, ownArt, ownBack, ownOf, ownParts, type OwnKind, type Owns } from './own.ts'
import { COLORS, L, fold, hash, isKeyColor, n, p, randomFrom, svg, toHex, type Part, type View } from './paint.ts'
import { fitBody, warpArt } from './warp.ts'

/** Khung nhìn của mọi nhân vật; chân đứng ở y=1160, giữa hình là x=420. */
export const VIEW: View = { x: -80, y: -140, w: 1000, h: 1461.5 }
const NONE: Part = { name: 'Tay không', words: '' }

/** Mỗi trường là tên một món trong nhóm đó. */
export const PERSON_PARTS = {
  build: { name: 'Dáng người', of: BUILDS }, head: { name: 'Khuôn mặt', of: HEADS }, ears: { name: 'Tai', of: EARS }, nose: { name: 'Mũi', of: NOSES }, eyes: { name: 'Mắt', of: EYES }, brows: { name: 'Lông mày', of: BROWS },
  beard: { name: 'Râu', of: BEARDS }, mark: { name: 'Nét riêng', of: MARKS }, hair: { name: 'Tóc', of: HAIR }, hat: { name: 'Mũ, khăn', of: HATS }, outfit: { name: 'Áo', of: OUTFITS }, lower: { name: 'Phần dưới', of: LOWERS },
  over: { name: 'Mặc thêm', of: OVERS }, back: { name: 'Sau lưng', of: BACKS }, shoes: { name: 'Giày dép', of: SHOES },
  armLeft: { name: 'Tay bên trái hình', of: POSES }, armRight: { name: 'Tay bên phải hình', of: POSES },
  holdLeft: { name: 'Cầm ở tay trái hình', of: { khong: NONE, ...HELD } }, holdRight: { name: 'Cầm ở tay phải hình', of: { khong: NONE, ...HELD } },
} satisfies Record<string, { name: string; of: Record<string, Part> }>
export type PersonPart = keyof typeof PERSON_PARTS

export const SKINS: Record<string, string> = { sang: '#f6d6b3', vua: '#efc398', 'banh-mat': '#dba374', ngam: '#b97c52', nau: '#8a5638', 'xanh-xao': '#cfd2a8', 'do-gay': '#e39a7a', 'nhot-nhat': '#f3e6d6', 'giay-kem': '#f5ecd6' }
export const PERSON_COLORS = {
  skin: 'Da', hairColor: 'Màu tóc, râu, lông mày', hatColor: 'Màu mũ', hatTrim: 'Viền mũ', outfitColor: 'Màu áo', outfitTrim: 'Viền, thắt lưng', lowerColor: 'Màu quần, tà', overColor: 'Màu đồ mặc thêm', backColor: 'Màu đồ sau lưng', shoesColor: 'Màu giày',
} as const
export type PersonColor = keyof typeof PERSON_COLORS

/** Chỗ gắn món tự vẽ. */
export const SPOTS = {
  mu: 'trên đầu, che lên mũ: tâm mặt (420,400), đỉnh đầu y=230, cằm y=565, nửa bề ngang 176',
  mat: 'trên mặt, dưới mũ: cùng hệ với mu; đừng che mắt (342,408), (498,408) và miệng (428,506)',
  than: 'trước thân: giữa x=420, vai y=590, thắt lưng y=800, gót y=1150',
  lung: 'sau lưng: cùng hệ với than',
  'tay-trai': 'trong tay bên trái hình: chỗ nắm là (0,0), y âm hướng lên, cao khoảng 300',
  'tay-phai': 'trong tay bên phải hình: như tay-trai',
} as const
export type Spot = keyof typeof SPOTS
export interface Extra { at: Spot; svg: string }
export type PersonRecipe = Record<PersonPart, string> & Record<PersonColor, string> & { extras: Extra[]; own?: Owns }
export type PersonInput = Partial<Record<PersonPart | PersonColor, string>> & { extras?: { at: string; svg: string }[]; own?: Owns }

/** Mặt có miệng cắt ngang đi cả bộ, không thì mũi và râu đè lên đường cắt. */
const PUPPET = { ears: 'bo-trong', nose: 'bo-trong', eyes: 'cham-to', brows: 'bo-trong', beard: 'khong', skin: SKINS['giay-kem']! } as const
const WHOLE = { ears: 'thuong', nose: 'cong', eyes: 'to', brows: 'thuong', skin: SKINS.vua! } as const
const has = Object.hasOwn as <T extends object>(o: T, k: PropertyKey) => k is keyof T
const MAX_EXTRAS = 6
const partIds = (part: PersonPart) => Object.keys(PERSON_PARTS[part].of)
const partOf = (part: PersonPart) => PERSON_PARTS[part].of as Record<string, Part>
/** Trường nào nhận loại nào của Món của tôi. */
export const OWN_FIELDS: Partial<Record<PersonPart, OwnKind>> = { hair: 'hair', outfit: 'outfit', hat: 'hat', mark: 'mark', over: 'over', back: 'back', holdLeft: 'hold', holdRight: 'hold' }
const ownIn = (part: PersonPart, owns: Owns): Record<string, Part> => (OWN_FIELDS[part] ? ownParts(owns, OWN_FIELDS[part]) : {})
const fits = (part: PersonPart, id: string, owns: Owns = {}) => has(partOf(part), id) || (OWN_FIELDS[part] !== undefined && ownOf(owns, id)?.kind === OWN_FIELDS[part])
/** Màu người mặc lấy theo món khi vừa chọn món đó. */
const OWN_TINTS: Partial<Record<PersonPart, PersonColor[]>> = { hair: ['hairColor'], outfit: ['outfitColor', 'outfitTrim'], hat: ['hatColor', 'hatTrim'], over: ['overColor'], back: ['backColor'] }
const withOwns = ({ own: _, ...q }: PersonRecipe, pool: Owns): PersonRecipe => ({ ...q, ...keepOwns(pool, (Object.keys(OWN_FIELDS) as PersonPart[]).map((part) => q[part])) })
export const partName = (q: PersonRecipe, part: PersonPart): string => (ownOf(q.own, q[part]) ?? partOf(part)[q[part]])?.name ?? ''

export function readColor(name: string, value: string, more: Record<string, string> = {}): string {
  const hex = (has(more, value) && more[value]) || toHex(value)
  if (!hex) throw new ArtError(`${name}: không hiểu màu "${value}". Dùng mã như #2f7186 hoặc một trong: ${[...Object.keys(more), ...Object.keys(COLORS)].join(', ')}`)
  if (isKeyColor(hex)) throw new ArtError(`${name}: màu ${value} quá gần màu hồng dùng để tách nền. Chọn màu khác`)
  return hex
}

/** Kiểm tra phần người dùng hoặc AI chọn, điền chỗ trống từ `base`. Sai thì nói rõ có những món nào. */
export function readPerson(input: PersonInput, base: PersonRecipe, mine: Owns = {}): PersonRecipe {
  const out = structuredClone(mendPerson(base))
  const pool = gatherOwns(input.own, base.own, mine)
  const given: Record<string, unknown> = { ...input }
  // Đổi áo mà không nói phần dưới thì phần dưới đi theo áo mới.
  if (typeof given.outfit === 'string' && given.lower === undefined && has(OUTFITS, given.outfit)) out.lower = OUTFITS[given.outfit]!.lower
  else if (typeof given.outfit === 'string' && given.lower === undefined && given.outfit !== out.outfit) out.lower = ownOf(pool, given.outfit)?.lower ?? out.lower
  // Đổi sang hoặc bỏ khuôn mặt miệng cắt ngang thì tai, mũi, mắt đổi theo; món nào nói rõ vẫn được giữ ở vòng dưới.
  if (typeof given.head === 'string' && has(HEADS, given.head) && HEADS[given.head]!.cut !== HEADS[out.head]!.cut) Object.assign(out, HEADS[given.head]!.cut ? PUPPET : WHOLE)
  for (const [key, value] of Object.entries(given)) {
    if (value === undefined || key === 'extras' || key === 'own') continue
    if (typeof value !== 'string') throw new ArtError(`${key} phải là chữ`)
    if (has(PERSON_PARTS, key)) {
      if (!fits(key, value, pool)) throw new ArtError(`${key}: không có "${value}". Chọn một trong: ${[...partIds(key), ...Object.keys(ownIn(key, pool))].join(', ')}. Chưa có món vừa ý thì vẽ thêm bằng extras`)
      const art = ownOf(pool, value)
      if (art && out[key] !== value) OWN_TINTS[key]?.forEach((field, i) => { if (given[field] === undefined) out[field] = art.colors[i]! })
      out[key] = value
    } else if (has(PERSON_COLORS, key)) out[key] = readColor(key, value, key === 'skin' ? SKINS : {})
    else throw new ArtError(`Không có trường "${key}". Có: ${[...Object.keys(PERSON_PARTS), ...Object.keys(PERSON_COLORS), 'extras'].join(', ')}`)
  }
  if (input.extras) {
    if (input.extras.length > MAX_EXTRAS) throw new ArtError(`Tối đa ${MAX_EXTRAS} món tự vẽ`)
    let sheets = 0
    out.extras = input.extras.map(({ at, svg: art }) => {
      if (!has(SPOTS, at)) throw new ArtError(`extras: không có chỗ "${at}". Chọn một trong: ${Object.keys(SPOTS).join(', ')}`)
      sheets += countSheets(cleanArt(art, { w: 840, h: 1200 }))
      if (sheets > MAX_SHEETS) throw new ArtError(`Các món tự vẽ cộng lại quá ${MAX_SHEETS} tờ giấy. Gom các hình cùng lớp vào một <g>`)
      return { at, svg: art }
    })
  }
  return withOwns(out, pool)
}

/** Hình cũ có thể dùng món mà bản bộ khung này không còn: thay bằng món thường để vẫn vẽ và sửa được. */
export function mendPerson(q: PersonRecipe): PersonRecipe {
  const lost = (Object.keys(PERSON_PARTS) as PersonPart[]).filter((part) => !fits(part, q[part], q.own))
  const uncolored = (Object.keys(PERSON_COLORS) as PersonColor[]).filter((c) => !toHex(String(q[c])))
  if (!lost.length && !uncolored.length && Array.isArray(q.extras)) return q
  const spare = suggestPerson('', 1)
  const out = { ...q, extras: (Array.isArray(q.extras) ? q.extras : []).filter((v) => has(SPOTS, v.at)) }
  for (const part of lost) out[part] = has(partOf(part), 'khong') ? 'khong' : has(partOf(part), 'thuong') ? 'thuong' : spare[part]
  for (const c of uncolored) out[c] = spare[c]
  return out
}

/** Mọi món đang mặc, đã tô màu, chưa đặt vào chỗ. `side`: món tự vẽ có hình nhìn từ bên thì lấy hình đó, và có tên trong `sided`. */
export function dress(q: PersonRecipe, side = false) {
  const sided = new Set<PersonPart>()
  const own = (part: PersonPart) => {
    const art = ownOf(q.own, q[part])
    if (!side || !art?.side) return art
    sided.add(part)
    return { ...art, svg: art.side }
  }
  // Món của tôi thay cho món có sẵn ở đúng trường đó, và vẽ ở cùng chỗ. Tóc, đồ mặc ngoài và sau lưng không có ô màu phụ riêng nên giữ màu phụ của món.
  const mine = (part: PersonPart, main?: string, trim?: string) => { const art = own(part); return art && { covers: art.covers, art: ownArt(art, main ?? art.colors[0], trim ?? art.colors[1]) } }
  const [ownHat, ownMark, ownOver, backItem] = [mine('hat', q.hatColor, q.hatTrim), mine('mark'), mine('over', q.overColor), mine('back', q.backColor)]
  const head = HEADS[q.head]!
  // Miệng cắt ngang chiếm chỗ dưới má, nên nét riêng dán cao hơn.
  const mark = MARKS[ownMark ? 'khong' : q.mark]!
  const hat = ownHat ? { ...HATS.khong!, covers: ownHat.covers, draw: () => ownHat.art } : HATS[q.hat]!
  const hairArt = own('hair')
  const layer = (art: string) => (art ? fitW(head.w, art) : '')
  const hair = hairArt ? { back: undefined, up: undefined, front: undefined, side: hat.covers ? sideburns : undefined } : HAIR[q.hair]!
  const [hairFront, hairBack] = hairArt ? [layer(ownArt(hairArt, q.hairColor, hairArt.colors[1])), layer(ownBack(hairArt, q.hairColor, hairArt.colors[1]))] : ['', '']
  const outfitArt = own('outfit')
  const outfit = outfitArt && {
    sleeve: outfitArt.sleeve ?? 'gon' as const,
    // Lót vải theo dáng người trước, nên bản vẽ hở chỗ nào cũng không lộ khoảng trống.
    lining: (m: Build, main: string) => L(p(torso(m), outfitArt.sleeve === 'tran' ? q.skin : main)),
    art: (m: Build, main: string, trim: string) => warpArt(ownArt(outfitArt, main, trim), fitBody(m)),
  }
  return {
    head, hat, hair, hairFront, hairBack, ownMark, ownOver, backItem, sided,
    beard: BEARDS[q.beard]!, mark: head.cut && mark.under ? { ...mark, under: (skin: string) => `<g transform="translate(118 62) scale(.8)">${mark.under!(skin)}</g>` } : mark,
    outfit: outfit ? { ...outfit, draw: (m: Build, main: string, trim: string) => outfit.lining(m, main) + outfit.art(m, main, trim) } : { ...OUTFITS[q.outfit]!, lining: undefined, art: undefined },
  }
}

export interface PersonLayers { view: View; under: string; over: string; face: (mood: string, mouth: 'closed' | 'open', shut?: boolean) => string; brows: (mood: string) => string; faceArea: { x: number; y: number; w: number; h: number }; rig: () => PuppetLayers }
/** Con rối: thân thiếu hai tay, chia làm ba lớp ở đúng chỗ tay chen vào, và các mảnh tay rời. `front` còn thiếu mắt miệng và tóc mũ. */
export interface PuppetLayers { body: RigBody; back: string; middle: string; front: string; pieces: Record<string, string>; /** Khi chân gập được: `back` và `trunk` thay cho `back` và `middle`, chân và tà là mảnh rời. */ legged: { back: string; trunk: string; art: LegArt } }
/** Bốn lớp từ dưới lên: thân và đầu, mắt miệng, tóc mũ kính, lông mày. Chỉ lớp mặt và lông mày đổi theo biểu cảm. */
export function personLayers(recipe: PersonRecipe): PersonLayers {
  const q = mendPerson(recipe)
  const m = BUILDS[q.build]!
  const { head, hat, hair, hairFront, hairBack, ownMark, ownOver, backItem, beard, mark, outfit } = dress(q)
  const w = head.w
  const x = CX + (m.lean ?? 0) - CX * m.head
  const y = m.top - 590 * m.head
  const onHead = (s: string) => (s ? `<g transform="translate(${n(x)} ${n(y)}) scale(${m.head})">${s}</g>` : '')
  const sheet = (s?: string) => (s ? L(s) : '')
  const extra = (spot: Spot) => q.extras.filter((v) => v.at === spot).map((v) => cleanArt(v.svg, { w: 840, h: 1200 })).join('')
  // Món vẽ cho thân cỡ thường được co theo thân đang chọn.
  const bodyScale = (1150 - m.top) / 560
  const onBody = (s: string) => (s ? `<g transform="translate(${n(CX - CX * bodyScale)} ${n(1150 - 1150 * bodyScale)}) scale(${n(bodyScale)})">${s}</g>` : '')
  // Cởi trần thì khố và quần lấy màu quần; còn lại vạt áo cùng màu áo.
  const bare = q.outfit === 'coi-tran'
  const cloth = bare ? q.skin : q.outfitColor
  const hold = (id: string, spot: Spot) => { const art = ownOf(q.own, id); return (art ? ownArt(art, ...art.colors) : id === 'khong' ? '' : HELD[id]!.draw(...HELD[id]!.colors)) + extra(spot) }
  const held = [hold(q.holdLeft, 'tay-trai'), hold(q.holdRight, 'tay-phai')] as const
  const poses = [POSES[q.armLeft]!, POSES[q.armRight]!] as const
  const arms = ([-1, 1] as const).map((s, i) => drawArm(m, s, poses[i]!, outfit.sleeve, cloth, q.skin, held[i]!))
  const over = ownOver ? onBody(ownOver.art) : OVERS[q.over]!.draw(m, q.overColor, q.outfitTrim)
  const onTop = q.over === 'giap-vai' || q.over === 'khan-quang'
  const trailing = hairBack ? onHead(hairBack) : q.hair === 'xoa-dai' ? onHead(sheet(hair.back?.(q.hairColor, q.hatTrim, w))) : ''
  const back = [
    backItem ? onBody(backItem.art) : BACKS[q.back]!.draw(m, q.backColor, q.outfitTrim), onBody(extra('lung')), trailing, onHead(sheet(hat.back?.(q.hatColor, q.hatTrim, w))),
  ].join('')
  const lowerColors = lowerColorsOf(q)
  const trunk = [neck(m, q.skin), outfit.draw(m, cloth, q.outfitTrim), onTop ? '' : over, onBody(extra('than'))].join('')
  const middle = SHOES[q.shoes]!.draw(m, q.shoesColor, q.skin) + LOWERS[q.lower]!.draw(m, ...lowerColors, q.skin) + trunk
  const front = [
    onTop ? over : '',
    trailing || (hair.up && hat.covers) ? '' : onHead(sheet(hair.back?.(q.hairColor, q.hatTrim, w))),
    onHead(L(EARS[q.ears]!.draw(q.skin, w)) + L(head.draw(q.skin)) + sheet(mark.under?.(q.skin)) + sheet(beard.under?.(q.hairColor)) + L(NOSES[q.nose]!.draw(q.skin))),
  ].join('')
  const under = back + arms.map((a) => a.behind).join('') + middle + arms.map((a) => a.front).join('') + front
  const top = onHead(sheet(beard.over?.(q.hairColor)) + sheet(mark.over?.(q.skin)) + (ownMark?.art ?? '') + extra('mat')
    + sheet(hair.side?.(q.hairColor, q.hatTrim, w)) + (hat.covers ? '' : sheet(hair.front?.(q.hairColor, q.hatTrim, w)) + hairFront) + hat.draw(q.hatColor, q.hatTrim, w) + extra('mu'))
  const style = { skin: q.skin, hair: q.hairColor, eyes: q.eyes, brows: q.brows, ...(head.cut && { cut: head.w }) }
  return {
    view: VIEW, under, over: top,
    face: (mood, mouth, shut) => onHead(drawFace(style, mood, mouth, shut)), brows: (mood) => onHead(drawBrows(style, mood)),
    faceArea: { x: x + FACE_AREA.x * m.head, y: y + FACE_AREA.y * m.head, w: FACE_AREA.w * m.head, h: FACE_AREA.h * m.head },
    rig: () => ({
      back, middle, front, legged: { back, trunk, art: legArt(m, legWear(q), lowerColors) }, pieces: { ...armPieces(m, outfit.sleeve, cloth, q.skin), ...heldPieces(held) },
      body: { cx: CX + (m.lean ?? 0) * 0.6, chin: m.top - 60, head: m.head, turned: false, arms: [armRig(m, -1, poses[0], Boolean(held[0]), 0, 0, flexOf(q.holdLeft)), armRig(m, 1, poses[1], Boolean(held[1]), 0, 0, flexOf(q.holdRight))] },
    }),
  }
}
export const heldPieces = ([left, right]: readonly [string, string]) => ({ ...(left && { left }), ...(right && { right }) })
/** Tà dài liền áo thì màu thứ hai là gấu; các kiểu khác là quần. */
export const HEMMED = new Set(['vay-dai', 'vay-xoe'])
/** Cởi trần thì khố và quần lấy màu quần; còn lại vạt áo cùng màu áo. */
export const lowerColorsOf = (q: PersonRecipe): readonly [string, string] => { const bare = q.outfit === 'coi-tran'; return [bare ? q.lowerColor : q.outfitColor, bare || HEMMED.has(q.lower) ? q.outfitTrim : q.lowerColor] }
export const legWear = ({ lower, shoes, shoesColor, skin, lowerColor }: PersonRecipe) => ({ lower, shoes, shoesColor, skin, under: lowerColor })

export function personSvg(recipe: PersonRecipe, width: number, height: number, mood = 'tinh-bo', mouth: 'closed' | 'open' = 'closed', grain?: number): string {
  const v = personLayers(recipe)
  return svg(v.view, width, height, v.under + v.face(mood, mouth) + v.over + v.brows(mood), grain)
}
export const hasMood = (mood: string) => has(MOODS, mood)

// ---------- chọn món theo mô tả, hoặc ngẫu nhiên ----------
const CLOTH = ['#2f7186', '#c43a3c', '#7f8a45', '#6b4a7d', '#7a4c2e', '#2c3f66', '#d9772f', '#4fa39a', '#5f8f4e', '#b98a5a', '#4b4f5c', '#7d1f26', '#c98274', '#e0ab3f', '#8fbfd0', '#ecdcb4']
const TRIM = ['#e0ab3f', '#ecdcb4', '#c43a3c', '#2b2628', '#7a4c2e', '#4fa39a', '#f7f1e1', '#2c3f66', '#d9772f', '#5f7d4a']
const HAIRS = ['#2a211c', '#2a211c', '#3a2723', '#4a3324', '#6b4329', '#8a5a2c']
const HATS_COLOR = ['#4b4f5c', '#2b2628', '#7a4c2e', '#c43a3c', '#2c3f66', '#2f5a4a', '#6b4a7d', '#b98a5a']
const HAT_OWN: Record<string, [string, string]> = {
  'non-la': ['#dcb766', '#c43a3c'], 'non-rom': ['#d9b45a', '#c43a3c'], 'non-dau': ['#c9a35a', '#c43a3c'], 'vuong-mien': ['#e0ab3f', '#c43a3c'], mien: ['#2b2628', '#e0ab3f'], 'mu-ni': ['#c43a3c', '#e0ab3f'], 'mu-bep': ['#f7f1e1', '#c9ccd1'],
  'hoa-cai': ['#e2907a', '#e0ab3f'], 'tram-cai': ['#e0ab3f', '#4fa39a'], 'mu-sung': ['#6b7280', '#ecdcb4'], 'mu-tru': ['#5d6372', '#d1382f'], 'mu-chop': ['#6b7280', '#7a4c2e'], 'canh-chuon': ['#2b2628', '#e0ab3f'], 'mu-quan': ['#2b2628', '#e0ab3f'], 'mu-long': ['#8a5a3a', '#7d1f26'], 'mu-bao-hiem': ['#e8c14a', '#f7f1e1'],
}
const BACK_OWN: Record<string, string> = { canh: '#f7f1e1', gui: '#b98a5a', 'kiem-lung': '#5b3a29', 'song-kiem': '#4b4f5c', 'ong-ten': '#7a4c2e' }
const OVER_OWN: Record<string, string> = { 'giap-vai': '#8a4a30', 'chuoi-hat': '#7a4c2e', 'tap-de': '#ecdcb4', 'day-cheo': '#7a4c2e', 'huy-hieu': '#c43a3c' }
const FEMALE = 'woman|girl|lady|princess|queen|empress|mother|wife|bride|goddess|fairy|grandmother|phụ nữ|cô gái|thiếu nữ|công chúa|hoàng hậu|thái hậu|cung nữ|tiên nữ|nữ tướng|cô dâu|bà lão|bà già|bà cụ|bé gái|người mẹ|bà mẹ|người vợ|người chị|mụ già|ni cô|bà trưng|bà triệu|!nữ'
/** "Mẹ Ngô Quyền", "Bà hàng nước": chỉ khi đứng đầu tên hoặc đầu câu, vì "sợ vợ" thì người đó không phải nữ. */
const SHE_LEADS = /(?:^|[.,;:]\s*)(?:mẹ|vợ|chị|bà|cô|mụ)\s/
export const CHILD = 'child|kid|boy|little girl|cậu bé|chú bé|bé trai|bé gái|trẻ em'
const MODERN = 'modern|office|student|boss|hiện đại|văn phòng|sinh viên|giám đốc'
/** "Hầu cận vua", "advisor to the king": nói tới vua nhưng người này không phải vua. */
const NEAR_KING = /(?<![\p{L}])(?:(?:hầu cận|hầu|cận|của|cho|giúp|phò|theo|bên|cạnh|lừa|sợ|gặp|với|hau can|cua|giup|theo hau)\s+(?:nhà\s+)?vua|(?:to|of|for|by|the)\s+(?:the\s+)?(?:king|emperor|queen)(?:'s)?\s+\p{L}+|(?:to|of|for)\s+(?:the\s+)?(?:king|emperor|queen))(?![\p{L}])/gu

const GARMENT = 'robe|tunic|coat|dress|shirt|suit|gown|armor|armour|clothes'
const HEADWEAR = 'hat|helmet|crown|turban|cap|headband|scarf'
/** Tên màu tiếng Việt; dấu quyết định nghĩa: "áo đỏ" là màu, "áo đó" thì không. */
const SPOKEN: [string, string][] = [
  ['đỏ sẫm', 'do-sam'], ['đỏ thẫm', 'do-sam'], ['vàng kim', 'vang-kim'], ['xanh lá', 'xanh-la'], ['xanh rêu', 'xanh-reu'], ['xanh đậm', 'xanh-dam'], ['xanh lam', 'xanh-lam'], ['xanh chàm', 'xanh-cham'], ['xanh ngọc', 'xanh-ngoc'], ['xanh trời', 'xanh-troi'], ['xanh da trời', 'xanh-troi'],
  ['nâu nhạt', 'nau-nhat'], ['xám đậm', 'xam-dam'], ['hồng đất', 'hong-dat'], ['xanh', 'xanh-lam'], ['đen', 'den'], ['trắng', 'trang'], ['=kem', 'kem'], ['đỏ', 'do'], ['=cam', 'cam'], ['vàng', 'vang'], ['tím', 'tim'], ['nâu', 'nau'], ['xám', 'xam'], ['=be', 'be'], ['bạc', 'bac'], ['hồng', 'hong-dat'],
]
/** Màu nói trong mô tả: "teal robe", "áo đỏ". */
function colorNear(about: string, english: string, vietnamese: string): string | undefined {
  const raw = about.normalize('NFC').toLowerCase()
  const text = fold(raw)
  for (const m of text.matchAll(new RegExp(`([a-z-]+)(?:\\s+[a-z-]+){0,2}\\s+(?:${english})(?![a-z])`, 'g'))) {
    for (const word of m[0].split(/\s+/)) if (toHex(word)) return toHex(word)
  }
  for (const m of text.matchAll(new RegExp(`(?<![a-z])(?:${vietnamese})((?:\\s+[a-z]+){1,4})`, 'g'))) {
    // Cắt từ chữ gốc để còn dấu, rồi lấy màu đứng gần tên áo nhất.
    const words = raw.slice(m.index + m[0].length - m[1]!.length, m.index + m[0].length).trim().split(/\s+/)
    const marked = fold(raw) !== raw
    for (let i = 0; i < words.length; i++) {
      const rest = words.slice(i).join(' ')
      const said = SPOKEN.find(([word]) => { const w = word.replace('=', ''); const target = marked ? rest : fold(rest); const seek = marked ? w : fold(w); return target === seek || target.startsWith(`${seek} `) })
      if (said) return COLORS[said[1]]
    }
  }
  return undefined
}

/** Công thức đủ mọi trường. Có `about` thì chọn theo mô tả; chỗ mô tả không nói thì bốc theo `seed`. */
export function suggestPerson(about = '', seed = hash(about), mine: Owns = {}): PersonRecipe {
  const text = about.normalize('NFC').toLowerCase().replace(NEAR_KING, ' ')
  const next = randomFrom(seed)
  const pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)]!
  const female = hasWord(text, FEMALE) || SHE_LEADS.test(text) || (!text.trim() && next() < 0.35)
  const child = hasWord(text, CHILD)
  const modern = hasWord(text, MODERN)
  const told = (part: PersonPart) => matchPart({ ...ownIn(part, mine), ...partOf(part) }, text)
  const pool = (part: PersonPart, ids: string[]) => { const v = told(part); const rolled = pick(ids); return v ?? rolled }
  const era = (part: PersonPart) => partIds(part).filter((id) => modern || !partOf(part)[id]!.modern)
  const build = child ? 'tre-em' : pool('build', female ? ['thuong', 'gay', 'qua-le', 'lun', 'cao', 'thuong'] : ['thuong', 'gay', 'map', 'luc-si', 'lun', 'cao', 'thuong'])
  const outfit = pool('outfit', modern ? ['ao-gi-le', 'ao-thun'] : female ? ['giao-linh', 'tu-than', 'ao-dai', 'ao-ba-ba'] : era('outfit').filter((id) => !SPECIAL.has(id)))
  const hat = pool('hat', female ? ['khong', 'hoa-cai', 'tram-cai', 'khan-trum', 'non-la', 'khong', 'vong-la'] : era('hat').filter((id) => !SPECIAL.has(id)))
  const [hatColor, hatTrim] = HAT_OWN[hat] ?? ownOf(mine, hat)?.colors ?? [pick(HATS_COLOR), pick(TRIM)]
  const old = build === 'gia' || told('mark') === 'nep-nhan'
  const beard = female || child ? 'khong' : pool('beard', ['khong', 'khong', 'khong', ...partIds('beard')])
  const outfitColor = colorNear(text, GARMENT, 'ao|giap|vay') ?? ownOf(mine, outfit)?.colors[0] ?? pick(CLOTH)
  const over = pool('over', ['khong', 'khong', 'khong', 'giap-vai', 'khan-quang', 'day-cheo', 'chuoi-hat'])
  const back = pool('back', ['khong', 'khong', 'khong', 'khong', 'ao-choang', 'kiem-lung'])
  const holds = matchPart({ ...ownIn('holdRight', mine), ...HELD }, text)
  const holdRight = holds ?? pick(['khong', 'khong', 'khong', ...Object.keys(HELD).filter((id) => modern || !HELD[id]!.modern)])
  const trims = TRIM.filter((c) => c !== outfitColor)
  let hair = ''
  const q = withOwns({
    build, head: pool('head', female ? ['trai-xoan', 'tron', 'hat-dau', 'cam-nhon'] : common('head')), ears: pool('ears', ['thuong', 'thuong', 'to']), nose: pool('nose', female ? ['nho', 'cong', 'tet'] : common('nose').filter((id) => id !== 'do')),
    eyes: pool('eyes', female ? ['long-mi', 'long-mi', 'to'] : common('eyes').filter((id) => id !== 'long-mi')), brows: pool('brows', female ? ['manh', 'thuong', 'cup-duoi'] : common('brows')),
    beard, mark: pool('mark', ['khong', 'khong', 'ma-hong', 'tan-nhang', 'not-ruoi', 'seo'].slice(0, female ? 5 : 6)),
    hair: hair = pool('hair', female ? ['xoa-dai', 'bui-doi', 'bui-sau', 'mai-ngang', 'hai-bim'] : child ? ['hai-chom', 'mai-ngang', 'dau-xu'] : ['bui-cao', 'bui-cao', 'toc-ngan', 'dau-xu', 'hoi-dau', 'xoan', 'troc']),
    hat, outfit, lower: matchPart(LOWERS, text) && !told('outfit') ? matchPart(LOWERS, text)! : OUTFITS[outfit]?.lower ?? ownOf(mine, outfit)?.lower ?? 'ta-ngan', over, back, shoes: pool('shoes', modern ? ['giay'] : { 'coi-tran': ['chan-tran'], 'ao-rach': ['chan-tran'], 'ao-ba-ba': ['dep', 'chan-tran'], 'ca-sa': ['dep'] }[outfit] ?? ['ung', 'hai', 'ung']),
    armLeft: told('armLeft') ?? pick(['buong', 'chong-nanh', 'buong', 'om-bung', 'sau-lung', 'xoe-tay']), armRight: holdRight === 'khong' ? pick(['buong', 'chi-troi', 'chong-nanh', 'xoe-tay', 'chi-ngang']) : LONG.has(holdRight) ? 'cam-ngang' : pick(['cam-ngang', 'gio-cao', 'xoe-tay']),
    holdLeft: 'khong', holdRight,
    skin: female || child ? pick([SKINS.sang!, SKINS.vua!]) : pick([SKINS.sang!, SKINS.vua!, SKINS.vua!, SKINS['banh-mat']!, SKINS.ngam!]), hairColor: old ? '#c9ccd1' : ownOf(mine, hair)?.colors[0] ?? pick(HAIRS),
    hatColor: colorNear(text, over === 'khan-quang' ? HEADWEAR.replace('|scarf', '') : HEADWEAR, over === 'khan-quang' ? 'mu|non' : 'mu|non|khan') ?? hatColor, hatTrim, outfitColor, outfitTrim: ownOf(mine, outfit)?.colors[1] ?? pick(trims), lowerColor: pick(['#4b4f5c', '#2b2628', '#7a4c2e', '#d9c39a', '#2c3f66', '#ecdcb4']),
    overColor: OVER_OWN[over] ?? colorNear(text, 'scarf|sash', 'khan quang') ?? ownOf(mine, over)?.colors[0] ?? pick(CLOTH.filter((c) => c !== outfitColor)), backColor: BACK_OWN[back] ?? ownOf(mine, back)?.colors[0] ?? pick(['#7d1f26', '#2c3f66', '#2f5a4a', '#6b4a7d', '#4b4f5c']), shoesColor: pick(['#2b2628', '#4a3226', '#7a4c2e', '#7d1f26']), extras: [],
  }, mine)
  return HEADS[q.head]!.cut ? { ...q, ...PUPPET, hair: 'troc', mark: told('mark') ?? 'khong' } : q
}
/** Món quá riêng để bốc ngẫu nhiên: chỉ dùng khi mô tả nói tới, hoặc khi tự chọn. */
const common = (part: PersonPart) => partIds(part).filter((id) => !SPECIAL.has(id))
const SPECIAL = new Set(['cat-ngang', 'cham-to', 'bo-trong', 'hoa-cai', 'tram-cai', 'mu-bep', 'mu-sung', 'mien', 'vuong-mien', 'mu-ni', 'mu-chop-cao', 'mu-phot', 'luoi-trai', 'mu-bao-hiem', 'vong-la', 'long-bao', 'ca-sa', 'coi-tran', 'ao-rach', 'tu-than'])
/** Vũ khí cán dài: cầm đưa ra bên thì mới chống xuống đất được. */
const LONG = new Set(['giao', 'kich', 'co', 'gay', 'gay-phep', 'cheo', 'cuoc'])
export const randomPerson = (seed: number) => suggestPerson('', seed)

/** Số món và màu trùng nhau, để chọn phương án khác nhất. */
export const likeness = (a: PersonRecipe, b: PersonRecipe) => ([...Object.keys(PERSON_PARTS), 'skin', 'hairColor', 'outfitTrim', 'outfitColor'] as (PersonPart | PersonColor)[]).filter((k) => a[k] === b[k]).length

/** Những điểm nhìn từ xa đã thấy khác nhau. */
const TELLING = ['build', 'head', 'hair', 'hat', 'outfit', 'beard', 'outfitColor'] as const
/** Các điểm giống nhau nếu hai nhân vật dễ bị nhầm, không thì rỗng. */
export function tooAlike(a: PersonRecipe, b: PersonRecipe): string[] {
  const same = TELLING.filter((k) => a[k] === b[k] || (k === 'hair' && HATS[a.hat]?.covers && a.hat === b.hat))
  return same.length >= 5 ? same : []
}
