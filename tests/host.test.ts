import { afterEach, beforeEach, expect, test } from 'vitest'
import { createApp } from '../src/server/app.ts'
import { mutate } from '../src/server/assets.ts'
import { EpisodeSchema, NARRATOR, hostScenes, type Line } from '../src/shared/episode.ts'
import { CHANNEL } from './kit.ts'
import { angle, scene, soldier, startEpisodeKit, type EpisodeKit } from './episodeKit.ts'

const HOST = 'linh-quen'
let kit: EpisodeKit
beforeEach(async () => { kit = await startEpisodeKit() })
afterEach(() => kit.close())
const start = async () => kit.script.start(kit.slug, 'g1', {}, (await kit.research.get(kit.slug)).rev)
const say = (speaker: string, text: string): Omit<Line, 'id'> => ({ kind: speaker === NARRATOR ? 'narration' : 'dialogue', speaker, text, invented: true })
/** Viết, duyệt lời một ý rồi chia thành một cảnh có những người này. */
async function stage(lines: Omit<Line, 'id'>[], characters: string[]) {
  const { slug } = kit
  const id = (await start()).beats[0]!.id
  let s = await kit.script.propose(slug, id, { stagings: [{ situation: 'a', conflict: 'b', punchline: 'c', lines }], cast: [soldier] })
  s = await kit.script.choose(slug, id, s.beats[0]!.stagings[0]!.id, {}, s.rev)
  s = await kit.script.approve(slug, id, true, s.rev)
  await kit.board.propose(slug, id, [scene(s.beats[0]!.lines.map((l) => l.id), { actors: characters.map((character, i) => ({ character, expression: 'so', position: (['left', 'right'] as const)[i]! })) })])
  return (await kit.timeline.build(slug)).timeline.scenes[0]!
}

test('kênh có sẵn một nhân vật cố định; đổi tên thì slug đổi theo, bỏ được', async () => {
  let p = await kit.profiles.get(CHANNEL)
  expect(p.host).toMatchObject({ slug: HOST, name: 'Lính Quèn' })
  p = await kit.profiles.save(CHANNEL, { host: { ...p.host!, name: ' Tèo ', personality: 'hay cãi' } }, p.rev)
  expect(p.host).toMatchObject({ slug: 'teo', name: 'Tèo', personality: 'hay cãi' })
  await expect(kit.profiles.save(CHANNEL, { host: { ...p.host!, name: ' ' } }, p.rev)).rejects.toThrow(/tên/)
  await expect(kit.profiles.save(CHANNEL, { host: { ...p.host!, description: '' } }, p.rev)).rejects.toThrow(/ngoại hình/)
  await expect(kit.profiles.save(CHANNEL, { host: { ...p.host!, name: 'Người dẫn chuyện' } }, p.rev)).rejects.toThrow(/tên khác/)
  expect((await kit.profiles.save(CHANNEL, { host: null }, p.rev)).host).toBeNull()
})

test('góc kể phải nói nhân vật của kênh đóng vai gì; kênh không có nhân vật thì thôi', async () => {
  const { role, ...plain } = angle('g9')
  await expect(kit.research.add(kit.slug, { angles: [plain] })).rejects.toThrow(/Lính Quèn.*role/)
  const p = await kit.profiles.get(CHANNEL)
  await kit.profiles.save(CHANNEL, { host: null }, p.rev)
  await kit.research.add(kit.slug, { angles: [plain] })
})

test('kịch bản mở ra đã có nhân vật của kênh; kịch bản cũ thì được thêm khi viết tiếp', async () => {
  const s = await start()
  expect(s.cast).toMatchObject([{ slug: NARRATOR }, { slug: HOST, name: 'Lính Quèn', description: expect.stringMatching(/soldier/) }])
  expect(s.host).toBe(HOST)
  const p = await kit.profiles.get(CHANNEL)
  await kit.profiles.save(CHANNEL, { host: { ...p.host!, name: 'Tèo' } }, p.rev)
  const next = await kit.script.propose(kit.slug, s.beats[0]!.id, { stagings: [{ situation: 'a', conflict: 'b', punchline: 'c', lines: [say('teo', 'Ơ kìa.')] }] })
  expect(next.cast.map((c) => c.slug)).toContain('teo')
})

test('đứng trong cảnh thì lời kể là do nhân vật của kênh nói, mặt nhìn khán giả; phụ đề không ghi tên', async () => {
  const { clips } = await stage([say(NARRATOR, 'Nước rút.'), say('linh-nam-han', 'Sếp ơi.')], [HOST, 'linh-nam-han'])
  expect(clips.filter((c) => c.track === 'voice').map((c) => c.speaker)).toEqual([HOST, 'linh-nam-han'])
  expect(clips.filter((c) => c.track === 'caption')[0]).not.toHaveProperty('speaker')
  expect(clips.find((c) => c.track === 'actor' && c.ref === HOST)).not.toHaveProperty('face')
})

test('chỉ nói chuyện với người trong truyện thì quay sang họ; không có mặt thì lời kể vẫn là giọng ngoài hình', async () => {
  const talk = await stage([say(HOST, 'Cho tôi về.'), say('linh-nam-han', 'Không.')], [HOST, 'linh-nam-han'])
  expect(talk.clips.find((c) => c.track === 'actor' && c.ref === HOST)).toMatchObject({ face: 'phai' })
})

