import { z } from 'zod'
import { ArtError, cleanArt, countSheets } from './art.ts'
import { LOWERS } from './body.ts'
import { isKeyColor, n, toHex, type Part, type View } from './paint.ts'
import type { Thing } from './things.ts'

/**
 * Món của tôi: món chủ kênh hoặc AI tự vẽ, duyệt rồi thì nằm chung danh sách với món có sẵn.
 * `paper` là khung để vẽ, `look` là phần được phóng ra xem. `near` là chỗ món phải chạm tới, để món vẽ sai hệ tọa độ bị báo ngay.
 */
const BODY: View = { x: -80, y: -140, w: 1000, h: 1461.5 }
/** Phóng to phần đầu khi vẽ và xem mũ, đồ đeo mặt. */
const HEAD: View = { x: 20, y: -140, w: 800, h: 800 }
const MANE: View = { x: -30, y: -120, w: 900, h: 900 }
export const OWN_KINDS = {
  hat: { name: 'Mũ, khăn', paper: BODY, look: HEAD, near: { x: 220, y: 100, w: 400, h: 480 }, guide: 'đội trên đầu: tâm mặt (420,400), đỉnh đầu y=230, nửa bề ngang mặt 176, vành mũ khoảng y=270-330. Màu main là màu mũ, trim là viền mũ' },
  hair: { name: 'Tóc', paper: BODY, look: MANE, near: { x: 220, y: 130, w: 400, h: 520 }, guide: 'cùng hệ với hat, vẽ trên đầu trọc. svg là lớp trước, nằm trên mặt và tai, bị mũ kín giấu: chừa lông mày (y=350) và mắt. back là lớp sau, nằm dưới đầu và thân, cho tóc xõa hay đuôi tóc; không có thì bỏ trống. Màu main là màu tóc, trim là dây buộc' },
  outfit: { name: 'Áo', paper: BODY, look: BODY, near: { x: 270, y: 570, w: 300, h: 260 }, guide: 'trên thân người cỡ thường: giữa x=420, cổ (420,570), vai (278,596) và (562,596), eo y=800 từ x=274 tới 566, gấu y=1070 từ x=230 tới 610. App tự lót vải màu main, tự vẽ tay áo, và nới cho các dáng khác, nên chỉ cần vẽ cổ áo, hoa văn, đai, tà. Màu main là màu áo, trim là viền' },
  mark: { name: 'Đồ đeo mặt', paper: BODY, look: HEAD, near: { x: 244, y: 230, w: 352, h: 340 }, guide: 'trên mặt, dưới mũ: mắt ở (342,408) và (498,408), miệng (428,506), cằm y=565; đừng che kín mắt và miệng' },
  over: { name: 'Mặc thêm', paper: BODY, look: BODY, near: { x: 230, y: 560, w: 380, h: 600 }, guide: 'trước thân, dưới tay: giữa x=420, vai y=590, thắt lưng y=800, gót y=1150. Màu main là màu đồ mặc thêm, trim là viền áo' },
  back: { name: 'Đồ sau lưng', paper: BODY, look: BODY, near: { x: 120, y: 200, w: 600, h: 960 }, guide: 'sau lưng, bị thân che một phần: cùng hệ với over' },
  hold: { name: 'Đồ cầm tay', paper: { x: -500, y: -600, w: 1000, h: 1200 }, look: BODY, near: { x: -70, y: -70, w: 140, h: 140 }, guide: 'trong tay: chỗ nắm là (0,0), y âm hướng lên, cao khoảng 300. Không ghi viewBox' },
  thing: { name: 'Đồ vật, cây, nhà', paper: { x: 0, y: 0, w: 800, h: 800 }, look: { x: 0, y: 0, w: 800, h: 800 }, near: { x: 0, y: 0, w: 800, h: 800 }, guide: 'đạo cụ và đồ bày trong nền: khung 800x800, đáy của hình là chỗ chạm đất' },
} as const
export type OwnKind = keyof typeof OWN_KINDS
/** Đồ cầm tay và đồ vật thì nhìn từ đâu cũng vẽ như nhau. */
export const hasSide = (kind: OwnKind) => kind !== 'hold' && kind !== 'thing'
/** Đầu của mọi id, để không trùng với món có sẵn. */
export const OWN_PREFIX = 'my-'
export const MAX_OWN_SHEETS = 12
/** Tay áo do app vẽ theo tư thế tay. */
export const SLEEVES = { gon: 'Gọn', rong: 'Rộng', ngan: 'Ngắn', tran: 'Không tay' } as const
export const OWN_COLORS: [string, string] = ['#7a4c2e', '#e0ab3f']

