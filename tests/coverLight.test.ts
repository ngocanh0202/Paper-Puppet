import sharp from 'sharp'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { contextOf, newCanvas } from '../src/server/canvas.ts'
import { CoverTextSchema, checkCover, drawCoverText, litIds, sameAs, sceneOf, type CoverView } from '../src/shared/cover.ts'
import { scene, startApprovedKit, type EpisodeKit } from './episodeKit.ts'
import { sound } from './sounds.ts'

vi.setConfig({ testTimeout: 60_000 })
let kit: EpisodeKit
beforeEach(async () => {
  kit = await startApprovedKit()
  const { id, lines } = (await kit.script.get(kit.slug))!.beats[0]!
  await kit.board.propose(kit.slug, id, lines.map((l) => scene([l.id])))
  await kit.voice.add(kit.slug, lines[0]!.id, sound([3, 0.5]), { source: 'record', by: 'owner' })
  await kit.timeline.build(kit.slug)
})
afterEach(() => kit.close())
const add = (more: object = {}) => kit.publish.addCover(kit.slug, { at: 2.5, ...more }, 'agent')
const pixels = async (id: string) => sharp(await kit.publish.picture(kit.slug, id)).removeAlpha().raw().toBuffer()
const bright = (data: Buffer, x: number, y: number, w = 30) => {
  let sum = 0
  for (let j = y; j < y + w; j++) for (let i = x; i < x + w; i++) sum += data[(j * 1280 + i) * 3]! + data[(j * 1280 + i) * 3 + 1]! + data[(j * 1280 + i) * 3 + 2]!
  return sum / (w * w * 3)
}
const person = (c: CoverView) => c.parts.find((p) => p.track === 'actor')!

test('làm nổi: nền tối đi, người vẫn sáng; bỏ thì hình về đúng như cũ', async () => {
  let c = await add()
  const plain = await kit.publish.picture(kit.slug, c.id)
  const before = await pixels(c.id)
  const who = person(c)
  c = await kit.publish.editCover(kit.slug, c.id, { light: { on: [who.ref], tone: 'dem' } }, 'agent', c.rev)
  expect(c.light).toEqual({ on: [who.id], tone: 'dem', strength: 0.7 })
  const after = await pixels(c.id)
  expect(bright(after, 5, 5)).toBeLessThan(bright(before, 5, 5) * 0.7)
  const at = [Math.round((who.box!.x + who.box!.w / 2) * 1280) - 15, Math.round((who.box!.y + who.box!.h * 0.6) * 720)] as const
  expect(bright(after, ...at)).toBeGreaterThan(bright(before, ...at) * 0.85)
  c = await kit.publish.editCover(kit.slug, c.id, { light: null }, 'agent', c.rev)
  expect(c.light).toBeUndefined()
  expect((await kit.publish.picture(kit.slug, c.id)).equals(plain)).toBe(true)
})

test('làm nổi: đổi giây lấy hình thì thôi; gọi tên người không có thì báo', async () => {
  let c = await add()
  await expect(kit.publish.editCover(kit.slug, c.id, { light: { on: ['khong-co'], tone: 'dem' } }, 'agent', c.rev)).rejects.toThrow('khong-co')
  c = await kit.publish.editCover(kit.slug, c.id, { light: { on: [person(c).id], tone: 'lua', strength: 1 } }, 'agent', c.rev)
  c = await kit.publish.editCover(kit.slug, c.id, { at: 4 }, 'agent', c.rev)
  expect(c.light).toBeUndefined()
})

