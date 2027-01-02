import { rulesFor } from './rules.ts'
import { z } from 'zod'
import { COVER_COLORS, COVER_LAYOUTS, COVER_LOOKS, COVER_TONES, CoverLayoutSchema, CoverPartSchema, CoverTextSchema, type CoverTone } from '../shared/cover.ts'
import { LensSchema } from '../shared/timeline.ts'
import type { Api, Tool } from './episodeTools.ts'
import { OwnerSaid, type Owner } from './ownerTools.ts'

export const PUBLISH_INSTRUCTIONS = `
Đăng video (đọc read_guide publish): ảnh bìa, tiêu đề, mô tả, hashtag. App không tự đăng lên YouTube.
- Bạn gợi ý bằng propose_publish và make_cover; chủ kênh chọn trên trang hoặc bảo bạn chọn thay bằng choose_publish. Phần họ đã tự viết, mẫu họ đã chỉnh thì giữ nguyên.
- Làm ảnh bìa xong luôn nhìn lại bằng view_cover rồi mới đưa. Ảnh bìa không đụng tới video đã dựng nên không cần asked.
- Chủ kênh muốn lưu file xuất ở chỗ khác thì đưa folder cho start_render, export_cover. Họ không nói thì bỏ trống, đừng tự chọn.`

const Id = z.string().min(1)
const Slug = Id.describe('slug của tập')
const ShortId = z.string().optional().describe('id của bản short; bỏ trống là video dài')
const Folder = z.string().optional().describe('Đường dẫn đầy đủ của thư mục chủ kênh muốn lưu. Bỏ trống là lưu ở thư mục renders của tập')
const names = (list: Record<string, { name: string } | string>) => Object.entries(list).map(([k, v]) => `${k} (${typeof v === 'string' ? v.toLowerCase() : v.name.toLowerCase()})`).join(', ')
const told = (list: Record<string, { name: string; words: string }>) => Object.entries(list).map(([k, v]) => `${k} (${v.words})`).join('; ')
const Shape = {
  name: z.string().optional().describe('Tên mẫu, ví dụ "Mặt vua hoảng"'),
  at: z.number().min(0).optional().describe('Lấy hình ở giây nào của video dài. Đổi giây thì người và khung nhìn về như trong video, chữ giữ nguyên'),
  view: LensSchema.optional().describe('Khung nhìn: x, y là tâm (0-1), scale là độ phóng, 1 là thấy hết nền'),
  parts: z.record(z.string(), CoverPartSchema.nullable()).optional().describe('Chỉnh từng người, đồ vật. Khóa là slug nhân vật, tên đồ vật, hoặc id trong parts. x, y, scale theo tọa độ của cảnh: người lớn cao 0,5, chân ở 0,95. talking là há miệng. null là trả về như trong video'),
  texts: z.array(CoverTextSchema).max(6).optional().describe(`Chữ trên ảnh; gửi lên là thay cả danh sách. x, y là tâm khối chữ, size là cỡ chữ so với chiều cao khung (nên từ 0,14). color: ${names(COVER_COLORS)}. look: ${names(COVER_LOOKS)}. hot là một từ trong dòng được tô màu khác, màu ở hotColor`),
  layout: CoverLayoutSchema.optional().describe(`Xếp lại một lần theo bố cục có sẵn rồi chỉnh tiếp được; tự đặt chỗ và cỡ chữ, tự bật light. kind: ${told(COVER_LAYOUTS)}. who là nhân vật chính, other là người kia, thứ to hoặc món đồ (slug hoặc tên); bỏ trống thì app chọn. flip đổi bên trái phải`),
  light: z.strictObject({ on: z.array(Id).min(1).max(4), tone: z.enum(Object.keys(COVER_TONES) as [CoverTone, ...CoverTone[]]).optional(), strength: z.number().min(0).max(1).optional() }).nullable().optional().describe(`Làm nổi người, đồ vật trong on (slug, tên hoặc id): nền tối và mờ đi, sau lưng có quầng sáng. tone: ${told(COVER_TONES)}. strength 0-1, bỏ trống là 0,7. null là thôi`),
}

