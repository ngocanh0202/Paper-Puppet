import { z } from 'zod'
import { fold } from './paper/paint.ts'

/** Chủ kênh định làm gì với tập. Chỉ là nhãn: không khóa, không ẩn gì, app không tự đổi. */
export const MARKS = ['doing', 'paused', 'done', 'posted'] as const
export type Mark = (typeof MARKS)[number]
export const MARK_NAMES: Record<Mark, string> = { doing: 'Đang làm', paused: 'Tạm dừng', done: 'Hoàn thành', posted: 'Đã đăng' }
/** Nằm riêng khỏi episode.json, nên đổi nhãn không tính là sửa tập. */
export const EpisodeMarkSchema = z.object({ rev: z.number().int(), mark: z.enum(MARKS) })
export type EpisodeMark = z.infer<typeof EpisodeMarkSchema>

/** Một tập trong Thùng rác. `recorded` là số câu chủ kênh tự thu: thứ không làm lại được bằng máy. */
export interface TrashCard { slug: string; title: string; /** Bỏ vào lúc nào. */ at?: string; recorded: number; renders: number; bytes: number }
/** Thẻ của một tập ở tab Tập phim. */
export interface EpisodeCard {
  slug: string; rev: number; /** Tên tập. */ title: string; /** Tiêu đề video dài đã chọn. */ name?: string
  /** Độ dài video dài. Null là chưa có lời nào. */
  seconds: number | null; /** Chưa dựng, hoặc còn câu chưa có giọng. */ estimated: boolean
  /** Đang làm tới đâu, viết cho người xem. */
  stage: string; /** Đã có timeline. */ built: boolean; shorts: number
  /** Địa chỉ hình: bìa đã chọn, không có thì khung hình đầu video. */
  image?: string; changedAt: string; mark: Mark; /** `rev` để đổi nhãn. */ markRev: number; /** File của tập bị hỏng: lý do. */ broken?: string
}
export interface StudioView { episodes: EpisodeCard[]; trash: TrashCard[] }

/** Lọc thẻ theo chữ tìm (tên tập, tiêu đề video; bỏ dấu) và theo nhãn. `counts` chỉ theo chữ tìm, để biết tập nằm ở nhãn nào. */
export function findEpisodes(cards: EpisodeCard[], text: string, mark?: Mark): { shown: EpisodeCard[]; counts: Record<Mark | 'all', number> } {
  const words = fold(text).split(/\s+/).filter(Boolean)
  const found = cards.filter((c) => { const name = fold(`${c.title} ${c.name ?? ''}`); return words.every((w) => name.includes(w)) })
  const of = (m: Mark) => found.filter((c) => c.mark === m)
  const shown = mark ? of(mark) : [...found.filter((c) => c.mark !== 'posted'), ...of('posted')]
  return { shown, counts: { all: found.length, doing: of('doing').length, paused: of('paused').length, done: of('done').length, posted: of('posted').length } }
}
