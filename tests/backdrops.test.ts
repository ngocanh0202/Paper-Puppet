import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import sharp, { type Sharp } from 'sharp'
import { layers, newCanvas } from '../src/server/canvas.ts'
import { drawFrame } from '../src/shared/draw.ts'
import type { Sprite } from '../src/shared/sprite.ts'
import type { TimelineScene } from '../src/shared/timeline.ts'
import { drawScene, drawSheets } from '../src/server/paper.ts'
import { THINGS } from '../src/shared/paper/things.ts'
import { sceneSvg, suggestScene } from '../src/shared/paper/scene.ts'
import { PAPER_STYLE } from '../src/server/styles.ts'
import { scene, startApprovedKit, type EpisodeKit } from './episodeKit.ts'
import { CHANNEL } from './kit.ts'

vi.setConfig({ testTimeout: 60_000 })
let kit: EpisodeKit
beforeEach(async () => { kit = await startApprovedKit() })
afterEach(() => kit.close())
const small = (image: Buffer | Sharp) => (Buffer.isBuffer(image) ? sharp(image) : image).resize(168, 96, { fit: 'fill' }).removeAlpha().raw().toBuffer()
const apart = (a: Buffer, b: Buffer) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]!), 0) / a.length

test.each([['dòng sông có núi, thuyền'], ['trong nhà tranh']])('nền "%s": các tờ chồng lại ra đúng hình đã duyệt', async (about) => {
  const recipe = suggestScene(about)
  const [flat, sheets] = await Promise.all([drawScene(recipe), drawSheets(recipe)])
  const whole = 'whole' in sheets ? sheets.whole : await sharp(sheets.far).composite([{ input: sheets.near }]).png().toBuffer()
  expect(apart(await small(flat.picture.file), await small(whole))).toBeLessThan(4)
})

test('nền lắp từ bộ khung: có đủ tờ khi chờ, hình đã duyệt giữ nguyên; nền có sẵn thì chỉ một hình', async () => {
  await kit.styles.seedPaper(CHANNEL)
  await kit.styles.lock(CHANNEL, PAPER_STYLE, {})
  const beat = (await kit.script.get(kit.slug))!.beats[0]!
  await kit.board.propose(kit.slug, beat.id, [scene(beat.lines.map((l) => l.id), { background: 'Bờ sông' })])
  await kit.timeline.build(kit.slug)
  const item = await kit.library.create(CHANNEL, 'background', { name: 'Bờ sông', description: 'river bank' })
  const { asset } = await kit.library.addPaper('background', item.slug, { recipe: { ground: 'song' } })
  await kit.library.review('background', item.slug, asset.id, 'approved', (await kit.library.get('background', item.slug)).rev)
  const { images } = await kit.frames.assets(kit.slug, undefined, true)
  expect(images['bg:bờ sông']).toBe(asset.file)
  const [far, near] = [images['bg:bờ sông#xa']!, images['bg:bờ sông#gan']!]
  expect((await sharp(kit.store.mediaPath(far)).metadata()).width).toBe(2016)
  expect(images['bg:bờ sông#ben']).toBeDefined()
  expect((await sharp(kit.store.mediaPath(near)).stats()).isOpaque).toBe(false)
  // Lần sau lấy lại đúng file cũ, không cần chờ.
  expect((await kit.frames.assets(kit.slug)).images['bg:bờ sông#xa']).toBe(far)
  expect((await kit.library.get('background', item.slug)).options).toHaveLength(1)
  expect((await kit.frames.snapshot(kit.slug, { at: 0 })).length).toBeGreaterThan(1000)
})

test('tờ nối hai bên không có mặt trời thứ hai; gà trong nền không to hơn cỡ thật', () => {
  const recipe = { ...suggestScene('cánh đồng'), light: 'mat-troi' }
  const [far, side] = (['far', 'side'] as const).map((l) => sceneSvg(recipe, 100, 57, null, l))
  expect(side!.length).toBeLessThan(far!.length)
  expect(sceneSvg({ ...recipe, light: 'khong' }, 100, 57, null, 'far')).toBe(side)
  const yard = suggestScene('sân làng có gà')
  const hen = yard.things.find((t) => t.what === 'ga')!
  expect(hen.size * 0.55 * THINGS.ga!.box[3]).toBeLessThanOrEqual(0.25 * 0.5 * 768 + 4)
})

test('camera lia ngang: tờ xa trôi bằng 40% tờ gần', () => {
  const sheet = (color: string, x: number): Sprite => {
    const canvas = newCanvas(640, 360)
    const c = canvas.getContext('2d')
    c.fillStyle = color
    c.fillRect(x, 0, 20, 360)
    return { source: canvas as never, width: 640, height: 360, box: { x: 0, y: 0, w: 640, h: 360 } }
  }
  const images = new Map([['bg:n', sheet('#000000', 0)], ['bg:n#xa', sheet('#0000ff', 310)], ['bg:n#gan', sheet('#ff0000', 310)]])
  const clip = (track: 'camera' | 'background', extra = {}) => ({ id: track, track, ref: 'n', start: 0, duration: 2, effects: [], auto: true, locked: [], kept: [], ...extra })
  const seen = (x: number) => {
    const s: TimelineScene = { id: 's', beatId: 'b', tail: 0, framed: true, removed: [], locked: [], kept: [], clips: [clip('background'), clip('camera', { place: { x, y: 0.5, scale: 2, rotate: 0, flip: false } })] }
    const canvas = newCanvas(640, 360)
    drawFrame(canvas.getContext('2d') as never, { timeline: { rev: 1, basis: '', pause: 0, scenes: [s] }, images, mouths: {}, names: {}, width: 640, height: 360, draft: false, layer: layers() }, 0)
    const row = canvas.data().subarray(180 * 640 * 4, 181 * 640 * 4)
    const middle = (match: (r: number, b: number) => boolean) => { const at = Array.from({ length: 640 }, (_, i) => i).filter((i) => match(row[i * 4]!, row[i * 4 + 2]!)); return (at[0]! + at.at(-1)!) / 2 }
    return { far: middle((r, b) => b > 230 && r < 40), near: middle((r, b) => r > 230 && b < 40) }
  }
  const at = seen(0.6)
  expect(320 - at.near).toBeCloseTo(128, -0.5)
  expect(320 - at.far).toBeCloseTo(128 * 0.4, -0.5)
})