type Sleeve = keyof typeof SLEEVES
export type Box = [x: number, y: number, w: number, h: number]
const ArtShape = z.object({
  kind: z.enum(Object.keys(OWN_KINDS) as [OwnKind, ...OwnKind[]]),
  name: z.string(),
  svg: z.string(),
  colors: z.tuple([z.string(), z.string()]),
  /** Khung bao phần nhìn thấy, theo tọa độ của bản vẽ. */
  box: z.tuple([z.number(), z.number(), z.number().positive(), z.number().positive()]),
  /** Mũ trùm kín, không để tóc trên đỉnh lộ ra. */
  covers: z.boolean().optional(),
  /** Chỉ của tóc: lớp nằm sau đầu. */
  back: z.string().optional(),
  /** Hình nhìn từ bên, dùng khi nhân vật quay sang phải. Không có thì app uốn từ `svg`. */
  side: z.string().optional(),
  /** Chỉ của áo: kiểu tay áo, và phần dưới đi kèm khi vừa chọn áo. */
  sleeve: z.enum(Object.keys(SLEEVES) as [Sleeve, ...Sleeve[]]).optional(),
  lower: z.string().optional(),
})
/** Bản vẽ của một món. Công thức của mỗi hình giữ bản riêng, nên bỏ món khỏi kho thì hình cũ vẫn vẽ lại được. */
export type OwnArt = z.infer<typeof ArtShape> & { words?: string[] }
export type Owns = Record<string, OwnArt>
export const OwnsSchema = z.record(z.string(), ArtShape)

export const OwnPartSchema = ArtShape.extend({
  id: z.string(),
  /** Các chữ giúp app chọn món này theo mô tả. */
  words: z.array(z.string()),
  status: z.enum(['pending', 'approved', 'rejected']),
  createdAt: z.string(),
  /** Đã bỏ khỏi kho; giữ lại để id không bị dùng lần nữa. */
  removed: z.boolean().optional(),
})
export type OwnPart = z.infer<typeof OwnPartSchema>
export const OwnPartsSchema = z.object({ rev: z.number(), parts: z.array(OwnPartSchema) })
export type OwnPartsView = z.infer<typeof OwnPartsSchema>

