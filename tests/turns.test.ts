import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import sharp from 'sharp'
import { effectAt, imageKey, isFlipped } from '../src/shared/draw.ts'
import { forShort, type Clip } from '../src/shared/timeline.ts'
import { createApp } from '../src/server/app.ts'
import { PAPER_STYLE } from '../src/server/styles.ts'
import { splitClip, turnPatches } from '../src/web/video/edits.ts'
import { scene, staging, startApprovedKit, type EpisodeKit } from './episodeKit.ts'
import { CHANNEL } from './kit.ts'

vi.setConfig({ testTimeout: 60_000 })
let kit: EpisodeKit
beforeEach(async () => { kit = await startApprovedKit() })
afterEach(() => kit.close())
const approve = async (input: { name: string; angle: number; move?: Record<string, [number, number]> }) => {
  const { turn } = await kit.turns.add(input)
  await kit.turns.review(turn.id, 'approved', (await kit.turns.view()).rev)
  return turn
}
/** Tập có hai người cùng cảnh, cả hai lắp từ bộ khung giấy và đã duyệt biểu cảm. */
async function talk() {
  await kit.styles.seedPaper(CHANNEL)
  await kit.styles.lock(CHANNEL, PAPER_STYLE, {})
  const [beat] = (await kit.script.get(kit.slug))!.beats
  const cast = (await kit.script.propose(kit.slug, beat!.id, { stagings: [staging()], cast: [{ slug: 'vua-nam-han', name: 'Vua Nam Hán', description: 'a fat king' }] })).cast
  const actors = [{ character: 'linh-nam-han', expression: 'so', position: 'left' as const }, { character: 'vua-nam-han', expression: 'tuc', position: 'right' as const }]
  for (const a of actors) {
    const { name, slug } = cast.find((c) => c.slug === a.character)!
    let c = (await kit.characters.list()).find((x) => x.slug === slug) ?? await kit.characters.create(CHANNEL, { name, description: 'a scared soldier' })
    const { asset } = await kit.characters.addPaper(c.slug, {})
    c = await kit.characters.get(c.slug)
    await kit.characters.chooseBase(c.slug, asset.id, c.rev)
    await kit.characters.generateExpression(c.slug, a.expression, {})
    c = await kit.characters.get(c.slug)
    await kit.characters.review(c.slug, { expression: a.expression, index: c.expressions[a.expression]!.length - 1 }, 'approved', undefined, c.rev)
  }
  return { beat: beat!, actors, lineIds: beat!.lines.map((l) => l.id) }
}

test('kiểu quay tự tạo: chờ duyệt, duyệt rồi mới chọn được, sửa và bỏ được; tên không trùng với kiểu có sẵn', async () => {
  const { turn, image } = await kit.turns.add({ name: 'Liếc sang', angle: 22, move: { mat: [12, 0], tai: [0, 0] } })
  expect(turn).toMatchObject({ id: 'turn-liec-sang', status: 'pending', angle: 22, move: { mat: [12, 0] } })
  expect((await sharp(Buffer.from(image, 'base64')).metadata()).width).toBeGreaterThan(300)
  expect(Object.keys(await kit.turns.usable())).toEqual(['hoi-quay', 'chech', 'quay-han', 'quay-lung'])
  const { rev } = await kit.turns.view()
  await kit.turns.review(turn.id, 'approved', rev)
  await expect(kit.turns.review(turn.id, 'rejected', rev)).rejects.toThrow(/thay đổi/)
  expect((await kit.turns.usable())['turn-liec-sang']).toMatchObject({ name: 'Liếc sang', turn: { angle: 22 } })
  await kit.turns.edit(turn.id, { angle: 25, move: { mui: [4, 0] } }, (await kit.turns.view()).rev)
  expect((await kit.turns.view()).turns[0]).toMatchObject({ name: 'Liếc sang', angle: 25, move: { mui: [4, 0] } })
  await expect(kit.turns.add({ name: 'quay chếch', angle: 20 })).rejects.toThrow(/đã có/)
  await expect(kit.turns.add({ name: 'Lạ', angle: 90 })).rejects.toThrow(/10 đến 45/)
  await kit.turns.remove(turn.id, (await kit.turns.view()).rev)
  expect((await kit.turns.view()).turns).toEqual([])
  // Cảnh cũ còn dùng thì vẫn tra được.
  expect(await kit.turns.known('turn-liec-sang')).toMatchObject({ angle: 25 })
})

