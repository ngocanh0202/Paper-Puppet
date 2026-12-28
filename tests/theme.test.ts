import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { resolveTheme } from '../src/web/theme.ts'

const WEB = join(import.meta.dirname, '../src/web')
const css = await readFile(join(WEB, 'theme.css'), 'utf8')
/** Các biến trong một khối `selector { ... }`. */
const block = (selector: string) => {
  const body = css.slice(css.indexOf('{', css.indexOf(selector)) + 1)
  return Object.fromEntries([...body.slice(0, body.indexOf('}')).matchAll(/--([\w-]+):\s*(#[0-9a-f]{3,8})/gi)].map((m) => [m[1]!, m[2]!]))
}
const themes = { dark: block(":root,"), light: block(":root[data-theme='light']") }
const fixed = block('/* Màu của hình */')

const channels = (hex: string) => {
  const h = hex.length === 4 ? [...hex.slice(1)].map((c) => c + c).join('') : hex.slice(1, 7)
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
}
const light = (hex: string) => { const [r, g, b] = channels(hex); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! }
const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05) }

test('màu chỉ nằm trong theme.css, để hai giao diện không sót chỗ nào', async () => {
  const found: string[] = []
  for (const file of await readdir(WEB, { recursive: true })) {
    if (!/\.(css|tsx)$/.test(file) || file === 'theme.css') continue
    const text = await readFile(join(WEB, file), 'utf8')
    for (const m of text.matchAll(/#[0-9a-f]{3,8}\b|rgba?\(/gi)) found.push(`${file}: ${m[0]}`)
  }
  // Nền để soi nhân vật là màu của hình, không theo giao diện.
  expect(found.filter((f) => !f.startsWith('CharacterTab.tsx'))).toEqual([])
})

test('hai bảng màu có đủ cùng các biến', () => {
  expect(Object.keys(themes.light).sort()).toEqual(Object.keys(themes.dark).sort())
  expect(Object.keys(themes.dark).length).toBeGreaterThan(15)
})

test.each(['dark', 'light'] as const)('chữ đọc được và viền thấy được: %s', (name) => {
  const c = themes[name]
  const weak: string[] = []
  const need = (min: number, texts: string[], grounds: string[]) => {
    for (const t of texts) for (const g of grounds) if (contrast(c[t]!, c[g]!) < min) weak.push(`${t} trên ${g}: ${contrast(c[t]!, c[g]!).toFixed(2)}`)
  }
  need(4.5, ['text', 'dim', 'warn', 'ok'], ['bg', 'panel', 'inset', 'rail'])
  need(4.5, ['text'], ['button', 'button-hover', 'field', 'notice', 'code'])
  need(4.5, ['warn', 'dim'], ['notice', 'button', 'field'])
  need(4.5, ['alert'], ['bg', 'rail'])
  need(4.5, ['on-red'], ['red', 'red-hover'])
  need(3, ['red', 'ok', 'pick'], ['bg', 'panel'])
  expect(weak).toEqual([])
})

test('chữ trên các khối timeline và trên giấy đọc được', () => {
  for (const kind of ['background', 'prop', 'actor', 'fx', 'caption', 'voice', 'sound', 'music', 'note', 'note-answered', 'note-done']) expect(contrast(fixed['clip-ink']!, fixed[`clip-${kind}`]!), kind).toBeGreaterThan(4.5)
  expect(contrast(fixed['ink-dim']!, fixed.paper!)).toBeGreaterThan(4.5)
})

test('Theo Windows thì theo máy, còn lại theo lựa chọn', () => {
  expect(resolveTheme('system', true)).toBe('dark')
  expect(resolveTheme('system', false)).toBe('light')
  expect(resolveTheme('light', true)).toBe('light')
  expect(resolveTheme('dark', false)).toBe('dark')
})
