import { z } from 'zod'

export const THEMES = { system: 'Theo Windows', light: 'Sáng', dark: 'Tối' } as const
export const ThemeSchema = z.enum(['system', 'light', 'dark'])
export type Theme = z.infer<typeof ThemeSchema>

/** Giữ cả khóa lạ, vì `config.local.json` là file chủ kênh có thể tự viết. */
export const SettingsSchema = z.looseObject({
  rev: z.number().default(0),
  theme: ThemeSchema.default('system'),
  /** Bấm X thì app Windows ẩn xuống khay thay vì tắt. */
  tray: z.boolean().default(true),
  /** App Windows tự mở, ẩn dưới khay, khi đăng nhập Windows. */
  startup: z.boolean().default(false),
  comfyUrl: z.string().default('http://127.0.0.1:8000'),
  voiceUrl: z.string().default('http://127.0.0.1:8100'),
  /** Thư mục VieNeu-TTS đã cài, để app tự bật giọng AI. */
  voiceDir: z.string().optional(),
  omniUrl: z.string().default('http://127.0.0.1:8101'),
  /** Thư mục đã cài OmniVoice. Không bắt buộc: model của nó cấm dùng cho video kiếm tiền. */
  omniDir: z.string().optional(),
  /** Chỉ app dùng. Bản mã nguồn lấy từ PAPER_PUPPET_DATA hoặc `data/`. */
  dataDir: z.string().optional(),
  resultsDir: z.string().optional(),
  backupDir: z.string().optional(),
  lastBackup: z.string().optional(),
})
export type Settings = z.infer<typeof SettingsSchema>

export interface SettingsView {
  rev: number
  theme: Theme
  tray: boolean
  startup: boolean
  comfyUrl: string
  voiceUrl: string
  voiceDir?: string
  omniUrl: string
  omniDir?: string
  /** Thư mục server đang dùng. */
  dataDir: string
  /** Thư mục sẽ dùng sau khi bật lại, nếu vừa đổi. */
  nextDataDir?: string
  canMoveData: boolean
  resultsDir: string
  backupDir?: string
  lastBackup?: string
  version: string
}

export interface StatusView {
  app: 'paper-puppet'
  version: string
  dataDir: string
  theme: Theme
  /** Vỏ đọc hai mục này để đặt icon dưới khay và đăng ký mở cùng Windows. */
  tray: boolean
  startup: boolean
  /** Tên card khi ComfyUI đang nối, null khi chưa nối hoặc chưa biết. */
  comfy: string | null
  drawing: number
  failed: number
  speaking: number
  /** Video đang xuất. `waiting`: còn mấy video chờ sau nó. */
  render: { episode: string; title: string; progress: number; waiting: number } | null
  backingUp: boolean
  /** Có bản mới hơn. `install`: bộ cài đã tải và đúng mã, vỏ hãy đóng app rồi chạy; mỗi lần nhờ một `id` mới. */
  update: { version: string; install: UpdateView['install'] } | null
  lastRender: { id: string; title: string; seconds: number; state: 'done' | 'failed' } | null
}

export interface UpdateView {
  current: string
  /** Chỉ app desktop tự cập nhật được. */
  canInstall: boolean
  /** Đã lưu token GitHub. Nội dung token không bao giờ được trả về. */
  token: boolean
  tokenUntil?: string
  checkedAt?: string
  error?: string
  available: { version: string; notes: string; size: number } | null
  /** Phần đã tải, từ 0 tới 1. */
  downloading: number | null
  install: { file: string; id: number } | null
}
