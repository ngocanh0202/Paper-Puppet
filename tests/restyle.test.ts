import sharp from 'sharp'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { PAPER_STYLE } from '../src/server/styles.ts'
import { CHANNEL } from './kit.ts'
import { scene, startApprovedKit, type EpisodeKit } from './episodeKit.ts'

vi.setConfig({ testTimeout: 90_000 })
let kit: EpisodeKit
beforeEach(async () => { kit = await startApprovedKit() })
afterEach(() => kit.close())
const WHO = 'linh-nam-han'
const BOX = { x: 50, y: 40, w: 90, h: 80 }

const person = () => kit.characters.get(WHO)
const item = async (kind: 'background' | 'prop') => (await kit.library.list(kind))[0]!
const files = async () => {
  const { images } = await kit.frames.assets(kit.slug, { scenes: [] } as never)
  return images
}
const approve = async (expression: string) => {
  const c = await person()
  return kit.characters.review(WHO, { expression, index: c.expressions[expression]!.length - 1 }, 'approved', undefined, c.rev)
}
/** Bản nháp trọn vẹn: mọi thứ vẽ bằng bộ khung và đã duyệt, nhân vật có hai biểu cảm. */
const draft = async () => {
  await kit.styles.seedPaper(CHANNEL)
  await kit.styles.lock(CHANNEL, PAPER_STYLE, {})
  const beat = (await kit.script.get(kit.slug))!.beats[0]!
  await kit.board.propose(kit.slug, beat.id, [scene(beat.lines.map((l) => l.id))])
  await kit.fill.all(kit.slug, 'paper')
  const c = await person()
  await kit.characters.chooseBase(WHO, c.options[0]!.id, c.rev)
  for (const e of ['so', 'vui']) { await kit.characters.generateExpression(WHO, e, {}); await approve(e) }
  for (const kind of ['background', 'prop'] as const) { const i = await item(kind); await kit.library.review(kind, i.slug, i.options[0]!.id, 'approved', i.rev) }
  return files()
}
/** Chốt style vẽ bằng ComfyUI rồi đổi cả tập. */
const change = async () => {
  await kit.lockedStyle()
  const result = await kit.fill.restyle(kit.slug)
  await kit.queue.idle()
  return result
}
const newBase = async () => {
  let c = await person()
  c = await kit.characters.chooseBase(WHO, c.options.at(-1)!.id, c.rev)
  return kit.characters.setFaceBox(WHO, BOX, c.rev)
}

test('đổi cả tập sang ComfyUI: vẽ lại mọi thứ theo style mới, video vẫn dùng bản nháp', async () => {
  const before = await draft()
  expect(Object.keys(before)).toHaveLength(6)
  expect(await kit.fill.look(kit.slug)).toMatchObject({ paper: true, behind: 0, changing: 0 })
  await kit.lockedStyle()
  expect(await kit.fill.look(kit.slug)).toMatchObject({ paper: false, behind: 3, changing: 0 })
  const result = await kit.fill.restyle(kit.slug)
  expect(result).toMatchObject({ drawn: 0, skipped: [] })
  expect(result.queued).toBe(4 + 2 + 2)
  await kit.queue.idle()
  expect(await kit.fill.look(kit.slug)).toMatchObject({ behind: 0, changing: 3 })
  const c = await person()
  expect(c.styleVersion).toBe(2)
  expect(c.baseId).toBeUndefined()
  expect(c.options.filter((o) => o.styleVersion === 2 && !o.recipe && o.status === 'pending').length).toBeGreaterThanOrEqual(4)
  // Không đổi gì ở video, và mọi thứ hiện ở "Cần vẽ" để làm tiếp.
  expect(await files()).toEqual(before)
  const needs = await kit.board.needs(kit.slug)
  expect(needs.expressions.map((e) => e.expression).sort()).toEqual(['so', 'vui'])
  expect([needs.backgrounds.length, needs.props.length]).toEqual([1, 1])
  // Bấm lại không vẽ trùng.
  const jobs = kit.queue.list().length
  expect((await kit.fill.restyle(kit.slug)).queued).toBe(0)
  expect(kit.queue.list()).toHaveLength(jobs)
})

