import { expect, test } from 'vitest'
import { readShellMessage } from '../src/web/shell.ts'

test('chỉ nhận tin đúng dạng từ vỏ app', () => {
  expect(readShellMessage({ type: 'go', tab: 'video' })).toEqual({ type: 'go', tab: 'video' })
  expect(readShellMessage({ type: 'closing' })).toEqual({ type: 'closing' })
  expect(readShellMessage({ type: 'hidden' })).toEqual({ type: 'hidden' })
  expect(readShellMessage({ type: 'go', tab: 'lạ' })).toBeNull()
  expect(readShellMessage({ type: 'picked', id: 'a', path: 'D:\\x' })).toEqual({ type: 'picked', id: 'a', path: 'D:\\x' })
  expect(readShellMessage({ type: 'picked', id: 'a', path: null })).toEqual({ type: 'picked', id: 'a', path: null })
  for (const bad of [null, 'go', {}, { type: 'picked', id: 1 }]) expect(readShellMessage(bad)).toBeNull()
})