test('chọn người trong nôi thì nôi và dấu gắn vào người đó sáng theo, người khác thì không', async () => {
  const { timeline } = (await kit.timeline.get(kit.slug))!
  const base = timeline.scenes[0]!
  const [actor, prop] = [base.clips.find((c) => c.track === 'actor')!, base.clips.find((c) => c.track === 'prop')!]
  const other = { ...structuredClone(actor), id: 'khac', ref: 'nguoi-khac' }
  const mark = { ...structuredClone(actor), id: 'dau', track: 'fx' as const, ref: 'cham-hoi', who: actor.ref! }
  const made = { ...base, clips: [{ ...actor, on: { prop: prop.ref! } }, prop, other, mark] }
  expect([...litIds(made, [actor.id])].sort()).toEqual([actor.id, prop.id, 'dau'].sort())
  expect([...litIds(made, [prop.id])].sort()).toEqual([actor.id, prop.id, 'dau'].sort())
  expect([...litIds(made, ['khac'])]).toEqual(['khac'])
})

const LONG_WORDS = 'ĐỨA BÉ BA TUỔI ĐÒI NGỰA SẮT'
for (const [kind, flip] of [['can-mat', false], ['can-mat', true], ['to-nho', false], ['to-nho', true], ['mon-la', false], ['mon-la', true]] as const) {
  test(`bố cục ${kind}${flip ? ' đổi bên' : ''}: chữ dài không che mặt, không tràn, mặt đủ to`, async () => {
    for (const text of ['BA TUỔI?', LONG_WORDS]) {
      const c = await add({ texts: [{ text, color: 'trang' }], layout: { kind, flip } })
      expect(c.issues.filter((i) => /che|tràn|thời lượng|Mặt/.test(i))).toEqual([])
      expect(c.texts[0]!.text.replace(/\s+/g, ' ')).toBe(text)
      expect(c.texts[0]!.color).toBe('trang')
      expect(c.light!.on.length).toBeGreaterThan(0)
      const face = person(c)
      if (kind === 'can-mat') {
        expect(face.box!.h).toBeGreaterThan(1.2)
        expect(face.box!.x + face.box!.w / 2 < 0.5).toBe(!flip)
      }
    }
  })
}

test('bố cục đối đầu: cần hai người; mỗi người một bên và nhìn vào nhau', async () => {
  await expect(add({ layout: { kind: 'doi-dau' } })).rejects.toThrow('hai người')
  const { timeline } = (await kit.timeline.get(kit.slug))!
  const s = timeline.scenes[0]!
  const actor = s.clips.find((c) => c.track === 'actor')!
  const still = await kit.frames.still(kit.slug, s, 1, { width: 1280, height: 720, mouths: {} })
  const { arrangeCover } = await import('../src/shared/coverLayout.ts')
  const two = { ...s, clips: [...s.clips, { ...structuredClone(actor), id: 'hai', ref: 'nguoi-hai' }] }
  const made = arrangeCover({ kind: 'doi-dau' }, { scene: two, local: 1, parts: {}, texts: [CoverTextSchema.parse({ text: 'AI SỢ AI' })] }, still.input, contextOf(newCanvas(1280, 720)))
  const [a, b] = [made.parts[actor.id]!, made.parts.hai!]
  expect([a.face, b.face].sort()).toEqual(['phai', 'trai'])
  const left = a.face === 'phai' ? a : b
  expect(left.x!).toBeLessThan((left === a ? b : a).x!)
  expect(made.parts[s.clips.find((c) => c.track === 'prop')!.id]).toMatchObject({ hidden: true })
  expect(sceneOf({ scene: two, local: 1, ...made }).clips.filter((c) => c.track === 'actor')).toHaveLength(2)
})

test('chỉnh riêng gửi cùng bố cục thì áp sau, và bố cục giữ biểu cảm đã chọn', async () => {
  const c = await add({ layout: { kind: 'can-mat' }, view: { x: 0.5, y: 0.5, scale: 1.2 } })
  expect(c.view.scale).toBeCloseTo(1.2)
  const who = person(c)
  const next = await kit.publish.editCover(kit.slug, c.id, { parts: { [who.id]: { expression: 'tuc' } } }, 'agent', c.rev)
  const again = await kit.publish.editCover(kit.slug, c.id, { layout: { kind: 'mon-la', who: who.ref } }, 'agent', next.rev)
  expect(person(again).expression).toBe('tuc')
})

