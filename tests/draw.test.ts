import { createCanvas, loadImage } from '@napi-rs/canvas'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { layers, loadSprite, newCanvas } from '../src/server/canvas.ts'
import { TALL_CAPTION, boundsOf, captionPages, drawFrame, effectAt, wrapCaption, type FrameInput } from '../src/shared/draw.ts'
import type { Sprite } from '../src/shared/sprite.ts'
import type { Clip, Timeline, TimelineScene } from '../src/shared/timeline.ts'
import { startApprovedKit, scene as boardScene, type EpisodeKit } from './episodeKit.ts'
import { sound } from './sounds.ts'

const clip = (id: string, track: Clip['track'], extra: Partial<Clip> = {}): Clip =>
  ({ id, track, start: 0, duration: 2, effects: [], auto: true, locked: [], kept: [], ref: id, ...extra })
const scene = (...clips: Clip[]): TimelineScene => ({ id: 's', beatId: 'b', tail: 0, clips: [clip('line', 'voice', { speaker: 'a' }), ...clips], removed: [], locked: [], kept: [] })
const place = { x: 0.22, y: 0.95, scale: 0.72, rotate: 0, flip: false }
const actor = (id: string, extra: Partial<Clip> = {}) => clip(id, 'actor', { expression: 'so', place, ...extra })

/** Người giấy 200x400: nửa trái đỏ, nửa phải xanh; miệng mở có ô đen. */
async function puppet(open: boolean): Promise<Sprite> {
  const canvas = createCanvas(260, 460)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#ff0000'; ctx.fillRect(30, 30, 100, 400)
  ctx.fillStyle = '#0000ff'; ctx.fillRect(130, 30, 100, 400)
  if (open) { ctx.fillStyle = '#000000'; ctx.fillRect(100, 80, 60, 40) }
  return loadSprite(await canvas.encode('png'), true)
}
let sprites: Map<string, Sprite>
beforeAll(async () => {
  const [closed, open] = [await puppet(false), await puppet(true)]
  sprites = new Map(['a', 'b', 'c', 'd'].flatMap((who) => [[`actor:${who}:so:closed`, closed], [`actor:${who}:so:open`, open]] as const))
})

function render(s: TimelineScene, t: number, { w = 640, h = 360, ...extra }: Partial<FrameInput> & { w?: number; h?: number } = {}) {
  const canvas = newCanvas(w, h)
  const timeline: Timeline = { rev: 1, basis: '', pause: 0, scenes: [s] }
  drawFrame(canvas.getContext('2d') as any, { timeline, images: sprites, mouths: { line: '0'.repeat(30) }, names: {}, width: w, height: h, draft: false, layer: layers(), ...extra }, t)
  const data = canvas.data()
  const at = (x: number, y: number) => [...data.subarray((y * w + x) * 4, (y * w + x) * 4 + 3)]
  /** Khung chữ nhật bao quanh mọi điểm thỏa điều kiện. */
  const box = (match: (r: number, g: number, b: number) => boolean) => {
    let [x0, y0, x1, y1] = [w, h, -1, -1]
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      if (match(data[i]!, data[i + 1]!, data[i + 2]!)) [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)]
    }
    return { x0, y0, x1, y1 }
  }
  return { data: Buffer.from(data), at, box }
}
const red = (r: number, g: number, b: number) => r > 200 && g < 60 && b < 60
const blue = (r: number, g: number, b: number) => b > 200 && r < 60 && g < 60
const colored = (r: number, g: number, b: number) => red(r, g, b) || blue(r, g, b)

test('vẽ hai lần cùng t cho hai khung giống hệt từng byte', () => {
  const s = scene(actor('a', { effects: [{ name: 'bob', start: 0, duration: 2 }, { name: 'shake', start: 0, duration: 0 }] }), clip('c', 'caption', { text: 'Nước rút rồi.' }))
  expect(render(s, 0.7).data.equals(render(s, 0.7).data)).toBe(true)
})

test('đang nói thì miệng mở theo tiếng, và chỉ vùng của người đó thay đổi', () => {
  const s = scene(actor('a'), actor('b', { place: { ...place, x: 0.78 } }))
  const [shut, open] = ['0', '1'].map((m) => render(s, 0.5, { mouths: { line: m.repeat(30) } }))
  const who = shut!.box(colored)
  const changed: number[] = []
  for (let i = 0; i < shut!.data.length; i += 4) if (!shut!.data.subarray(i, i + 4).equals(open!.data.subarray(i, i + 4))) changed.push((i / 4) % 640)
  expect(changed.length).toBeGreaterThan(50)
  expect(Math.min(...changed)).toBeGreaterThanOrEqual(who.x0)
  expect(Math.max(...changed)).toBeLessThan(320)
})

