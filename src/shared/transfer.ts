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

export const TUNNEL_KINDS = ['cloudflare', 'ngrok'] as const
export type TunnelKind = (typeof TUNNEL_KINDS)[number]
/** `downloading`: phần trăm, `token`: đã lưu authtoken (chỉ của ngrok). */
export interface ToolView { name: string; from: string; megabytes: number; ready: boolean; downloading: number | null; error?: string; token?: boolean }

/** `lan`: máy cùng wifi. `file`: lưu ra file, không mở đường mạng nào. */
export type ShareWay = 'lan' | TunnelKind | 'file'
export interface ShareView {
  state: 'packing' | 'opening' | 'on' | 'saved' | 'failed'
  way: ShareWay
  slug: string
  title: string
  bytes?: number
  /** Cái đầu là hợp lý nhất. */
  links: string[]
  /** File đã lưu. */
  file?: string
  /** Số lượt đã tải xong, và phần trăm của lượt đang tải. */
  done: number
  progress: number | null
  note?: string
  error?: string
}
export interface IncomingView {
  state: 'fetching' | 'checking' | 'ready' | 'receiving' | 'done' | 'failed'
  progress: number | null
  plan?: ReceivePlan
  result?: Received
  error?: string
}
export interface TransferView { share: ShareView | null; incoming: IncomingView | null; tools: Record<TunnelKind, ToolView>; /** Nơi lưu file khi không chọn chỗ khác. */ folder: string }
/** Tập nặng bao nhiêu khi chưa kèm video đã xuất, và riêng phần video đó. */
export interface EpisodeWeight { bytes: number; renders: { count: number; bytes: number } }
/** ngrok bản miễn phí chỉ cho gửi chừng này mỗi tháng. */
export const NGROK_MONTHLY = 1024 ** 3