export function addPublishTools(tool: Tool, { get, post }: Pick<Api, 'get' | 'post'>, owner: Owner): void {
  const at = (slug: string, rest = '') => `/api/episodes/${encodeURIComponent(slug)}/publish${rest}`
  const cover = (id: string, rest = '') => `/covers/${encodeURIComponent(id)}${rest}`
  tool('get_publish', 'Phần để đăng của tập: tiêu đề đang dùng và các gợi ý, mô tả, hashtag, chữ hoàn chỉnh để dán (text), điều nên sửa (issues), các mẫu ảnh bìa, mẫu đang chọn. owner là những phần chủ kênh đã tự viết. Có coverId thì xem kỹ một mẫu: ai ở đâu, chữ gì, thiếu hình nào.', {
    slug: Slug, coverId: z.string().optional(),
  }, true, async ({ slug, coverId }) => {
    const [view, rules] = await Promise.all([get(at(slug, coverId ? cover(coverId) : '')), rulesFor(get, 'bia')])
    return { ...(rules.length && { rules }), ...view }
  })
  tool('propose_publish', 'Gợi ý tiêu đề, mô tả, hashtag cho video dài hoặc một short. titles thay cả danh sách gợi ý cũ, chủ kênh bấm chọn một cái. Hashtag chỉ gửi cái riêng của tập: hashtag của kênh và phần ghi nguồn nhạc app tự nối. kept là phần chủ kênh đã tự viết nên giữ nguyên.', {
    slug: Slug, shortId: ShortId, titles: z.array(z.object({ text: Id.describe('Tối đa 100 ký tự, nên dưới 60, tên truyện ở đầu'), why: z.string().optional().describe('Vì sao đáng bấm, một câu') })).min(1).max(8).optional(),
    description: z.string().optional(), hashtags: z.array(z.string()).optional(),
  }, false, ({ slug, ...body }) => post(at(slug, '/propose'), body))
  owner('choose_publish', 'Chọn hoặc sửa thay chủ kênh: tiêu đề đang dùng, mô tả, hashtag, ảnh bìa đang dùng (coverId). Chỉ gửi trường cần đổi. rev lấy ở get_publish.', {
    slug: Slug, shortId: ShortId, title: z.string().optional(), description: z.string().optional(), hashtags: z.array(z.string()).optional(), coverId: z.string().optional(),
  }, ({ slug, rev, ...body }) => [at(slug, '/edit'), body], 'episode')
  tool('make_cover', 'Làm một mẫu ảnh bìa 1280x720 từ một giây của video dài. Trả về từng người, đồ vật kèm chỗ đứng để chỉnh tiếp bằng edit_cover. Xem bằng view_cover.', { slug: Slug, ...Shape, at: z.number().min(0).describe('Lấy hình ở giây nào của video dài'), ownerSaid: OwnerSaid.optional() }, false,
    ({ slug, ownerSaid, ...body }) => post(at(slug, '/covers'), body, ownerSaid))
  tool('edit_cover', 'Chỉnh một mẫu ảnh bìa. Mẫu chủ kênh đã chỉnh hoặc đã chọn thì chỉ sửa khi họ bảo, kèm ownerSaid; không thì làm mẫu mới.', { slug: Slug, id: Id.describe('id của mẫu'), ...Shape, rev: z.number().int().describe('rev trong get_publish'), ownerSaid: OwnerSaid.optional() }, false,
    ({ slug, id, ownerSaid, ...body }) => post(at(slug, cover(id, '/edit')), body, ownerSaid))
  owner('remove_cover', 'Bỏ một mẫu ảnh bìa.', { slug: Slug, id: Id }, ({ slug, id }) => [at(slug, cover(id, '/remove')), {}])
  tool('export_cover', 'Lưu ảnh bìa ra file JPG 1280x720 dưới 2 MB. Không đè file có sẵn. Trả về đường dẫn.', { slug: Slug, id: Id, folder: Folder }, false, ({ slug, id, folder }) => post(at(slug, cover(id, '/export')), { folder }))
}
