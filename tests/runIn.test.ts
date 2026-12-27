import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { pathAt } from '../src/shared/camera.ts'
import { facingAt, imageKeys } from '../src/shared/layout.ts'
import { forShort, type Clip, type ClipPatch, type TimelineScene } from '../src/shared/timeline.ts'
import type { SceneActor, SceneInput } from '../src/shared/episode.ts'
import { MANNEQUIN } from '../src/shared/paper/look.ts'
import { behindLayers } from '../src/shared/paper/behind.ts'
import { PERSON_PARTS, readPerson, suggestPerson, type PersonPart } from '../src/shared/paper/person.ts'
import { TURNS } from '../src/shared/paper/turn.ts'
import { drawPair, drawPerson } from '../src/server/paper.ts'
import { newScene } from '../src/web/script/drafts.ts'
import { lookOf, previewEdit, splitClip, turnPatches } from '../src/web/video/edits.ts'
import { scene, startApprovedKit, type EpisodeKit } from './episodeKit.ts'

vi.setConfig({ testTimeout: 60_000 })
const who = 'linh-nam-han'
const man = (extra: Partial<SceneActor> = {}): SceneActor => ({ character: who, expression: 'so', position: 'left', ...extra })

describe('hình quay lưng', () => {
  test('mọi món vẽ được từ phía sau, không ra số hỏng, không có mặt', () => {
    for (const part of Object.keys(PERSON_PARTS) as PersonPart[]) for (const id of Object.keys(PERSON_PARTS[part].of)) {
      const layers = behindLayers({ ...MANNEQUIN, [part]: id })
      expect(layers.under + layers.over + JSON.stringify(layers.rig()), `${part}: ${id}`).not.toMatch(/NaN|undefined|Infinity/)
      expect(layers.face('tuc', 'open') + layers.brows('tuc')).toBe('')
    }
  })
  test('đồ cầm đổi bên, gùi nằm ngoài áo, và khác hình nhìn thẳng', async () => {
    const q = readPerson({ holdRight: 'giao', holdLeft: 'khong', back: 'gui' }, suggestPerson('a soldier', 1))
    expect(Object.keys(behindLayers(q).rig().pieces)).toEqual(expect.arrayContaining(['left']))
    expect(behindLayers(q).rig().pieces).not.toHaveProperty('right')
    const behind = await drawPair(q, 'so', TURNS['quay-lung']!.turn)
    expect(behind.closed.cutout.equals(behind.open.cutout)).toBe(true)
    expect(behind.closed.cutout.equals((await drawPerson(q, 'so')).picture.cutout)).toBe(false)
  })
})

