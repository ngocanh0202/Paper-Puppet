import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { InvalidError } from '../src/server/errors.ts'
import { PAPER_STYLE } from '../src/server/styles.ts'
import { CHANNEL } from './kit.ts'
import { scene, startApprovedKit, type EpisodeKit } from './episodeKit.ts'

// Máy của GitHub vẽ chậm hơn máy viết code nhiều.
vi.setConfig({ testTimeout: 90_000 })
let kit: EpisodeKit
beforeEach(async () => { kit = await startApprovedKit() })
afterEach(() => kit.close())
const paperStyle = async () => {
  await kit.styles.seedPaper(CHANNEL)
  return kit.styles.lock(CHANNEL, PAPER_STYLE, {})
}

const board = async (extra = {}) => {
  const beat = (await kit.script.get(kit.slug))!.beats[0]!
  await kit.board.propose(kit.slug, beat.id, [scene(beat.lines.map((l) => l.id), extra)])
}

test('vẽ hết những thứ còn thiếu bằng bộ khung: có hình ngay, không tự duyệt, bấm lại không vẽ trùng', async () => {
  await paperStyle()
  await board({ background: 'Cửa sông đêm', props: ['Cọc gỗ', 'Tàu vũ trụ'] })
  const first = await kit.fill.all(kit.slug, 'paper')
  expect(first.queued).toBe(0)
  expect(first.drawn).toBeGreaterThan(3)
  expect(first.skipped).toEqual([expect.objectContaining({ name: 'Tàu vũ trụ', reason: expect.stringContaining('draw_paper_item') })])
  const [c] = await kit.characters.list()
  expect(c!.slug).toBe('linh-nam-han')
  expect(c!.options.length).toBeGreaterThan(1)
  expect(c!.options.every((o) => o.status === 'pending')).toBe(true)
  expect((await kit.library.list('background'))[0]!.options.length).toBeGreaterThan(0)
  const count = async () => (await Promise.all([kit.characters.list(), kit.library.list('background'), kit.library.list('prop')])).flat().map((x) => x.options.length)
  const before = await count()
  expect((await kit.fill.all(kit.slug, 'paper')).drawn).toBe(0)
  expect(await count()).toEqual(before)
  // Chủ kênh chọn hình gốc rồi thì lần sau vẽ biểu cảm.
  await kit.characters.chooseBase(c!.slug, c!.options.at(-1)!.id, c!.rev)
  expect((await kit.fill.all(kit.slug, 'paper')).drawn).toBe(1)
  expect((await kit.characters.get(c!.slug)).expressions.so).toHaveLength(1)
  expect((await kit.fill.all(kit.slug, 'paper')).drawn).toBe(0)
})

test('vẽ hết bằng ComfyUI: xếp hàng mọi thứ, bấm hai lần không xếp trùng', async () => {
  await kit.lockedStyle()
  await board({ background: 'Cửa sông đêm', props: ['Cọc gỗ'] })
  const before = kit.queue.list().length
  const { queued, drawn } = await kit.fill.all(kit.slug, 'comfy')
  expect(drawn).toBe(0)
  expect(queued).toBe(kit.queue.list().length - before)
  expect(queued).toBeGreaterThan(3)
  await kit.fill.all(kit.slug, 'comfy')
  expect(kit.queue.list().length - before).toBe(queued)
  await kit.queue.idle()
  expect((await kit.library.list('prop'))[0]!.options.length).toBeGreaterThan(0)
  expect((await kit.fill.all(kit.slug, 'comfy')).queued).toBe(0)
})

test('chưa chốt style thì báo phải làm gì', async () => {
  await board()
  await expect(kit.fill.all(kit.slug, 'paper')).rejects.toThrow(InvalidError)
})

test('hai lượt vẽ hết chạy chồng nhau không tạo nhân vật hay hình trùng', async () => {
  await paperStyle()
  await board({ background: 'Cửa sông đêm', props: ['Cọc gỗ'] })
  const one = kit.fill.all(kit.slug, 'paper')
  const two = kit.fill.all(kit.slug, 'paper')
  await new Promise((r) => setTimeout(r, 300))
  await Promise.all([one, two, kit.fill.all(kit.slug, 'paper')])
  expect((await kit.characters.list()).map((c) => [c.slug, c.options.length])).toEqual([['linh-nam-han', 3]])
  expect((await kit.library.list('background')).map((b) => b.options.length)).toEqual([2])
  expect((await kit.library.list('prop')).map((b) => b.options.length)).toEqual([1])
})

test('một tên hỏng không chặn những món còn lại; tên rất dài vẫn vẽ được', async () => {
  await paperStyle()
  await board({ background: `Bờ sông ${'rất dài và đông vui '.repeat(15)}`.trim(), props: ['剑', 'Cọc gỗ'] })
  const { skipped } = await kit.fill.all(kit.slug, 'paper')
  expect(skipped).toEqual([expect.objectContaining({ name: '剑' })])
  expect((await kit.library.list('prop')).map((p) => p.name)).toEqual(['Cọc gỗ'])
  expect((await kit.library.list('background'))[0]!.options).toHaveLength(2)
})

test('đạo cụ của bộ khung đã bị loại thì không vẽ lại y hệt', async () => {
  await paperStyle()
  await board({ props: ['Cọc gỗ'] })
  await kit.fill.all(kit.slug, 'paper')
  const [item] = await kit.library.list('prop')
  await kit.library.review('prop', item!.slug, item!.options[0]!.id, 'rejected', item!.rev)
  const again = await kit.fill.all(kit.slug, 'paper')
  expect(again.drawn).toBe(0)
  expect(again.skipped).toContainEqual(expect.objectContaining({ name: 'Cọc gỗ', reason: expect.stringContaining('loại') }))
})
