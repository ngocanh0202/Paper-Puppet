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
