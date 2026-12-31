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
  image?: string; changedAt: string; /** File của tập bị hỏng: lý do. */ broken?: string
}
export interface StudioView { episodes: EpisodeCard[]; trash: TrashCard[] }
