import type { Theme } from '../shared/settings.ts'

export const TABS = ['studio', 'script', 'style', 'character', 'library', 'video', 'settings'] as const
export type Tab = (typeof TABS)[number]

type ToShell =
  | { type: 'ready' | 'tab'; tab: Tab }
  | { type: 'theme'; theme: Theme }
  | { type: 'pick'; id: string; from?: string }
  /** Mở thư mục trong Explorer. */
  | { type: 'open'; path: string }
  /** Hiện một file của kho dữ liệu trong Explorer. */
  | { type: 'reveal'; file: string }
  | { type: 'settled'; unsaved: boolean }
export type FromShell =
  /** App sắp đóng: lưu nốt chữ đang gõ rồi trả lời `settled`. */
  | { type: 'closing' }
  /** Cửa sổ vừa ẩn xuống khay, trang vẫn chạy. */
  | { type: 'hidden' }
  | { type: 'go'; tab: Tab } | { type: 'picked'; id: string; path: string | null }

interface WebView { postMessage(message: unknown): void; addEventListener(type: 'message', listen: (e: { data: unknown }) => void): void; removeEventListener(type: 'message', listen: (e: { data: unknown }) => void): void }
const webview = (globalThis as { chrome?: { webview?: WebView } }).chrome?.webview

/** Trang đang nằm trong app Windows, không phải trình duyệt. */
export const inShell = Boolean(webview)

export function readShellMessage(data: unknown): FromShell | null {
  const m = data as { type?: unknown; tab?: unknown; id?: unknown; path?: unknown } | null
  if (m?.type === 'go' && TABS.includes(m.tab as Tab)) return { type: 'go', tab: m.tab as Tab }
  if (m?.type === 'closing' || m?.type === 'hidden') return { type: m.type }
  if (m?.type === 'picked' && typeof m.id === 'string' && (m.path === null || typeof m.path === 'string')) return { type: 'picked', id: m.id, path: m.path }
  return null
}

export const tellShell = (message: ToShell): void => webview?.postMessage(message)

export function onShell(listen: (message: FromShell) => void): () => void {
  const receive = (e: { data: unknown }) => {
    const message = readShellMessage(e.data)
    if (message) listen(message)
  }
  webview?.addEventListener('message', receive)
  return () => webview?.removeEventListener('message', receive)
}

/** Hộp chọn thư mục của Windows. Null là bấm Hủy. */
export function pickFolder(from?: string): Promise<string | null> {
  const id = crypto.randomUUID()
  return new Promise((resolve) => {
    const stop = onShell((m) => {
      if (m.type !== 'picked' || m.id !== id) return
      stop()
      resolve(m.path)
    })
    tellShell({ type: 'pick', id, from })
  })
}
