/** Xem trước khi nhận một tập. Tên nhân vật, nền, đạo cụ. */
export interface ReceivePlan {
  title: string
  bytes: number
  counts: { characters: number; backgrounds: number; props: number; sounds: number; renders: number }
  /** Kho ở máy này đã có y hệt. */
  reused: string[]
  /** Kho có món cùng tên nhưng khác, nên thêm thành món mới. */
  renamed: { from: string; name: string }[]
  notes: string[]
}
/** `style`: style của tập, khi kênh ở máy này đang dùng style khác. */
export interface Received { slug: string; title: string; notes: string[]; style?: { version: number; name: string } }
/** Máy gửi cho biết về gói, trước khi tải. */
export interface PackageInfo { app: 'paper-puppet'; title: string; bytes: number; sha256: string }
