import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import sharp from 'sharp'
import { cameraAt } from '../src/shared/camera.ts'
import { imageKeys, puppetKey } from '../src/shared/draw.ts'
import { forShort, type Clip } from '../src/shared/timeline.ts'
import { createApp } from '../src/server/app.ts'
import { PAPER_STYLE } from '../src/server/styles.ts'
import { splitClip } from '../src/web/video/edits.ts'
import { scene, staging, startApprovedKit, type EpisodeKit } from './episodeKit.ts'
import { CHANNEL } from './kit.ts'

vi.setConfig({ testTimeout: 60_000 })
let kit: EpisodeKit
beforeEach(async () => { kit = await startApprovedKit() })
afterEach(() => kit.close())

const WAVE = [{ at: 0 }, { at: 0.4, right: { shoulder: 150, elbow: 0, hand: 'xoe' } }, { at: 0.8 }]
/** Một cảnh có một người lắp từ bộ khung, đã duyệt biểu cảm, và là người nói mọi câu. */
async function stage(actor: object = {}) {
  await kit.styles.seedPaper(CHANNEL)
  await kit.styles.lock(CHANNEL, PAPER_STYLE, {})
  const [beat] = (await kit.script.get(kit.slug))!.beats
  await kit.script.propose(kit.slug, beat!.id, { stagings: [staging()], cast: [] })
  let c = (await kit.characters.list()).find((x) => x.slug === 'linh-nam-han') ?? await kit.characters.create(CHANNEL, { name: 'Lính Nam Hán', description: 'a scared soldier' })
  const { asset } = await kit.characters.addPaper(c.slug, { recipe: { armLeft: 'buong', armRight: 'buong', holdLeft: 'khong', holdRight: 'khong' } })
  c = await kit.characters.chooseBase(c.slug, asset.id, (await kit.characters.get(c.slug)).rev)
  await kit.characters.generateExpression(c.slug, 'so', {})
  c = await kit.characters.get(c.slug)
  await kit.characters.review(c.slug, { expression: 'so', index: 0 }, 'approved', undefined, c.rev)
  const lineIds = beat!.lines.map((l) => l.id)
  const act = async (more: object) => {
    const actors = [{ character: 'linh-nam-han', expression: 'so', position: 'center' as const, ...more }]
    await kit.board.editScenes(kit.slug, beat!.id, [{ ...scene(lineIds), id: 's1', actors } as never], (await kit.board.get(kit.slug)).rev)
    const view = await kit.timeline.build(kit.slug)
    return { view, scene: view.timeline.scenes[0]!, clip: view.timeline.scenes[0]!.clips.find((x) => x.track === 'actor')! }
  }
  await kit.board.propose(kit.slug, beat!.id, [scene(lineIds, { actors: [{ character: 'linh-nam-han', expression: 'so', position: 'center' }] })])
  return { act, beat: beat!, first: await act(actor) }
}

test('cử chỉ tự tạo: chờ duyệt rồi mới chọn được; sửa, bỏ được; cảnh cũ còn dùng thì vẫn tra ra', async () => {
  const { gesture, image } = await kit.gestures.add({ name: 'Giơ tay phát biểu', frames: WAVE })
  expect(gesture).toMatchObject({ id: 'gesture-gio-tay-phat-bieu', status: 'pending', frames: WAVE })
  expect((await sharp(Buffer.from(image, 'base64')).metadata()).width).toBeGreaterThan(1000)
  expect(await kit.gestures.usable()).not.toHaveProperty(gesture.id)
  const { rev } = await kit.gestures.view()
  await kit.gestures.review(gesture.id, 'approved', rev)
  await expect(kit.gestures.review(gesture.id, 'rejected', rev)).rejects.toThrow(/thay đổi/)
  await kit.gestures.edit(gesture.id, { loop: true }, (await kit.gestures.view()).rev)
  expect((await kit.gestures.usable())[gesture.id]).toEqual({ name: 'Giơ tay phát biểu', loop: true })
  await kit.gestures.edit(gesture.id, { loop: false, name: 'Xin phát biểu' }, (await kit.gestures.view()).rev)
  expect((await kit.gestures.view()).gestures[0]).toEqual({ ...gesture, name: 'Xin phát biểu', status: 'approved' })
  await expect(kit.gestures.add({ name: 'vẫy chào', frames: WAVE })).rejects.toThrow(/đã có/)
  await expect(kit.gestures.edit('vay', { name: 'x' }, (await kit.gestures.view()).rev)).rejects.toThrow(/có sẵn không sửa/)
  await kit.gestures.remove(gesture.id, (await kit.gestures.view()).rev)
  expect((await kit.gestures.view()).gestures).toEqual([])
  expect((await kit.gestures.all())[gesture.id]).toEqual({ frames: WAVE })
})

