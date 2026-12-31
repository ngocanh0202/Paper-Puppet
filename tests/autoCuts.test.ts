import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { autoCuts } from '../src/server/autoCuts.ts'
import { NARRATOR, type Scene, type SceneActor } from '../src/shared/episode.ts'
import { forShort, type Timeline, type TimelineScene } from '../src/shared/timeline.ts'
import { stillParts } from '../src/shared/watch.ts'
import { scene, startApprovedKit, type EpisodeKit } from './episodeKit.ts'
import { sound } from './sounds.ts'

const actor = (character: string, extra: Partial<SceneActor> = {}): SceneActor => ({ character, expression: 'so', position: 'left', ...extra })
const board = (extra: Partial<Scene> = {}): Scene => ({ id: 's', background: 'Sân', props: [], actors: [actor('a'), actor('b', { position: 'right' })], lineIds: ['k', 'n'], shot: { size: 'trung' }, ...extra })
const told = (seconds: number, speaker = NARRATOR) => [{ lineId: 'k', speaker, seconds }, { lineId: 'n', speaker: 'a', seconds: 2 }]

describe('chọn chỗ cắt cho lời kể dài', () => {
  test('7 giây: giữa câu sang khung gần, hết câu thì về khung cũ', () => {
    expect(autoCuts(board(), told(7))).toEqual([{ lineId: 'k', part: 0.5, size: 'can', who: 'a' }, { lineId: 'k', at: 'end', size: 'trung' }])
  })
  test('13 giây: gần, về, và lần sau nhìn người khác', () => {
    expect(autoCuts(board({ lineIds: ['k'] }), told(13).slice(0, 1)).map(({ part, size, who }) => [part, size, who])).toEqual([[0.25, 'can', 'a'], [0.5, 'trung', undefined], [0.75, 'can', 'b']])
  })
  test('người đứng khuất sau người khác thì không nhìn gần, nhìn người đứng trước', () => {
    const near = (actors: SceneActor[]) => autoCuts(board({ actors }), told(7))[0]?.who
    expect(near([actor('a'), actor('b')])).toBe('b')
    expect(near([actor('a', { depth: 'gan' }), actor('b')])).toBe('a')
    expect(near([actor('a'), actor('b', { depth: 'xa' })])).toBe('a')
    expect(near([actor('a'), actor('b', { look: 'lung' })])).toBeUndefined()
  })
  test('câu cuối cảnh thì khỏi về; đang ở khung gần thì lùi ra', () => {
    expect(autoCuts(board({ lineIds: ['k'], shot: { size: 'can', who: 'b' } }), told(7).slice(0, 1))).toEqual([{ lineId: 'k', part: 0.5, size: 'trung' }])
  })
  test('khung sau câu đã có người đặt thì thôi trả khung', () => {
    expect(autoCuts(board({ cuts: [{ lineId: 'n', size: 'can' }] }), told(7))).toHaveLength(1)
  })
  test('không cắt khi câu ngắn, là lời thoại, đang có chuyển động, đã có chỗ cắt trong câu, hay không có ai để nhìn', () => {
    const none: [string, Partial<Scene>, ReturnType<typeof told>][] = [
      ['câu ngắn', {}, told(4)], ['lời thoại', {}, told(7, 'a')], ['camera chạy', { shot: { size: 'trung', move: 'theo' } }, told(7)],
      ['có người đi', { actors: [actor('a', { go: 'right' })] }, told(7)], ['có người vào', { actors: [actor('a', { enter: 'left' })] }, told(7)],
      ['đánh nhau', { fx: [{ name: 'don-chem', who: 'a', foe: 'b' }] }, told(7)], ['đã cắt trong câu', { cuts: [{ lineId: 'k', part: 0.3, size: 'can' }] }, told(7)],
      ['không người', { actors: [] }, told(7)], ['quay lưng', { actors: [actor('a', { look: 'lung' })] }, told(7)],
    ]
    for (const [why, extra, lines] of none) expect(autoCuts(board(extra), lines), why).toEqual([])
  })
})

describe('trong timeline', () => {
  let kit: EpisodeKit
  let beat: string
  let ids: string[]
  beforeEach(async () => {
    kit = await startApprovedKit()
    const { beats } = (await kit.script.get(kit.slug))!
    beat = beats[0]!.id
    ids = beats[0]!.lines.map((l) => l.id)
  })
  afterEach(() => kit.close())
  const record = (seconds: number, id = ids[0]!) => kit.voice.add(kit.slug, id, sound([seconds, 0.5]), { source: 'record', by: 'owner' })
  const build = async () => (await kit.timeline.build(kit.slug)).timeline
  const cameras = (s: TimelineScene) => s.clips.filter((c) => c.track === 'camera').sort((a, b) => a.start - b.start)
  const voice = (s: TimelineScene, id = ids[0]!) => s.clips.find((c) => c.track === 'voice' && c.ref === id)!
  const part = (s: TimelineScene, start: number) => (start - voice(s).start) / voice(s).duration
  const cut = (t: Timeline) => t.scenes[0]!

  test('lời kể 7 giây tự đổi khung, hết báo đứng yên; thu lại dài hơn thì vẫn cắt giữa câu', async () => {
    await kit.board.propose(kit.slug, beat, [scene(ids)])
    await record(7)
    const t = await build()
    expect(cameras(cut(t)).map((c) => c.shot!.size)).toEqual(['trung', 'can', 'trung'])
    expect(part(cut(t), cameras(cut(t))[1]!.start)).toBeCloseTo(0.5)
    expect(stillParts(t).filter((p) => p.seconds > 4)).toEqual([])
    await record(8.5)
    expect(part(cut(await build()), cameras(cut(await build()))[1]!.start)).toBeCloseTo(0.33, 1)
    // Bản short bỏ câu kể thì bỏ luôn chỗ cắt của câu đó.
    expect(cameras(cut(forShort(t, [ids[1]!])))).toHaveLength(1)
  })

  test('chỗ cắt theo phần của câu do cảnh đặt', async () => {
    await kit.board.propose(kit.slug, beat, [scene(ids, { cuts: [{ lineId: ids[0]!, part: 0.3, size: 'can', who: 'linh-nam-han' }] })])
    await record(10)
    const s = cut(await build())
    expect(cameras(s)).toHaveLength(2)
    expect(part(s, cameras(s)[1]!.start)).toBeCloseTo(0.3)
    await expect(kit.board.propose(kit.slug, beat, [scene(ids, { cuts: [{ lineId: ids[0]!, part: 0.3, at: 'end', size: 'can' }] })])).rejects.toThrow('part')
  })

  test('khối camera thêm tay: thu giọng thật thì dời theo lời, và app không cắt thêm vào cảnh đó', async () => {
    await kit.board.propose(kit.slug, beat, [scene(ids)])
    await record(4)
    const t = await build()
    const mine = { start: voice(cut(t)).start + 2.4, duration: 1.6, shot: { size: 'can' as const, move: 'yen' as const }, who: 'linh-nam-han' }
    await kit.timeline.edit(kit.slug, [{ sceneId: cut(t).id, track: 'camera', set: mine }], t.rev, 'agent')
    await record(8)
    const s = cut(await build())
    const [, ...added] = cameras(s)
    expect(added).toHaveLength(1)
    expect(part(s, added[0]!.start)).toBeCloseTo(0.6)
    expect(part(s, added[0]!.start + added[0]!.duration)).toBeCloseTo(1)
  })
})
