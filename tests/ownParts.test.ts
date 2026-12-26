import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import sharp from 'sharp'
import { paperCatalog } from '../src/shared/paper/catalog.ts'
import { partLook, roughBox } from '../src/shared/paper/look.ts'
import { keepPart } from '../src/web/paper/keep.ts'
import { whyNotKeep, type Owns } from '../src/shared/paper/own.ts'
import { mendPerson, personSvg, randomPerson, readPerson, suggestPerson } from '../src/shared/paper/person.ts'
import { propSvg, readProp, suggestProp } from '../src/shared/paper/prop.ts'
import { readScene, sceneSvg, suggestScene } from '../src/shared/paper/scene.ts'
import { createApp } from '../src/server/app.ts'
import { PAPER_STYLE } from '../src/server/styles.ts'
import { CHANNEL, startKit, type Kit } from './kit.ts'

vi.setConfig({ testTimeout: 60_000 })
let kit: Kit
beforeEach(async () => { kit = await startKit() })
afterEach(() => kit.close())

const HAT = '<path d="M250 300 L420 90 L590 300 Z" fill="main"/><circle cx="420" cy="230" r="24" fill="trim"/>'
const DRUM = '<ellipse cx="400" cy="300" rx="200" ry="90" fill="#abcdef"/><rect x="220" y="300" width="360" height="200" fill="main"/>'
const hat = { kind: 'hat' as const, name: 'Mũ sói', words: ['wolf hat'], svg: HAT, colors: ['#4b4f5c', '#c43a3c'] as [string, string] }
const drum = { kind: 'thing' as const, name: 'Trống đồng', words: ['bronze drum'], svg: DRUM }
const approve = async (input: Parameters<Kit['parts']['add']>[0]) => {
  const { part } = await kit.parts.add(input)
  await kit.parts.review(part.id, 'approved', (await kit.parts.view()).rev)
  return part
}

test('món mới chờ duyệt; duyệt rồi mới vào danh sách của bộ khung; bỏ thì ra khỏi danh sách', async () => {
  const { part, image } = await kit.parts.add(hat)
  expect(part).toMatchObject({ id: 'my-mu-soi', status: 'pending', kind: 'hat', name: 'Mũ sói' })
  expect((await sharp(Buffer.from(image, 'base64')).metadata()).width).toBeGreaterThan(300)
  expect(await kit.parts.approved()).toEqual({})
  const { rev } = await kit.parts.view()
  await kit.parts.review(part.id, 'approved', rev)
  await expect(kit.parts.review(part.id, 'rejected', rev)).rejects.toThrow(/thay đổi/)
  const mine = await kit.parts.approved()
  expect(paperCatalog(mine).person.parts.hat!.options).toMatchObject({ 'non-la': 'Nón lá', 'my-mu-soi': 'Mũ sói' })
  await kit.parts.edit(part.id, { name: 'Mũ da sói', words: ['fur'] }, (await kit.parts.view()).rev)
  expect((await kit.parts.approved())['my-mu-soi']).toMatchObject({ name: 'Mũ da sói', words: ['fur'] })
  await kit.parts.remove(part.id, (await kit.parts.view()).rev)
  expect(await kit.parts.approved()).toEqual({})
  expect((await kit.parts.view()).parts).toEqual([])
  // Tên cũ dùng lại được, nhưng id thì không, vì hình cũ còn ghi id đó.
  expect((await kit.parts.add(hat)).part.id).toBe('my-mu-soi-2')
})

test('hình hỏng, đặt sai chỗ, tràn khung hoặc trùng tên thì báo rõ và không lưu', async () => {
  const bad = (change: object, message: RegExp) => expect(kit.parts.add({ ...hat, ...change })).rejects.toThrow(message)
  await bad({ svg: '<image href="x"/>' }, /không dùng được/)
  await bad({ svg: '<circle cx="420" cy="1100" r="30" fill="red"/>' }, /không nằm ở chỗ/)
  await bad({ svg: '<rect x="-900" y="200" width="2000" height="100" fill="red"/>' }, /ra ngoài khung/)
  await bad({ svg: '<rect x="400" y="300" width="0" height="0" fill="red"/>' }, /không thấy gì/)
  await bad({ svg: Array.from({ length: 13 }, () => '<circle cx="420" cy="300" r="50" fill="red"/>').join('') }, /12 tờ/)
  await bad({ colors: ['#ff00ff', '#ffffff'] }, /tách nền/)
  await bad({ name: ' ' }, /tên/)
  expect((await kit.parts.view()).parts).toEqual([])
  await kit.parts.add(hat)
  await bad({ name: 'mũ sói' }, /đã có/)
})