test('tô một từ khác màu: chỉ đổi màu chỗ đó, kể cả khi xuống dòng; từ không còn thì bỏ tô', async () => {
  const draw = (t: object) => { const c = newCanvas(1280, 720); drawCoverText(contextOf(c), CoverTextSchema.parse({ text: 'ĐỨA BÉ\nBA TUỔI', y: 0.5, ...t }), 1280, 720); return contextOf(c).getImageData(0, 0, 1280, 720).data }
  const red = (d: Uint8ClampedArray, from: number, to: number) => { let n = 0; for (let y = from; y < to; y++) for (let x = 0; x < 1280; x++) { const i = (y * 1280 + x) * 4; if (d[i]! > 200 && d[i + 1]! < 70 && d[i + 2]! < 60 && d[i + 3]! > 250) n++ } return n }
  const [plain, hot] = [draw({}), draw({ hot: 'BA TUỔI', hotColor: 'do' })]
  expect(red(plain, 0, 720)).toBe(0)
  expect(red(hot, 0, 320)).toBe(0)
  expect(red(hot, 370, 720)).toBeGreaterThan(500)
  expect(red(draw({ hot: 'BÉ BA', hotColor: 'do' }), 0, 350)).toBeGreaterThan(200)
  const c = await add({ texts: [{ text: 'ĐỨA BÉ', hot: 'BÉ' }, { text: 'KHÁC', hot: 'BÉ', hotColor: 'do' }] })
  expect(c.texts[0]).toMatchObject({ hot: 'BÉ', hotColor: 'do' })
  expect(c.texts[1]).not.toHaveProperty('hot')
})

test('nhắc mặt nhỏ, không nhắc khi chỉ có đồ vật', () => {
  const at = (h: number) => checkCover([], [], [{ name: 'Vua', box: { x: 0.4, y: 0.2, w: 0.2, h } }]).join()
  expect(at(0.5)).toContain('Mặt')
  expect(at(0.9)).toBe('')
  expect(checkCover([], [], [])).toEqual([])
})

test('nhắc giống bìa tập khác: cùng màu chữ, cùng chỗ đặt chữ, cùng không khí', () => {
  const made = (t: object, tone?: 'dem' | 'lua') => ({ texts: [CoverTextSchema.parse({ text: 'A', ...t })], ...(tone && { light: { on: ['x'], tone, strength: 0.7 } }) })
  expect(sameAs(made({}), made({ x: 0.45 }))).toBe(true)
  expect(sameAs(made({}), made({ color: 'trang' }))).toBe(false)
  expect(sameAs(made({}), made({ y: 0.8 }))).toBe(false)
  expect(sameAs(made({}, 'dem'), made({}, 'lua'))).toBe(false)
  expect(sameAs({ texts: [] }, { texts: [] })).toBe(false)
})

test('hàng nhỏ đặt cạnh bìa các tập gần nhất, và nói tên tập giống', async () => {
  const c = await add({ texts: [{ text: 'BA TUỔI' }] })
  expect(c.beside).toEqual([])
  const other = await kit.episodes.create('lich-su-hai', { title: 'Tập khác', topic: 'x' })
  const doc = structuredClone((await kit.store.read(`episodes/${kit.slug}/publish.json`, (await import('../src/shared/publish.ts')).PublishSchema))!)
  await kit.store.write(`episodes/${other.slug}/publish.json`, { ...doc, coverId: c.id }, 0)
  const again = await kit.publish.cover(kit.slug, c.id)
  expect(again.beside).toEqual(['Tập khác'])
  expect(again.issues.join()).toContain('Tập khác')
  const meta = await sharp(await kit.publish.row(kit.slug, c.id)).metadata()
  expect(meta.width! / meta.height!).toBeGreaterThan(3)
})