test('hai người trong cảnh nhìn vào nhau; đứng một mình thì nhìn thẳng; cảnh chỉ định thì theo cảnh', async () => {
  const { beat, actors, lineIds } = await talk()
  const all = async (set: object[]) => {
    await kit.board.editScenes(kit.slug, beat.id, [{ ...scene(lineIds), id: 's1', actors: set } as never], (await kit.board.get(kit.slug)).rev)
    return (await kit.timeline.build(kit.slug)).timeline.scenes[0]!.clips.filter((c) => c.track === 'actor').map((c) => [c.turn, c.face])
  }
  await kit.board.propose(kit.slug, beat.id, [scene(lineIds, { actors })])
  expect(await all(actors)).toEqual([['chech', 'phai'], ['chech', 'trai']])
  expect(await all([actors[0]!])).toEqual([[undefined, undefined]])
  expect(await all([{ ...actors[0], look: 'trai', turn: 'quay-han' }, { ...actors[1], look: 'thang' }])).toEqual([['quay-han', 'trai'], [undefined, undefined]])
  await expect(all([{ ...actors[0], look: 'trai', turn: 'turn-la' }])).rejects.toThrow(/kiểu quay "turn-la".*chech/i)
})

test('người dẫn chuyện nhìn khán giả dù có người đứng cạnh', async () => {
  const { beat, actors, lineIds } = await talk()
  await kit.board.propose(kit.slug, beat.id, [scene(lineIds, { actors: [actors[0]!, { character: 'nguoi-dan-chuyen', expression: 'vui', position: 'right' }] })])
  const [soldier, narrator] = (await kit.timeline.build(kit.slug)).timeline.scenes[0]!.clips.filter((c) => c.track === 'actor')
  expect([soldier!.turn, narrator!.turn]).toEqual(['chech', undefined])
})