test('mặc món của tôi như món có sẵn: chọn bằng id hoặc theo mô tả, đổi màu được, công thức giữ kèm bản vẽ', async () => {
  const { id } = await approve(hat)
  const mine = await kit.parts.approved()
  const base = randomPerson(3)
  const q = readPerson({ hat: id }, base, mine)
  expect(q).toMatchObject({ hat: id, hatColor: '#4b4f5c', hatTrim: '#c43a3c', own: { [id]: { kind: 'hat', name: 'Mũ sói' } } })
  expect(personSvg(q, 200, 292)).toContain('#4b4f5c')
  const red = readPerson({ hatColor: '#7d1f26' }, q)
  expect(personSvg(red, 200, 292)).toContain('M250 300 L420 90 L590 300 Z" fill="#7d1f26"')
  // Món đã bị bỏ khỏi kho: hình cũ vẫn vẽ và sửa được.
  expect(mendPerson(q)).toEqual(q)
  expect(readPerson({ hat: 'non-la' }, q)).not.toHaveProperty('own')
  expect(suggestPerson('a hunter in a wolf hat', 1, mine)).toMatchObject({ hat: id, own: { [id]: {} } })
  expect(suggestPerson('a hunter in a wolf hat', 1)).not.toHaveProperty('own')
  // Sai chỗ hoặc chưa duyệt thì không nhận.
  expect(() => readPerson({ back: id }, base, mine)).toThrow(/back: không có/)
  expect(() => readPerson({ hat: id }, base)).toThrow(/hat: không có/)
})

test('món đeo mặt, mặc ngoài, sau lưng, cầm tay đều hiện trên người', async () => {
  const shapes = { mark: [420, 400], over: [420, 750], back: [420, 700], hold: [0, -60] } as const
  for (const [kind, [x, y]] of Object.entries(shapes)) {
    await approve({ kind: kind as 'mark', name: `Món ${kind}`, words: [], svg: `<circle cx="${x}" cy="${y}" r="77" fill="#123456"/>` })
  }
  const mine = await kit.parts.approved()
  for (const [part, kind] of [['mark', 'mark'], ['over', 'over'], ['back', 'back'], ['holdLeft', 'hold'], ['holdRight', 'hold']] as const) {
    expect(personSvg(readPerson({ [part]: `my-mon-${kind}` }, randomPerson(2), mine), 200, 292), part).toContain('r="77" fill="#123456"')
  }
  for (const art of Object.values(mine)) expect(partLook(art, 200)).toContain('#123456')
  // Món ở mặt thì phóng to phần đầu để nhìn rõ.
  expect(partLook(mine['my-mon-mark']!, 200)).toContain('viewBox="20 -140 800 800"')
})