test('chân đặt đúng chỗ dù hình có viền trống; bị lật thì ảnh đối xứng', () => {
  const normal = render(scene(actor('a')), 0)
  const flipped = render(scene(actor('a', { place: { ...place, flip: true } })), 0)
  const { x0, x1, y0, y1 } = normal.box(colored)
  expect((x0 + x1) / 2).toBeCloseTo(0.22 * 640, -0.5)
  expect(Math.abs(y1 - 0.95 * 360)).toBeLessThan(3)
  expect(Math.abs(y1 - y0 - 0.72 * 360)).toBeLessThan(4)
  expect(normal.box(red).x1).toBeLessThanOrEqual(normal.box(blue).x0 + 1)
  expect(flipped.box(blue).x1).toBeLessThanOrEqual(flipped.box(red).x0 + 1)
})

test.each([[1920, 1080], [1080, 1920]])('câu 60 chữ ở %ix%i: mọi lượt chữ nằm trong vùng an toàn, tối đa 2 dòng, đủ chữ', (w, h) => {
  const text = Array.from({ length: 60 }, (_, i) => ['nghiêng', 'Đằng', 'thuyền', 'rút'][i % 4]).join(' ')
  const s = scene(clip('c', 'caption', { text, speaker: 'a', duration: 12 }))
  const ctx = newCanvas(8, 8).getContext('2d') as any
  const pages = captionPages(ctx, s.clips[1]!, w, h)
  expect(pages.flatMap((p) => p.lines).join(' ')).toBe(text)
  expect(Math.max(...pages.map((p) => p.lines.length))).toBeLessThanOrEqual(2)
  expect(pages.at(-1)!.end).toBeCloseTo(12)
  const [left, top, right, bottom] = w > h ? [0.05, 0.05, 0.95, 0.95] : [0.05, 0.12, 0.95, 0.8]
  const long = { ...s, clips: s.clips.map((c) => ({ ...c, duration: 12 })) }
  for (const { start, end } of pages) {
    const frame = render(long, (start + end) / 2, { w, h, names: { a: 'Lưu Hoằng Tháo' } })
    const empty = frame.at(1, 1)
    const { x0, y0, x1, y1 } = frame.box((r, g, b) => Math.abs(r - empty[0]!) + Math.abs(g - empty[1]!) + Math.abs(b - empty[2]!) > 12)
    expect([x0 >= left * w, y0 >= top * h, x1 <= right * w, y1 <= bottom * h]).toEqual([true, true, true, true])
  }
})

test.each([1, 2, 4])('khung dọc có %i nhân vật: không ai bị cắt ở mép, không chìm dưới vùng bị che', (count) => {
  const people = ['a', 'b', 'c', 'd'].slice(0, count).map((id, i) => actor(id, { place: { ...place, x: 0.1 + i * 0.27 } }))
  const { x0, x1, y1, y0 } = render(scene(...people), 0, { w: 540, h: 960 }).box(colored)
  expect(x0).toBeGreaterThan(2)
  expect(x1).toBeLessThan(537)
  expect(y1).toBeLessThanOrEqual(960 * 0.8 + 1)
  if (count === 1) expect(y1 - y0).toBeGreaterThan(960 * 0.5)
})

test('khung dọc có cả người và đạo cụ: không che nhau', () => {
  const sprite = sprites.get('actor:a:so:closed')!
  const images = new Map([...sprites, ['prop:cọc', sprite]])
  const s = scene(actor('a'), clip('Cọc', 'prop', { place: { ...place, x: 0.5, scale: 0.32 } }))
  const input = { images, width: 540, height: 960 }
  const [person, prop] = [boundsOf(s.clips[1]!, s, input), boundsOf(s.clips[2]!, s, input)]
  expect(prop.y + prop.h).toBeLessThanOrEqual(person.y)
  expect(prop.y).toBeGreaterThanOrEqual(960 * 0.12)
})

