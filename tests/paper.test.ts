import sharp from 'sharp'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { PAPER_STYLE } from '../src/server/styles.ts'
import { EXPRESSIONS } from '../src/server/prompts.ts'
import type { PersonRecipe } from '../src/shared/paper/person.ts'
import { previewPaper } from '../src/server/paper.ts'
import { currentTake } from '../src/shared/takes.ts'
import { CHANNEL } from './kit.ts'
import { startApprovedKit, type EpisodeKit } from './episodeKit.ts'

// Máy của GitHub vẽ chậm hơn máy viết code nhiều.
vi.setConfig({ testTimeout: 90_000 })
let kit: EpisodeKit
beforeEach(async () => { kit = await startApprovedKit() })
afterEach(() => kit.close())
const raw = async (file: string) => sharp(await kit.store.readBytes(file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
const paperStyle = async () => {
  await kit.styles.seedPaper(CHANNEL)
  return kit.styles.lock(CHANNEL, PAPER_STYLE, {})
}
/** Nhân vật lắp từ bộ khung, đã chọn hình gốc. */
const person = async (name = 'Ngô Quyền', description = 'a calm general, teal robe') => {
  let c = await kit.characters.create(CHANNEL, { name, description })
  const { asset } = await kit.characters.addPaper(c.slug, {})
  c = await kit.characters.get(c.slug)
  return kit.characters.chooseBase(c.slug, asset.id, c.rev)
}

test('style giấy xếp lớp: đủ 3 nhân vật mẫu, chốt được, không cần ComfyUI; gọi lại không vẽ thêm', async () => {
  const style = await kit.styles.seedPaper(CHANNEL)
  expect(Object.values(style.images).map((x) => x.length)).toEqual([1, 1, 1])
  expect(Object.values((await kit.styles.seedPaper(CHANNEL)).images).map((x) => x.length)).toEqual([1, 1, 1])
  expect((await paperStyle()).version).toBe(1)
  expect(kit.queue.list()).toEqual([])
  // Vẽ lại một hình: thêm một kiểu khác, vẫn từ bộ khung.
  expect(await kit.styles.generate(CHANNEL, PAPER_STYLE, 'hoang-thao')).toEqual([])
  const images = (await kit.styles.get(CHANNEL, PAPER_STYLE)).images['hoang-thao']!
  expect(images).toHaveLength(2)
  expect(images[1]!.recipe).not.toEqual(images[0]!.recipe)
})

test('lắp nhân vật: thêm phương án chờ duyệt đúng cỡ, nền trong suốt, không để lại bóng mờ quanh người', async () => {
  await paperStyle()
  const { slug } = await kit.characters.create(CHANNEL, { name: 'Ngô Quyền', description: 'a calm general, teal robe' })
  const { asset, notes } = await kit.characters.addPaper(slug, { recipe: { hat: 'mu-tru', beard: 'rau-dai' } })
  expect(asset).toMatchObject({ status: 'pending', styleVersion: 1, workflow: 'paper', recipe: { hat: 'mu-tru', beard: 'rau-dai', outfitColor: '#2f7186' } })
  expect(notes).toEqual([])
  const { data, info } = await raw(asset.cutoutFile!)
  expect([info.width, info.height]).toEqual([832, 1216])
  let soft = 0
  let solid = 0
  for (let i = 3; i < data.length; i += 4) data[i] === 255 ? solid++ : data[i]! > 0 && soft++
  expect(solid).toBeGreaterThan(832 * 1216 * 0.1)
  expect(soft).toBeLessThan(solid * 0.06)
  expect((await kit.characters.get(slug)).baseId).toBeUndefined()
  // Sửa từ hình cũ: chỉ đổi món được nói tới.
  const next = await kit.characters.addPaper(slug, { from: asset.id, recipe: { hat: 'non-la' } })
  expect(next.asset.recipe).toEqual({ ...asset.recipe, hat: 'non-la' })
  expect((await kit.characters.get(slug)).options).toHaveLength(2)
})

test('chọn sai món thì báo lỗi và không ghi gì; from phải là hình lắp từ bộ khung', async () => {
  await paperStyle()
  const { slug } = await kit.characters.create(CHANNEL, { name: 'Ngô Quyền', description: 'a king' })
  await expect(kit.characters.addPaper(slug, { recipe: { hat: 'ufo' } })).rejects.toThrow('không có "ufo"')
  await expect(kit.characters.addPaper(slug, { from: 'ma' })).rejects.toThrow('Không có phương án')
  expect((await kit.characters.get(slug)).options).toEqual([])
})

test('nhân vật mới tự tránh giống nhân vật đã có; cố tình giống thì được nhắc', async () => {
  await paperStyle()
  const a = await person()
  const recipe = a.options[0]!.recipe as unknown as PersonRecipe
  const b = await kit.characters.create(CHANNEL, { name: 'Dương Tam Kha', description: 'a calm general, teal robe' })
  const { notes } = await kit.characters.addPaper(b.slug, { recipe })
  expect(notes.join()).toContain('Ngô Quyền')
  expect((await kit.characters.addPaper(b.slug, {})).notes).toEqual([])
})

test('biểu cảm vẽ ngay cả hai miệng, thân giống từng pixel ngoài khung mặt, chờ duyệt', async () => {
  await paperStyle()
  let c = await person()
  expect(c.faceBox).toBeDefined()
  const box = c.faceBox!
  const base = await raw(c.options.find((o) => o.id === c.baseId)!.cutoutFile!)
  for (const name of Object.keys(EXPRESSIONS)) {
    expect(await kit.characters.generateExpression(c.slug, name, {})).toEqual([])
    const [take] = (await kit.characters.get(c.slug)).expressions[name]!
    expect(take).toMatchObject({ status: 'pending', baseId: c.baseId })
    const [shut, wide] = await Promise.all([raw(take!.closed!.cutoutFile!), raw(take!.open!.cutoutFile!)])
    expect(shut.data.equals(wide.data), name).toBe(false)
    for (const { data } of [shut, wide]) {
      let outside = 0
      for (let i = 0; i < data.length; i++) {
        if (data[i] === base.data[i]) continue
        const [x, y] = [((i >> 2) % 832), Math.floor((i >> 2) / 832)]
        if (x < box.x || y < box.y || x >= box.x + box.w || y >= box.y + box.h) outside++
      }
      expect(outside, name).toBe(0)
    }
  }
  expect(kit.queue.list()).toEqual([])
  // Vẽ lại sẽ ra đúng hình cũ: không thêm hình trùng.
  await kit.characters.generateExpression(c.slug, 'so', {})
  c = await kit.characters.get(c.slug)
  expect(c.expressions.so).toHaveLength(1)
  c = await kit.characters.review(c.slug, { expression: 'tuc', index: 0 }, 'rejected', undefined, c.rev)
  await expect(kit.characters.generateExpression(c.slug, 'tuc', {})).rejects.toThrow('hình gốc')
  c = await kit.characters.review(c.slug, { expression: 'so', index: 0 }, 'approved', undefined, c.rev)
  expect(Object.keys(await kit.characters.approvedFiles(c.slug))).toEqual(['so'])
})

test('nền phủ kín khung; đạo cụ có nền trong suốt; hình tự vẽ được nhận', async () => {
  await paperStyle()
  const place = await kit.library.create(CHANNEL, 'background', { name: 'Cửa sông', description: 'a river mouth at dusk' })
  const { asset } = await kit.library.addPaper('background', place.slug, { recipe: { sky: 'dem' } })
  expect(asset.recipe).toMatchObject({ ground: 'song', sky: 'dem' })
  expect(asset.cutoutFile).toBeUndefined()
  const scenery = await raw(asset.file)
  expect([scenery.info.width, scenery.info.height]).toEqual([1344, 768])
  expect((await sharp(await kit.store.readBytes(asset.file)).stats()).isOpaque).toBe(true)
  const star = await kit.library.create(CHANNEL, 'prop', { name: 'Tàu vũ trụ', description: 'a space ship' })
  await expect(kit.library.addPaper('prop', star.slug, {})).rejects.toThrow('svg')
  const own = await kit.library.addPaper('prop', star.slug, { recipe: { svg: '<svg viewBox="0 0 100 100"><path d="M50 5 L90 90 L10 90 Z" fill="#c43a3c"/></svg>' } })
  expect(own.asset.cutoutFile).toBeTruthy()
  const at = await raw(own.asset.cutoutFile!)
  expect(at.data[3]).toBe(0)
  await expect(kit.library.addPaper('prop', star.slug, { recipe: { svg: '<path d="M900 900 L901 901 Z" fill="#c43a3c"/>' } })).rejects.toThrow('không thấy')
})

test('style chưa khóa kiểu giấy: vẫn vẽ được nhưng nhắc dễ lệch nét', async () => {
  await kit.lockedStyle()
  const { slug } = await kit.characters.create(CHANNEL, { name: 'Ngô Quyền', description: 'a king' })
  expect((await kit.characters.addPaper(slug, {})).asset.warning).toContain('style')
})

test('đổi hình gốc rồi đổi lại: biểu cảm cũ dùng tiếp được, cái chủ kênh đã trả lại thì vẫn là trả lại', async () => {
  await paperStyle()
  let c = await person()
  const a = c.baseId!
  const { asset: b } = await kit.characters.addPaper(c.slug, {})
  for (const name of ['vui', 'tuc']) await kit.characters.generateExpression(c.slug, name, {})
  c = await kit.characters.get(c.slug)
  c = await kit.characters.review(c.slug, { expression: 'tuc', index: 0 }, 'rejected', undefined, c.rev)
  c = await kit.characters.chooseBase(c.slug, b.id, c.rev)
  await kit.characters.generateExpression(c.slug, 'vui', {})
  c = await kit.characters.get(c.slug)
  expect(c.expressions.vui!.map((t) => t.status)).toEqual(['rejected', 'pending'])
  c = await kit.characters.chooseBase(c.slug, a, c.rev)
  expect(c.expressions.vui!.map((t) => t.status)).toEqual(['pending', 'rejected'])
  expect(c.expressions.tuc![0]!.status).toBe('rejected')
  expect(currentTake(c, 'vui')).toBe(0)
  c = await kit.characters.review(c.slug, { expression: 'vui', index: currentTake(c, 'vui') }, 'approved', undefined, c.rev)
  expect(Object.keys(await kit.characters.approvedFiles(c.slug))).toEqual(['vui'])
})

test('hình tự vẽ nặng nhất vẫn xong nhanh, và lúc vẽ thì trang vẫn đọc được dữ liệu', async () => {
  await paperStyle()
  const big = Array.from({ length: 24 }, (_, i) => `<g><path d="M${i} 0 L800 ${i} L800 800 L0 800 Z" fill="#c43a3c"/></g>`).join('')
  let slowest = 0
  let going = true
  const reads = (async () => { while (going) { const t = performance.now(); await kit.characters.list(); await kit.library.list('prop'); slowest = Math.max(slowest, performance.now() - t); await new Promise((r) => setTimeout(r, 20)) } })()
  const t = performance.now()
  await Promise.all([1, 2, 3, 4].map(() => previewPaper({ kind: 'prop', recipe: { svg: big } })))
  going = false
  await reads
  console.log('4 hình nặng', Math.round(performance.now() - t), 'ms, đọc chậm nhất', Math.round(slowest), 'ms')
  expect(slowest).toBeLessThan(2000)
})