test('vắng mặt trong cảnh thì lời kể vẫn là giọng ngoài hình', async () => {
  const { clips } = await stage([say(NARRATOR, 'Nước rút.')], ['linh-nam-han'])
  expect(clips.find((c) => c.track === 'voice')!.speaker).toBe(NARRATOR)
})

test('đếm phần lời kể và số cảnh có mặt, để biết tập nào chỉ đang thuật lại', async () => {
  await stage([say(NARRATOR, 'Một hai ba bốn.'), say(HOST, 'Một hai ba bốn.')], ['linh-nam-han'])
  const s = (await kit.script.get(kit.slug))!
  expect(s.narrated).toBeCloseTo(0.5)
  expect(hostScenes(await kit.board.get(kit.slug), HOST)).toEqual({ with: 0, all: 1 })
  await kit.auto.set(kit.slug, true)
  const { report } = await kit.auto.finish(kit.slug, 'x', 'thử')
  expect(report!.check.join()).toMatch(/Lính Quèn chưa xuất hiện trong cảnh nào/)
})

test('chen nhân vật của kênh vào ý đã viết: câu giữ nguyên thì giữ id, nên giọng và cảnh của nó còn dùng được', async () => {
  const { slug } = kit
  const id = (await start()).beats[0]!.id
  const old = [say(NARRATOR, 'Nước rút.'), say('linh-nam-han', 'Dạ.'), say('linh-nam-han', 'Dạ.')]
  const put = async (lines: Omit<Line, 'id'>[]) => {
    let s = await kit.script.propose(slug, id, { stagings: [{ situation: 'a', conflict: 'b', punchline: 'c', lines }], cast: [soldier] })
    s = await kit.script.choose(slug, id, s.beats[0]!.stagings.at(-1)!.id, { discardEdits: true }, s.rev)
    return s.beats[0]!.lines
  }
  const before = await put(old)
  const after = await put([old[0]!, say(HOST, 'Để tôi về báo.'), old[1]!, old[2]!, say('linh-nam-han', 'Dạ.'), say(NARRATOR, 'Nước rút!')])
  expect([after[0], after[2], after[3]].map((l) => l!.id)).toEqual(before.map((l) => l.id))
  expect(new Set(after.map((l) => l.id)).size).toBe(6)
})

test('ý đã đủ 12 cảnh vẫn còn chỗ chen cảnh của nhân vật của kênh, tối đa 40', async () => {
  await stage(Array.from({ length: 40 }, (_, i) => say('linh-nam-han', `Câu ${i}.`)), ['linh-nam-han'])
  const beat = (await kit.script.get(kit.slug))!.beats[0]!
  const ids = beat.lines.map((l) => l.id)
  const split = (n: number) => Array.from({ length: n }, (_, i) => scene(i < n - 1 ? [ids[i]!] : ids.slice(i)))
  await kit.board.propose(kit.slug, beat.id, split(40))
  await expect(kit.board.propose(kit.slug, beat.id, [...split(40), scene([])])).rejects.toThrow(/40 cảnh/)
})

test('tập có người xem trang: hồ sơ và vai đi kèm dữ liệu tập', async () => {
  const app = createApp(kit)
  await start()
  const d = (await app.inject(`/api/episodes/${kit.slug}`)).json()
  expect(d.script).toMatchObject({ host: HOST, narrated: 0 })
  expect(d.research.angles[0].role).toMatch(/\S/)
  await app.close()
})

test('hồ sơ đã lưu từ bản trước khi có nhân vật thì tự có; đã tắt thì vẫn tắt', async () => {
  const { host, rev, ...old } = await kit.profiles.get(CHANNEL)
  await kit.store.write(`channels/${CHANNEL}/profile.json`, { rev: 0, ...old, voice: 'Cũ' }, 0)
  const p = await kit.profiles.get(CHANNEL)
  expect(p).toMatchObject({ voice: 'Cũ', host: { slug: HOST } })
  const off = await kit.profiles.save(CHANNEL, { host: null }, p.rev)
  expect((await kit.profiles.save(CHANNEL, { voice: 'Mới' }, off.rev)).host).toBeNull()
  expect((await kit.profiles.get(CHANNEL)).host).toBeNull()
})

test('tập mang theo nhân vật kênh và nhịp nghỉ của máy khác: không theo hồ sơ kênh ở máy này', async () => {
  const { slug } = kit
  const scene = await stage([say(NARRATOR, 'Mở đầu.'), say(HOST, 'Khổ thân tôi.')], [HOST, soldier.slug])
  expect(scene.clips.find((c) => c.track === 'voice')!.speaker).toBe(HOST)
  const before = (await kit.timeline.get(slug))!
  const p = await kit.profiles.get(CHANNEL)
  await mutate(kit.store, `episodes/${slug}/episode.json`, EpisodeSchema, (e) => void (e.made = { host: p.host!, secondsPerWord: p.secondsPerWord, pauseSeconds: p.pauseSeconds }))
  await kit.profiles.save(CHANNEL, { host: null, pauseSeconds: 2, secondsPerWord: 1 }, p.rev)
  expect(await kit.script.get(slug)).toMatchObject({ host: HOST, pauseSeconds: p.pauseSeconds })
  expect(await kit.timeline.get(slug)).toEqual(before)
  const plain = await kit.episodes.create(CHANNEL, { title: 'Khác', topic: 'x' })
  expect(await kit.profiles.of(plain)).toMatchObject({ host: null, pauseSeconds: 2 })
})
