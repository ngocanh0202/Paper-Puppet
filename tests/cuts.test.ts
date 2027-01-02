import { afterEach, beforeEach, expect, test } from 'vitest'
import { cameraAt } from '../src/shared/camera.ts'
import { checkStaging } from '../src/shared/staging.ts'
import { longTakes, stillParts } from '../src/shared/watch.ts'
import { forShort } from '../src/shared/timeline.ts'
import { NARRATOR } from '../src/shared/episode.ts'
import { dropScene, fitLines, moveLine, tidy } from '../src/web/script/drafts.ts'
import { scene, soldier, startEpisodeKit, type EpisodeKit } from './episodeKit.ts'

let kit: EpisodeKit
let beat: string
let ids: string[]
beforeEach(async () => {
  kit = await startEpisodeKit()
  let s = await kit.script.start(kit.slug, 'g1', {}, (await kit.research.get(kit.slug)).rev)
  beat = s.beats[0]!.id
  const talk = (speaker: string, text: string) => ({ kind: 'dialogue' as const, speaker, text, invented: true })
  s = await kit.script.propose(kit.slug, beat, { cast: [soldier, { slug: 'hoang-thao', name: 'Hoằng Tháo', description: 'a prince' }], stagings: [{ situation: 'a', conflict: 'b', punchline: 'c', lines: [
    talk('linh-nam-han', 'Dạ thưa sếp, nước hình như đang rút rồi ạ, em nhìn mà em sợ quá.'), talk('hoang-thao', 'Rút thì kệ nó, mày cứ chèo tiếp cho tao, chậm nữa là tao trừ lương.'), talk('linh-nam-han', 'Nhưng mà cọc nó đang nhô lên kia kìa sếp ơi, nhọn lắm ạ.'),
  ] }] })
  s = await kit.script.choose(kit.slug, beat, s.beats[0]!.stagings[0]!.id, {}, s.rev)
  s = await kit.script.approve(kit.slug, beat, true, s.rev)
  ids = s.beats[0]!.lines.map((l) => l.id)
})
afterEach(() => kit.close())

const two = (cuts?: object[]) => ({ ...scene(ids, { props: ['Cọc gỗ'], actors: [{ character: 'linh-nam-han', expression: 'so', position: 'left' }, { character: 'hoang-thao', expression: 'venh-vao', position: 'right' }], shot: { size: 'trung' } }), ...(cuts && { cuts }) }) as never
const wide = { images: { get: () => undefined }, width: 1280, height: 720 }
const build = async (cuts?: object[]) => { await kit.board.propose(kit.slug, beat, [two(cuts)]); return (await kit.timeline.build(kit.slug)).timeline }

test('cắt đúng lúc câu bắt đầu, nhìn người đang nói hoặc người được chỉ', async () => {
  const t = await build([{ lineId: ids[1], size: 'can' }, { lineId: ids[1], at: 'end', size: 'can', who: 'linh-nam-han' }])
  const [s] = t.scenes
  const cameras = s!.clips.filter((c) => c.track === 'camera')
  const voice = s!.clips.find((c) => c.track === 'voice' && c.ref === ids[1])!
  expect(cameras.map((c) => [c.start, c.who])).toEqual([[0, undefined], [voice.start, 'hoang-thao'], [voice.start + voice.duration, 'linh-nam-han']])
  const view = (at: number) => cameraAt(s!, wide, at)
  expect(view(voice.start - 0.05).zoom).toBeLessThan(view(voice.start + 0.05).zoom)
  expect(view(voice.start + 0.05).x).toBeGreaterThan(0.5)
  expect(view(voice.start + voice.duration + 0.05).x).toBeLessThan(0.5)
  expect(longTakes(t)).toEqual([])
})

test('đọc lại câu trước dài hơn thì chỗ cắt dời theo; short bỏ câu nào thì bỏ chỗ cắt của câu đó', async () => {
  const t = await build([{ lineId: ids[1], size: 'can' }, { lineId: ids[2], size: 'can' }])
  const [first, , third] = ids
  const short = forShort(t, [first!, third!])
  const cameras = short.scenes[0]!.clips.filter((c) => c.track === 'camera')
  expect(cameras.map((c) => c.who)).toEqual([undefined, 'linh-nam-han'])
  expect(cameras[1]!.start).toBeCloseTo(short.scenes[0]!.clips.find((c) => c.track === 'voice' && c.ref === third)!.start)
})

