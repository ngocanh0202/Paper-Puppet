import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { ConflictError } from '../src/server/store.ts'
import { THINGS } from '../src/shared/paper/things.ts'
import { seatOf } from '../src/shared/seats.ts'
import { sizeOfCharacter, sizeOfProp } from '../src/shared/size.ts'
import { DEFAULT_PROFILE } from '../src/server/profile.ts'
import { startKit, CHANNEL, type Kit } from './kit.ts'

const person = (description: string, extra = {}) => sizeOfCharacter({ description, options: [], ...extra })

test('người: trẻ em 0,55, còn lại 1; hình đã lắp thì theo dáng người; đặt tay thắng', () => {
  expect(person('a calm three-year-old Vietnamese boy')).toBe(0.55)
  expect(person('cậu bé chăn trâu')).toBe(0.55)
  expect(person('an elderly Vietnamese village woman')).toBe(1)
  const option = { id: 'a', recipe: { build: 'luc-si' } } as never
  // Người lùn thấp hơn hẳn người lớn khác, vẫn cao hơn trẻ con; tóc ngắn thì không phải người lùn.
  for (const short of ['a short-statured soldier', 'ông lính lùn tịt', DEFAULT_PROFILE.host!.description]) expect([person(short), person(short, { options: [{ id: 'a', recipe: { build: 'lun' } } as never], baseId: 'a' })]).toEqual([0.7, 0.7])
  expect(person('a general with short hair')).toBe(1)
  expect(person('a boy grown into a giant', { options: [option], baseId: 'a' })).toBe(1)
  expect(person('a boy', { size: 1.4 })).toBe(1.4)
})

test.each([['gà', 0.25], ['Ngựa sắt', 1.1], ['bát cơm', 0.12], ['cũi tre', 0.45], ['búa', 0.35], ['thứ gì đó lạ lắm', 0.44]])('đạo cụ "%s" cao %f lần người lớn', (name, size) => {
  expect(sizeOfProp(name)).toBe(size)
})
test('thêm số vào tên khi nhận tập từ máy khác không làm đổi cỡ hay chỗ ngồi', () => {
  for (const name of ['gà', 'Ngựa sắt', 'bát cơm', 'cũi tre', 'búa', 'voi', 'Ghế gỗ', 'thuyền', 'trâu', 'thứ gì đó lạ lắm', ...Object.values(THINGS).map((t) => t.name)]) {
    expect([name, sizeOfProp(`${name} (2)`), seatOf(`${name} (2)`)]).toEqual([name, sizeOfProp(name), seatOf(name)])
  }
})
test('đạo cụ: mọi món của bộ khung giấy đều có cỡ riêng, và tên của nó cho đúng cỡ đó', () => {
  const recipe = (thing: string) => ({ description: '', options: [{ status: 'approved', recipe: { thing } }] }) as never
  const lost = Object.keys(THINGS).filter((id) => sizeOfProp('zzz', recipe(id)) === 0.44)
  expect(lost).toEqual([])
})

describe('đặt cỡ', () => {
  let kit: Kit
  beforeEach(async () => { kit = await startKit(); await kit.lockedStyle() })
  afterEach(() => kit.close())

  test('agent đặt được khi chủ kênh chưa đặt, không đè cỡ của chủ kênh; null là trả về tự đoán', async () => {
    let c = await kit.characters.create(CHANNEL, { name: 'Gióng', description: 'a little boy' })
    c = await kit.characters.setSize(c.slug, 0.6, 'agent', c.rev)
    c = await kit.characters.setSize(c.slug, 0.5, 'owner', c.rev)
    await expect(kit.characters.setSize(c.slug, 0.9, 'agent', c.rev)).rejects.toThrow('Chủ kênh đã tự đặt')
    await expect(kit.characters.setSize(c.slug, 0.9, 'owner', c.rev - 1)).rejects.toThrow(ConflictError)
    for (const bad of [0, 5, NaN]) await expect(kit.characters.setSize(c.slug, bad, 'owner', c.rev)).rejects.toThrow('0.03 đến 4')
    expect(sizeOfCharacter(c)).toBe(0.5)
    c = await kit.characters.setSize(c.slug, null, 'owner', c.rev)
    expect([sizeOfCharacter(c), c.sizeBy]).toEqual([0.55, undefined])
  })
  test('đạo cụ đặt được, nền thì không', async () => {
    const [prop, back] = await Promise.all((['prop', 'background'] as const).map((k) => kit.library.create(CHANNEL, k, { name: 'Gà', description: 'x' })))
    expect(sizeOfProp('Gà', await kit.library.setSize('prop', prop!.slug, 0.3, 'agent', prop!.rev))).toBe(0.3)
    await expect(kit.library.setSize('background', back!.slug, 0.3, 'owner', back!.rev)).rejects.toThrow('Nền')
  })
})