test('áo tự vẽ: có lót vải theo dáng, chọn kiểu tay áo và phần dưới, uốn theo người', async () => {
  const { part } = await kit.parts.add({ kind: 'outfit', name: 'Áo trống đồng', words: ['bronze robe'], svg: '<rect x="280" y="600" width="280" height="200" fill="#123456"/><circle cx="420" cy="690" r="50" fill="trim"/>', colors: ['#2f5a4a', '#e0ab3f'], sleeve: 'rong', lower: 'quan-dai' })
  expect(part).toMatchObject({ sleeve: 'rong', lower: 'quan-dai' })
  await kit.parts.review(part.id, 'approved', (await kit.parts.view()).rev)
  const mine = await kit.parts.approved()
  const q = readPerson({ outfit: part.id, build: 'map' }, randomPerson(4), mine)
  expect(q).toMatchObject({ outfit: part.id, lower: 'quan-dai', outfitColor: '#2f5a4a', outfitTrim: '#e0ab3f', own: { [part.id]: { sleeve: 'rong' } } })
  const art = (r: typeof q) => /<path d="([^"]+)" fill="#123456"/.exec(personSvg(r, 200, 292))![1]!
  const wide = (d: string) => { const xs = [...d.matchAll(/[ML](-?[\d.]+) /g)].map((m) => Number(m[1])); return Math.max(...xs) - Math.min(...xs) }
  expect(wide(art(q))).toBeGreaterThan(wide(art({ ...q, build: 'gay' })) * 1.5)
  expect(suggestPerson('a chief in a bronze robe', 1, mine)).toMatchObject({ outfit: part.id, lower: 'quan-dai' })
  expect(paperCatalog(mine).person.parts.outfit!.options[part.id]).toBe('Áo trống đồng')
  expect((await kit.parts.add({ kind: 'outfit', name: 'Áo trơn', svg: '<circle cx="420" cy="690" r="50" fill="trim"/>' })).part).toMatchObject({ sleeve: 'gon', lower: 'ta-ngan' })
  await expect(kit.parts.add({ kind: 'outfit', name: 'Áo sai', svg: '<circle cx="420" cy="690" r="50" fill="trim"/>', lower: 'la' })).rejects.toThrow(/lower.*ta-ngan/)
})

test('tóc tự vẽ: lớp trước trên mặt và bị mũ kín giấu, lớp sau nằm dưới thân', async () => {
  const front = '<path d="M240 390 Q230 200 420 196 Q610 200 600 390 Q560 300 420 300 Q280 300 240 390 Z" fill="main"/>'
  const back = '<path d="M230 300 H610 L650 780 H190 Z" fill="#345678"/>'
  const { part } = await kit.parts.add({ kind: 'hair', name: 'Tóc xõa thề', words: ['oath hair'], svg: front, back, colors: ['#123456', '#e0ab3f'] })
  await kit.parts.review(part.id, 'approved', (await kit.parts.view()).rev)
  const mine = await kit.parts.approved()
  const q = readPerson({ hair: part.id, hat: 'khong', outfitColor: '#abcdef' }, randomPerson(4), mine)
  expect(q).toMatchObject({ hair: part.id, hairColor: '#123456' })
  const drawn = personSvg(q, 200, 292)
  expect(drawn.indexOf('#345678')).toBeGreaterThan(0)
  expect(drawn.indexOf('#345678')).toBeLessThan(drawn.indexOf('#abcdef'))
  expect(drawn).toContain('Q230 200 420 196')
  const covered = personSvg(readPerson({ hat: 'mu-tru' }, q), 200, 292)
  expect(covered).not.toContain('Q230 200 420 196')
  expect(covered).toContain('#345678')
  // Chỉ có lớp sau cũng được, nhưng phải có ít nhất một lớp.
  expect((await kit.parts.add({ kind: 'hair', name: 'Đuôi tóc', svg: '', back })).part.box[1]).toBeGreaterThan(250)
  await expect(kit.parts.add({ kind: 'hair', name: 'Trống', svg: '' })).rejects.toThrow(/chưa có hình/)
  await expect(kit.parts.add({ kind: 'hair', name: 'Hỏng', svg: front, back: '<script/>' })).rejects.toThrow(/không dùng được/)
})

