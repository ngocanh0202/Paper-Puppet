import sharp from 'sharp'
import { sameName } from '../shared/names.ts'
import { ArtError } from '../shared/paper/art.ts'
import { partLook } from '../shared/paper/look.ts'
import { OWN_COLORS, OWN_KINDS, OWN_PREFIX, OwnPartsSchema, bareArt, checkOwn, checkSideArt, ownArt, ownBack, type Box, type OwnArt, type OwnPart, type OwnPartsView, type Owns } from '../shared/paper/own.ts'
import { svg, toHex } from '../shared/paper/paint.ts'
import type { AssetStatus } from '../shared/schema.ts'
import { mutate } from './assets.ts'
import { InvalidError, NotFoundError } from './errors.ts'
import { uniqueSlug } from './slug.ts'
import { ConflictError, type Store } from './store.ts'

const PATH = 'library/parts.json'
const EDGE = 40
const MEASURE = 600
/** Bóng của tờ giấy nhạt hơn mức này, không tính vào hình. */
const SOLID = 170
const LOOK = 480
const WIDE_LOOK = 760
const MAX_WORDS = 20

export type PartDraft = Pick<OwnArt, 'kind' | 'svg' | 'covers' | 'back' | 'sleeve' | 'lower' | 'side'> & { colors?: [string, string] }
export type PartInput = PartDraft & { name: string; words?: string[] }

/** Món của tôi: món tự vẽ, duyệt rồi thì dùng được cho mọi nhân vật, nền và đạo cụ. */
export class PartService {
  constructor(private readonly store: Store) {}

  async view(): Promise<OwnPartsView> {
    const { rev, parts } = await this.read()
    return { rev, parts: parts.filter((p) => !p.removed) }
  }

  /** Những món được dùng để vẽ. */
  async approved(): Promise<Owns> {
    return Object.fromEntries((await this.view()).parts.filter((p) => p.status === 'approved').map((p) => [p.id, { ...bareArt(p), words: p.words }]))
  }

  /** Hình nhìn từ bên của từng món đã duyệt, kể cả món đã bỏ. */
  async sides(): Promise<Map<string, { svg: string; side?: string }>> {
    return new Map((await this.read()).parts.filter((p) => p.status === 'approved').map((p) => [p.id, { svg: p.svg, side: p.side }]))
  }

  async add(input: PartInput): Promise<{ part: OwnPart; image: string }> {
    const name = nameOf(input.name)
    const art = await measured(input, name)
    const image = await look(art)
    let part!: OwnPart
    await mutate(this.store, PATH, OwnPartsSchema, ({ parts }) => {
      unique(parts, name)
      part = { ...art, id: OWN_PREFIX + uniqueSlug(name, parts.map((p) => p.id.slice(OWN_PREFIX.length))), words: wordsOf(input.words ?? []), status: 'pending', createdAt: new Date().toISOString() }
      parts.push(part)
    }, { rev: 0, parts: [] })
    return { part, image }
  }

  /** Xem một món trong kho, hoặc vẽ thử một món chưa lưu. */
  async preview(of: { id: string } | PartDraft): Promise<{ image: string }> {
    if (!('id' in of)) return { image: await look(await measured(of, 'Vẽ thử')) }
    return { image: await look(find((await this.read()).parts, of.id)) }
  }

  review(id: string, status: AssetStatus, rev: number): Promise<OwnPartsView> {
    return this.change(id, rev, (part) => { part.status = status })
  }

  /** `side` rỗng là bỏ hình nhìn từ bên. */
  edit(id: string, { name, words, side }: { name?: string; words?: string[]; side?: string }, rev: number): Promise<OwnPartsView> {
    return this.change(id, rev, async (part, parts) => {
      if (side !== undefined) {
        delete part.side
        if (side.trim()) {
          await checkSide(part, side)
          part.side = side
        }
      }
      if (name !== undefined) {
        part.name = nameOf(name)
        unique(parts.filter((p) => p !== part), part.name)
      }
      if (words !== undefined) part.words = wordsOf(words)
    })
  }

  /** Hình đã vẽ bằng món này giữ bản vẽ riêng nên không đổi. */
  remove(id: string, rev: number): Promise<OwnPartsView> {
    return this.change(id, rev, (part) => { part.removed = true })
  }

  private async change(id: string, rev: number, edit: (part: OwnPart, parts: OwnPart[]) => void | Promise<void>): Promise<OwnPartsView> {
    const doc = await this.read()
    if (doc.rev !== rev) throw new ConflictError()
    await edit(find(doc.parts, id), doc.parts)
    await this.store.write(PATH, doc, rev)
    return this.view()
  }

