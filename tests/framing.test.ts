import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { cameraAt, toScreen } from '../src/shared/camera.ts'
import { InvalidError } from '../src/server/errors.ts'
import type { SceneActor, SceneInput } from '../src/shared/episode.ts'
import { forShort, type Clip, type ClipPatch, type Timeline, type TimelineScene } from '../src/shared/timeline.ts'
import { CHANNEL } from './kit.ts'
import { scene, startApprovedKit, type EpisodeKit } from './episodeKit.ts'

const WIDE = { images: { get: () => undefined }, width: 1920, height: 1080 }
const who = 'linh-nam-han'
const man = (extra: Partial<SceneActor> = {}): SceneActor => ({ character: who, expression: 'so', position: 'left', ...extra })
let kit: EpisodeKit
let beats: { id: string; lines: string[] }[]
beforeEach(async () => {
  kit = await startApprovedKit()
  beats = (await kit.script.get(kit.slug))!.beats.map((b) => ({ id: b.id, lines: b.lines.map((l) => l.id) }))
})
afterEach(() => kit.close())
const propose = (extra: Partial<SceneInput>, beat = 0) => kit.board.propose(kit.slug, beats[beat]!.id, [scene(beats[beat]!.lines, extra)])
const build = async () => (await kit.timeline.build(kit.slug)).timeline
const of = (s: TimelineScene, track: Clip['track']) => s.clips.find((c) => c.track === track)!
const edit = async (...patches: ClipPatch[]) => { const { timeline } = (await kit.timeline.get(kit.slug))!; return (await kit.timeline.edit(kit.slug, patches, timeline.rev, 'owner')).timeline }
const place = (x: number, scale: number) => ({ x, y: 0.9, scale, rotate: 5, flip: false })
/** Ghi lại timeline như bản cũ đã lưu: không camera, chỗ đứng tính thẳng trên khung hình. */
async function makeOld(change: (s: TimelineScene) => void = () => {}): Promise<Timeline> {
  const path = `episodes/${kit.slug}/timeline.json`
  const doc: any = await kit.store.read(path, { parse: (x: unknown) => x } as never)
  for (const s of doc.scenes as TimelineScene[]) {
    delete s.framed
    s.clips = s.clips.filter((c) => c.track !== 'camera').map((c) => (c.track === 'actor' ? { ...c, place: { ...c.place!, x: 0.22, scale: 0.72 } } : c))
    change(s)
  }
  return (await kit.store.write(path, { ...doc, basis: 'cu' }, doc.rev)) as Timeline
}

describe('dựng từ storyboard', () => {
  test('cỡ cảnh, cách di chuyển và người được nhìn lấy từ cảnh; không ghi thì theo số người', async () => {
    await propose({ shot: { size: 'can', move: 'day-vao', who } })
    await propose({ actors: [] }, 1)
    const t = await build()
    expect(of(t.scenes[0]!, 'camera')).toMatchObject({ shot: { size: 'can', move: 'day-vao' }, who })
    expect(of(t.scenes[1]!, 'camera').shot).toEqual({ size: 'toan', move: 'yen' })
  })
  test('cỡ của người và đạo cụ theo size; đổi size thì tập cũ đi, dựng lại mới đổi', async () => {
    await kit.lockedStyle()
    await propose({ props: ['Con gà'] })
    expect(of((await build()).scenes[0]!, 'prop').place!.scale).toBeCloseTo(0.125)
    const c = (await kit.characters.list()).find((x) => x.slug === who) ?? await kit.characters.create(CHANNEL, { name: 'Lính Nam Hán', description: 'x' })
    await kit.characters.setSize(c.slug, 0.6, 'owner', c.rev)
    const view = (await kit.timeline.get(kit.slug))!
    expect([view.stale, of(view.timeline.scenes[0]!, 'actor').place!.scale]).toEqual([true, 0.5])
    expect(of((await build()).scenes[0]!, 'actor').place!.scale).toBeCloseTo(0.3)
  })
  test('đi tới bên phải từ câu thứ hai: đứng chờ, rồi đi, và quay mặt về hướng đi', async () => {
    const [, second] = beats[0]!.lines
    await propose({ actors: [man({ go: 'right', goAt: second })] })
    const s = (await build()).scenes[0]!
    const actor = of(s, 'actor')
    expect(actor.path).toMatchObject({ x: expect.closeTo(0.694, 3), start: s.clips.find((c) => c.track === 'voice' && c.ref === second)!.start })
    expect(actor.face).toBe('phai')
    expect(actor.path!.start + actor.path!.duration).toBeLessThanOrEqual(actor.duration + 1e-6)
  })
  test('chạy ra ngoài cùng camera: chạy xa tới hết cảnh, không trượt vào', async () => {
    await propose({ shot: { size: 'toan', move: 'theo', who }, actors: [man({ go: 'out-right' })] })
    const actor = of((await build()).scenes[0]!, 'actor')
    expect(actor.path).toEqual({ x: expect.closeTo(1.606, 3), start: 0, duration: 0 })
    expect(actor.effects.map((e) => e.name)).not.toContain('slide-left')
  })
  test('camera, đường đi còn nguyên trong short', async () => {
    const [first, second] = beats[0]!.lines
    await propose({ shot: { size: 'toan', move: 'theo', who }, actors: [man({ go: 'right', goAt: second })] })
    const t = await build()
    const cut = forShort(t, [second!]).scenes[0]!
    expect(cut.framed).toBe(true)
    expect(of(cut, 'camera').duration).toBeCloseTo(of(cut, 'actor').duration)
    expect(of(cut, 'actor').path!.start).toBeCloseTo(0)
    expect(of(forShort(t, [first!]).scenes[0]!, 'actor').path!.start).toBeGreaterThan(0)
  })
})