test('đồ vật của tôi đứng được trong cảnh, làm đạo cụ, chân món chạm đúng chỗ đặt', async () => {
  const { id, box } = await approve(drum)
  // Đo phần nhìn thấy, không tính chỗ trống của khung vẽ.
  expect(box[1]).toBeGreaterThan(190)
  expect(box[1] + box[3]).toBeLessThan(520)
  const mine = await kit.parts.approved()
  expect(suggestProp('Trống đồng', '', mine)).toMatchObject({ thing: id, own: { [id]: {} } })
  expect(suggestProp('Vật lạ', 'a bronze drum', mine)).toMatchObject({ thing: id })
  const prop = readProp({ thing: id, color: '#7d1f26' }, mine)
  expect(propSvg(prop, 200)).toContain('height="200" fill="#7d1f26"')
  const scene = readScene({ things: [{ what: id, x: 50, y: 80 }] }, suggestScene('rừng ban ngày'), mine)
  expect(sceneSvg(scene, 200, 114)).toContain('#abcdef')
  // Ban đêm thì cả màu cố định trong hình cũng tối đi.
  expect(sceneSvg(readScene({ sky: 'dem' }, scene), 200, 114)).not.toContain('#abcdef')
  expect(suggestScene('sân có bronze drum', 1, mine).things.map((t) => t.what)).toContain(id)
  expect(() => readScene({ things: [{ what: id }] }, suggestScene('rừng'))).toThrow(/không có/)
})

test('bản vẽ kèm trong công thức do bên ngoài gửi lên cũng bị lọc', () => {
  const own = (svg: string) => ({ 'my-x': { kind: 'hat', name: 'X', svg, colors: ['#4b4f5c', '#c43a3c'], box: [250, 90, 340, 210] } }) as unknown as Owns
  expect(readPerson({ hat: 'my-x', own: own(HAT) }, randomPerson(1)).hat).toBe('my-x')
  expect(() => readPerson({ hat: 'my-x', own: own('<script>1</script>') }, randomPerson(1))).toThrow(/không đọc được|không dùng được/i)
  // Không mạo được tên của món có sẵn.
  expect(readPerson({ hat: 'non-la', own: { 'non-la': own(HAT)['my-x']! } }, randomPerson(1))).not.toHaveProperty('own')
})

test('vẽ thật: nhân vật và đạo cụ tự lấy món đã duyệt; bỏ món khỏi kho rồi vẫn vẽ được biểu cảm và sửa tiếp', async () => {
  await kit.styles.seedPaper(CHANNEL)
  await kit.styles.lock(CHANNEL, PAPER_STYLE, {})
  const { id } = await approve(hat)
  await approve(drum)
  let c = await kit.characters.create(CHANNEL, { name: 'Thợ săn', description: 'a hunter in a wolf hat' })
  const { asset } = await kit.characters.addPaper(c.slug, {})
  expect(asset).toMatchObject({ prompt: 'Bộ khung giấy: Mũ sói', recipe: { hat: id } })
  await kit.parts.remove(id, (await kit.parts.view()).rev)
  c = await kit.characters.get(c.slug)
  await kit.characters.chooseBase(c.slug, asset.id, c.rev)
  await kit.characters.generateExpression(c.slug, 'vui', {})
  expect((await kit.characters.get(c.slug)).expressions.vui).toBeDefined()
  expect((await kit.characters.addPaper(c.slug, { from: asset.id, recipe: { beard: 'khong' } })).asset.recipe).toMatchObject({ hat: id })
  // Trang gửi nguyên công thức, kể cả bản vẽ kèm theo.
  expect((await kit.characters.addPaper(c.slug, { recipe: asset.recipe })).asset.recipe).toEqual(asset.recipe)
  const item = await kit.library.create(CHANNEL, 'prop', { name: 'Trống đồng', description: 'x' })
  expect((await kit.library.addPaper('prop', item.slug, {})).asset.recipe).toMatchObject({ thing: 'my-trong-dong' })
})

test('API: agent thêm và xem thử được, duyệt sửa bỏ là việc của chủ kênh', async () => {
  const app = createApp(kit)
  const post = (url: string, payload: object, headers = {}) => app.inject({ method: 'POST', url, payload, headers: { host: '127.0.0.1', ...headers } })
  expect((await post('/api/parts/preview', { kind: 'hat', svg: HAT })).json().image).toBeTruthy()
  expect((await post('/api/parts', hat)).json().part.id).toBe('my-mu-soi')
  expect((await post('/api/parts/preview', { id: 'my-mu-soi' })).json().image).toBeTruthy()
  expect((await post('/api/parts/preview', { id: 'my-la' })).statusCode).toBe(404)
  expect((await post('/api/parts', { ...hat, svg: '<b/>' })).statusCode).toBe(400)
  const agent = { 'x-paper-puppet-actor': 'agent' }
  for (const action of ['review', 'edit', 'remove']) expect((await post(`/api/parts/my-mu-soi/${action}`, { rev: 1, status: 'approved' }, agent)).statusCode, action).toBe(403)
  expect((await post('/api/parts/my-mu-soi/review', { rev: 1, status: 'approved' })).statusCode).toBe(200)
  expect((await app.inject({ url: '/api/paper/parts', headers: { host: '127.0.0.1' } })).json().person.parts.hat.options['my-mu-soi']).toBe('Mũ sói')
  await app.close()
})

