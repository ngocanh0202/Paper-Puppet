import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import sharp from 'sharp'
import { z } from 'zod'
import { LOWERS } from '../shared/paper/body.ts'
import { OWN_KINDS, SLEEVES, type OwnKind, type OwnPartsView } from '../shared/paper/own.ts'
import { GESTURES, HANDS, MAX_FRAMES, type OwnGesturesView } from '../shared/paper/gesture.ts'
import { ANGLE, DEFAULT_TURN, MAX_MOVE, TURNS, TURN_PARTS, type OwnTurnsView } from '../shared/paper/turn.ts'
import { ITEM_KINDS } from '../shared/schema.ts'
import type { Api, Tool } from './episodeTools.ts'

const VIEW = 768
const Id = z.string().min(1)
/** Một số model gửi cả đối tượng thành chuỗi JSON. */
const Recipe = z.preprocess((v) => {
  if (typeof v !== 'string') return v
  try { return JSON.parse(v) } catch { return v }
}, z.record(z.string(), z.unknown())).optional()
const Seed = z.number().int().min(0).optional().describe('Đổi số để có phương án khác ở những món không nêu trong recipe')
const From = z.string().optional().describe('id của phương án cũ muốn sửa tiếp: chỉ ghi vào recipe những món cần đổi')
const PERSON = 'Chỉ ghi món muốn chọn, món khác app tự chọn theo mô tả. Ví dụ {"build":"map","hat":"non-la","outfit":"ao-lao-dong","outfitColor":"#7f8a45","holdRight":"giao","extras":[{"at":"than","svg":"<circle cx=\\"420\\" cy=\\"700\\" r=\\"30\\" fill=\\"#c43a3c\\"/>"}]}. head "cat-ngang" là mặt icon của app, dành riêng cho nhân vật của kênh (host): chọn nó thì tai, mũi, mắt, lông mày, râu, da đổi theo'
const SCENE = 'Nền: {"sky":"dem","far":"doanh-trai","ground":"dong-co","things":[{"what":"leu-trai","x":12,"y":84,"size":1.2}]}'
const PROP = 'Đạo cụ: {"thing":"trong-tran","color":"#c43a3c"}, hoặc tự vẽ {"svg":"<svg viewBox=\\"0 0 800 800\\">...</svg>"}'