test('người đang nói tự khua tay; cảnh chọn cử chỉ thì thêm vào lúc họ mở lời; chọn đứng yên thì thôi', async () => {
  const { act, beat, first } = await stage()
  const voices = first.scene.clips.filter((c) => c.track === 'voice' && c.speaker === 'linh-nam-han')
  expect((first.clip.gestures ?? []).map((g) => g.id)).toEqual(voices.map(() => 'noi'))
  const wave = await act({ gesture: 'vay' })
  expect(wave.clip.gestures!.at(-1)).toMatchObject({ id: 'vay', duration: 0 })
  expect((await act({ gesture: 'khong' })).clip.gestures).toBeUndefined()
  await expect(act({ gesture: 'mua' })).rejects.toThrow(/cử chỉ "mua".*khong.*vay/i)
  // Chủ kênh tự chỉnh rồi thì dựng lại không đè.
  const { view, clip } = await act({ gesture: 'vay' })
  const mine = [{ id: 'chi-tay', start: 1, duration: 2 }]
  const edited = await kit.timeline.edit(kit.slug, [{ sceneId: 's1', id: clip.id, set: { gestures: mine } }], view.timeline.rev, 'owner')
  await expect(kit.timeline.edit(kit.slug, [{ sceneId: 's1', id: clip.id, set: { gestures: [] } }], edited.timeline.rev, 'agent')).rejects.toThrow(/chủ kênh đã tự chỉnh/)
  await expect(kit.timeline.edit(kit.slug, [{ sceneId: 's1', id: clip.id, set: { gestures: [{ id: 'mua', start: 0, duration: 0 }] } }], edited.timeline.rev, 'owner')).rejects.toThrow(/cử chỉ "mua"/i)
  expect((await act({ gesture: 'vay' })).clip.gestures).toEqual(mine)
  const back = await kit.timeline.edit(kit.slug, [{ sceneId: 's1', id: clip.id, unlock: ['gestures'] }], (await kit.timeline.get(kit.slug))!.timeline.rev, 'owner')
  expect(back.timeline.scenes[0]!.clips.find((c) => c.id === clip.id)!.gestures!.at(-1)!.id).toBe('vay')
  expect(beat.lines.length).toBeGreaterThan(0)
})

test('bộ rối vẽ khi cần và dùng lại; tay giơ lên trong khung hình; tắt cử chỉ thì y như hình liền', async () => {
  const { act } = await stage()
  const { view, clip } = await act({ gesture: 'khong' })
  const shot = async (at: number) => sharp(await kit.frames.snapshot(kit.slug, { at, width: 640 })).raw().toBuffer({ resolveWithObject: true })
  const still = await shot(1.2)
  const rest = await kit.timeline.edit(kit.slug, [{ sceneId: 's1', id: clip.id, set: { gestures: [{ id: 'vo', start: 30, duration: 1 }] } }], view.timeline.rev, 'owner')
  const key = puppetKey(rest.timeline.scenes[0]!.clips.find((c) => c.id === clip.id)!)!
  const assets = await kit.frames.assets(kit.slug, undefined, true)
  expect(assets.images[key]).toMatch(/puppet\/.*\.png$/)
  expect(assets.puppets[key]!.body.arms).toHaveLength(2)
  expect(imageKeys(rest.timeline)).toContain(key)
  expect(assets.missing.join()).not.toContain('puppet')
  expect((await kit.frames.assets(kit.slug)).images[key]).toBe(assets.images[key])
  const changed = (a: typeof still, b: typeof still, box?: [number, number, number, number]) => {
    const [x0, y0, x1, y1] = box ?? [0, 0, a.info.width, a.info.height]
    let n = 0
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = (y * a.info.width + x) * a.info.channels
      if (Math.abs(a.data[i]! - b.data[i]!) + Math.abs(a.data[i + 1]! - b.data[i + 1]!) + Math.abs(a.data[i + 2]! - b.data[i + 2]!) > 90) n++
    }
    return n / ((x1 - x0) * (y1 - y0))
  }
  // Chưa cử động: con rối ráp lại gần như trùng với hình liền, chỉ khác nét tay.
  const puppet = await shot(1.2)
  expect(changed(still, puppet)).toBeLessThan(0.02)
  // Đang hiện dần thì ráp trên tờ phụ rồi mới dán: camera đang phóng gần mà vẫn đúng chỗ.
  expect(cameraAt(rest.timeline.scenes[0]!, { images: new Map(), width: 640, height: 360 }, 1.2).zoom).toBeGreaterThan(1.2)
  const fading = await kit.timeline.edit(kit.slug, [{ sceneId: 's1', id: clip.id, set: { effects: [{ name: 'fade-in', start: 0, duration: 1.3 }] } }], rest.timeline.rev, 'owner')
  expect(changed(puppet, await shot(1.2))).toBeLessThan(0.01)
  const up = await kit.timeline.edit(kit.slug, [{ sceneId: 's1', id: clip.id, set: { gestures: [{ id: 'vo', start: 0, duration: 0 }], effects: [] } }], fading.timeline.rev, 'owner')
  expect(up.overlaps).toEqual([])
  expect(changed(still, await shot(1.35))).toBeGreaterThan(changed(still, puppet) + 0.01)
})