describe('kiểm tra cảnh', () => {
  test.each([
    ['nhìn người không có mặt', { shot: { size: 'can' as const, who: 'ai-do' } }, 'không có trong cảnh'],
    ['chạy theo khi không có ai', { shot: { size: 'toan' as const, move: 'theo' as const }, actors: [] }, 'cần có người'],
    ['đi ở câu của cảnh khác', { actors: [man({ go: 'right', goAt: 'la' })] }, 'không thuộc cảnh'],
    ['có câu bắt đầu mà không có chỗ tới', { actors: [man({ goAt: 'la' })] }, 'chưa có go'],
  ])('%s → lỗi', async (_, extra, message) => {
    await expect(propose(extra)).rejects.toThrow(message)
  })
})

describe('tập dựng từ bản cũ', () => {
  const seen = (s: TimelineScene) => { const c = of(s, 'actor'); return toScreen(c.place!, cameraAt(s, WIDE, c.start)) }
  test.each([[0.72], [1.1], [0.3]])('hình đã kéo tay (cao %f khung) hiện ra đúng chỗ cũ sau khi dựng lại', async (scale) => {
    await propose({})
    await build()
    await makeOld((s) => { Object.assign(of(s, 'actor'), { place: place(0.4, scale), locked: ['place'] }) })
    for (const s of [(await build()).scenes[0]!, (await build()).scenes[0]!]) expect(seen(s)).toEqual({ x: expect.closeTo(0.4), y: expect.closeTo(0.9), scale: expect.closeTo(scale), rotate: 5, flip: false })
  })
  test('chưa dựng lại thì hoàn tác không đổi cả tập; dựng lại rồi hoàn tác thì hình vẫn đúng chỗ cũ', async () => {
    await propose({})
    await propose({}, 1)
    await build()
    let t = await makeOld()
    const set = (x: number) => edit({ sceneId: t.scenes[0]!.id, id: of(t.scenes[0]!, 'actor').id, set: { place: place(x, 0.72) } })
    await set(0.4)
    t = await set(0.6)
    t = (await kit.timeline.undo(kit.slug, t.rev)).timeline
    expect([t.scenes.map((s) => s.framed), of(t.scenes[0]!, 'actor').place!.x]).toEqual([[undefined, undefined], 0.4])
    t = await build()
    expect(seen(t.scenes[0]!).x).toBeCloseTo(0.4)
    t = (await kit.timeline.redo(kit.slug, t.rev)).timeline
    expect(seen(t.scenes[0]!)).toMatchObject({ x: expect.closeTo(0.6), scale: expect.closeTo(0.72) })
  })
  test('thêm camera vào cảnh cũ thì nhắc dựng lại trước', async () => {
    await propose({})
    await build()
    const t = await makeOld()
    await expect(edit({ sceneId: t.scenes[0]!.id, track: 'camera', set: { start: 0, duration: 1, shot: { size: 'can', move: 'yen' } } })).rejects.toThrow(InvalidError)
  })
})
