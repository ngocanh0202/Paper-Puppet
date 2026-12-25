import { afterEach, beforeEach, expect, test } from 'vitest'
import { clipEnd, forShort, sceneSeconds, type TimelineScene } from '../src/shared/timeline.ts'
import { fitLines, moveLine } from '../src/web/script/drafts.ts'
import { scene, startApprovedKit, type EpisodeKit } from './episodeKit.ts'
import { sound } from './sounds.ts'

let kit: EpisodeKit
let beat: string
let ids: string[]
let clash: string
let waves: string
beforeEach(async () => {
  kit = await startApprovedKit()
  const b = (await kit.script.get(kit.slug))!.beats[0]!
  beat = b.id
  ids = b.lines.map((l) => l.id)
  const about = { source: 'tự làm', license: 'CC0' }
  clash = (await kit.sounds.add(sound([0.5, 0.5]), { ...about, name: 'Kiếm va' })).at(-1)!.id
  waves = (await kit.sounds.add(sound([20, 0.2]), { ...about, name: 'Sóng' })).at(-1)!.id
})
afterEach(() => kit.close())
const sounds = (s: TimelineScene) => s.clips.filter((c) => c.track === 'sound')
const voiceOf = (s: TimelineScene, ref: string) => s.clips.find((c) => c.track === 'voice' && c.ref === ref)!
const build = async () => (await kit.timeline.build(kit.slug)).timeline

test('tiếng của cảnh thành khối tự động đúng câu, nhỏ hơn giọng; tiếng dài dừng ở cuối cảnh', async () => {
  await kit.board.propose(kit.slug, beat, [scene(ids, { sounds: [{ sound: clash, lineId: ids[1] }, { sound: clash, lineId: ids[1], at: 'end' }, { sound: waves }] })])
  const [s] = (await build()).scenes
  const [start, end, bed] = sounds(s!)
  expect(start).toMatchObject({ ref: clash, auto: true, start: voiceOf(s!, ids[1]!).start, duration: expect.closeTo(0.5), volume: 0.6 })
  expect(end!.start).toBeCloseTo(clipEnd(voiceOf(s!, ids[1]!)))
  expect(bed).toMatchObject({ ref: waves, start: 0, volume: 0.2 })
  expect(bed!.duration).toBeCloseTo(sceneSeconds(s!))
  expect(bed!.effects.map((e) => e.name)).toEqual(['fade-in', 'fade-out'])
  expect(new Set(s!.clips.map((c) => c.id)).size).toBe(s!.clips.length)
})

test('đọc lại giọng thì tiếng đi theo câu; khối chủ kênh đã kéo hoặc xóa thì dựng lại không đụng tới', async () => {
  await kit.board.propose(kit.slug, beat, [scene(ids, { sounds: [{ sound: clash, lineId: ids[1] }, { sound: clash, lineId: ids[1], at: 'end' }, { sound: waves, volume: 0.1 }] })])
  let t = await build()
  const [a, b, c] = sounds(t.scenes[0]!)
  t = (await kit.timeline.edit(kit.slug, [{ sceneId: t.scenes[0]!.id, id: b!.id, set: { start: 0.25 } }, { sceneId: t.scenes[0]!.id, id: c!.id, remove: true }], t.rev, 'owner')).timeline
  await kit.voice.add(kit.slug, ids[0]!, sound([4, 0.5]), { source: 'upload', by: 'owner' })
  const [s] = (await build()).scenes
  expect(voiceOf(s!, ids[1]!).start).toBeGreaterThan(4)
  expect(sounds(s!)).toMatchObject([{ id: a!.id, start: voiceOf(s!, ids[1]!).start }, { id: b!.id, start: 0.25, locked: ['start'] }])
})

test('short: tiếng của câu bị bỏ cũng bỏ, tiếng của câu được giữ thì còn', async () => {
  await kit.board.propose(kit.slug, beat, [scene(ids, { sounds: [{ sound: clash, lineId: ids[0], at: 'end' }, { sound: clash, lineId: ids[1] }] })])
  const [s] = forShort(await build(), [ids[1]!]).scenes
  expect(sounds(s!)).toMatchObject([{ start: 0, duration: expect.closeTo(0.5) }])
})

test('từ chối tiếng không có trong kho và câu không thuộc cảnh; tiếng đã bỏ khỏi kho vẫn sửa cảnh được', async () => {
  const send = (extra: object) => kit.board.propose(kit.slug, beat, [scene(ids, extra)])
  await expect(send({ sounds: [{ sound: 'lạ' }] })).rejects.toThrow('list_sounds')
  await expect(send({ sounds: [{ sound: clash, lineId: 'lạ' }] })).rejects.toThrow('không thuộc cảnh')
  await send({ sounds: [{ sound: clash }] })
  await kit.sounds.remove(clash, (await kit.sounds.view()).rev)
  await expect(send({ sounds: [{ sound: clash }] })).rejects.toThrow('list_sounds')
  const board = await kit.board.get(kit.slug)
  const { scenes } = board.beats[0]!.current!
  await kit.board.editScenes(kit.slug, beat, scenes.map((x) => ({ ...x, background: 'Trại' })), board.rev)
  expect(sounds((await build()).scenes[0]!)).toHaveLength(1)
})

test('cảnh không có tiếng: lưu y như trước, lần duyệt cũ còn hiệu lực', async () => {
  let board = await kit.board.propose(kit.slug, beat, [scene(ids)])
  board = await kit.board.approve(kit.slug, beat, true, board.rev)
  expect(board.beats[0]).toMatchObject({ approved: true })
  expect(board.beats[0]!.current!.scenes[0]).not.toHaveProperty('sounds')
})

test('trên trang: chuyển câu sang cảnh khác thì tiếng đi theo; câu mất thì tiếng về đầu cảnh', () => {
  const s = (id: string, lineIds: string[], sounds?: object[]) => ({ id, background: 'a', props: [], actors: [], lineIds, ...(sounds && { sounds }) }) as never
  const scenes = [s('1', ['a', 'b'], [{ sound: 'x', lineId: 'b' }, { sound: 'nền' }]), s('2', ['c'])]
  const moved = fitLines(moveLine(scenes, 0, 1), ['a', 'b', 'c'])
  expect(moved.map((x) => x.sounds)).toEqual([[{ sound: 'nền' }], [{ sound: 'x', lineId: 'b' }]])
  const gone = fitLines(scenes, ['a', 'c'])
  expect(gone[0]!.sounds).toEqual([{ sound: 'x' }, { sound: 'nền' }])
  expect(gone[1]).not.toHaveProperty('sounds')
})