  private read = async (): Promise<OwnPartsView> => (await this.store.read(PATH, OwnPartsSchema)) ?? { rev: 0, parts: [] }
}

function find(parts: OwnPart[], id: string): OwnPart {
  const part = parts.find((p) => p.id === id && !p.removed)
  if (!part) throw new NotFoundError(`Trong Món của tôi không có "${id}"`)
  return part
}
function nameOf(name: string): string {
  if (!name.trim()) throw new InvalidError('Món cần có tên')
  return name.trim()
}
function unique(parts: OwnPart[], name: string): void {
  if (parts.some((p) => !p.removed && sameName(p.name, name))) throw new InvalidError(`Trong Món của tôi đã có "${name}". Đặt tên khác`)
}
/** Các dấu này có nghĩa riêng khi tìm món theo mô tả, xem match.ts. */
const wordsOf = (words: string[]) => [...new Set(words.map((w) => w.replace(/[|=!]/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean))].slice(0, MAX_WORDS)

const look = async (art: OwnArt) => (await sharp(Buffer.from(partLook(art, art.kind === 'outfit' || art.side ? WIDE_LOOK : LOOK))).flatten({ background: '#cfc4a8' }).png().toBuffer()).toString('base64')

/** Lọc bản vẽ, vẽ thử rồi đo phần nhìn thấy: đồ vật nhờ đó đứng đúng trên đất, và món đặt sai chỗ bị báo ngay. */
async function measured({ kind, svg: source, covers, back, side, sleeve = 'gon', lower = 'ta-ngan', colors = OWN_COLORS }: PartDraft, name: string): Promise<OwnArt> {
  const art = { kind, name, svg: source, colors, ...(kind === 'hat' && covers && { covers }), ...(kind === 'hair' && back?.trim() && { back }), ...(kind === 'outfit' && { sleeve, lower }) }
  checkOwn(art)
  art.colors = colors.map((c) => toHex(c)!) as [string, string]
  const box = await boxOf(art)
  if (!side?.trim()) return { ...art, box }
  await checkSide(art, side)
  return { ...art, box, side }
}

/** Hình nhìn từ bên theo cùng hệ tọa độ và cùng luật với hình nhìn thẳng. */
async function checkSide({ kind, colors }: Pick<OwnArt, 'kind' | 'colors'>, side: string): Promise<void> {
  checkSideArt({ kind, colors, side })
  try { await boxOf({ kind, colors, svg: side }) } catch (e) { throw e instanceof ArtError ? new ArtError(`Hình nhìn từ bên: ${e.message}`) : e }
}

async function boxOf(art: Pick<OwnArt, 'kind' | 'svg' | 'colors' | 'back'>): Promise<Box> {
  const { kind, colors: [main, trim] } = art
  const { paper, near, guide } = OWN_KINDS[kind]
  const view = { x: paper.x - EDGE, y: paper.y - EDGE, w: paper.w + EDGE * 2, h: paper.h + EDGE * 2 }
  const scale = MEASURE / view.w
  const { data, info } = await sharp(Buffer.from(svg(view, MEASURE, Math.round(view.h * scale), ownBack(art, main, trim) + ownArt(art, main, trim), null))).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  let [left, top, right, bottom] = [info.width, info.height, -1, -1]
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[(y * info.width + x) * 4 + 3]! < SOLID) continue
      left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y)
    }
  }
  if (right < 0) throw new ArtError(`Vẽ xong không thấy gì trong khung. ${OWN_KINDS[kind].name} ${guide}`)
  if (left < 1 || top < 1 || right > info.width - 2 || bottom > info.height - 2) throw new ArtError(`Món vẽ tràn ra ngoài khung. Thu nhỏ lại: x từ ${paper.x} đến ${paper.x + paper.w}, y từ ${paper.y} đến ${Math.round(paper.y + paper.h)}`)
  const box: Box = [left / scale + view.x, top / scale + view.y, (right + 1 - left) / scale, (bottom + 1 - top) / scale].map((v) => Math.round(v * 10) / 10) as Box
  const [x, y, w, h] = box
  if (x > near.x + near.w || x + w < near.x || y > near.y + near.h || y + h < near.y) throw new ArtError(`Món không nằm ở chỗ của ${OWN_KINDS[kind].name.toLowerCase()}. Vẽ lại theo hệ tọa độ: ${guide}`)
  return box
}
