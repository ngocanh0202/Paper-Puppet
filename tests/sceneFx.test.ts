import { afterEach, beforeEach, expect, test } from 'vitest'
import { SceneInputSchema } from '../src/shared/episode.ts'
import { FX, FX_NAMES } from '../src/shared/fx.ts'
import { ClipPatchSchema, clipEnd, findOverlaps, forShort, sceneSeconds, type TimelineScene } from '../src/shared/timeline.ts'
import { dropScene, fitLines, moveLine, newScene } from '../src/web/script/drafts.ts'
import { addFx, duplicateClip, fxFields, moveClip, splitClip } from '../src/web/video/edits.ts'
import { scene, startApprovedKit, type EpisodeKit } from './episodeKit.ts'
import { sound } from './sounds.ts'

let kit: EpisodeKit
let beat: string
let ids: string[]
beforeEach(async () => {
  kit = await startApprovedKit()
  const b = (await kit.script.get(kit.slug))!.beats[0]!
  beat = b.id
  ids = b.lines.map((l) => l.id)
})
afterEach(() => kit.close())
const fx = (s: TimelineScene) => s.clips.filter((c) => c.track === 'fx')
const voiceOf = (s: TimelineScene, ref: string) => s.clips.find((c) => c.track === 'voice' && c.ref === ref)!
const build = async () => (await kit.timeline.build(kit.slug)).timeline
const propose = (...scenes: object[]) => kit.board.propose(kit.slug, beat, scenes.map((s) => SceneInputSchema.parse(s)))

test('hiệu ứng của cảnh thành khối tự động: chuyển cảnh ở đầu, dấu đi theo câu, mưa phủ hết cảnh', async () => {
  await propose(scene(ids, { fx: [{ name: 'lat-trang' }, { name: 'cham-hoi', lineId: ids[1] }, { name: 'mua' }] }))
  const [s] = (await build()).scenes
  const [flip, mark, rain] = fx(s!)
  expect(flip).toMatchObject({ ref: 'lat-trang', auto: true, start: 0, duration: FX['lat-trang'].seconds })
  expect(mark).toMatchObject({ ref: 'cham-hoi', start: voiceOf(s!, ids[1]!).start })
  expect(rain).toMatchObject({ ref: 'mua', start: 0, duration: expect.closeTo(sceneSeconds(s!)) })
  expect(findOverlaps((await build()))).toEqual([])
})

test('dấu đặt sau câu cuối vẫn hiện đủ lâu để kịp thấy', async () => {
  await propose(scene(ids, { fx: [{ name: 'cham-hoi', lineId: ids.at(-1), at: 'end' }] }))
  const [s] = (await build()).scenes
  const [mark] = fx(s!)
  expect(mark!.duration).toBeGreaterThanOrEqual(0.79)
  expect(clipEnd(mark!)).toBeLessThanOrEqual(sceneSeconds(s!) + 0.001)
})

test('đọc lại giọng thì hiệu ứng đi theo câu; cái chủ kênh đã xóa không quay lại', async () => {
  await propose(scene(ids, { fx: [{ name: 'cham-hoi', lineId: ids[1] }, { name: 'chop' }] }))
  let t = await build()
  const [mark, bolt] = fx(t.scenes[0]!)
  t = (await kit.timeline.edit(kit.slug, [{ sceneId: t.scenes[0]!.id, id: bolt!.id, remove: true }], t.rev, 'owner')).timeline
  await kit.voice.add(kit.slug, ids[0]!, sound([4, 0.5]), { source: 'upload', by: 'owner' })
  const [s] = (await build()).scenes
  expect(fx(s!)).toMatchObject([{ id: mark!.id, start: voiceOf(s!, ids[1]!).start }])
  expect(fx(s!)[0]!.start).toBeGreaterThan(4)
})

