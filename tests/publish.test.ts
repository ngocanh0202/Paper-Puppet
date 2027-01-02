import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { checkCover, CoverTextSchema, freeze, sceneOf } from '../src/shared/cover.ts'
import { checkPost, cleanTags, parseTags, postText } from '../src/shared/publish.ts'
import { createApp } from '../src/server/app.ts'
import { scene, startApprovedKit, type EpisodeKit } from './episodeKit.ts'
import { sound } from './sounds.ts'

vi.setConfig({ testTimeout: 60_000 })

test('hashtag: viết liền, bỏ dấu #, bỏ trùng, không phân biệt hoa thường', () => {
  expect(cleanTags(['#lịch sử việt nam', 'ThánhGióng', '#thánhgióng', ' ', '#'])).toEqual(['LịchSửViệtNam', 'ThánhGióng'])
  expect(parseTags('#ThánhGióng #lịch sử')).toEqual(['ThánhGióng', 'LịchSử'])
  expect(parseTags('thánh gióng, hài')).toEqual(['ThánhGióng', 'hài'])
})

test('mô tả để chép: mô tả, hashtag, ghi nguồn; phần trống thì không để lại dòng thừa', () => {
  expect(postText('Chuyện', ['A', 'B'], 'Nhạc: X')).toBe('Chuyện\n\n#A #B\n\nNhạc: X')
  expect(postText('', [], '')).toBe('')
})

test('nhắc tiêu đề quá dài, viết hoa cả câu, tên truyện nằm xa đầu hoặc không có, quá nhiều hashtag', () => {
  const issues = (title: string, hashtags: string[] = []) => checkPost({ title, hashtags, text: '' }, 'Thánh Gióng').join('\n')
  expect(issues('Thánh Gióng: Xin vua đúc ngựa sắt cho đứa trẻ lên ba')).toBe('')
  expect(issues(`Thánh Gióng ${'a'.repeat(100)}`)).toContain('tối đa 100')
  expect(issues('THÁNH GIÓNG ĐÒI NGỰA SẮT')).toContain('viết hoa cả câu')
  expect(issues('Cả làng góp gạo nuôi cậu bé Thánh Gióng')).toContain('xa đầu')
  expect(issues('Đứa trẻ lên ba')).toContain('chưa có "Thánh Gióng"')
  expect(issues('Thánh Gióng', ['a', 'b', 'c', 'd', 'e', 'f'])).toContain('6 hashtag')
})

let kit: EpisodeKit
beforeEach(async () => {
  kit = await startApprovedKit()
  const { id, lines } = (await kit.script.get(kit.slug))!.beats[0]!
  await kit.board.propose(kit.slug, id, lines.map((l) => scene([l.id])))
  await kit.voice.add(kit.slug, lines[0]!.id, sound([3, 0.5]), { source: 'record', by: 'owner' })
  await kit.timeline.build(kit.slug)
})
afterEach(() => kit.close())
const cover = (more: object = {}, by: 'owner' | 'agent' = 'agent') => kit.publish.addCover(kit.slug, { at: 2.5, texts: [{ text: 'BA TUỔI' }], ...more }, by)
/** Duyệt đủ hình để xuất được. */
const drawAll = async () => {
  await kit.styles.seedPaper('lich-su-hai')
  await kit.styles.lock('lich-su-hai', 'giay-xep-lop', {})
  await kit.fill.all(kit.slug, 'paper')
  for (const c of await kit.characters.list()) {
    let now = await kit.characters.get(c.slug)
    if (!now.baseId) now = await kit.characters.chooseBase(c.slug, now.options[0]!.id, now.rev)
  }
  await kit.fill.all(kit.slug, 'paper')
  for (const c of await kit.characters.list()) for (const [expression, takes] of Object.entries(c.expressions)) {
    if (takes.length) await kit.characters.review(c.slug, { expression, index: 0 }, 'approved', undefined, (await kit.characters.get(c.slug)).rev)
  }
  for (const kind of ['background', 'prop'] as const) for (const x of await kit.library.list(kind)) await kit.library.review(kind, x.slug, x.options[0]!.id, 'approved', x.rev)
}