/** Bộ khung giấy: chọn món, app vẽ. Công cụ nào cũng trả hình về để agent tự xem và sửa. */
export function addPaperTools(server: McpServer, tool: Tool, { get, post }: Pick<Api, 'get' | 'post'>, image: (file: string) => Promise<Buffer>): void {
  const look = (name: string, description: string, inputSchema: z.ZodRawShape, readOnlyHint: boolean, run: (args: any) => Promise<{ about: object; picture: Buffer }>) =>
    server.registerTool(name, { description, inputSchema, annotations: { readOnlyHint } }, (async (args: any) => {
      const { about, picture } = await run(args)
      const small = await sharp(picture).flatten({ background: '#cfc4a8' }).resize(VIEW, VIEW, { fit: 'inside', withoutEnlargement: true }).png().toBuffer()
      return { content: [{ type: 'text' as const, text: JSON.stringify(about) }, { type: 'image' as const, data: small.toString('base64'), mimeType: 'image/png' }] }
    }) as any)
  const saved = async (path: string, body: object) => {
    const { asset, notes } = await post(path, body)
    return { about: { assetId: asset.id, file: asset.file, recipe: asset.recipe, notes, ...(asset.warning && { warning: asset.warning }), next: 'Xem hình. Chưa ổn thì gọi lại với from là assetId. Ổn rồi thì mời chủ kênh duyệt.' }, picture: await image(asset.cutoutFile ?? asset.file) }
  }

  tool('list_paper_parts', 'Mọi món của bộ khung giấy để điền vào recipe: dáng người, mặt, tóc, mũ, áo, đồ cầm, màu, cảnh nền, đạo cụ, và luật tự vẽ SVG. Đọc trước khi lắp hình.', {
    kind: z.enum(['person', 'scene', 'prop']),
  }, true, async ({ kind }) => {
    const { colors, svg, things, own, ...kinds } = await get('/api/paper/parts')
    return { [kind]: kinds[kind], ...(kind !== 'person' && { things }), own, colors, svg }
  })
  look('preview_paper', 'Vẽ thử bằng bộ khung giấy và xem ngay, không lưu gì vào kho.', {
    kind: z.enum(['person', 'scene', 'prop']), about: z.string().optional().describe('Mô tả để app tự chọn món, tiếng Anh hoặc tiếng Việt'),
    recipe: Recipe.describe(`${PERSON}. ${SCENE}. ${PROP}`), seed: Seed,
    mood: z.string().optional().describe('Chỉ cho person: tinh-bo, venh-vao, so, tuc, vui, buon, ngac-nhien, nghi-ngo'), mouth: z.enum(['closed', 'open']).optional(),
  }, true, async (args) => {
    const { image: data, ...about } = await post('/api/paper/preview', args)
    return { about, picture: Buffer.from(data, 'base64') }
  })
  tool('list_my_parts', 'Món của tôi: món chủ kênh hoặc AI tự vẽ, dùng lại được cho mọi hình. Món đã duyệt thì có sẵn trong list_paper_parts, chọn bằng id. Xem hình bằng preview_my_part.', {
    withArt: z.boolean().optional().describe('true để kèm mã SVG'),
  }, true, async ({ withArt }) => {
    const { rev, parts }: OwnPartsView = await get('/api/parts')
    return { rev, parts: parts.map(({ box, createdAt, svg, back, side, ...p }) => ({ ...p, hasSide: Boolean(side), ...(withArt && { svg, back, side }) })) }
  })
  const Art = {
    kind: z.enum(Object.keys(OWN_KINDS) as [OwnKind, ...OwnKind[]]).describe(Object.entries(OWN_KINDS).map(([id, { name, guide }]) => `${id}: ${name}, ${guide}`).join('. ')),
    svg: z.string().describe('Theo luật svg của list_paper_parts, tối đa 12 tờ giấy. Chỗ muốn đổi màu được thì ghi fill="main" hoặc fill="trim"'),
    colors: z.array(z.string()).length(2).optional().describe('Màu ban đầu của main và trim'), covers: z.boolean().optional().describe('Chỉ cho hat: mũ trùm kín, giấu tóc trên đỉnh đầu'),
    back: z.string().optional().describe('Chỉ cho hair: SVG của lớp sau đầu. Tóc chỉ có lớp sau thì để svg là chuỗi rỗng'),
    sleeve: z.enum(Object.keys(SLEEVES) as [keyof typeof SLEEVES, ...(keyof typeof SLEEVES)[]]).optional().describe(`Chỉ cho outfit, kiểu tay áo: ${Object.entries(SLEEVES).map(([id, name]) => `${id} ${name.toLowerCase()}`).join(', ')}. Bỏ trống là gon`),
    lower: z.enum(Object.keys(LOWERS) as [string, ...string[]]).optional().describe('Chỉ cho outfit, phần dưới đi kèm. Bỏ trống là ta-ngan'),
  }
  const Side = z.string().optional().describe('Không bắt buộc, không dùng cho hold và thing: SVG của món khi người quay chếch sang phải, cùng hệ tọa độ. Bỏ trống thì app tự uốn từ svg')
  look('preview_my_part', 'Xem hình một món trong Món của tôi (chỉ ghi id), hoặc vẽ thử món mới (kind và svg) mà không lưu. Món mặc được thì hiện trên người mẫu; áo hiện trên ba dáng người.', {
    id: z.string().optional(), kind: Art.kind.optional(), svg: Art.svg.optional(), colors: Art.colors, covers: Art.covers, back: Art.back, sleeve: Art.sleeve, lower: Art.lower, side: Side,
  }, true, async (args) => ({ about: { saved: false }, picture: Buffer.from((await post('/api/parts/preview', args)).image, 'base64') }))
  look('add_my_part', 'Cất một món tự vẽ vào Món của tôi để dùng lại ở mọi nhân vật, nền, đạo cụ. Vẽ thử bằng preview_my_part tới khi vừa ý rồi mới cất. Chủ kênh duyệt xong thì mới dùng được.', {
    name: z.string().describe('Tên tiếng Việt, ngắn'), words: z.array(z.string()).optional().describe('Từ khóa Việt và Anh, để app tự chọn món khi mô tả nói tới'), ...Art, side: Side,
  }, false, async (args) => {
    const { part, image: data } = await post('/api/parts', args)
    return { about: { id: part.id, status: part.status, next: 'Mời chủ kênh duyệt ở tab Kho, phần Món của tôi. Duyệt rồi thì ghi id này vào recipe.' }, picture: Buffer.from(data, 'base64') }
  })
  const Turn = {
    angle: z.number().describe(`Góc quay, ${ANGLE.min} đến ${ANGLE.max} độ`),
    move: z.record(z.string(), z.array(z.number())).optional().describe(`Dời riêng từng phần: {"mui":[6,0]} là [sang phải, xuống dưới], mỗi số từ -${MAX_MOVE} đến ${MAX_MOVE}. Các phần: ${Object.entries(TURN_PARTS).map(([id, name]) => `${id} (${name.toLowerCase()})`).join(', ')}`),
  }
  tool('list_turns', 'Các kiểu quay mặt sang bên: có sẵn (builtin) và tự tạo (turns). Đặt id vào turn của nhân vật trong cảnh hoặc của khối actor trên timeline. Chỉ dùng được kiểu có sẵn và kiểu đã duyệt.', {}, true, async () => {
    const { rev, turns }: OwnTurnsView = await get('/api/turns')
    return { rev, default: DEFAULT_TURN, builtin: Object.entries(TURNS).map(([id, { name, turn }]) => ({ id, name, ...turn })), turns: turns.map(({ createdAt, ...t }) => t) }
  })
  look('preview_turn', 'Xem một kiểu quay mặt (id), hoặc thử kiểu mới (angle và move) mà không lưu. Hình luôn quay sang phải; quay sang trái là lật ngược lại.', {
    id: z.string().optional(), angle: Turn.angle.optional(), move: Turn.move,
    character: z.string().optional().describe('slug nhân vật lắp từ bộ khung giấy, đã có hình gốc. Bỏ trống là người mẫu'), mood: z.string().optional().describe('Biểu cảm, bỏ trống là tinh-bo'),
  }, true, async (args) => ({ about: { saved: false }, picture: Buffer.from((await post('/api/turns/preview', args)).image, 'base64') }))
  look('add_turn', 'Lưu một kiểu quay mặt mới, dùng được cho mọi nhân vật lắp từ bộ khung giấy ở mọi tập. Thử bằng preview_turn trên vài nhân vật khác nhau trước. Chủ kênh duyệt xong thì mới dùng được.', {
    name: z.string().describe('Tên tiếng Việt, ngắn'), ...Turn,
  }, false, async (args) => {
    const { turn, image: data } = await post('/api/turns', args)
    return { about: { id: turn.id, status: turn.status, next: 'Mời chủ kênh duyệt ở tab Kho, phần Kiểu quay.' }, picture: Buffer.from(data, 'base64') }
  })
  const Moves = {
    frames: z.array(z.record(z.string(), z.unknown())).describe(`Từ 2 đến ${MAX_FRAMES} mốc, mốc đầu có at 0. Mỗi mốc: {"at": giây, "left": tay, "right": tay}, left và right là bên trái và bên phải hình; tay không ghi thì về dáng gốc. Tay ghi {"shoulder","elbow"}: vai 0 là buông, 90 là dang ngang, 180 là giơ thẳng; khuỷu 0 là duỗi, dương là gập lên phía ngoài, âm là gập vào trong. Hoặc ghi {"to":[x,y],"bend":"up"|"down"}: đưa bàn tay tới chỗ đó, gốc là cằm, x dương ra phía tay đó, y dương xuống dưới; miệng khoảng y -40, trán -160, đỉnh đầu -260, ngực 110, bụng 220. Thêm được "hand" (${Object.entries(HANDS).map(([id, name]) => `${id} ${name.toLowerCase()}`).join(', ')}) và "wrist" (xoay cổ tay và đồ cầm, độ). Cử chỉ một tay thì ghi vào right; app tự đổi tay khi tay đó đang cầm đồ. Nên bắt đầu và kết thúc bằng mốc trống, trừ khi lặp`),
    loop: z.boolean().optional().describe('Lặp lại tới hết khối'), item: z.boolean().optional().describe('Làm bằng tay đang cầm đồ'), empty: z.boolean().optional().describe('Cất đồ cầm tay trong lúc làm'),
  }
  tool('list_gestures', 'Các cử chỉ của tay: có sẵn (builtin) và tự tạo (gestures). Đặt id vào gesture của nhân vật trong cảnh, hoặc vào gestures của khối actor trên timeline. Chỉ dùng được cử chỉ có sẵn và cử chỉ đã duyệt. Nhân vật ComfyUI không cử động tay được.', {}, true, async () => {
    const { rev, gestures }: OwnGesturesView = await get('/api/gestures')
    return { rev, builtin: Object.entries(GESTURES).map(([id, { name, when, gesture: { frames, loop } }]) => ({ id, name, when, seconds: frames.at(-1)!.at, loop: Boolean(loop) })), gestures: gestures.map(({ createdAt, ...g }) => g) }
  })
  look('preview_gesture', 'Xem một cử chỉ (id), hoặc thử cử chỉ mới (frames) mà không lưu. Hình trả về là sáu lúc liên tiếp, từ trái sang phải.', {
    id: z.string().optional(), ...Moves, frames: Moves.frames.optional(), character: z.string().optional().describe('slug nhân vật lắp từ bộ khung giấy, đã có hình gốc. Bỏ trống là người mẫu'),
  }, true, async (args) => {
    const { image: data, seconds } = await post('/api/gestures/preview', args)
    return { about: { saved: false, seconds }, picture: Buffer.from(data, 'base64') }
  })
  look('add_gesture', 'Lưu một cử chỉ mới, dùng được cho mọi nhân vật lắp từ bộ khung giấy ở mọi tập. Thử bằng preview_gesture trên vài nhân vật khác nhau trước. Chủ kênh duyệt xong thì mới dùng được.', {
    name: z.string().describe('Tên tiếng Việt, ngắn'), ...Moves,
  }, false, async (args) => {
    const { gesture, image: data } = await post('/api/gestures', args)
    return { about: { id: gesture.id, status: gesture.status, next: 'Mời chủ kênh duyệt ở tab Kho, phần Cử chỉ.' }, picture: Buffer.from(data, 'base64') }
  })
  look('draw_paper_character', 'Lắp một phương án cho nhân vật từ bộ khung giấy, có hình ngay, không cần ComfyUI. Chủ kênh vẫn chọn hình gốc. Sau khi có hình gốc thì vẽ biểu cảm bằng draw_expressions, không cần đặt khung mặt.', {
    slug: Id, recipe: Recipe.describe(PERSON), seed: Seed, from: From,
  }, false, ({ slug, ...body }) => saved(`/api/characters/${encodeURIComponent(slug)}/paper`, body))
  look('draw_paper_item', 'Lắp một phương án cho nền hoặc đạo cụ trong kho từ bộ khung giấy, có hình ngay. Đạo cụ chưa có sẵn thì tự vẽ bằng svg. Chủ kênh vẫn duyệt.', {
    kind: z.enum(ITEM_KINDS), slug: Id, recipe: Recipe.describe(`${SCENE}. ${PROP}`), seed: Seed, from: From,
  }, false, ({ kind, slug, ...body }) => saved(`/api/library/${kind}/${encodeURIComponent(slug)}/paper`, body))
}
