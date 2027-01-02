import { z } from 'zod'
import { COPY_PARTS, PART_NAMES } from '../shared/copies.ts'
import type { Api, Tool } from './episodeTools.ts'
import { OwnerSaid } from './ownerTools.ts'

export const COPY_INSTRUCTIONS = `
Bản sao lưu của từng tập: lời, cảnh, giọng, timeline, short, bài đăng ở một thời điểm.
- App tự chụp trước khi bạn ghi vào tập. Sắp làm việc lớn (viết lại nhiều ý, chia lại cảnh, dựng lại) thì copy_episode với tên dễ nhận ra.
- Chủ kênh nói tập bị hỏng, hay bạn nhận một tập agent khác làm dở: list_episode_copies, rồi compare_episode_copy để biết chỗ nào đã đổi. Kể cho chủ kênh nghe khác gì trước khi sửa.
- Chỉ hỏng vài chỗ thì read_episode_copy lấy nội dung cũ và sửa lại đúng chỗ đó, để không mất phần làm tốt sau này. Hỏng nhiều thì đề nghị restore_episode_copy, cả tập hoặc vài phần; chỉ gọi khi chủ kênh bảo.`

export function addCopyTools(tool: Tool, { get, post }: Pick<Api, 'get' | 'post'>): void {
  const Slug = z.string().min(1).describe('slug của tập')
  const Id = z.string().min(1).describe('id của bản sao lưu, ở list_episode_copies')
  const Part = z.enum(COPY_PARTS)
  const names = COPY_PARTS.map((p) => `${p} (${PART_NAMES[p].toLowerCase()})`).join(', ')
  const at = (slug: string, rest = '') => `/api/episodes/${encodeURIComponent(slug)}/copies${rest}`
  const one = (slug: string, id: string, rest: string) => at(slug, `/${encodeURIComponent(id)}/${rest}`)
  tool('list_episode_copies', 'Các bản sao lưu của một tập, mới nhất trước. by: app là tự chụp trước khi agent ghi, owner và agent là bấm chụp.', { slug: Slug }, true, ({ slug }) => get(at(slug)))
  tool('copy_episode', 'Sao lưu một tập ngay bây giờ, để sau này đối chiếu hoặc lấy lại. Gọi trước khi làm việc lớn. Tập chưa đổi gì so với bản gần nhất thì trả về đúng bản đó.', {
    slug: Slug, name: z.string().optional().describe('Tên dễ nhận ra, ví dụ "Trước khi viết lại ý 3"'),
  }, false, ({ slug, name }) => post(at(slug), { name }))
  tool('compare_episode_copy', 'So một bản sao lưu với tập bây giờ, từng phần: was là ở bản sao, now là bây giờ; chỉ có now là được thêm, chỉ có was là bị mất. state broken là file bây giờ bị hỏng.', { slug: Slug, id: Id }, true, ({ slug, id }) => get(one(slug, id, 'compare')))
  tool('read_episode_copy', `Đọc nguyên nội dung cũ của một phần trong bản sao lưu, để làm lại theo đó. part: ${names}.`, {
    slug: Slug, id: Id, part: Part, only: z.string().optional().describe('Chỉ lấy một ý (id của ý) hoặc một cảnh (id của cảnh), cho script, storyboard, timeline'),
  }, true, ({ slug, id, part, only }) => get(one(slug, id, `content?${new URLSearchParams({ part, ...(only && { only }) })}`)))
  tool('restore_episode_copy', `Đưa tập về như ở bản sao lưu, cả tập hoặc chỉ vài phần (parts: ${names}). Những gì làm sau bản đó ở các phần ấy sẽ bị thay, nên kể cho chủ kênh nghe khác gì (compare_episode_copy) rồi mới gọi. App tự chụp bản hiện tại trước, id ở before. Không đổi hình nhân vật, nền, đạo cụ trong kho.`, {
    slug: Slug, id: Id, parts: z.array(Part).min(1).optional().describe('Bỏ trống là cả tập'), ownerSaid: OwnerSaid,
  }, false, ({ slug, id, parts, ownerSaid }) => post(one(slug, id, 'restore'), { parts }, ownerSaid))
  tool('remove_episode_copy', 'Xóa một bản sao lưu, KHÔNG lấy lại được. Tập không bị đụng tới.', { slug: Slug, id: Id, ownerSaid: OwnerSaid }, false, ({ slug, id, ownerSaid }) => post(one(slug, id, 'remove'), {}, ownerSaid))
}