test('cảnh không có cuts thì timeline y như trước', async () => {
  const t = await build()
  expect(t.scenes[0]!.clips.filter((c) => c.track === 'camera')).toHaveLength(1)
})

test.each([
  ['câu lạ', () => [{ lineId: 'khong-co', size: 'can' }], 'không thuộc cảnh'],
  ['người vắng mặt', () => [{ lineId: ids[1], size: 'can', who: NARRATOR }], 'không có trong cảnh'],
  ['trùng chỗ', () => [{ lineId: ids[1], size: 'can' }, { lineId: ids[1], size: 'trung' }], 'hai lần'],
  ['cuối câu cuối', () => [{ lineId: ids[2], at: 'end', size: 'can' }], 'cảnh mới'],
  ['qua vai nhìn đồ vật', () => [{ lineId: ids[1], size: 'qua-vai', who: 'Cọc gỗ' }], 'Qua vai'],
])('chỗ cắt sai thì nói rõ: %s', async (_, cuts, message) => {
  await expect(kit.board.propose(kit.slug, beat, [two(cuts())])).rejects.toThrow(message)
})

test('đối đáp dài mà không cắt lần nào thì nhắc trước khi xuất', async () => {
  const t = await build()
  expect(longTakes(t)).toMatchObject([{ sceneId: t.scenes[0]!.id, start: 0 }])
  expect((await kit.renders.check(kit.slug)).warnings.map((w) => w.message).join('\n')).toContain('giữ nguyên một khung hình')
})

test('cắt khung hình cũng là hình có đổi', () => {
  const base = { effects: [], auto: true, locked: [], kept: [] }
  const line = { ...base, id: 'v', track: 'voice' as const, ref: 'l', start: 0, duration: 4, speaker: NARRATOR }
  const cam = (id: string, start: number) => ({ ...base, id, track: 'camera' as const, start, duration: 4 - start, shot: { size: 'can' as const, move: 'yen' as const } })
  const film = (...clips: object[]) => ({ rev: 1, basis: '', pause: 0, scenes: [{ id: 's', beatId: 'b', tail: 0, clips: [line, ...clips], removed: [], locked: [], kept: [] }] }) as never
  expect(stillParts(film(cam('a', 0)))).toHaveLength(1)
  expect(stillParts(film(cam('a', 0), cam('b', 2)))).toEqual([])
})

test('sửa cảnh trên trang: chỗ cắt đi theo câu, và không trỏ tới người hay câu đã bỏ', () => {
  const s = (id: string, lineIds: string[], cuts?: object[], extra = {}) => ({ id, background: 'a', props: [], actors: [{ character: 'x', expression: 'so', position: 'left' }, { character: 'y', expression: 'so', position: 'right' }], lineIds, ...(cuts && { cuts }), ...extra }) as never
  const one = [s('1', ['a', 'b'], [{ lineId: 'a', at: 'end', size: 'can', who: 'y' }, { lineId: 'b', size: 'can', who: 'x' }]), s('2', ['c'])]
  const moved = fitLines(moveLine(one, 0, 1), ['a', 'b', 'c'])
  // Câu a giờ là câu cuối của cảnh 1 nên chỗ cắt sau nó không còn nghĩa.
  expect(moved.map((x) => x.cuts)).toEqual([undefined, [{ lineId: 'b', size: 'can', who: 'x' }]])
  expect(fitLines(dropScene(one, '1'), ['a', 'b', 'c'])[0]!.cuts).toHaveLength(2)
  expect(tidy(s('1', ['a', 'b'], [{ lineId: 'b', size: 'qua-vai', who: 'y' }], { actors: [{ character: 'x', expression: 'so', position: 'left' }] })).cuts).toEqual([{ lineId: 'b', size: 'can' }])
})

