import { afterEach, beforeEach, expect, test } from 'vitest'
import { duckOf, musicSpans, soundKey, soundParts } from '../src/shared/mix.ts'
import { creditOf, keepMusic, type MusicCue } from '../src/shared/music.ts'
import { forShort, layoutTimes, totalSeconds } from '../src/shared/timeline.ts'
import { scene, startApprovedKit, type EpisodeKit } from './episodeKit.ts'
import { sound } from './sounds.ts'

let kit: EpisodeKit
let lineIds: string[]
let song: string
beforeEach(async () => {
  kit = await startApprovedKit()
  const beat = (await kit.script.get(kit.slug))!.beats[0]!
  lineIds = beat.lines.map((l) => l.id)
  await kit.board.propose(kit.slug, beat.id, lineIds.map((id) => scene([id])))
  for (const id of lineIds) await kit.voice.add(kit.slug, id, sound([1, 0.5]), { source: 'record', by: 'owner' })
  await kit.timeline.build(kit.slug)
  song = (await kit.sounds.add(sound([3, 0.3]), { name: 'Lén lút', source: 'https://incompetech.com', license: 'CC BY 4.0', kind: 'music', credit: '"Lén lút" Kevin MacLeod' })).at(-1)!.id
})
afterEach(() => kit.close())
const cut = async () => (await kit.timeline.get(kit.slug))!.timeline
const whole = async (by: 'owner' | 'agent' = 'agent') => {
  const { scenes, rev } = await cut()
  return (await kit.timeline.setMusic(kit.slug, [{ sound: song, from: scenes[0]!.id, to: scenes.at(-1)!.id }], rev, by)).timeline
}

test('nhạc chạy xuyên các cảnh, lặp lại khi bài ngắn, và nhỏ lại khi có người nói', async () => {
  const { scenes, rev } = await cut()
  await kit.timeline.edit(kit.slug, [{ sceneId: scenes[0]!.id, tail: 6 }], rev, 'agent')
  const timeline = await whole()
  const total = totalSeconds(timeline)
  expect(musicSpans(timeline)).toEqual([{ cue: expect.objectContaining({ sound: song }), from: 0, to: expect.closeTo(total) }])
  const parts = soundParts(timeline, { voices: {}, sounds: { [song]: 'nhac.wav' }, soundSeconds: { [song]: 3 } })
  expect(parts.length).toBeGreaterThan(2)
  // Lượt sau vào trước khi lượt trước hết, nên không có khoảng câm.
  parts.slice(1).forEach((p, i) => expect(p.at).toBeLessThan(parts[i]!.at + parts[i]!.duration))
  expect(parts.at(-1)!.at + parts.at(-1)!.duration).toBeCloseTo(total)
  const duck = duckOf(timeline)
  expect(duck(0.5)).toBeCloseTo(0.45)
  expect(duck(4)).toBe(1)
  const loud = (t: number) => parts.reduce((sum, p) => sum + (t >= p.at && t < p.at + p.duration ? p.gain(t - p.at) : 0), 0)
  expect(loud(total - 0.01)).toBeLessThan(0.02)
  expect(loud(4)).toBeGreaterThan(0.2)
})

test('nhạc đi theo cảnh khi dựng lại và khi cắt short', async () => {
  const timeline = await whole()
  const short = forShort(timeline, [lineIds[1]!])
  expect(short.music).toEqual([expect.objectContaining({ from: short.scenes[0]!.id, to: short.scenes[0]!.id })])
  expect(musicSpans(short)[0]!.to).toBeCloseTo(totalSeconds(short))
  const cue: MusicCue = { id: 'm', sound: song, from: 'a', to: 'c', volume: 1 }
  expect(keepMusic([cue], ['a', 'b', 'c', 'd'], ['b', 'c', 'x', 'd'])).toEqual([{ ...cue, from: 'b' }])
  expect(keepMusic([cue], ['a', 'b', 'c', 'd'], ['d'])).toEqual([])
  const [beat] = (await kit.board.get(kit.slug)).beats
  // Gộp cảnh đầu vào cảnh hai: đoạn nhạc bắt đầu từ cảnh hai.
  const [first, second, ...rest] = beat!.current!.scenes
  const kept = [{ ...second!, lineIds: [...first!.lineIds, ...second!.lineIds] }, ...rest]
  await kit.board.editScenes(kit.slug, beat!.beatId, kept, (await kit.board.get(kit.slug)).rev)
  const { timeline: next } = await kit.timeline.build(kit.slug)
  expect(next.music![0]).toMatchObject({ from: next.scenes[0]!.id, to: next.scenes.at(-1)!.id })
})

