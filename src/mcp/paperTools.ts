import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import sharp from 'sharp'
import { z } from 'zod'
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
const PERSON = 'Chỉ ghi món muốn chọn, món khác app tự chọn theo mô tả. Ví dụ {"build":"map","hat":"non-la","outfit":"ao-lao-dong","outfitColor":"#7f8a45","holdRight":"giao","extras":[{"at":"than","svg":"<circle cx=\\"420\\" cy=\\"700\\" r=\\"30\\" fill=\\"#c43a3c\\"/>"}]}'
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
    const { colors, svg, things, ...kinds } = await get('/api/paper/parts')
    return { [kind]: kinds[kind], ...(kind !== 'person' && { things }), colors, svg }
  })
  look('preview_paper', 'Vẽ thử bằng bộ khung giấy và xem ngay, không lưu gì vào kho.', {
    kind: z.enum(['person', 'scene', 'prop']), about: z.string().optional().describe('Mô tả để app tự chọn món, tiếng Anh hoặc tiếng Việt'),
    recipe: Recipe.describe(`${PERSON}. ${SCENE}. ${PROP}`), seed: Seed,
    mood: z.string().optional().describe('Chỉ cho person: tinh-bo, venh-vao, so, tuc, vui, buon, ngac-nhien, nghi-ngo'), mouth: z.enum(['closed', 'open']).optional(),
  }, true, async (args) => {
    const { image: data, ...about } = await post('/api/paper/preview', args)
    return { about, picture: Buffer.from(data, 'base64') }
  })
  look('draw_paper_character', 'Lắp một phương án cho nhân vật từ bộ khung giấy, có hình ngay, không cần ComfyUI. Chủ kênh vẫn chọn hình gốc. Sau khi có hình gốc thì vẽ biểu cảm bằng draw_expressions, không cần đặt khung mặt.', {
    slug: Id, recipe: Recipe.describe(PERSON), seed: Seed, from: From,
  }, false, ({ slug, ...body }) => saved(`/api/characters/${encodeURIComponent(slug)}/paper`, body))
  look('draw_paper_item', 'Lắp một phương án cho nền hoặc đạo cụ trong kho từ bộ khung giấy, có hình ngay. Đạo cụ chưa có sẵn thì tự vẽ bằng svg. Chủ kênh vẫn duyệt.', {
    kind: z.enum(ITEM_KINDS), slug: Id, recipe: Recipe.describe(`${SCENE}. ${PROP}`), seed: Seed, from: From,
  }, false, ({ kind, slug, ...body }) => saved(`/api/library/${kind}/${encodeURIComponent(slug)}/paper`, body))
}