test('chụp cảnh: chỉ giữ thứ đang thấy, chỉnh người không đụng tới bản chụp', async () => {
  const { timeline } = (await kit.timeline.get(kit.slug))!
  const still = freeze(timeline.scenes[0]!, 1)
  expect(new Set(still.clips.map((c) => c.track))).toEqual(new Set(['background', 'prop', 'actor']))
  const actor = still.clips.find((c) => c.track === 'actor')!
  actor.path = { x: 0.9, start: 0, duration: 2 }
  const before = structuredClone(still)
  const made = sceneOf({ scene: still, local: 1, view: { x: 0.5, y: 0.5, scale: 1 }, parts: { [actor.id]: { x: actor.place!.x + 0.2, expression: 'tuc', talking: true } } })
  const now = made.clips.find((c) => c.id === actor.id)!
  expect(now).toMatchObject({ expression: 'tuc', place: { x: expect.closeTo(actor.place!.x + 0.2) }, path: { x: expect.closeTo(1.1) } })
  expect(made.clips.some((c) => c.track === 'voice' && c.speaker === actor.ref)).toBe(true)
  expect(still).toEqual(before)
})

test('ảnh bìa 1280x720 lấy đúng cảnh, đổi video sau đó không làm ảnh bìa đổi', async () => {
  const made = await cover()
  const image = await kit.publish.picture(kit.slug, made.id)
  expect(await sharp(image).metadata()).toMatchObject({ width: 1280, height: 720 })
  const { timeline } = (await kit.timeline.get(kit.slug))!
  const actor = timeline.scenes[0]!.clips.find((c) => c.track === 'actor')!
  await kit.timeline.edit(kit.slug, [{ sceneId: timeline.scenes[0]!.id, id: actor.id, remove: true }], timeline.rev, 'owner')
  expect((await kit.publish.picture(kit.slug, made.id)).equals(image)).toBe(true)
  expect((await kit.timeline.get(kit.slug))!.timeline.scenes[0]!.clips.some((c) => c.id === actor.id)).toBe(false)
})

test('chỉnh ảnh bìa: người, khung nhìn, chữ; thấy khung bao và lời nhắc; giây khác thì chụp lại, giữ chữ', async () => {
  let c = await cover()
  const actor = c.parts.find((p) => p.track === 'actor')!
  expect(actor).toMatchObject({ name: 'Lính Nam Hán', expression: 'so', box: { w: expect.any(Number) } })
  const first = await kit.publish.picture(kit.slug, c.id)
  c = await kit.publish.editCover(kit.slug, c.id, { parts: { [actor.id]: { x: 0.8, scale: 0.7, expression: 'vui' } }, view: { x: 0.6, y: 0.5, scale: 1.5 }, texts: [{ text: 'góc này bị che', x: 0.8, y: 0.95, size: 0.08 }] }, 'agent', c.rev)
  expect(c.parts.find((p) => p.id === actor.id)).toMatchObject({ expression: 'vui', place: { x: 0.8, scale: 0.7 } })
  expect(c.issues.join('\n')).toMatch(/nhỏ[\s\S]*thời lượng/)
  expect((await kit.publish.picture(kit.slug, c.id)).equals(first)).toBe(false)
  c = await kit.publish.editCover(kit.slug, c.id, { at: 4 }, 'agent', c.rev)
  expect(c).toMatchObject({ at: 4, texts: [{ text: 'góc này bị che' }] })
  expect(c.parts.find((p) => p.track === 'actor')!.expression).toBe('so')
  await expect(kit.publish.editCover(kit.slug, c.id, { parts: { 'khong-co': { hidden: true } } }, 'agent', c.rev)).rejects.toThrow('khong-co')
})