test('nhân vật chỉ thay khi mọi biểu cảm đang dùng đã có bản mới được duyệt', async () => {
  const before = await draft()
  await change()
  await newBase()
  // Bấm "Vẽ hết bằng ComfyUI" thì vẽ biểu cảm còn thiếu của hình gốc mới.
  expect((await kit.fill.all(kit.slug, 'comfy')).queued).toBe(4)
  await kit.queue.idle()
  await approve('so')
  expect(await files()).toEqual(before)
  expect((await kit.board.needs(kit.slug)).expressions.map((e) => e.expression)).toEqual(['vui'])
  const done = await approve('vui')
  expect(done.previous).toBeUndefined()
  const after = await files()
  for (const key of Object.keys(before).filter((k) => k.startsWith('actor:'))) expect(after[key], key).not.toBe(before[key])
  expect((await kit.board.needs(kit.slug)).expressions).toEqual([])
  // Đã thay xong thì hình gốc lại khóa như thường, hình nháp vẫn còn.
  await expect(kit.characters.chooseBase(WHO, done.options[0]!.id, done.rev)).rejects.toThrow('đã duyệt biểu cảm')
  expect(done.options.some((o) => o.recipe)).toBe(true)
})

test('nền và đạo cụ thay ngay khi duyệt hình mới', async () => {
  const before = await draft()
  await change()
  const place = await item('background')
  await kit.library.review('background', place.slug, place.options.at(-1)!.id, 'approved', place.rev)
  const after = await files()
  const changed = Object.keys(before).filter((k) => before[k] !== after[k])
  expect(changed).toEqual([expect.stringMatching(/^bg:/)])
  expect((await kit.board.needs(kit.slug)).backgrounds).toEqual([])
  expect(await kit.fill.look(kit.slug)).toMatchObject({ behind: 0, changing: 2 })
})

test('đổi ý: giữ bản nháp thì mọi thứ chưa thay xong trở lại như cũ, hình mới vẫn còn', async () => {
  const before = await draft()
  await change()
  await newBase()
  await kit.fill.all(kit.slug, 'comfy')
  await kit.queue.idle()
  await approve('so')
  await kit.fill.keepDraft(kit.slug)
  expect(await files()).toEqual(before)
  const c = await person()
  expect(c).toMatchObject({ styleVersion: 1, baseId: c.options[0]!.id })
  expect(c.previous).toBeUndefined()
  expect(c.faceBox).toBeDefined()
  expect(c.expressions.so!.map((t) => t.status)).toEqual(['approved', 'rejected'])
  expect(await kit.board.needs(kit.slug)).toEqual({ characters: [], expressions: [], backgrounds: [], props: [] })
  expect(await kit.fill.look(kit.slug)).toMatchObject({ behind: 3, changing: 0 })
  // Đổi lại lần nữa vẫn được, biểu cảm mới đã vẽ dùng tiếp.
  await kit.fill.restyle(kit.slug)
  await kit.queue.idle()
  const again = await person()
  const back = await kit.characters.chooseBase(WHO, again.expressions.so![1]!.baseId, again.rev)
  expect(back.expressions.so!.map((t) => t.status)).toEqual(['approved', 'pending'])
  expect(await files()).toEqual(before)
})

test('chọn lại hình gốc của bản nháp cũng là giữ bản nháp', async () => {
  const before = await draft()
  await change()
  let c = await newBase()
  c = await kit.characters.chooseBase(WHO, c.previous!.baseId, c.rev)
  expect(c).toMatchObject({ styleVersion: 1 })
  expect(c.previous).toBeUndefined()
  expect(await files()).toEqual(before)
})

test('hình chủ kênh tự thêm thì không vẽ lại; đang vẽ dở thì báo chờ', async () => {
  await draft()
  let place = await item('background')
  place = await kit.library.addImage('background', place.slug, await sharp({ create: { width: 200, height: 120, channels: 3, background: '#4a7' } }).png().toBuffer())
  await kit.library.review('background', place.slug, place.options.at(-1)!.id, 'approved', place.rev)
  await kit.lockedStyle()
  kit.comfy.hold(true)
  await kit.library.draw('prop', (await item('prop')).slug, {})
  const { skipped } = await kit.fill.restyle(kit.slug)
  kit.comfy.hold(false)
  expect(skipped).toContainEqual(expect.objectContaining({ name: 'Cửa sông Bạch Đằng', reason: expect.stringContaining('tự thêm') }))
  expect(skipped).toContainEqual(expect.objectContaining({ name: 'Cọc gỗ', reason: expect.stringContaining('Đang vẽ') }))
  expect((await kit.board.needs(kit.slug)).backgrounds).toEqual([])
})

