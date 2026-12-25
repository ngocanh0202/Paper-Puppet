import type { Theme } from '../shared/settings.ts'

/** index.html đọc khóa này trước khi vẽ trang, để mở lên không nháy sang giao diện khác. */
const REMEMBERED = 'paper-puppet-theme'
const SWITCH_MS = 200

export const resolveTheme = (theme: Theme, prefersDark: boolean): 'light' | 'dark' => (theme === 'system' ? (prefersDark ? 'dark' : 'light') : theme)

/** Áp giao diện và theo dõi Windows khi chọn "Theo Windows". Trả về hàm dừng theo dõi. */
export function followTheme(theme: Theme): () => void {
  const windows = matchMedia('(prefers-color-scheme: dark)')
  const root = document.documentElement
  localStorage.setItem(REMEMBERED, theme)
  const show = () => {
    const next = resolveTheme(theme, windows.matches)
    if (root.dataset.theme === next) return
    root.classList.add('switching')
    root.dataset.theme = next
    setTimeout(() => root.classList.remove('switching'), SWITCH_MS)
  }
  show()
  windows.addEventListener('change', show)
  return () => windows.removeEventListener('change', show)
}