test('màu phụ của tóc, áo choàng và đồ sau lưng là màu đã chọn cho món, không lấy theo mũ hay áo', async () => {
  const at = { hair: 260, over: 750, back: 700 } as const
  for (const [kind, y] of Object.entries(at)) {
    const { part } = await kit.parts.add({ kind: kind as 'hair', name: `Món ${kind}`, svg: `<circle cx="420" cy="${y}" r="77" fill="trim"/>`, colors: ['#4b4f5c', '#13579b'] })
    expect(partLook(part, 200), kind).toContain('r="77" fill="#13579b"')
  }
})

test('đồ vật nhỏ: trang ước lượng khung gần bằng máy chủ đo, viền giấy không phình theo khi phóng', async () => {
  for (const svg of [DRUM, '<path d="M370 660 h60 v80 h-60 Z" fill="main"/>', '<g transform="translate(100 50) scale(2)"><path d="M50 50 L120 90" fill="none" stroke="red" stroke-width="12"/></g>']) {
    const { part } = await kit.parts.add({ kind: 'thing', name: `Vật ${svg.length}`, svg })
    const rough = roughBox({ kind: 'thing', svg })
    part.box.forEach((v, i) => expect(Math.abs(v - rough[i]!), `${svg} ${i}`).toBeLessThan(8))
    expect(partLook(part, 200)).toMatch(/<g filter="url\(#own\)"><g[^>]* transform="translate[^"]*scale/)
    expect(partLook(part, 200)).not.toMatch(/scale\([^)]*\)"><g transform="[^"]*"><g filter/)
  }
})

test('hình AI vẽ quá nhiều tờ thì nói trước là chưa cất được, thay vì để bấm rồi mới báo lỗi', () => {
  const many = '<circle cx="420" cy="300" r="50" fill="red"/>'.repeat(14)
  expect(whyNotKeep('hat', many)).toMatch(/12 tờ.*14.*AI/)
  expect(whyNotKeep('hat', HAT)).toBe('')
})

test('tự cất một món trong lúc kho đang bị thay đổi vẫn duyệt xong', async () => {
  let busy = true
  const api = {
    addPart: (p: typeof hat) => kit.parts.add(p),
    parts: async () => { const seen = await kit.parts.view(); if (busy) { busy = false; await kit.parts.add(drum) } return seen },
    reviewPart: (id: string, status: 'approved', rev: number) => kit.parts.review(id, status, rev),
  }
  const all = await keepPart(hat, api)
  expect(all.parts.find((p) => p.name === 'Mũ sói')!.status).toBe('approved')
  expect(all.parts.find((p) => p.name === 'Trống đồng')!.status).toBe('pending')
})

test('xem món có hình nhìn từ bên: mỗi người trong hình có khung cắt mí mắt riêng', () => {
  const svg = '<path d="M250 300 L420 90 L590 300 Z" fill="main"/>'
  const look = partLook({ kind: 'hat', name: 'Mũ', svg, side: svg, colors: ['#7d1f26', '#e0ab3f'], box: [250, 90, 340, 210] }, 400)
  const ids = [...look.matchAll(/<clipPath id="([^"]+)"/g)].map((m) => m[1])
  const eyes = ids.filter((id) => id!.startsWith('eye'))
  expect(eyes).toHaveLength(4)
  expect(new Set(eyes).size).toBe(4)
  for (const [, id] of look.matchAll(/clip-path="url\(#([^)]+)\)"/g)) expect(ids).toContain(id)
})