describe('chạy vào, báo tin, quay người chạy ra', () => {
  let kit: EpisodeKit
  let beat: { id: string; lines: string[] }
  beforeEach(async () => {
    kit = await startApprovedKit()
    const [b] = (await kit.script.get(kit.slug))!.beats
    beat = { id: b!.id, lines: b!.lines.map((l) => l.id) }
  })
  afterEach(() => kit.close())
  const propose = (extra: Partial<SceneInput>) => kit.board.propose(kit.slug, beat.id, [scene(beat.lines, extra)])
  const build = async () => (await kit.timeline.build(kit.slug)).timeline
  const actorOf = (s: TimelineScene) => s.clips.find((c) => c.track === 'actor' && c.ref === who)!
  const edit = async (...patches: ClipPatch[]) => (await kit.timeline.edit(kit.slug, patches, (await kit.timeline.get(kit.slug))!.timeline.rev, 'owner')).timeline
  const report = () => propose({ actors: [man({ enter: 'left', look: 'lung', go: 'out-left', goAt: beat.lines[1], run: true })] })
  const at = (c: Clip, t: number) => ({ dx: pathAt(c, t).dx, ...facingAt(c, t) })

  test('từ ngoài khung vào chỗ đứng, quay lưng, rồi tới câu hẹn thì quay ra đúng phía chạy đi', async () => {
    await report()
    const t = await build()
    const c = actorOf(t.scenes[0]!)
    const leave = c.path!.start
    expect(leave).toBeCloseTo(t.scenes[0]!.clips.find((v) => v.track === 'voice' && v.ref === beat.lines[1])!.start)
    expect(c.place!.x + at(c, 0).dx).toBeLessThan(0)
    expect(at(c, 0.01)).toMatchObject({ turn: 'chech', face: 'phai' })
    expect(at(c, leave - 0.2)).toMatchObject({ dx: 0, turn: 'quay-lung' })
    expect(at(c, leave + 0.2)).toMatchObject({ turn: 'chech', face: 'trai' })
    expect(c.place!.x + at(c, c.duration).dx).toBeLessThan(0)
    // Đúng lúc đổi hướng thì tờ giấy mỏng lại rồi bật ra, không nhảy hình.
    expect(facingAt(c, leave).spin).toBeLessThan(0.1)
    expect(facingAt(c, leave - 0.5).spin).toBe(1)
    expect(c.effects.map((e) => e.name)).not.toContain('slide-left')
  })
  test('chạy nhanh hơn đi; vào xong mới ra dù không hẹn câu', async () => {
    const [first, second] = (await kit.script.get(kit.slug))!.beats
    for (const [b, run] of [[first!, undefined], [second!, true]] as const) await kit.board.propose(kit.slug, b.id, [scene(b.lines.map((l) => l.id), { actors: [man({ enter: 'right', go: 'out-right', ...(run && { run }) })] })])
    const [walk, run] = (await build()).scenes.map(actorOf) as [Clip, Clip]
    expect(run.from!.duration).toBeLessThan(walk.from!.duration)
    expect(run.path!.start).toBeGreaterThanOrEqual(run.from!.duration - 1e-6)
  })
  test('đủ hình của mọi hướng được nạp; cắt short, cắt đôi thì vẫn đúng hướng, đúng chỗ', async () => {
    await report()
    const t = await build()
    const keys = imageKeys(t).filter((k) => k.startsWith(`actor:${who}`))
    expect(keys).toEqual(expect.arrayContaining([`actor:${who}:so@quay-lung:closed`, `actor:${who}:so@chech:closed`]))
    const c = actorOf(t.scenes[0]!)
    const short = actorOf(forShort(t, [beat.lines[1]!]).scenes[0]!)
    expect(at(short, 0.2)).toMatchObject({ turn: 'chech', face: 'trai' })
    const cut = c.path!.start - 0.4
    const halves = previewEdit(t, splitClip(t, c.id, c.start + cut)).scenes[0]!.clips.filter((x) => x.track === 'actor' && x.ref === who)
    expect(halves).toHaveLength(2)
    for (const s of [0.3, cut - 0.1]) expect(at(halves[0]!, s)).toEqual(at(c, s))
    for (const s of [0.05, 0.6, 1]) { const [a, b] = [at(halves[1]!, s), at(c, cut + s)]; expect(a.dx).toBeCloseTo(b.dx); expect([a.turn, a.face]).toEqual([b.turn, b.face]) }
  })
  test('chỉnh tay được, dựng lại không đè, trả về tự động được', async () => {
    await report()
    const t = await build()
    const [s, c] = [t.scenes[0]!.id, actorOf(t.scenes[0]!).id]
    await edit({ sceneId: s, id: c, set: { faces: [{ start: 1, turn: 'thang' }], from: { x: 1.2, start: 0, duration: 1 } } })
    expect(actorOf((await build()).scenes[0]!)).toMatchObject({ faces: [{ start: 1, turn: 'thang' }], from: { x: 1.2 } })
    expect(actorOf((await edit({ sceneId: s, id: c, unlock: ['faces', 'from'] })).scenes[0]!).faces).toHaveLength(3)
    await expect(edit({ sceneId: s, id: c, set: { faces: [{ start: 0, turn: 'khong-co' }] } })).rejects.toThrow('kiểu quay')
  })
  test('nút hướng mặt trên trang: quay lưng rồi quay lại; cảnh mới không chép đường chạy', async () => {
    await propose({ actors: [man()] })
    const t = await build()
    const id = actorOf(t.scenes[0]!).id
    const back = previewEdit(t, turnPatches(t, id, 'lung'))
    expect(lookOf(actorOf(back.scenes[0]!))).toBe('lung')
    expect(actorOf(previewEdit(back, turnPatches(back, id, 'trai')).scenes[0]!)).toMatchObject({ turn: 'chech', face: 'trai' })
    expect(newScene([{ id: 'a', background: 'x', props: [], lineIds: [], actors: [man({ enter: 'left', run: true, go: 'right' })] }], 'b')[1]!.actors[0]).toEqual(man())
  })
})