test('hình quay được vẽ khi cần, dùng lại lần sau, và đổi kiểu quay thì vẽ lại; bản xuất đợi vẽ xong', async () => {
  const { beat, actors, lineIds } = await talk()
  await kit.board.propose(kit.slug, beat.id, [scene(lineIds, { actors })])
  await kit.timeline.build(kit.slug)
  const key = `actor:${actors[0]!.character}:so@chech:closed`
  const front = `actor:${actors[0]!.character}:so:closed`
  const quick = await kit.frames.assets(kit.slug)
  expect(quick.missing.filter((m) => m.includes('biểu cảm'))).toEqual([])
  expect(quick.images[key]).toBeTruthy()
  const done = await kit.frames.assets(kit.slug, undefined, true)
  expect(done.images[key]).toMatch(/turned\//)
  expect(done.images[key]).not.toBe(done.images[front])
  expect((await kit.frames.assets(kit.slug)).images[key]).toBe(done.images[key])
  const picture = async (file: string) => sharp(await kit.store.readBytes(file)).ensureAlpha().raw().toBuffer()
  expect((await picture(done.images[key]!)).equals(await picture(done.images[front]!))).toBe(false)
  // Tự chỉnh kiểu quay đang dùng thì hình đổi theo.
  const mine = await approve({ name: 'Của tôi', angle: 20 })
  const view = (await kit.timeline.get(kit.slug))!
  const clip = view.timeline.scenes[0]!.clips.find((c) => c.track === 'actor')!
  await kit.timeline.edit(kit.slug, [{ sceneId: view.timeline.scenes[0]!.id, id: clip.id, set: { turn: mine.id } }], view.timeline.rev, 'owner')
  const own = `actor:${actors[0]!.character}:so@${mine.id}:closed`
  const first = (await kit.frames.assets(kit.slug, undefined, true)).images[own]
  await kit.turns.edit(mine.id, { angle: 40 }, (await kit.turns.view()).rev)
  expect((await kit.frames.assets(kit.slug, undefined, true)).images[own]).not.toBe(first)
  const { timeline } = (await kit.timeline.get(kit.slug))!
  await expect(kit.timeline.edit(kit.slug, [{ sceneId: timeline.scenes[0]!.id, id: clip.id, set: { turn: 'la' } }], timeline.rev, 'agent')).rejects.toThrow(/kiểu quay "la"/i)
})

test('nhân vật không lắp từ bộ khung thì dùng luôn hình đã duyệt, không báo thiếu', async () => {
  let c = await kit.readyCharacter()
  await kit.characters.generateExpression(c.slug, 'so', {})
  await kit.queue.idle()
  c = await kit.characters.get(c.slug)
  c = await kit.characters.review(c.slug, { expression: 'so', index: 0 }, 'approved', undefined, c.rev)
  expect(await kit.turns.files(c.slug, 'so', 'chech', true)).toBeUndefined()
})

test('quay phắt: lật giấy rồi giữ phía ngược lại; cắt đôi hay làm short thì hướng không bị trả về', () => {
  const spin = [{ name: 'spin' as const, start: 1, duration: 0.3 }]
  expect(effectAt(spin, 0.5, 4).spin).toBe(1)
  expect(Math.abs(effectAt(spin, 1.15, 4).spin)).toBeLessThan(0.1)
  expect(effectAt(spin, 3, 4).spin).toBe(-1)
  const place = { x: 0.5, y: 0.9, scale: 0.7, rotate: 0, flip: false }
  const who: Clip = { id: 'a', track: 'actor', ref: 'vua', expression: 'so', turn: 'chech', face: 'phai', start: 0, duration: 4, place, effects: spin, auto: true, locked: [], kept: [] }
  const voice = (ref: string, start: number): Clip => ({ id: ref, track: 'voice', ref, start, duration: 1.8, effects: [], auto: true, locked: [], kept: [] })
  const t = { rev: 1, basis: '', pause: 0.2, scenes: [{ id: 's', beatId: 'b', tail: 0.2, clips: [who, voice('x', 0), voice('y', 2)], removed: [], locked: [], kept: [] }] }
  const [before, after] = splitClip(t, 'a', 2)
  expect(before!.set!.face).toBeUndefined()
  expect(after!.set).toMatchObject({ turn: 'chech', face: 'trai', effects: [] })
  const short = forShort(t, ['y']).scenes[0]!.clips.find((c) => c.id === 'a')!
  expect(effectAt(short.effects, 0.5, short.duration).spin).toBe(-1)
  expect(imageKey(who)).toBe('actor:vua:so@chech:closed')
  expect(imageKey({ ...who, turn: 'thang' })).toBe('actor:vua:so:closed')
  // Trên trang: chọn hướng là đổi kiểu quay và phép lật cùng lúc.
  expect(turnPatches(t, 'a', 'trai')).toEqual([{ sceneId: 's', id: 'a', set: { turn: 'chech', face: 'trai' } }])
  expect(turnPatches(t, 'a', 'thang')[0]!.set).toMatchObject({ turn: 'thang' })
  expect(isFlipped({ ...who, face: 'trai' }, place)).toBe(true)
  // Lật hình chỉ có nghĩa khi nhìn thẳng, nên đổi hướng ở short không làm video dài quay nhầm phía.
  expect(isFlipped(who, { ...place, flip: true })).toBe(false)
  expect(isFlipped({ ...who, turn: undefined }, { ...place, flip: true })).toBe(true)
  // Lúc quay nằm sau câu cuối được giữ thì short không quay theo.
  expect(forShort(t, ['x']).scenes[0]!.clips.find((c) => c.id === 'a')!.effects.length).toBe(1)
  const late = structuredClone(t)
  late.scenes[0]!.clips[0]!.effects[0]!.start = 2.5
  expect(forShort(late, ['x']).scenes[0]!.clips.find((c) => c.id === 'a')!.effects).toEqual([])
})

test('món của tôi: thêm hình nhìn từ bên lúc cất hoặc về sau, hình sai chỗ thì báo', async () => {
  const side = '<path d="M300 300 L470 90 L600 300 Z" fill="main"/>'
  const hat = { kind: 'hat' as const, svg: '<path d="M250 300 L420 90 L590 300 Z" fill="main"/>' }
  expect((await kit.parts.add({ ...hat, name: 'Có sẵn bên', side })).part.side).toBe(side)
  const { part } = await kit.parts.add({ ...hat, name: 'Mũ' })
  const rev = async () => (await kit.parts.view()).rev
  await expect(kit.parts.edit(part.id, { side: '<circle cx="420" cy="1100" r="30" fill="red"/>' }, await rev())).rejects.toThrow(/không nằm ở chỗ/)
  const find = async () => (await kit.parts.view()).parts.find((p) => p.id === part.id)!
  await kit.parts.edit(part.id, { side }, await rev())
  expect(await find()).toMatchObject({ name: 'Mũ', side })
  await kit.parts.edit(part.id, { side: '' }, await rev())
  expect(await find()).not.toHaveProperty('side')
})

test('API: agent thêm và xem thử kiểu quay; duyệt, sửa, bỏ là việc của chủ kênh', async () => {
  const app = createApp(kit)
  const post = (url: string, payload: object, headers = {}) => app.inject({ method: 'POST', url, payload, headers: { host: '127.0.0.1', ...headers } })
  expect((await post('/api/turns/preview', { angle: 30, move: { mui: [5, 0] }, mood: 'vui' })).json().image).toBeTruthy()
  expect((await post('/api/turns/preview', { id: 'chech' })).json().image).toBeTruthy()
  expect((await post('/api/turns/preview', { id: 'la' })).statusCode).toBe(404)
  expect((await post('/api/turns', { name: 'Ngó', angle: 90 })).statusCode).toBe(400)
  const { turn } = (await post('/api/turns', { name: 'Ngó', angle: 33 })).json()
  for (const action of ['review', 'edit', 'remove']) expect((await post(`/api/turns/${turn.id}/${action}`, { rev: 1, status: 'approved' }, { 'x-paper-puppet-actor': 'agent' })).statusCode, action).toBe(403)
  expect((await post(`/api/turns/${turn.id}/review`, { rev: 1, status: 'approved' })).statusCode).toBe(200)
  expect((await app.inject({ url: '/api/turns', headers: { host: '127.0.0.1' } })).json().turns[0]).toMatchObject({ name: 'Ngó', status: 'approved' })
  await app.close()
})

test('chụp một khung chỉ đợi hình quay của cảnh đó, không đợi cả tập', async () => {
  const { beat, actors, lineIds } = await talk()
  const other = [{ ...actors[0]!, look: 'trai' as const, turn: 'quay-han' }]
  await kit.board.propose(kit.slug, beat.id, [scene([lineIds[0]!], { actors }), scene(lineIds.slice(1), { actors: other })])
  await kit.timeline.build(kit.slug)
  const made = async () => (await kit.store.list(`library/characters/${actors[0]!.character}/turned`)).length
  expect((await kit.frames.snapshot(kit.slug, { at: 0.1, width: 320 })).length).toBeGreaterThan(1000)
  expect(await made()).toBe(2)
  await kit.frames.assets(kit.slug, undefined, true)
  expect(await made()).toBe(4)
})

test('trả hướng mặt về tự động thì quay lại đúng phía, và chỗ đã kéo tay vẫn giữ', async () => {
  const { beat, actors, lineIds } = await talk()
  await kit.board.propose(kit.slug, beat.id, [scene(lineIds, { actors })])
  const { timeline } = await kit.timeline.build(kit.slug)
  const [s] = timeline.scenes
  const { id, place } = s!.clips.find((c) => c.track === 'actor')!
  const edit = async (patch: object) => {
    const { timeline: now } = (await kit.timeline.get(kit.slug))!
    const next = await kit.timeline.edit(kit.slug, [{ sceneId: s!.id, id, ...patch }], now.rev, 'owner')
    return next.timeline.scenes[0]!.clips.find((c) => c.id === id)!
  }
  await edit({ set: { place: { ...place!, x: 0.3 } } })
  expect(await edit({ set: { turn: 'chech', face: 'trai' } })).toMatchObject({ face: 'trai' })
  expect(await edit({ unlock: ['turn'] })).toMatchObject({ turn: 'chech', face: 'phai', place: { x: 0.3 }, locked: ['place'] })
})

test('món đang chờ duyệt không đổi được hình của nhân vật đã duyệt; hình nhìn từ bên hỏng bị báo ngay lúc lắp', async () => {
  const svg = '<path d="M250 300 L420 90 L590 300 Z" fill="main"/>'
  const side = '<path d="M300 300 L470 90 L600 300 Z" fill="main"/>'
  const { part } = await kit.parts.add({ kind: 'hat', name: 'Mu', svg, side })
  expect((await kit.parts.sides()).has(part.id)).toBe(false)
  await kit.parts.review(part.id, 'approved', (await kit.parts.view()).rev)
  expect((await kit.parts.sides()).get(part.id)?.side).toBe(side)
  await kit.lockedStyle()
  const c = await kit.characters.create(CHANNEL, { name: 'Tướng', description: 'a general' })
  const own = { 'my-mu': { kind: 'hat', name: 'Mũ', svg, side: '<image href="x"/>', colors: ['#7d1f26', '#e0ab3f'], box: [250, 90, 340, 210] } }
  await expect(kit.characters.addPaper(c.slug, { recipe: { hat: 'my-mu', own } })).rejects.toThrow(/nhìn từ bên.*image/i)
})
