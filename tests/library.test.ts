import sharp from 'sharp'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { InvalidError, NotFoundError } from '../src/server/errors.ts'
import { ConflictError } from '../src/server/store.ts'
import { CHANNEL } from './kit.ts'
import { scene, startApprovedKit, type EpisodeKit } from './episodeKit.ts'

let kit: EpisodeKit
beforeEach(async () => { kit = await startApprovedKit() })
afterEach(() => kit.close())
const drawn = async (kind: 'background' | 'prop', name: string, count = 1) => {
  const { slug } = await kit.library.create(CHANNEL, kind, { name, description: 'a wide river mouth at dusk' })
  await kit.library.draw(kind, slug, { count })
  await kit.queue.idle()
  return kit.library.get(kind, slug)
}

test('nền giữ nguyên hình, đạo cụ được tách nền; prompt nền không vẽ người', async () => {
  await kit.lockedStyle()
  const background = await drawn('background', 'Cửa sông')
  expect(background.options[0]).toMatchObject({ status: 'pending', styleVersion: 1 })
  expect(background.options[0]!.cutoutFile).toBeUndefined()
  expect(background.options[0]!.warning).toBeUndefined()
  expect(background.options[0]!.prompt).toContain('no people')
  expect((await drawn('prop', 'Cọc gỗ')).options[0]!.cutoutFile).toBeTruthy()
  const [bg, prop] = kit.queue.list().slice(-2)
  expect([bg!.params.width, bg!.params.height, prop!.params.width, prop!.params.height]).toEqual([1344, 768, 832, 832])
})

test('vẽ lại là thêm hình; duyệt hình mới thì hình cũ hết là hình đang dùng nhưng còn nguyên', async () => {
  await kit.lockedStyle()
  let item = await drawn('prop', 'Cọc gỗ', 2)
  const [a, b] = item.options
  item = await kit.library.review('prop', item.slug, a!.id, 'approved', item.rev)
  expect((await kit.library.approved('prop', ' cọc  GỖ '))!.id).toBe(a!.id)
  await expect(kit.library.review('prop', item.slug, b!.id, 'approved', item.rev - 1)).rejects.toThrow(ConflictError)
  item = await kit.library.review('prop', item.slug, b!.id, 'approved', item.rev)
  expect((await kit.library.approved('prop', 'Cọc gỗ'))!.id).toBe(b!.id)
  expect(item.options.map((o) => o.status)).toEqual(['pending', 'approved'])
  await expect(kit.library.review('prop', item.slug, 'ma', 'approved', item.rev)).rejects.toThrow(NotFoundError)
})

test('needs bớt đi thứ đã có hình duyệt, và chỉ thứ đó', async () => {
  await kit.lockedStyle()
  const s = (await kit.script.get(kit.slug))!
  await kit.board.propose(kit.slug, s.beats[0]!.id, [scene(s.beats[0]!.lines.map((l) => l.id))])
  const item = await drawn('background', 'cửa sông  bạch đằng')
  expect((await kit.board.needs(kit.slug)).backgrounds).toHaveLength(1)
  await kit.library.review('background', item.slug, item.options[0]!.id, 'approved', item.rev)
  expect(await kit.board.needs(kit.slug)).toMatchObject({ backgrounds: [], props: [{ description: 'Cọc gỗ' }] })
})

test('chưa khóa style, thiếu mô tả, trùng tên → lỗi nói rõ', async () => {
  const create = (name: string, description = 'x') => kit.library.create(CHANNEL, 'prop', { name, description })
  await expect(create('Cọc')).rejects.toThrow('chốt style')
  await kit.lockedStyle()
  await expect(create('Cọc', ' ')).rejects.toThrow(InvalidError)
  await create('Cọc')
  await expect(create('cọc ')).rejects.toThrow('đã có')
})

test('thêm hình có sẵn: chờ duyệt, hình cũ còn nguyên, đạo cụ có nền trong suốt dùng được ngay', async () => {
  await kit.lockedStyle()
  const before = await drawn('prop', 'Cọc gỗ')
  const shape = (width: number, alpha: number) => sharp({ create: { width, height: 300, channels: 4, background: { r: 90, g: 60, b: 30, alpha } } })
  const clear = await sharp({ create: { width: 300, height: 300, channels: 4, background: '#0000' } }).composite([{ input: await shape(100, 1).png().toBuffer() }]).webp().toBuffer()
  let item = await kit.library.addImage('prop', before.slug, clear)
  expect(item.options[0]).toEqual(before.options[0])
  expect(item.options[1]).toMatchObject({ status: 'pending', prompt: 'Hình có sẵn' })
  expect(item.options[1]!.cutoutFile).toBeTruthy()
  expect((await sharp(kit.store.mediaPath(item.options[1]!.file)).metadata()).format).toBe('png')

  item = await kit.library.addImage('prop', before.slug, await shape(5000, 1).jpeg().toBuffer())
  expect(item.options[2]!.cutoutFile).toBeUndefined()
  expect(item.options[2]!.warning).toBeTruthy()
  expect((await sharp(kit.store.mediaPath(item.options[2]!.file)).metadata()).width).toBeLessThanOrEqual(4096)

  await expect(kit.library.addImage('prop', before.slug, Buffer.from('không phải hình'))).rejects.toThrow(InvalidError)
  await expect(kit.library.addImage('prop', 'khong-co', clear)).rejects.toThrow(NotFoundError)
})