test('agent không đè phần chủ kênh đã viết, đã chỉnh, đã chọn', async () => {
  await kit.publish.propose(kit.slug, { titles: [{ text: 'Bạch Đằng: A' }, { text: 'Bạch Đằng: B' }], description: 'Của agent', hashtags: ['Bạch Đằng'] })
  let v = await kit.publish.view(kit.slug)
  expect(v.posts[0]).toMatchObject({ title: '', titles: [{ text: 'Bạch Đằng: A' }, { text: 'Bạch Đằng: B' }], description: 'Của agent', hashtags: ['BạchĐằng'] })
  v = await kit.publish.edit(kit.slug, { title: 'Bạch Đằng: của tôi', description: 'Của tôi' }, 'owner', v.rev)
  const { kept } = await kit.publish.propose(kit.slug, { description: 'Đè này', hashtags: ['sử'] })
  expect(kept).toEqual(['description'])
  v = await kit.publish.view(kit.slug)
  expect(v.posts[0]).toMatchObject({ description: 'Của tôi', hashtags: ['sử'] })
  await expect(kit.publish.edit(kit.slug, { title: 'Agent' }, 'agent', v.rev)).rejects.toThrow('Chủ kênh')
  const c = await cover()
  v = await kit.publish.view(kit.slug)
  v = await kit.publish.edit(kit.slug, { coverId: c.id }, 'owner', v.rev)
  expect(v.coverId).toBe(c.id)
  await expect(kit.publish.editCover(kit.slug, c.id, { texts: [] }, 'agent', v.rev)).rejects.toThrow('mẫu mới')
  await expect(kit.publish.edit(kit.slug, { title: 'x' }, 'owner', v.rev - 1)).rejects.toThrow('thay đổi')
})

test('hashtag của kênh nối vào mọi tập; short có phần chữ riêng', async () => {
  const p = await kit.profiles.get('lich-su-hai')
  await kit.profiles.save('lich-su-hai', { hashtags: ['#lịch sử việt nam', 'hài'] }, p.rev)
  const { lines } = (await kit.script.get(kit.slug))!.beats[0]!
  const { shorts } = await kit.shorts.propose(kit.slug, { title: 'Ngắn', lineIds: [lines[1]!.id] })
  await kit.publish.propose(kit.slug, { shortId: shorts[0]!.id, titles: [{ text: 'Short này' }], hashtags: ['Hài', 'Shorts'] })
  const { posts } = await kit.publish.view(kit.slug)
  expect(posts.map((x) => x.name)).toEqual(['Video dài', 'Ngắn'])
  expect(posts[0]!.text).toBe('#LịchSửViệtNam #hài')
  expect(posts[1]!.allHashtags).toEqual(['Hài', 'Shorts', 'LịchSửViệtNam'])
  await expect(kit.publish.propose(kit.slug, { shortId: 'khong-co', hashtags: ['a'] })).rejects.toThrow('short')
})

test('xuất ảnh bìa: thiếu hình thì chặn; đủ thì ra JPG dưới 2 MB đúng thư mục, không đè file có sẵn', async () => {
  const c = await cover()
  expect(c.missing.length).toBeGreaterThan(0)
  await expect(kit.publish.exportCover(kit.slug, c.id)).rejects.toThrow('thiếu')
  await drawAll()
  const folder = await mkdtemp(join(tmpdir(), 'pup bìa-'))
  const one = await kit.publish.exportCover(kit.slug, c.id, folder)
  const two = await kit.publish.exportCover(kit.slug, c.id, folder)
  expect(one.path).not.toBe(two.path)
  expect((await readdir(folder)).sort()).toEqual(['bach-dang-anh-bia (2).jpg', 'bach-dang-anh-bia.jpg'])
  const data = await readFile(one.path)
  expect(await sharp(data).metadata()).toMatchObject({ format: 'jpeg', width: 1280, height: 720 })
  expect(data.length).toBeLessThan(2_000_000)
  const inside = await kit.publish.exportCover(kit.slug, c.id)
  expect(inside.path.startsWith((await kit.publish.view(kit.slug)).folder)).toBe(true)
  await expect(kit.publish.exportCover(kit.slug, c.id, 'tuong/doi')).rejects.toThrow('đầy đủ')
  await expect(kit.publish.exportCover(kit.slug, c.id, join(folder, 'khong-co'))).rejects.toThrow('Không có thư mục')
})