const pair = (lines: string[], heads?: { lineId: string; look: 'trai' | 'thang' | 'phai' }[]) => scene(lines, { props: ['Cọc gỗ'], actors: [{ character: 'linh-nam-han', expression: 'so', position: 'left', ...(heads && { heads }) }, { character: 'hoang-thao', expression: 'venh-vao', position: 'right' }] }) as never
test('đầu quay theo cảnh dặn; cảnh sau nhớ ai vừa nói', async () => {
  await kit.board.propose(kit.slug, beat, [pair([ids[0]!], [{ lineId: ids[0]!, look: 'thang' }]), pair(ids.slice(1))])
  const [a, b] = (await kit.timeline.build(kit.slug)).timeline.scenes
  const who = (s: typeof a, ref: string) => s!.clips.find((c) => c.track === 'actor' && c.ref === ref)!
  expect(who(a, 'linh-nam-han').faces).toMatchObject([{ turn: 'thang', head: true }])
  expect(who(b, 'hoang-thao').attends).toEqual({ last: 'linh-nam-han' })
})
test('quay đầu ở câu không thuộc cảnh thì báo rõ', async () => {
  await expect(kit.board.propose(kit.slug, beat, [pair(ids, [{ lineId: 'khong-co', look: 'trai' }])])).rejects.toThrow(/quay đầu.*không thuộc cảnh/)
})
test('trên trang, chuyển câu đi thì lần quay đầu của câu đó mất theo', () => {
  const s = { id: 's', ...(pair(ids, [{ lineId: ids[0]!, look: 'trai' }]) as object) } as never
  const [first] = fitLines([s], ids.slice(1))
  expect(first!.actors[0]!.heads).toBeUndefined()
})

const tall = { ...wide, width: 720, height: 1280 }
test('kéo ra để lộ: nối liền khung ngay trước, nửa giây là tới cỡ mới rồi đứng yên, cả khung ngang lẫn dọc', async () => {
  const t = await build([{ lineId: ids[1], size: 'can' }, { lineId: ids[1], part: 0.5, size: 'toan', move: 'lo-ra' }])
  const [s] = t.scenes
  const pull = s!.clips.findLast((c) => c.track === 'camera')!
  expect(pull.shot).toEqual({ size: 'toan', move: 'lo-ra' })
  for (const screen of [wide, tall]) {
    const view = (after: number) => cameraAt(s!, screen, pull.start + after)
    const [before, first] = [view(-0.001), view(0)]
    expect([first.x, first.y, first.zoom]).toEqual([before.x, before.y, before.zoom].map((n) => expect.closeTo(n, 2)))
    expect(view(0.25).zoom).toBeLessThan(first.zoom)
    expect(view(0.5)).toEqual(cameraAt({ ...s!, clips: s!.clips.map((c) => (c === pull ? { ...c, shot: { size: 'toan', move: 'yen' } } : c)) }, screen, pull.start + 0.5))
    expect(view(0.5).zoom).toBe(1)
    expect(view(1.5)).toEqual(view(0.5))
    // Nền không hở mép lúc nào.
    for (let x = 0; x < 0.6; x += 0.05) { const v = view(x); expect(0.5 - Math.abs(v.y - 0.5)).toBeGreaterThanOrEqual(0.5 / v.zoom - 1e-9) }
  }
  // Chỉ nửa giây đó là chuyển động.
  expect(longTakes(t).length + stillParts(t).length).toBe(longTakes(await build([{ lineId: ids[1], size: 'can' }, { lineId: ids[1], part: 0.5, size: 'toan' }])).length)
})

test('kéo ra ở khung đầu cảnh: giữ cận mặt một giây rồi mới kéo', async () => {
  await kit.board.propose(kit.slug, beat, [{ ...(two() as object), shot: { size: 'toan', move: 'lo-ra', who: 'hoang-thao' } } as never])
  const [s] = (await kit.timeline.build(kit.slug)).timeline.scenes
  const view = (t: number) => cameraAt(s!, wide, t)
  expect(view(0).zoom).toBeGreaterThan(2)
  expect(view(0).x).toBeGreaterThan(0.5)
  expect(view(0.9)).toEqual(view(0))
  expect(view(1.6).zoom).toBe(1)
})