test('chưa chốt style mới thì nói phải làm gì', async () => {
  await draft()
  await expect(kit.fill.restyle(kit.slug)).rejects.toThrow('tab Style')
})

test('hình về trễ mang đúng style lúc xếp hàng, kể cả khi đã giữ bản nháp', async () => {
  await draft()
  await kit.lockedStyle()
  kit.comfy.hold(true)
  await kit.fill.restyle(kit.slug)
  await kit.fill.keepDraft(kit.slug)
  kit.comfy.hold(false)
  await kit.queue.idle()
  const late = (await item('background')).options.filter((o) => !o.recipe)
  expect(late.map((o) => o.styleVersion)).toEqual([2, 2])
  expect((await person()).options.filter((o) => !o.recipe && o.workflow !== 'import').every((o) => o.styleVersion === 2)).toBe(true)
  // Đổi lại thì dùng tiếp các hình đó, không vẽ trùng.
  expect((await kit.fill.restyle(kit.slug)).queued).toBe(0)
  const place = await item('background')
  await kit.library.review('background', place.slug, late[0]!.id, 'approved', place.rev)
  expect((await kit.board.needs(kit.slug)).backgrounds).toEqual([])
})

test('bấm giữ bản nháp khi đang đổi thì vẫn về hết bản nháp', async () => {
  const before = await draft()
  await kit.lockedStyle()
  const going = kit.fill.restyle(kit.slug)
  const kept = await kit.fill.keepDraft(kit.slug)
  await going
  await kit.queue.idle()
  expect(kept.changing).toBe(0)
  expect(await kit.fill.look(kit.slug)).toMatchObject({ behind: 3, changing: 0 })
  expect(await files()).toEqual(before)
})

test('đang đổi thì không trả lại được biểu cảm video đang dùng; trả lại bản mới không làm thay sớm', async () => {
  const before = await draft()
  await change()
  let c = await person()
  await expect(kit.characters.review(WHO, { expression: 'vui', index: 0 }, 'rejected', undefined, c.rev)).rejects.toThrow('đang dùng')
  await newBase()
  await kit.fill.all(kit.slug, 'comfy')
  await kit.queue.idle()
  await approve('so')
  c = await person()
  c = await kit.characters.review(WHO, { expression: 'vui', index: 1 }, 'rejected', undefined, c.rev)
  expect(c.previous).toBeDefined()
  expect(await files()).toEqual(before)
})

test('giữ bản nháp cũng trả lại hình gốc và nền chưa kịp duyệt', async () => {
  await kit.styles.seedPaper(CHANNEL)
  await kit.styles.lock(CHANNEL, PAPER_STYLE, {})
  const beat = (await kit.script.get(kit.slug))!.beats[0]!
  await kit.board.propose(kit.slug, beat.id, [scene(beat.lines.map((l) => l.id))])
  await kit.fill.all(kit.slug, 'paper')
  let c = await person()
  c = await kit.characters.chooseBase(WHO, c.options[0]!.id, c.rev)
  await kit.characters.generateExpression(WHO, 'so', {})
  await change()
  expect((await kit.fill.look(kit.slug)).changing).toBe(3)
  await kit.fill.keepDraft(kit.slug)
  const back = await person()
  expect(back).toMatchObject({ styleVersion: 1, baseId: c.baseId })
  expect(back.expressions.so!.map((t) => t.status)).toEqual(['pending'])
  const place = await item('background')
  expect(place.styleVersion).toBe(1)
  await kit.library.review('background', place.slug, place.options[0]!.id, 'approved', place.rev)
  expect((await kit.board.needs(kit.slug)).backgrounds).toEqual([])
  expect((await kit.fill.look(kit.slug)).changing).toBe(0)
})