test('từ chối hiệu ứng đặt sai và nói rõ vì sao', async () => {
  await expect(propose(scene(ids, { fx: [{ name: 'mua', lineId: 'lạ' }] }))).rejects.toThrow('không thuộc cảnh')
  await expect(propose(scene(ids, { fx: [{ name: 'lat-trang' }, { name: 'xe-giay' }] }))).rejects.toThrow('một hiệu ứng chuyển cảnh')
  await expect(propose(scene(ids, { fx: [{ name: 'lat-trang', lineId: ids[0] }] }))).rejects.toThrow('đầu cảnh')
  await expect(propose(scene(ids, { fx: [{ name: 'cham-hoi', who: 'nguoi-la' }] }))).rejects.toThrow('nguoi-la')
  await expect(propose(scene(ids, { fx: (['mua', 'chop', 'khoi', 'la-roi', 'cham-hoi'] as const).map((name) => ({ name })) }))).rejects.toThrow('tối đa')
  expect(SceneInputSchema.safeParse(scene(ids, { fx: [{ name: 'nổ' as never }] })).success).toBe(false)
  await propose(scene(ids))
  const t = await build()
  const add = (ref?: string) => kit.timeline.edit(kit.slug, [{ sceneId: t.scenes[0]!.id, track: 'fx', set: { start: 0, duration: 1, ref } }], t.rev, 'agent')
  await expect(add('nổ')).rejects.toThrow('lat-trang')
  await expect(add()).rejects.toThrow('lat-trang')
})

test('chuyển cảnh luôn nằm ở đầu cảnh, dù bị kéo đi; hai cái trong một cảnh thì báo', async () => {
  await propose(scene(ids, { fx: [{ name: 'xe-giay' }] }))
  let t = await build()
  const patch = async (patches: object[]) => { t = (await kit.timeline.edit(kit.slug, patches.map((p) => ClipPatchSchema.parse(p)), t.rev, 'owner')).timeline }
  await patch(moveClip(t, fx(t.scenes[0]!)[0]!.id, 1))
  expect(fx(t.scenes[0]!)[0]!.start).toBe(0)
  await patch([{ sceneId: t.scenes[0]!.id, track: 'fx', set: { start: 1, duration: 1, ref: 'lo-tron' } }])
  expect(findOverlaps(t).map((o) => o.message).join()).toContain('chuyển cảnh')
})

test('short: cảnh mở đầu bỏ hiệu ứng chuyển cảnh, cảnh sau thì giữ; dấu của câu bị bỏ cũng bỏ', async () => {
  await propose(scene([ids[0]!], { fx: [{ name: 'chop' }] }), scene(ids.slice(1), { fx: [{ name: 'lat-trang' }, { name: 'cham-hoi', lineId: ids[1] }] }))
  const t = await build()
  expect(forShort(t, ids).scenes.map((s) => fx(s).map((c) => c.ref))).toEqual([['chop'], ['lat-trang', 'cham-hoi']])
  expect(forShort(t, [ids[1]!]).scenes.map((s) => fx(s).map((c) => c.ref))).toEqual([['cham-hoi']])
  if (ids[2]) expect(forShort(t, [ids[2]!]).scenes.map((s) => fx(s).map((c) => c.ref))).toEqual([[]])
})

test('trên trang: hiệu ứng theo câu sang cảnh khác, người không có ở cảnh mới thì thôi nhắm vào', () => {
  const s = (id: string, lineIds: string[], fx?: object[], actors: object[] = []) => ({ id, background: 'a', props: [], actors, lineIds, ...(fx && { fx }) }) as never
  const scenes = [s('1', ['a', 'b'], [{ name: 'lat-trang' }, { name: 'cham-hoi', lineId: 'b', who: 'linh' }], [{ character: 'linh' }]), s('2', ['c'])]
  expect(fitLines(moveLine(scenes, 0, 1), ['a', 'b', 'c']).map((x) => x.fx)).toEqual([[{ name: 'lat-trang' }], [{ name: 'cham-hoi', lineId: 'b' }]])
  expect(newScene(scenes, '3')[2]).not.toHaveProperty('fx')
  expect(fitLines(dropScene([s('0', []), ...scenes], '1'), ['a', 'b', 'c'])[0]!.fx).toEqual([{ name: 'cham-hoi', lineId: 'b' }])
})