test('xuất video sang thư mục khác: có bản chép ở đó, bản trong kho còn nguyên, không đè file có sẵn', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'pup phim-'))
  await writeFile(join(folder, 'bach-dang-video-dai-nhap.mp4'), 'của tôi')
  await expect(kit.renders.start(kit.slug, { draft: true, width: 160, folder: join(folder, 'khong-co') })).rejects.toThrow('Không có thư mục')
  await kit.renders.start(kit.slug, { draft: true, width: 160, folder })
  await kit.renders.idle()
  const [r] = await kit.renders.list(kit.slug)
  expect(r).toMatchObject({ state: 'done', savedTo: join(folder, 'bach-dang-video-dai-nhap (2).mp4') })
  expect((await readFile(r!.savedTo!)).equals(await readFile(kit.store.mediaPath(r!.file!)))).toBe(true)
  expect(await readFile(join(folder, 'bach-dang-video-dai-nhap.mp4'), 'utf8')).toBe('của tôi')
  // Chọn đúng thư mục mặc định thì không chép thêm bản nào.
  const { folder: usual } = await kit.renders.check(kit.slug)
  await kit.renders.start(kit.slug, { draft: true, width: 160, folder: usual })
  await kit.renders.idle()
  expect((await kit.renders.list(kit.slug))[0]).not.toHaveProperty('savedTo')
})

test('agent: chọn tiêu đề phải kèm lời chủ kênh, trừ khi tập đang tự động; khi đó phần chủ kênh viết vẫn được giữ', async () => {
  const app = createApp(kit)
  const send = async (rest: string, payload: object) => {
    const res = await app.inject({ method: 'POST', url: `/api/episodes/${kit.slug}/publish/${rest}`, headers: { 'x-paper-puppet-actor': 'agent' }, payload })
    return { code: res.statusCode, body: res.json() }
  }
  const rev = async () => (await kit.publish.view(kit.slug)).rev
  expect((await send('propose', { titles: [{ text: 'Bạch Đằng: A' }] })).code).toBe(200)
  expect((await send('edit', { title: 'Bạch Đằng: A', rev: await rev() })).code).toBe(403)
  await kit.auto.set(kit.slug, true)
  expect((await kit.auto.status(kit.slug)).todo.join()).toMatch(/tiêu đề.*ảnh bìa/)
  expect((await send('edit', { title: 'Bạch Đằng: A', rev: await rev() })).code).toBe(200)
  expect((await kit.auto.status(kit.slug)).todo.join()).not.toContain('tiêu đề')
  await kit.publish.edit(kit.slug, { title: 'Của tôi' }, 'owner', await rev())
  expect((await send('edit', { title: 'Khác', rev: await rev() })).code).toBe(400)
  await app.close()
})

test('nhắc khi chữ che mặt người, không nhắc khi chữ nằm trên đầu hay dưới chân', () => {
  const text = CoverTextSchema.parse({ text: 'NGỰA SẮT', x: 0.5, y: 0.2 })
  const words = { x: 0.3, y: 0.1, w: 0.4, h: 0.2 }
  const at = (y: number) => checkCover([text], [words], [{ name: 'Sứ giả', box: { x: 0.4, y, w: 0.2, h: 0.6 } }]).join('\n')
  expect(at(0.05)).toContain('che mặt Sứ giả')
  expect(at(0.3)).not.toContain('che')
  expect(at(-0.4)).not.toContain('che')
})

test('xóa tập đúng lúc đang lưu ảnh bìa: không dựng lại thư mục của tập, và vẫn lấy lại được', async () => {
  const c = await cover()
  await drawAll()
  const still = kit.frames.still.bind(kit.frames)
  vi.spyOn(kit.frames, 'still').mockImplementationOnce(async (...args) => {
    const drawn = await still(...args)
    await kit.trash.trash(kit.slug)
    return drawn
  })
  await expect(kit.publish.exportCover(kit.slug, c.id)).rejects.toThrow('đã bị xóa')
  expect(await kit.store.list('episodes')).toEqual([])
  await kit.trash.restore(kit.slug)
  expect((await kit.publish.exportCover(kit.slug, c.id)).bytes).toBeGreaterThan(0)
})

test('thẻ ở tab Tập phim: chưa có bìa thì hình đổi địa chỉ khi hình vẽ được duyệt', async () => {
  const image = async () => (await kit.studio.view()).episodes[0]!.image
  const draft = await image()
  expect(await image()).toBe(draft)
  await drawAll()
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61_000)
  expect(await image()).not.toBe(draft)
  vi.restoreAllMocks()
})
