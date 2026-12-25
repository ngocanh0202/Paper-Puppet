import { afterEach, beforeEach, expect, test } from 'vitest'
import { ClipPatchSchema, clipEnd, forShort, sceneSeconds, type TimelineScene } from '../src/shared/timeline.ts'
import { changedFields, dropScene, fitLines, moveLine, newScene } from '../src/web/script/drafts.ts'
import { duplicateClip, splitClip } from '../src/web/video/edits.ts'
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

test('cắt đôi và nhân bản được khối tiếng của cảnh', async () => {
  await kit.board.propose(kit.slug, beat, [scene(ids, { sounds: [{ sound: clash, lineId: ids[1] }] })])
  let t = await build()
  const cue = () => sounds(t.scenes[0]!)[0]!
  t = (await kit.timeline.edit(kit.slug, duplicateClip(t, cue().id).map((p) => ClipPatchSchema.parse(p)), t.rev, 'owner')).timeline
  t = (await kit.timeline.edit(kit.slug, splitClip(t, cue().id, cue().start + 0.2).map((p) => ClipPatchSchema.parse(p)), t.rev, 'owner')).timeline
  expect(sounds(t.scenes[0]!)).toHaveLength(3)
})

test('tiếng ngắn hơn một khung hình: timeline dựng xong vẫn đọc lại được', async () => {
  const tick = (await kit.sounds.add(sound([0.02, 0.5]), { name: 'Tách', source: 'tự làm', license: 'CC0' })).at(-1)!.id
  await kit.board.propose(kit.slug, beat, [scene(ids, { sounds: [{ sound: tick }] })])
  await build()
  expect((await kit.timeline.get(kit.slug))!.timeline.scenes).toHaveLength(1)
})

test('short: tiếng ngắn phát hết dù câu ngay sau hoặc câu mở đầu bị bỏ', async () => {
  const gong = (await kit.sounds.add(sound([3, 0.5]), { name: 'Cồng', source: 'tự làm', license: 'CC0' })).at(-1)!.id
  await kit.board.propose(kit.slug, beat, [scene(ids, { sounds: [{ sound: gong, lineId: ids[0], at: 'end' }, { sound: clash }] })])
  const t = await build()
  expect(sounds(forShort(t, [ids[0]!]).scenes[0]!).find((c) => c.ref === gong)!.duration).toBeCloseTo(3)
  expect(sounds(forShort(t, [ids[1]!]).scenes[0]!)).toMatchObject([{ ref: clash, start: 0, duration: expect.closeTo(0.5) }])
})

test('trên trang: thêm cảnh không chép tiếng; bỏ cảnh thì tiếng theo câu sang cảnh bên', () => {
  const s = (id: string, lineIds: string[], sounds?: object[]) => ({ id, background: 'a', props: [], actors: [], lineIds, ...(sounds && { sounds }) }) as never
  const scenes = [s('1', ['a']), s('2', ['b'], [{ sound: 'x', lineId: 'b' }, { sound: 'nền' }])]
  const added = fitLines(newScene(scenes, '3'), ['a', 'b'])
  expect(added.map((x) => x.sounds)).toEqual([undefined, [{ sound: 'x', lineId: 'b' }, { sound: 'nền' }], undefined])
  for (const [id, home] of [['2', '1'], ['1', '2']] as const) {
    const [left, ...rest] = fitLines(dropScene(scenes, id), ['a', 'b'])
    expect([left!.id, left!.lineIds, rest]).toEqual([home, ['a', 'b'], []])
    expect(left!.sounds).toContainEqual({ sound: 'x', lineId: 'b' })
  }
  expect(dropScene(scenes, '2')[0]!.sounds).toEqual([{ sound: 'x', lineId: 'b' }])
})

test('mẫu sửa chỉ gửi chỗ người dùng đã đổi so với lúc mở', () => {
  expect(changedFields({ name: 'A', description: 'cũ' }, { name: 'B', description: 'cũ' })).toEqual({ name: 'B' })
})