test('chỉ kéo ra chứ không kéo vào; không lộ thêm gì hay dùng quá nhiều thì nhắc', async () => {
  const send = (scene: object) => kit.board.propose(kit.slug, beat, [scene as never])
  await expect(build([{ lineId: ids[1], size: 'can', move: 'lo-ra' }])).rejects.toThrow('rộng hơn')
  await expect(build([{ lineId: ids[1], size: 'toan' }, { lineId: ids[2], size: 'toan', move: 'lo-ra' }])).rejects.toThrow('rộng hơn')
  await expect(send({ ...(two() as object), shot: { size: 'can', move: 'lo-ra', who: 'hoang-thao' } })).rejects.toThrow('rộng hơn')
  await send(two([{ lineId: ids[1], size: 'can' }, { lineId: ids[2], size: 'trung', move: 'lo-ra' }]))
  // Trên trang đổi cỡ làm nó hết rộng hơn thì thành cắt thường, không báo lỗi.
  const [saved] = (await kit.board.get(kit.slug)).beats[0]!.current!.scenes
  expect(tidy({ ...saved!, cuts: [{ lineId: ids[1]!, size: 'toan' }, { lineId: ids[2]!, size: 'trung', move: 'lo-ra' }] }).cuts).toEqual([{ lineId: ids[1], size: 'toan' }, { lineId: ids[2], size: 'trung' }])
  expect(tidy(saved!).cuts![1]!.move).toBe('lo-ra')
  const script = (await kit.script.get(kit.slug))!
  const kinds = (...scenes: object[]) => checkStaging(script, [{ beatId: beat, scenes: scenes as never }]).map((i) => i.kind)
  const pulled = { ...(two([{ lineId: ids[1], size: 'can' }, { lineId: ids[2], size: 'toan', move: 'lo-ra' }]) as object), id: 'a' }
  expect(kinds(pulled)).not.toContain('reveal')
  expect(kinds({ ...pulled, props: [], actors: [scene(ids).actors[0]] })).toContain('reveal')
  expect(kinds(pulled, pulled, pulled)).not.toContain('pulls')
  expect(kinds(pulled, pulled, pulled, pulled)).toContain('pulls')
})

test('lia sang: trượt liền từ khung ngay trước tới món đồ rồi đứng yên, không hở mép nền', async () => {
  const cut = { lineId: ids[2], part: 0.5, size: 'can', who: 'Cọc gỗ' }
  const t = await build([{ lineId: ids[2], size: 'can' }, { ...cut, move: 'lia-sang' }])
  const [s] = t.scenes
  const sweep = s!.clips.findLast((c) => c.track === 'camera')!
  expect(sweep.shot).toEqual({ size: 'can', move: 'lia-sang' })
  for (const screen of [wide, tall]) {
    const view = (after: number) => cameraAt(s!, screen, sweep.start + after)
    const [before, first, half, end] = [view(-0.001), view(0), view(0.45), view(0.9)]
    expect([first.x, first.y, first.zoom]).toEqual([before.x, before.y, before.zoom].map((n) => expect.closeTo(n, 2)))
    const far = Math.hypot(end.x - first.x, end.y - first.y)
    expect(far).toBeGreaterThan(0.02)
    // Giữa đường thì ở giữa hai khung: đây là lia, không phải cắt.
    expect(Math.hypot(half.x - first.x, half.y - first.y)).toBeGreaterThan(far * 0.2)
    expect(Math.hypot(half.x - first.x, half.y - first.y)).toBeLessThan(far * 0.8)
    expect(end).toEqual(cameraAt({ ...s!, clips: s!.clips.map((c) => (c === sweep ? { ...c, shot: { size: 'can', move: 'yen' } } : c)) }, screen, sweep.start + 0.9))
    expect(view(1.2)).toEqual(end)
    for (let x = 0; x < 1; x += 0.05) { const v = view(x); expect(0.5 - Math.abs(v.y - 0.5)).toBeGreaterThanOrEqual(0.5 / v.zoom - 1e-9) }
  }
  // Chỉ lúc lia là động, nên khung đứng lâu sau đó vẫn bị tính.
  const still = await build([{ lineId: ids[2], size: 'can' }, cut])
  expect(longTakes(t).length).toBe(longTakes(still).length)
})

test('lia sang cần một khung ở trước, không lia từ hay tới khung qua vai; đặt nhầm trên trang thì thành cắt thường', async () => {
  const move = 'lia-sang'
  await expect(build([{ lineId: ids[0], size: 'can', move }])).rejects.toThrow('khung ở trước')
  await expect(build([{ lineId: ids[1], size: 'qua-vai', who: 'hoang-thao' }, { lineId: ids[2], size: 'can', move }])).rejects.toThrow('qua vai')
  await expect(kit.board.propose(kit.slug, beat, [{ ...(two() as object), shot: { size: 'toan', move } } as never])).rejects.toThrow('cuts')
  await build([{ lineId: ids[1], size: 'can', move }])
  const [saved] = (await kit.board.get(kit.slug)).beats[0]!.current!.scenes
  expect(tidy(saved!).cuts![0]!.move).toBe(move)
  expect(tidy({ ...saved!, cuts: [{ lineId: ids[0]!, size: 'can', move }] }).cuts).toEqual([{ lineId: ids[0], size: 'can' }])
})
