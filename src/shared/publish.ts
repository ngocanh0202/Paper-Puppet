import { z } from 'zod'
import { CoverSchema, type Cover } from './cover.ts'

/** Giới hạn của YouTube. */
export const LIMITS = { title: 100, description: 5000, hashtags: 60 }
/** Dài hơn mức này thì điện thoại dễ cắt mất đuôi. */
const SHOWN_TITLE = 60
/** Tên truyện nên bắt đầu trước ký tự này. */
const EARLY = 20
const MANY_TAGS = 5

export const POST_FIELDS = ['title', 'description', 'hashtags'] as const
export type PostField = (typeof POST_FIELDS)[number]
export const TitleIdeaSchema = z.object({ id: z.string(), text: z.string(), /** Vì sao tiêu đề này đáng bấm. */ why: z.string().optional() })
export const PostSchema = z.object({
  titles: z.array(TitleIdeaSchema),
  title: z.string(),
  description: z.string(),
  hashtags: z.array(z.string()),
  /** Trường chủ kênh đã tự viết: agent không đổi được. */
  owner: z.array(z.enum(POST_FIELDS)),
})
export type Post = z.infer<typeof PostSchema>
/** `posts`: khóa `long` là video dài, còn lại là id của short. */
export const PublishSchema = z.object({
  rev: z.number(), posts: z.record(z.string(), PostSchema), covers: z.array(CoverSchema),
  coverId: z.string().optional(), /** Chủ kênh tự chọn ảnh bìa. */ coverByOwner: z.boolean().optional(),
})
export type Publish = z.infer<typeof PublishSchema>
export const LONG = 'long'

export interface PostView extends Post {
  /** Trống là video dài. */
  shortId?: string
  name: string
  /** Hashtag của tập rồi tới của kênh, đã bỏ trùng. */
  allHashtags: string[]
  /** Chữ để dán vào ô mô tả: mô tả, hashtag, ghi nguồn. */
  text: string
  issues: string[]
}
export type CoverCard = Pick<Cover, 'id' | 'name' | 'at' | 'by'> & { version: string }
export interface PublishView { rev: number; posts: PostView[]; covers: CoverCard[]; coverId?: string; /** Nơi lưu ảnh bìa khi không chọn chỗ khác. */ folder: string }

/** Một hashtag viết liền, không có dấu #. Chữ đầu mỗi từ viết hoa để còn đọc được. */
export function cleanTag(text: string): string {
  const words = text.normalize('NFC').split(/[^\p{L}\p{N}_]+/u).filter(Boolean)
  return words.length > 1 ? words.map((w) => w[0]!.toUpperCase() + w.slice(1)).join('') : words[0] ?? ''
}
export function cleanTags(list: string[]): string[] {
  const seen = new Set<string>()
  return list.map(cleanTag).filter((t) => {
    const key = t.toLowerCase()
    return t && !seen.has(key) && seen.add(key)
  })
}
/** Chữ gõ trong ô hashtag: có dấu # thì tách theo #, không thì theo dấu phẩy và xuống dòng. */
export const parseTags = (text: string): string[] => cleanTags(text.split(text.includes('#') ? /[#,\n]/ : /[,\n]/))
export const writeTags = (tags: string[]) => tags.map((t) => `#${t}`).join(' ')

export const postText = (description: string, tags: string[], credits: string) => [description.trim(), writeTags(tags), credits.trim()].filter(Boolean).join('\n\n')

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase()
/** `topic` là tên truyện, để nhắc đặt nó gần đầu câu; short thì không cần. */
export function checkPost({ title, hashtags, text }: { title: string; hashtags: string[]; text: string }, topic?: string): string[] {
  const issues: string[] = []
  const length = [...title].length
  if (length > LIMITS.title) issues.push(`Tiêu đề dài ${length} ký tự, YouTube chỉ nhận tối đa ${LIMITS.title}`)
  else if (length > SHOWN_TITLE) issues.push(`Tiêu đề dài ${length} ký tự, trên điện thoại dễ bị cắt mất phần sau. Nên dưới ${SHOWN_TITLE}`)
  const letters = title.replace(/[^\p{L}]/gu, '')
  if (letters.length > 8 && letters === letters.toUpperCase()) issues.push('Tiêu đề viết hoa cả câu. YouTube khuyên hạn chế, chỉ viết hoa chữ cần nhấn')
  if (topic && title) {
    const at = plain(title).indexOf(plain(topic))
    if (at < 0) issues.push(`Tiêu đề chưa có "${topic}", người tìm tên truyện khó thấy video`)
    else if (at > EARLY) issues.push(`"${topic}" nằm xa đầu tiêu đề, dễ bị cắt mất. Đưa lên đầu câu`)
  }
  if (hashtags.length > LIMITS.hashtags) issues.push(`Quá ${LIMITS.hashtags} hashtag thì YouTube bỏ qua tất cả`)
  else if (hashtags.length > MANY_TAGS) issues.push(`Đang có ${hashtags.length} hashtag. Nên giữ 3-${MANY_TAGS} cái sát nội dung nhất`)
  if ([...text].length > LIMITS.description) issues.push(`Mô tả kèm hashtag và ghi nguồn dài ${[...text].length} ký tự, YouTube chỉ nhận ${LIMITS.description}`)
  return issues
}