test('đoạn sau bắt đầu thì đoạn trước nhường', async () => {
  const { scenes, rev } = await cut()
  const { timeline } = await kit.timeline.setMusic(kit.slug, [{ sound: song, from: scenes[0]!.id, to: scenes.at(-1)!.id }, { sound: song, from: scenes[1]!.id }], rev, 'agent')
  const [a, b] = musicSpans(timeline)
  expect(a!.to).toBeCloseTo(layoutTimes(timeline)[1]!.start)
  expect(b!.from).toBeCloseTo(a!.to)
  expect(soundKey(timeline, { voices: {}, sounds: {} })).not.toBe(soundKey({ ...timeline, music: [] }, { voices: {}, sounds: {} }))
})

test('nhạc chủ kênh đặt thì agent không đổi được; hoàn tác được', async () => {
  const { music, rev, scenes } = await whole('owner')
  expect(music![0]).toMatchObject({ owner: true, volume: 0.35 })
  await expect(kit.timeline.setMusic(kit.slug, [], rev, 'agent')).rejects.toThrow('chủ kênh')
  const { owner, ...same } = music![0]!
  await expect(kit.timeline.setMusic(kit.slug, [{ ...same, volume: 1 }], rev, 'agent')).rejects.toThrow('chủ kênh')
  const more = await kit.timeline.setMusic(kit.slug, [same, { sound: song, from: scenes[1]!.id }], rev, 'agent')
  expect(more.timeline.music).toHaveLength(2)
  const back = await kit.timeline.undo(kit.slug, more.timeline.rev)
  expect(back.timeline.music).toEqual(music)
  const none = await kit.timeline.undo(kit.slug, back.timeline.rev)
  expect(none.timeline.music ?? []).toEqual([])
  expect((await kit.timeline.redo(kit.slug, none.timeline.rev)).timeline.music).toEqual(music)
})

test('sai bài, sai cảnh thì nói rõ', async () => {
  const { scenes, rev } = await cut()
  const [a, b] = [scenes[0]!.id, scenes[1]!.id]
  await expect(kit.timeline.setMusic(kit.slug, [{ sound: 'khong', from: a }], rev, 'agent')).rejects.toThrow('kho')
  await expect(kit.timeline.setMusic(kit.slug, [{ sound: song, from: 'x' }], rev, 'agent')).rejects.toThrow('cảnh')
  await expect(kit.timeline.setMusic(kit.slug, [{ sound: song, from: b, to: a }], rev, 'agent')).rejects.toThrow('trước')
})

test('phần ghi nguồn chỉ có những tiếng phải ghi, và nhắc trước khi xuất', async () => {
  expect((await kit.renders.credits(kit.slug)).text).toBe('')
  await whole()
  expect(await kit.renders.credits(kit.slug)).toEqual({ text: 'Nhạc và âm thanh:\n"Lén lút" Kevin MacLeod', sounds: ['Lén lút'] })
  expect((await kit.renders.check(kit.slug)).warnings.map((w) => w.message).join()).toContain('ghi nguồn')
  const about = { name: 'A', source: 'nơi B' }
  expect(creditOf({ ...about, license: 'CC0' })).toBe('')
  expect(creditOf({ ...about, license: 'CC-BY 3.0' })).toContain('nơi B')
  expect(creditOf({ ...about, license: 'https://creativecommons.org/publicdomain/zero/1.0/' })).toBe('')
})

test('bài to bài nhỏ được cân về cùng một mức', async () => {
  const add = async (level: number) => (await kit.sounds.add(sound([3, level], [3, 0]), { name: `Bài ${level}`, source: 'tự làm', license: 'CC0', kind: 'music' })).at(-1)!
  const [loud, soft] = [await add(0.8), await add(0.08)]
  // Kém nhau 10 lần là 20 dB. Quãng im lặng không tính.
  expect(loud.loudness! - soft.loudness!).toBeCloseTo(20, 0)
  const level = async (id: string) => {
    const { scenes, rev } = await cut()
    const { timeline } = await kit.timeline.setMusic(kit.slug, [{ sound: id, from: scenes[0]!.id, to: scenes.at(-1)!.id }], rev, 'owner')
    const { sounds, soundSeconds, soundLevels } = await kit.frames.assets(kit.slug)
    return soundParts(timeline, { voices: {}, sounds, soundSeconds, soundLevels })[0]!.gain(1.25)
  }
  expect((await level(soft.id)) / (await level(loud.id))).toBeCloseTo(10, 0)
})