test('khung dọc: cắt đôi một người để đổi biểu cảm thì người đó vẫn đứng nguyên chỗ, nguyên cỡ', () => {
  const input = { images: sprites, width: 540, height: 960 }
  const whole = scene(actor('a'), actor('b', { place: { ...place, x: 0.78 } }))
  const split = scene(actor('a', { duration: 1 }), actor('a2', { ref: 'a', start: 1, duration: 1 }), actor('b', { place: { ...place, x: 0.78 } }))
  const at = (s: TimelineScene, id: string) => boundsOf(s.clips.find((c) => c.id === id)!, s, input)
  expect(at(split, 'a')).toEqual(at(whole, 'a'))
  expect(at(split, 'a2')).toEqual(at(whole, 'a'))
  expect(at(split, 'b')).toEqual(at(whole, 'b'))
  // Hai bản của cùng một người hiện cùng lúc thì vẫn đứng cạnh nhau.
  const twins = scene(actor('a'), actor('a2', { ref: 'a' }))
  expect(at(twins, 'a').x).not.toBe(at(twins, 'a2').x)
})

test('chỉnh riêng cho khung dọc chỉ đổi khung dọc', () => {
  const s = (tall?: Clip['tall']) => scene(actor('a', { tall }))
  expect(render(s({ x: 0.8 }), 0).data.equals(render(s(), 0).data)).toBe(true)
  expect(render(s({ x: 0.8 }), 0, { w: 540, h: 960 }).box(colored).x0).toBeGreaterThan(render(s(), 0, { w: 540, h: 960 }).box(colored).x0)
})

test('chữ đã dời ở khung ngang không kéo chữ khung dọc xuống chỗ bị che; khung dọc có vị trí riêng', () => {
  const bottom = (extra: Partial<Clip>) => render(scene(clip('c', 'caption', { text: 'Nước rút', ...extra })), 0.5, { w: 360, h: 640 }).box((r, g, b) => r > 250 && g > 250 && b > 250).y1
  expect(bottom({ place: { x: 0.5, y: 0.98, scale: 1, rotate: 0, flip: false } })).toBe(bottom({}))
  expect(bottom({ tall: { y: 0.5 } })).toBeLessThan(340)
})

test('khung dọc: lời nằm ở dải trên đầu người, và ngắt lượt ở dấu câu', () => {
  const s = { ...scene(clip('c', 'caption', { text: 'Nước rút' })), framed: true }
  const { y0, y1 } = render(s, 0.5, { w: 360, h: 640 }).box((r, g, b) => r > 250 && g > 250 && b > 250)
  expect(y0).toBeGreaterThan(0.12 * 640)
  expect(y1).toBeLessThanOrEqual(TALL_CAPTION * 640)
  const ctx = newCanvas(8, 8).getContext('2d') as any
  const pages = (text: string) => captionPages(ctx, clip('c', 'caption', { text }), 1080, 1920).map((p) => p.lines.join(' '))
  expect(pages('May quá. Chú nhịn từ sáng tới giờ rồi. Chú không phải người mua gạo đâu.')).toEqual(['May quá. Chú nhịn từ sáng tới giờ rồi.', 'Chú không phải người mua gạo đâu.'])
  expect(pages('Cháu đừng kể với ai nhé. À, mà cháu có kể được đâu.')).toEqual(['Cháu đừng kể với ai nhé.', 'À, mà cháu có kể được đâu.'])
})

test('khung dọc: bảng thời gian treo dưới dải lời, không đè lên chữ', () => {
  const shot = (...more: Clip[]) => render({ ...scene(...more), framed: true }, 1, { w: 360, h: 640 })
  const [bare, hung] = [shot(), shot(clip('bang-gio', 'fx', { text: '3 năm trước', duration: 4 }))]
  const changed = (y: number) => Array.from({ length: 360 }, (_, x) => x).filter((x) => [0, 1, 2].some((i) => hung.at(x, y)[i] !== bare.at(x, y)[i])).length
  const rows = Array.from({ length: 640 }, (_, y) => y).filter((y) => changed(y) > 60)
  expect(rows[0]).toBeGreaterThanOrEqual(TALL_CAPTION * 640 - 4)
  expect(rows.length).toBeGreaterThan(20)
})

test('thiếu hình: bản nháp có khung thế chỗ và chữ NHÁP, bản thật ném lỗi nêu tên', () => {
  const s = scene(actor('la', { expression: 'vui' }), clip('Cửa sông', 'background'))
  expect(() => render(s, 0)).toThrow(/Cửa sông/)
  const empty = render(scene(), 0)
  expect(render(s, 0, { draft: true }).data.equals(empty.data)).toBe(false)
  expect(render(scene(), 0, { draft: true }).data.equals(empty.data)).toBe(false)
})