test('thêm hiệu ứng vào đầu phát thì kèm tiếng hợp với nó, một lần hoàn tác bỏ cả hai', async () => {
  await propose(scene(ids))
  let t = await build()
  const boing = (await kit.sounds.add(sound([0.5, 0.5]), { name: 'Boing', source: 'x', license: 'CC0' })).at(-1)!
  const patches = addFx(t, 'cham-hoi', 0.5, [{ ...boing, id: 'pack-boing' }])
  expect(patches.map((p) => [p.track, p.set!.ref])).toEqual([['fx', 'cham-hoi'], ['sound', 'pack-boing']])
  expect(addFx(t, 'cham-hoi', 0.5, [])).toHaveLength(1)
  t = (await kit.timeline.edit(kit.slug, addFx(t, 'mua', 0, []), t.rev, 'owner')).timeline
  const rain = fx(t.scenes[0]!)[0]!
  expect(rain.duration).toBeCloseTo(sceneSeconds(t.scenes[0]!))
  t = (await kit.timeline.edit(kit.slug, splitClip(t, rain.id, 0.7).map((p) => ClipPatchSchema.parse(p)), t.rev, 'owner')).timeline
  expect(fx(t.scenes[0]!)).toHaveLength(2)
})

test('dấu và chuyển cảnh không cắt đôi được, chuyển cảnh không nhân bản được', async () => {
  await propose(scene(ids, { fx: [{ name: 'lat-trang' }, { name: 'cham-hoi' }] }))
  const t = await build()
  const [flip, mark] = fx(t.scenes[0]!)
  expect(() => splitClip(t, mark!.id, 0.5)).toThrow('Kéo mép')
  expect(() => duplicateClip(t, flip!.id)).toThrow('một hiệu ứng chuyển cảnh')
  expect(duplicateClip(t, mark!.id)[0]!.set!.start).toBeCloseTo(clipEnd(mark!))
})

test('mọi hiệu ứng có tên, lời chỉ dẫn và tiếng đi kèm nằm trong bộ tiếng của app', async () => {
  const pack: { slug: string }[] = (await import('../assets/sounds/pack.json', { with: { type: 'json' } })).default
  expect(FX_NAMES).toHaveLength(41)
  for (const name of FX_NAMES) {
    expect(FX[name].when.length, name).toBeGreaterThan(15)
    expect(pack.some((p) => `pack-${p.slug}` === FX[name].sound), name).toBe(true)
  }
})

const save = async (patches: object[]) => { const t = await build(); return (await kit.timeline.edit(kit.slug, patches.map((p) => ClipPatchSchema.parse(p)), t.rev, 'owner')).timeline }

test('short: dấu tự thêm nằm gọn trong câu bị cắt thì mất theo câu, không nhảy sang câu khác', async () => {
  await propose(scene(ids))
  let t = await build()
  const cutLine = voiceOf(t.scenes[0]!, ids[0]!)
  t = await save([{ sceneId: t.scenes[0]!.id, track: 'fx', set: { ref: 'cham-hoi', start: cutLine.start + 0.05, duration: Math.min(0.5, cutLine.duration - 0.1) } }])
  expect(fx(forShort(t, [ids[1]!]).scenes[0]!)).toEqual([])
  expect(fx(forShort(t, [ids[0]!]).scenes[0]!)).toHaveLength(1)
})

test('kéo chuyển cảnh sang phải không làm nó ngắn đi', async () => {
  await propose(scene(ids, { fx: [{ name: 'lat-trang' }] }))
  let t = await build()
  t = await save(moveClip(t, fx(t.scenes[0]!)[0]!.id, sceneSeconds(t.scenes[0]!) - 0.2))
  expect(fx(t.scenes[0]!)[0]).toMatchObject({ start: 0, duration: FX['lat-trang'].seconds })
})

