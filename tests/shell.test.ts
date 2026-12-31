import { expect, test } from 'vitest'
import { readFile } from 'node:fs/promises'
import { TABS, readShellMessage } from '../src/web/shell.ts'

test('chỉ nhận tin đúng dạng từ vỏ app', () => {
  expect(readShellMessage({ type: 'go', tab: 'video' })).toEqual({ type: 'go', tab: 'video' })
  expect(readShellMessage({ type: 'go', tab: 'studio' })).toEqual({ type: 'go', tab: 'studio' })
  expect(readShellMessage({ type: 'closing' })).toEqual({ type: 'closing' })
  expect(readShellMessage({ type: 'hidden' })).toEqual({ type: 'hidden' })
  expect(readShellMessage({ type: 'go', tab: 'lạ' })).toBeNull()
  expect(readShellMessage({ type: 'picked', id: 'a', path: 'D:\\x' })).toEqual({ type: 'picked', id: 'a', path: 'D:\\x' })
  expect(readShellMessage({ type: 'picked', id: 'a', path: null })).toEqual({ type: 'picked', id: 'a', path: null })
  for (const bad of [null, 'go', {}, { type: 'picked', id: 1 }]) expect(readShellMessage(bad)).toBeNull()
})

test('vỏ app và trang có cùng các tab, cùng thứ tự: phím tắt đếm theo thứ tự đó', async () => {
  const read = (path: string) => readFile(new URL(`../desktop/${path}`, import.meta.url), 'utf8')
  const list = /Tabs = \[(.*?)\]/.exec(await read('Core/PageMessage.cs'))![1]!
  expect([...list.matchAll(/"(\w+)"/g)].map((m) => m[1])).toEqual([...TABS])
  expect([...(await read('PaperPuppet/MainWindow.xaml.cs')).matchAll(/new\("(\w+)", "/g)].map((m) => m[1])).toEqual([...TABS])
})