test('cắt đôi thì nửa sau làm tiếp; làm short thì phần của câu bị bỏ mất theo', () => {
  const clip = (track: Clip['track'], extra: Partial<Clip>): Clip => ({ id: `${track}${extra.ref}`, track, start: 0, duration: 2, effects: [], auto: true, locked: [], kept: [], ...extra })
  const t = { rev: 1, basis: '', pause: 0, scenes: [{ id: 's', beatId: 'b', tail: 0, removed: [], locked: [], kept: [], clips: [
    clip('voice', { ref: 'a', speaker: 'x' }), clip('voice', { ref: 'b', speaker: 'x', start: 2 }),
    clip('actor', { ref: 'x', expression: 'so', duration: 4, gestures: [{ id: 'noi', start: 0, duration: 2 }, { id: 'vay', start: 1.5, duration: 0 }, { id: 'noi', start: 2, duration: 2 }] }),
  ] }] }
  const [first, second] = splitClip(t, 'actorx', 1.8)
  expect(first!.set!.gestures!.map((g) => [g.id, g.start])).toEqual([['noi', 0], ['vay', 1.5]])
  expect(second!.set!.gestures!.map((g) => [g.id, Math.round(g.start * 10) / 10])).toEqual([['noi', -1.8], ['vay', -0.3], ['noi', 0.2]])
  const short = forShort(t, ['b']).scenes[0]!.clips.find((c) => c.track === 'actor')!
  expect(short.gestures!.filter((g) => g.id === 'noi')).toEqual([{ id: 'noi', start: 0, duration: 2 }])
})

test('nhân vật không lắp từ bộ khung thì không có bộ rối và không báo thiếu', async () => {
  let c = await kit.readyCharacter()
  await kit.characters.generateExpression(c.slug, 'so', {})
  await kit.queue.idle()
  c = await kit.characters.get(c.slug)
  await kit.characters.review(c.slug, { expression: 'so', index: 0 }, 'approved', undefined, c.rev)
  expect(await kit.gestures.puppet(c.slug, 'so', undefined, true)).toBeUndefined()
})

test('chỉ chủ kênh duyệt, sửa, bỏ cử chỉ; lỗi mốc báo tiếng Việt', async () => {
  const app = createApp(kit)
  const post = (url: string, payload: object, agent = true) => app.inject({ method: 'POST', url, payload, headers: { host: '127.0.0.1:4310', ...(agent && { 'x-paper-puppet-actor': 'agent' }) } })
  const made = (await post('/api/gestures', { name: 'Giơ tay', frames: WAVE })).json()
  expect(made.gesture.status).toBe('pending')
  for (const path of ['review', 'edit', 'remove']) expect((await post(`/api/gestures/${made.gesture.id}/${path}`, { rev: 1, status: 'approved' })).statusCode, path).toBe(403)
  expect((await post(`/api/gestures/${made.gesture.id}/review`, { rev: 1, status: 'approved' }, false)).statusCode).toBe(200)
  const wrong = await post('/api/gestures/preview', { frames: [{ at: 0 }] })
  expect([wrong.statusCode, wrong.json().error]).toEqual([400, expect.stringMatching(/2 đến 24 mốc/)])
  await app.close()
})
