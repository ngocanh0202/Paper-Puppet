import { afterEach, beforeEach, expect, test } from 'vitest'
import { InvalidError, NotFoundError } from '../src/server/errors.ts'
import { ConflictError } from '../src/server/store.ts'
import { angle, fact, source, startEpisodeKit, type EpisodeKit } from './episodeKit.ts'

let kit: EpisodeKit
beforeEach(async () => { kit = await startEpisodeKit() })
afterEach(() => kit.close())
/** Thao tác phải bị từ chối với lời báo này, và dữ liệu giữ nguyên. */
const refused = async (work: () => Promise<unknown>, message: string) => {
  const before = await kit.research.get(kit.slug)
  const error = await work().then(() => null, (e: Error) => e)
  expect(error).toBeInstanceOf(InvalidError)
  expect(error!.message).toContain(message)
  expect(await kit.research.get(kit.slug)).toEqual(before)
}

test('thêm nguồn, sự kiện và 3 góc kể trong một lần gửi, lần sau chỉ nối thêm', async () => {
  expect((await kit.research.get(kit.slug)).angles.map((a) => a.id)).toEqual(['g1', 'g2', 'g3'])
  const after = await kit.research.add(kit.slug, { facts: [fact('f3')] })
  expect(after.facts.map((f) => f.id)).toEqual(['f1', 'f2', 'f3'])
  expect(after.sources).toHaveLength(1)
})

test('sự kiện không có nguồn, dẫn nguồn lạ hoặc thiếu câu trích → lỗi nêu id', async () => {
  const add = (extra: object) => () => kit.research.add(kit.slug, { sources: [source('s2')], facts: [fact('f9', extra)] })
  await refused(add({ citations: [] }), 'f9')
  await refused(add({ citations: [{ sourceId: 'ma', quote: 'x' }] }), 'ma')
  await refused(add({ citations: [{ sourceId: 's1', quote: ' ' }] }), 'f9')
  await refused(add({ citations: [{ sourceId: 's1', quote: 'x'.repeat(301) }] }), 'f9')
  await refused(add({ text: ' ' }), 'f9')
})

test.each(['javascript:alert(1)', 'data:text/html,x', 'wikipedia.org', ''])('url "%s" bị từ chối', async (url) => {
  await refused(() => kit.research.add(kit.slug, { sources: [source('s2', { url })] }), 's2')
})

test('id trùng hoặc id lạ bị từ chối, dữ liệu cũ giữ nguyên', async () => {
  await refused(() => kit.research.add(kit.slug, { sources: [source('s1', { title: 'Khác' })] }), 's1')
  await refused(() => kit.research.add(kit.slug, { facts: [fact('f7'), fact('f7')] }), 'f7')
  await refused(() => kit.research.add(kit.slug, { facts: [fact('Sự Kiện')] }), 'Sự Kiện')
})

test('góc kể dẫn sự kiện không tồn tại, có 2 ý, hoặc ý không dẫn sự kiện nào → lỗi', async () => {
  const { outline } = angle()
  const add = (o: typeof outline) => () => kit.research.add(kit.slug, { angles: [angle('g9', { outline: o })] })
  await refused(add([...outline.slice(1), { id: 'o9', idea: 'x', factIds: ['ma'] }]), 'ma')
  await refused(add(outline.slice(1)), 'g9')
  await refused(add([...outline.slice(1), { id: 'o9', idea: 'x', factIds: [] }]), 'o9')
})

test('correctFact đổi lời nhưng giữ id; bỏ hết trích dẫn → lỗi', async () => {
  const after = await kit.research.correctFact(kit.slug, 'f1', { text: 'Cọc bịt sắt.', disputed: true })
  expect(after.facts[0]).toEqual(fact('f1', { text: 'Cọc bịt sắt.', disputed: true }))
  await refused(() => kit.research.correctFact(kit.slug, 'f1', { citations: [] }), 'f1')
  await expect(kit.research.correctFact(kit.slug, 'ma', { text: 'x' })).rejects.toThrow(NotFoundError)
})

test('chọn góc kể với rev cũ → ConflictError; góc không có → NotFoundError', async () => {
  const { rev } = await kit.research.get(kit.slug)
  await expect(kit.research.chooseAngle(kit.slug, 'ma', rev)).rejects.toThrow(NotFoundError)
  expect(await kit.research.chooseAngle(kit.slug, 'g2', rev)).toMatchObject({ chosenAngle: 'g2' })
  await expect(kit.research.chooseAngle(kit.slug, 'g1', rev)).rejects.toThrow(ConflictError)
})

test('tập không có → NotFoundError', async () => {
  await expect(kit.research.get('khong-co')).rejects.toThrow(NotFoundError)
  await expect(kit.research.add('khong-co', {})).rejects.toThrow(NotFoundError)
})