test('hiệu ứng: trượt vào bắt đầu ngoài khung và dừng đúng chỗ; mờ dần; hết giờ thì thôi nhún', () => {
  const at = (name: Clip['effects'][0]['name'], t: number, duration = 0.4) => effectAt([{ name, start: 0, duration }], t, 2)
  expect(at('slide-left', 0).dx).toBeLessThan(-0.5)
  expect(at('slide-right', 0).dx).toBeGreaterThan(0.5)
  expect(at('slide-left', 0.4)).toEqual({ dx: 0, dy: 0, scale: 1, rotate: 0, alpha: 1, spin: 1 })
  expect(at('fade-out', 1).alpha).toBe(0)
  expect(at('fade-in', 0).alpha).toBe(0)
  expect(at('bob', 0.2).dy).toBeLessThan(0)
  expect(at('bob', 1).dy).toBeCloseTo(0)
  expect(at('zoom-in', 2, 0).scale).toBeCloseTo(1.08)
})

test('wrapCaption: từ dài hơn cả dòng vẫn không tràn', () => {
  const lines = wrapCaption((s) => s.length, 'ngắn ' + 'x'.repeat(25), 10)
  expect(lines).toEqual(['ngắn', 'x'.repeat(10), 'x'.repeat(10), 'x'.repeat(5)])
})

describe('chụp khung từ dữ liệu thật', () => {
  let kit: EpisodeKit
  beforeAll(async () => {
    kit = await startApprovedKit()
    const { id, lines } = (await kit.script.get(kit.slug))!.beats[0]!
    await kit.board.propose(kit.slug, id, [boardScene(lines.map((l) => l.id))])
    await kit.voice.add(kit.slug, lines[0]!.id, sound([1, 0.5]), { source: 'record', by: 'owner' })
    await kit.timeline.build(kit.slug)
  })
  afterAll(() => kit.close())

  test('ngang và dọc đúng cỡ; liệt kê hình còn thiếu, có hình duyệt thì hết thiếu', async () => {
    const shorts = await kit.shorts.propose(kit.slug, { title: 'Ngắn', lineIds: [(await kit.script.get(kit.slug))!.beats[0]!.lines[1]!.id] })
    const size = async (opts: object) => {
      const { width, height } = await loadImage(await kit.frames.snapshot(kit.slug, { at: 0.5, ...opts }))
      return [width, height]
    }
    expect(await size({})).toEqual([960, 540])
    expect(await size({ shortId: shorts.shorts[0]!.id, width: 270 })).toEqual([270, 480])
    expect((await kit.frames.assets(kit.slug)).missing).toEqual(['Nền "Cửa sông Bạch Đằng"', 'Đạo cụ "Cọc gỗ"', 'Lính Nam Hán, biểu cảm "Sợ"'])
    await kit.lockedStyle()
    const item = await kit.library.create('lich-su-hai', 'prop', { name: 'cọc gỗ', description: 'stake' })
    await kit.library.draw('prop', item.slug, { count: 1 })
    await kit.queue.idle()
    const { options, rev } = await kit.library.get('prop', item.slug)
    await kit.library.review('prop', item.slug, options[0]!.id, 'approved', rev)
    expect((await kit.frames.assets(kit.slug)).missing).toHaveLength(2)
    await expect(kit.frames.snapshot(kit.slug, { at: 0, shortId: 'ma' })).rejects.toThrow('short')
  })

  test('xem quá giờ hết video thì ra khung cuối, vẫn đủ hình đã duyệt', async () => {
    const { seconds } = (await kit.timeline.get(kit.slug))!
    const [last, past] = await Promise.all([seconds - 1 / 30, seconds + 30].map((at) => kit.frames.snapshot(kit.slug, { at })))
    expect(past!.equals(last!)).toBe(true)
  })
})

test('nghiêng người: ngả sang một bên, giữ nguyên dáng, rồi đứng thẳng lại; để 0 thì giữ tới hết khối', () => {
  const at = (name: 'lean-left' | 'lean-right', t: number, duration: number) => effectAt([{ name, start: 1, duration }], t, 5).rotate
  expect(at('lean-right', 1, 2)).toBeCloseTo(0)
  expect(at('lean-right', 2, 2)).toBeGreaterThan(8)
  expect(at('lean-right', 2.2, 2)).toBeCloseTo(at('lean-right', 1.8, 2))
  expect(at('lean-right', 3, 2)).toBeCloseTo(0)
  expect(at('lean-left', 2, 2)).toBeCloseTo(-at('lean-right', 2, 2))
  expect(at('lean-left', 4.99, 0)).toBeCloseTo(at('lean-left', 3, 0))
  // Rất ngắn vẫn ngả ra rồi về, không giật.
  expect(at('lean-right', 1.4, 0.4)).toBeCloseTo(0)
})