const FRAME = { w: 840, h: 1200 }
/** `fill="main"` và `fill="trim"` trong bản vẽ đổi theo màu đang chọn. */
export function ownArt({ kind, svg }: Pick<OwnArt, 'kind' | 'svg'>, main: string, trim: string): string {
  if (!svg.trim()) return ''
  const tinted = svg.replace(/\b(fill|stroke)\s*=\s*(["'])\s*(main|trim)\s*\2/g, (_, key, quote, which) => `${key}=${quote}${which === 'main' ? main : trim}${quote}`)
  // Chỗ nắm phải là (0,0), nên khung của file bị bỏ qua.
  if (kind === 'hold') return cleanArt(tinted.replace(/\sviewBox\s*=\s*("[^"]*"|'[^']*')/, ''), FRAME)
  return cleanArt(tinted, kind === 'thing' ? { w: 800, h: 800 } : FRAME)
}
/** Lớp sau đầu của tóc. */
export const ownBack = ({ kind, back = '' }: Pick<OwnArt, 'kind' | 'back'>, main: string, trim: string) => (kind === 'hair' ? ownArt({ kind, svg: back }, main, trim) : '')
/** Hình nhìn từ bên theo cùng luật với hình nhìn thẳng. */
export function checkSideArt({ kind, colors, side }: Pick<OwnArt, 'kind' | 'colors' | 'side'>): void {
  if (!side?.trim()) return
  if (!hasSide(kind)) throw new ArtError(`${OWN_KINDS[kind].name} không cần hình nhìn từ bên`)
  try { checkOwn({ kind, colors, svg: side }) } catch (e) { throw new ArtError(`Hình nhìn từ bên: ${(e as Error).message}`) }
}
export function checkOwn(art: Pick<OwnArt, 'kind' | 'svg' | 'colors' | 'back' | 'lower'>): void {
  if (art.lower !== undefined && !Object.hasOwn(LOWERS, art.lower)) throw new ArtError(`lower: không có "${art.lower}". Chọn một trong: ${Object.keys(LOWERS).join(', ')}`)
  for (const c of art.colors) {
    if (!toHex(c)) throw new ArtError(`Không hiểu màu "${c}". Dùng mã như #2f7186`)
    if (isKeyColor(toHex(c)!)) throw new ArtError(`Màu ${c} quá gần màu hồng dùng để tách nền. Chọn màu khác`)
  }
  const drawn = ownArt(art, ...art.colors) + ownBack(art, ...art.colors)
  if (!drawn) throw new ArtError(`Món chưa có hình nào. Vẽ vào svg${art.kind === 'hair' ? ', hoặc back nếu chỉ có lớp sau đầu' : ''}`)
  const sheets = countSheets(drawn)
  if (sheets > MAX_OWN_SHEETS) throw new ArtError(`Mỗi món có tối đa ${MAX_OWN_SHEETS} tờ giấy, món này có ${sheets}. Gom các hình cùng lớp vào một <g>, hoặc nhờ AI gom giúp`)
}
/** Vì sao hình này chưa thành món dùng lại được; chuỗi rỗng là được. */
export function whyNotKeep(kind: OwnKind, svg: string): string {
  try { checkOwn({ kind, svg, colors: OWN_COLORS }); return '' } catch (error) { return (error as Error).message }
}

/** Chỉ phần cần để vẽ, bỏ từ khóa và trạng thái. */
export const bareArt = (art: OwnArt): OwnArt => ArtShape.parse(art)

export const ownOf = (owns: Owns | undefined, id: string): OwnArt | undefined => (owns && Object.hasOwn(owns, id) ? owns[id] : undefined)
/** Những món thuộc một loại, ở dạng của bộ khung để tìm theo mô tả. */
export function ownParts(owns: Owns, ...kinds: OwnKind[]): Record<string, Part> {
  return Object.fromEntries(Object.entries(owns).filter(([, a]) => kinds.includes(a.kind)).map(([id, a]) => [id, { name: a.name, words: [a.name, ...(a.words ?? [])].join('|') }]))
}
/** Gộp bản vẽ nằm sẵn trong công thức với kho đã duyệt; bản trong kho được ưu tiên. */
export function gatherOwns(given: Owns | undefined, base: Owns | undefined, mine: Owns): Owns {
  const extra = Object.fromEntries(Object.entries(given ?? {}).filter(([id]) => id.startsWith(OWN_PREFIX)))
  for (const art of Object.values(extra)) {
    checkOwn(art)
    checkSideArt(art)
  }
  return { ...base, ...extra, ...mine }
}
/** Phần `own` của công thức: chỉ bản vẽ của những món đang dùng. */
export function keepOwns(pool: Owns, used: string[]): { own?: Owns } {
  const own: Owns = {}
  for (const id of used) {
    const art = ownOf(pool, id)
    if (!art) continue
    own[id] = bareArt(art)
  }
  return Object.keys(own).length ? { own } : {}
}

export const OWN_GROUP = 'Món của tôi'
/** Đồ vật và đồ cầm tay của tôi, ở dạng đồ vật đứng trên đất: gốc tọa độ là giữa đáy. */
export function ownThings(owns: Owns = {}): Record<string, Thing> {
  return Object.fromEntries(Object.entries(owns).filter(([, a]) => a.kind === 'thing' || a.kind === 'hold').map(([id, art]) => {
    const [x, y, w, h] = art.box
    const words = ownParts({ [id]: art }, art.kind)[id]!.words
    return [id, { group: OWN_GROUP, name: art.name, words, box: [-w / 2, -h, w, h], colors: art.colors, draw: (c, d) => `<g transform="translate(${n(-x - w / 2)} ${n(-y - h)})">${ownArt(art, c, d)}</g>` } satisfies Thing]
  }))
}