test('nhân bản mưa đã phủ hết cảnh thì báo; dấu gần cuối cảnh thì bản sao không tràn ra ngoài', async () => {
  await propose(scene(ids, { fx: [{ name: 'mua' }, { name: 'cham-hoi' }] }))
  let t = await build()
  const [rain, mark] = fx(t.scenes[0]!)
  expect(() => duplicateClip(t, rain!.id)).toThrow('không còn chỗ')
  t = await save([{ sceneId: t.scenes[0]!.id, id: mark!.id, set: { start: sceneSeconds(t.scenes[0]!) - 2 } }])
  t = await save(duplicateClip(t, mark!.id))
  expect(findOverlaps(t)).toEqual([])
})

test('đổi kiểu rồi trả về tự động thì độ dài cũng về như cũ', async () => {
  await propose(scene(ids, { fx: [{ name: 'cham-hoi' }] }))
  let t = await build()
  const { id, duration } = fx(t.scenes[0]!)[0]!
  t = await save([{ sceneId: t.scenes[0]!.id, id, set: fxFields('mua', 4) }])
  expect(fx(t.scenes[0]!)[0]).toMatchObject({ ref: 'mua', fill: true })
  t = await save([{ sceneId: t.scenes[0]!.id, id, unlock: ['ref'] }])
  expect(fx(t.scenes[0]!)[0]).toMatchObject({ ref: 'cham-hoi', duration, locked: [] })
  expect(fx(t.scenes[0]!)[0]!.fill).toBeUndefined()
})

test('chủ kênh dồn câu hoặc bỏ cảnh thì không bị chặn vì quá số hiệu ứng; AI thì vẫn bị', async () => {
  const four = (['mua', 'chop', 'khoi', 'la-roi'] as const).map((name) => ({ name }))
  await propose(scene([ids[0]!], { fx: four }), scene(ids.slice(1), { fx: [{ name: 'cham-hoi', lineId: ids[1] }] }))
  const board = await kit.board.get(kit.slug)
  const { scenes } = board.beats[0]!.current!
  const after = await kit.board.editScenes(kit.slug, beat, fitLines(dropScene(scenes, scenes[1]!.id), ids), board.rev)
  expect(after.beats[0]!.current!.scenes[0]!.fx).toHaveLength(5)
})

test('đổi kiểu ở gần cuối cảnh thì không dài quá phần còn lại', () => {
  expect(fxFields('tia-sang', 0.7)).toEqual({ ref: 'tia-sang', duration: 0.7 })
  expect(fxFields('tia-sang', 9)).toEqual({ ref: 'tia-sang', duration: 3 })
})

test('hồi tưởng: chữ trên bảng và các năm đi vào timeline, hình quá khứ phủ hết cảnh', async () => {
  await propose(scene(ids, { fx: [{ name: 'lat-nam', text: '938-934' }, { name: 'giay-o' }, { name: 'bang-gio', text: ' 3 năm trước ' }] }))
  const [years, look, sign] = fx((await build()).scenes[0]!)
  expect(years).toMatchObject({ ref: 'lat-nam', start: 0, text: '938-934' })
  expect(look!.duration).toBeCloseTo(sceneSeconds((await build()).scenes[0]!))
  expect(look).not.toHaveProperty('text')
  expect(sign).toMatchObject({ ref: 'bang-gio', text: '3 năm trước' })
  await expect(propose(scene(ids, { fx: [{ name: 'mua', text: 'chữ' }] }))).rejects.toThrow('không có chữ')
  expect(SceneInputSchema.safeParse(scene(ids, { fx: [{ name: 'bang-gio', text: 'x'.repeat(41) }] })).success).toBe(false)
})

test('tiếng nền dài đi kèm chuyển cảnh thì dừng cùng lúc, không kéo cả phút', async () => {
  await propose(scene(ids))
  const t = await build()
  const wind = { id: FX['chay-giay'].sound, seconds: 30 } as never
  const [, cue] = addFx(t, 'chay-giay', 0, [wind])
  expect(cue!.set!.duration).toBeLessThan(4)
})
