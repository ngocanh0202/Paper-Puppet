import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { FastifyInstance } from 'fastify'
import { mkdir, mkdtemp, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { createMcpServer } from '../src/mcp/server.ts'
import { createApp } from '../src/server/app.ts'
import { CHANNEL, startKit, type Kit } from './kit.ts'
import { startFakeGithub, type FakeGithub } from './fakeGithub.ts'
import { startFakeOmni, type FakeOmni } from './fakeOmni.mjs'
import { startFakeTts, type FakeTts } from './fakeTts.ts'
import { sound } from './sounds.ts'
import { research, scene, soldier, staging } from './episodeKit.ts'

let tts: FakeTts
let omni: FakeOmni
let github: FakeGithub
let kit: Kit
let app: FastifyInstance
let client: Client
const used = new Set<string>()
beforeEach(async () => {
  used.clear()
  tts = await startFakeTts()
  omni = await startFakeOmni()
  github = await startFakeGithub()
  kit = await startKit({ voiceUrl: tts.url, omniUrl: omni.url, app: true, github: github.url, transfer: { tools: { path: [], ngrokUrl: `${github.url}/khong-co` }, port: 0, addresses: () => ['127.0.0.1'] } })
  app = createApp(kit, await mkdtemp(join(tmpdir(), 'pup-results-')))
  app.addHook('onResponse', async (req, reply) => { if (reply.statusCode < 400) used.add(`${req.method} ${req.routeOptions.url}`) })
  const [a, b] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'test', version: '1' })
  await Promise.all([createMcpServer(await app.listen({ port: 0, host: '127.0.0.1' })).connect(a), client.connect(b)])
})
afterEach(async () => {
  await client.close()
  await app.close()
  await kit.close()
  await tts.close()
  await omni.close()
  await github.close()
})
const call = async (name: string, args: Record<string, unknown> = {}) => {
  const res = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] }
  return { isError: Boolean(res.isError), text: res.content[0]!.text }
}
const json = async (name: string, args = {}) => {
  const { isError, text } = await call(name, args)
  if (isError) throw new Error(`${name}: ${text}`)
  return JSON.parse(text)
}
const ownerSaid = 'duyệt hết đi'
const asked = 'chỉnh lại đoạn đầu cho nhanh hơn'

test('MCP làm được mọi việc của trang: không đường dẫn API nào thiếu công cụ', async () => {
  // Kịch bản
  const profile = await json('get_channel_profile')
  await json('update_profile', { voice: 'Tỉnh bơ', rev: profile.rev, ownerSaid })
  await json('add_channel_rule', { text: 'Đừng cắt sát mặt', about: 'canh', rev: (await json('get_channel_profile')).rev, ownerSaid })
  const ruled = await json('get_channel_profile')
  await json('edit_channel_rule', { id: ruled.rules[0].id, text: 'Cận cảnh phải thấy vai', rev: ruled.rev, ownerSaid })
  for (const about of ['loi', 'hinh', 'giong', 'bia']) await json('add_channel_rule', { text: `Luật ${about}`, about, rev: (await json('get_channel_profile')).rev, ownerSaid })
  await json('add_channel_rule', { text: 'Thừa', about: 'bia', rev: (await json('get_channel_profile')).rev, ownerSaid })
  const extra = await json('get_channel_profile')
  await json('remove_channel_rule', { id: extra.rules.at(-1).id, rev: extra.rev, ownerSaid })
  expect((await json('get_channel_profile')).rules.map((r: any) => r.text)).toEqual(['Cận cảnh phải thấy vai', 'Luật loi', 'Luật hinh', 'Luật giong', 'Luật bia'])
  // Nhân vật của kênh: đọc, đổi, tắt rồi bật lại.
  const { host } = await json('get_channel_profile')
  expect(host).toMatchObject({ name: 'Lính Quèn', description: expect.stringContaining('paper puppet') })
  const hostNow = async (value: object | null) => {
    await json('update_profile', { host: value, rev: (await json('get_channel_profile')).rev, ownerSaid })
    return (await json('get_channel_profile')).host
  }
  expect(await hostNow({ name: 'Lính Bếp', description: host.description, personality: 'hay than' })).toMatchObject({ slug: 'linh-bep', personality: 'hay than' })
  expect(await hostNow(null)).toBeNull()
  expect(await hostNow(host)).toEqual(host)
  expect((await json('get_channel_profile'))).toMatchObject({ voice: 'Tỉnh bơ', humor: profile.humor })
  const { slug } = await json('create_episode', { title: 'Bạch Đằng', topic: '938' })
  await json('add_research', { slug, ...research() })
  await json('correct_fact', { slug, id: 'f1', disputed: true })
  const part = (name: string) => json('get_episode', { slug, part: name })
  expect(await json('check_quotes', { slug })).toMatchObject({ yes: 0, no: [], unread: [{ fact: 'f1' }, { fact: 'f2' }] })
  expect((await json('choose_angle', { slug, angleId: 'g1', rev: (await part('research')).rev, ownerSaid })).beats).toMatchObject([{ id: 'o1' }, { id: 'o2' }, { id: 'o3' }])
  let s = await part('script')
  await json('set_beats', { slug, beats: s.beats.slice(0, 2).map(({ id, factIds }: any, i: number) => ({ id, factIds, idea: `Ý ${i}` })), rev: s.rev, ownerSaid })
  s = await part('script')
  expect(s.beats.map((b: any) => b.idea)).toEqual(['Ý 0', 'Ý 1'])
  expect((await call('get_story_prompt', { slug })).text).toContain('Bạch Đằng')
  const beat = s.beats[0].id
  await json('propose_stagings', { slug, beat, stagings: [staging(), staging('Bản hai')], cast: [soldier] })
  s = await part('script')
  await json('choose_staging', { slug, beat, stagingId: s.beats[0].stagings[0].id, rev: s.rev, ownerSaid })
  s = await part('script')
  const lines = s.beats[0].lines.map((l: any, i: number) => (i ? l : { ...l, text: 'Nước rút.' }))
  await json('edit_lines', { slug, beat, lines, rev: s.rev, ownerSaid })
  s = await part('script')
  await json('choose_staging', { slug, beat, stagingId: s.beats[0].stagings[1].id, discardEdits: true, rev: s.rev, ownerSaid })
  await json('undo_lines', { slug, beat, rev: (await part('script')).rev, ownerSaid })
  s = await part('script')
  expect(s.beats[0].lines[0].text).toBe('Nước rút.')
  await json('write_note', { slug, part: 'script', beat, note: 'Ngắn hơn', rev: s.rev, ownerSaid })
  s = await part('script')
  expect(s.beats[0].note).toBe('Ngắn hơn')
  await json('approve', { slug, part: 'script', id: beat, approved: true, rev: s.rev, researchRev: s.researchRev, ownerSaid })
  s = await part('script')
  expect(s.beats[0].approved).toBe(true)
  // Góp ý cả tập
  await json('propose_story_review', { slug, summary: 'Mở đầu chậm', points: [{ kind: 'hook', beatId: beat, problem: 'Vào chuyện chậm', suggestion: 'Mở bằng câu hỏi' }] })
  let r = await part('review')
  expect((await json('check_dialogue', { slug })).issues).toEqual(expect.any(Array))
  const point = r.reviews[0].points[0].id
  await json('decide_story_point', { slug, id: point, decision: 'fix', rev: r.rev, ownerSaid })
  await json('finish_story_point', { slug, id: point, reply: 'Đã gửi cách diễn mới' })
  r = await part('review')
  expect(r.reviews[0]).toMatchObject({ stale: false, points: [{ decision: 'fix', reply: 'Đã gửi cách diễn mới' }] })
  // Cảnh: agent tự xem và rà từng cảnh thì mới duyệt thay, mới xuất được.
  const reviewed = async (stage: 'board' | 'video') => {
    if (stage === 'board') await client.callTool({ name: 'view_sketch', arguments: { slug, beat } })
    else await client.callTool({ name: 'view_scenes', arguments: { slug } })
    for (const s of (await json('get_scene_review', { slug, stage, all: true })).scenes) {
      if (stage === 'video') for (let from = s.from; from < s.to; from += 30) await client.callTool({ name: 'view_motion', arguments: { slug, from, to: Math.min(from + 30, s.to), count: 12 } })
    }
    const { scenes } = await json('get_scene_review', { slug, stage })
    if (scenes.length) expect(await json('review_scenes', { slug, stage, scenes: scenes.map((s: any) => ({ sceneId: s.id, doing: `Lính chạy vào báo tin rồi chạy ra, cảnh ${s.number}`, said: 'Nước rút, thấy ở nền sông', joins: 'Cảnh đầu', keep: 'Cố ý' })) })).toMatchObject({ saved: true, left: 0 })
  }
  const ids = s.beats[0].lines.map((l: any) => l.id)
  expect(await json('check_scenes', { slug, beats: [{ beat, scenes: [scene(ids, { background: '' })] }] })).toMatchObject({ beats: [{ beatId: beat, problems: [expect.stringContaining('nền')] }] })
  expect((await json('propose_scenes', { slug, beat, scenes: [scene(ids)] })).waiting).toBe(false)
  await reviewed('board')
  await json('approve', { slug, part: 'storyboard', id: beat, approved: true, rev: (await part('storyboard')).rev, ownerSaid })
  expect((await json('propose_scenes', { slug, beat, scenes: [scene(ids, { background: 'Trại' })] })).waiting).toBe(true)
  let b = await part('storyboard')
  await json('answer_scene_proposal', { slug, beat, accept: true, proposalId: b.beats[0].proposal.id, rev: b.rev, ownerSaid })
  await json('propose_scenes', { slug, beat, scenes: [scene(ids, { background: 'Rừng' })] })
  b = await part('storyboard')
  await json('answer_scene_proposal', { slug, beat, accept: false, note: 'Giữ trại', proposalId: b.beats[0].proposal.id, rev: b.rev, ownerSaid })
  b = await part('storyboard')
  expect(b.beats[0]).toMatchObject({ current: { scenes: [{ background: 'Trại' }] }, note: 'Giữ trại' })
  await json('edit_scenes', { slug, beat, scenes: b.beats[0].current.scenes.map((x: any) => ({ ...x, background: 'Trại đêm', actors: x.actors.map((a: any) => ({ ...a, enter: 'left', look: 'lung', go: 'out-left', goAt: ids.at(-1), run: true })) })), rev: b.rev, ownerSaid })
  await json('write_note', { slug, part: 'storyboard', beat, note: '', rev: (await part('storyboard')).rev, ownerSaid })
  await reviewed('board')
  await json('approve', { slug, part: 'storyboard', id: beat, approved: true, rev: (await part('storyboard')).rev, ownerSaid })
  expect((await part('storyboard')).beats[0]).toMatchObject({ approved: true, current: { scenes: [{ background: 'Trại đêm' }] } })
  // Short
  await json('propose_short', { slug, title: 'Ngắn', lineIds: [ids[0]] })
  let c = await part('shorts')
  const id = c.shorts[0].id
  await json('edit_short', { slug, id, title: 'Tên mới', rev: c.rev, ownerSaid })
  await json('approve', { slug, part: 'shorts', id, approved: true, rev: (await part('shorts')).rev, ownerSaid })
  c = await part('shorts')
  expect(c.shorts[0]).toMatchObject({ title: 'Tên mới', approved: true })
  await json('remove_short', { slug, id, rev: c.rev, ownerSaid })
  expect((await json('read_episode', { slug })).markdown).toContain('Nước rút.')
  await json('list_episodes')
  // Giọng
  const file = join(await mkdtemp(join(tmpdir(), 'pup-sound-')), 'cau.wav')
  await writeFile(file, sound([0.5, 0.5]))
  await json('add_voice_file', { slug, lineId: ids[0], path: file })
  const spoken = await json('add_voice_file', { slug, lineId: ids[0], path: file })
  expect((await json('check_voice')).voices).toHaveLength(2)
  const heard = await json('preview_voice', { voice: 'Mai Anh' })
  expect((await readFile(heard.file)).subarray(0, 4).toString()).toBe('RIFF')
  expect(await json('start_voice', {})).toMatchObject({ state: 'on', mine: false })
  expect(await json('stop_voice', {})).toMatchObject({ state: 'on', mine: false })
  // OmniVoice: tạo giọng theo mô tả hoặc từ file, dùng cho một vai, rồi bỏ
  expect(await json('start_voice', { engine: 'omnivoice' })).toMatchObject({ state: 'on', mine: false })
  const designed = await json('design_omni_voice', { gender: 'male', age: 'elderly' })
  expect((await call('add_omni_voice', { name: 'Ông Từ', path: designed.file, source: 'design' })).isError).toBe(true)
  expect(await json('add_omni_voice', { name: 'Ông Từ', path: designed.file, source: 'design', ownerSaid })).toMatchObject({ voice: 'omni:Ông Từ' })
  expect((await json('check_voice')).voices.map((v: any) => v.name)).toContain('omni:Ông Từ')
  const samples = await json('list_omni_voices')
  expect(samples.voices).toMatchObject([{ name: 'Ông Từ', voice: 'omni:Ông Từ', source: 'design' }])
  expect(await json('remove_omni_voice', { name: 'Ông Từ', rev: samples.rev, ownerSaid })).toMatchObject({ saved: true })
  const roles = await json('get_voice', { slug })
  const [role] = Object.keys(roles.speakers)
  expect(await json('set_cast_voices', { slug, voices: { [role!]: 'Xuân Vĩnh' }, rev: roles.rev, ownerSaid })).toMatchObject({ saved: true, voices: { [role!]: 'Xuân Vĩnh' } })
  expect((await json('get_voice', { slug })).voices).toEqual({ [role!]: 'Xuân Vĩnh' })
  expect(await json('speak_lines', { slug, voice: 'Mai Anh', start: true })).toEqual({ queued: s.beats[0].lines.length - 1 })
  await kit.speech.idle()
  await json('cancel_speaking')
  await json('choose_take', { slug, lineId: ids[0], takeId: spoken.takes[1].id, rev: (await json('get_voice', { slug })).rev, ownerSaid })
  expect((await json('get_voice', { slug })).lines[0]).toMatchObject({ chosen: spoken.takes[1].id, stale: false })
  await json('get_drawing_needs', { slug })
  // Timeline
  await json('build_timeline', { slug })
  let cut = await json('get_timeline', { slug })
  const sceneId = cut.scenes[0].id
  const clip = (await json('get_timeline', { slug, sceneId })).scenes[0].clips.find((c: any) => c.track === 'caption')
  await json('edit_timeline', { slug, patches: [{ sceneId, id: clip.id, set: { size: 1.2 } }], rev: cut.rev, asked })
  cut = await json('get_timeline', { slug })
  await json('edit_timeline', { slug, many: [{ track: 'background', ref: cut.scenes[0].background, set: { layer: 0 } }], rev: cut.rev, asked })
  cut.rev = (await json('get_timeline', { slug })).rev
  expect((await json('tidy_timeline', { slug, asked })).moved).toEqual([])
  await json('edit_timeline_as_owner', { slug, patches: [{ sceneId, id: clip.id, set: { text: 'To lên' } }], rev: cut.rev, ownerSaid })
  await json('undo_timeline', { slug, rev: cut.rev + 1, ownerSaid })
  await json('redo_timeline', { slug, rev: cut.rev + 2, ownerSaid })
  expect((await kit.timeline.get(slug))!.timeline.scenes[0]!.clips.find((c) => c.id === clip.id)).toMatchObject({ text: 'To lên', size: 1.2, locked: ['text'] })
  // Chạy vào, quay lưng báo tin, quay người chạy ra: đặt từ lúc chia cảnh, sửa tiếp trên timeline.
  const runner = (await json('get_timeline', { slug, sceneId })).scenes[0].clips.find((c: any) => c.track === 'actor')
  expect(runner).toMatchObject({ turn: 'quay-lung', from: { x: -0.25 }, path: { x: -0.25 }, faces: [{ turn: 'chech', face: 'phai' }, { turn: 'quay-lung' }, { turn: 'chech', face: 'trai' }] })
  await json('edit_timeline', { slug, patches: [{ sceneId, id: runner.id, set: { faces: [{ start: 1, turn: 'thang' }] } }], rev: (await json('get_timeline', { slug })).rev, asked })
  expect((await json('get_timeline', { slug, sceneId })).scenes[0].clips.find((c: any) => c.id === runner.id).faces).toEqual([{ start: 1, turn: 'thang' }])
  cut = await json('get_timeline', { slug })
  await json('edit_timeline', { slug, patches: [{ sceneId, track: 'fx', set: { ref: 'cham-hoi', start: 0, duration: 1.8 } }], rev: cut.rev, asked })
  expect((await json('get_timeline', { slug, sceneId })).scenes[0].clips).toContainEqual(expect.objectContaining({ track: 'fx', ref: 'cham-hoi' }))
  // Video đã dựng: không kèm lời chủ kênh thì không sửa được bằng công cụ nào; sửa rồi thì xem và lấy lại được.
  const rev = (await json('get_timeline', { slug })).rev
  for (const [name, args] of [['edit_timeline', { patches: [{ sceneId, tail: 2 }], rev }], ['set_music', { music: [], rev }], ['speak_lines', {}], ['add_voice_file', { lineId: ids[0], path: file }]] as const) {
    expect((await call(name, { slug, ...args })).text, name).toContain('hỏi chủ kênh')
  }
  const { changes } = await json('list_video_changes', { slug })
  expect(changes[0]).toMatchObject({ said: asked, sceneIds: [sceneId], canRestore: true })
  await json('restore_video', { slug, id: changes[0].id, rev, ownerSaid })
  expect((await json('list_video_changes', { slug })).changes[0].canRestore).toBe(false)
  const beep = await json('add_sound', { path: file, name: 'Bíp', description: 'Tiếng bíp ngắn, cao', kind: 'comic', source: 'tự làm', license: 'CC0' })
  expect(beep).toMatchObject({ name: 'Bíp', kind: 'comic' })
  expect((await json('list_sounds', { text: 'bip ngan' })).sounds[0]).toMatchObject({ id: beep.id, description: 'Tiếng bíp ngắn, cao', license: 'CC0', nonCommercial: false })
  expect((await json('list_sounds', { kind: 'battle' })).sounds).toEqual([])
  const scored = await json('set_music', { slug, music: [{ sound: beep.id, from: sceneId }], rev: (await json('get_timeline', { slug })).rev, asked })
  expect((await json('get_timeline', { slug })).music).toEqual(scored.music)
  expect(await json('get_credits', { slug })).toEqual({ text: '', sounds: [] })
  const cleared = await json('set_music', { slug, music: [], rev: scored.rev, ownerSaid })
  expect((await call('set_lively', { slug, on: false, rev: cleared.rev })).isError).toBe(true)
  expect(await json('set_lively', { slug, on: false, rev: cleared.rev, asked })).toMatchObject({ saved: true, lively: false })
  const calm = await json('get_timeline', { slug })
  expect(calm.lively).toBe(false)
  await json('set_lively', { slug, on: true, rev: calm.rev, ownerSaid })
  await json('edit_sound', { id: beep.id, description: 'Bíp như máy tính', rev: (await json('list_sounds')).rev, ownerSaid })
  expect((await json('list_sounds')).sounds[0]).toMatchObject({ name: 'Bíp', description: 'Bíp như máy tính' })
  await json('remove_sound', { id: beep.id, rev: (await json('list_sounds')).rev, ownerSaid })
  expect((await json('list_sounds')).sounds).toEqual([])
  const frame = (await client.callTool({ name: 'view_frame', arguments: { slug, at: 0.5, width: 320 } })) as { content: { type: string; mimeType: string }[] }
  expect(frame.content[0]).toMatchObject({ type: 'image', mimeType: 'image/png' })
  expect((await json('get_video_assets', { slug })).missing).toContain('Nền "Trại đêm"')
  expect((await json('check_render', { slug })).blockers).toHaveLength(1)
  // Đăng video: gợi ý, làm ảnh bìa, xem, chọn thay chủ kênh, bỏ.
  expect((await json('propose_publish', { slug, titles: [{ text: 'Bạch Đằng: Sông có giờ tan ca' }], hashtags: ['bạch đằng'] })).kept).toEqual([])
  // Luật nào thì hiện ngay trong công cụ của bước đó, không trông vào việc agent nhớ đọc hồ sơ.
  expect((await json('get_publish', { slug })).rules).toEqual(['Luật bia'])
  expect((await json('get_voice', { slug })).rules).toEqual(['Luật giong'])
  expect((await json('get_timeline', { slug })).rules).toEqual(['Luật hinh'])
  expect((await json('check_scenes', { slug })).rules).toEqual(['Cận cảnh phải thấy vai'])
  expect((await json('read_episode', { slug })).rules).toEqual(['Luật loi'])
  const face = await json('make_cover', { slug, at: 0.5, texts: [{ text: 'HẾT CA' }] })
  await json('edit_cover', { slug, id: face.id, view: { x: 0.5, y: 0.5, scale: 1.4 }, rev: (await json('get_publish', { slug })).rev })
  expect(await json('get_publish', { slug, coverId: face.id })).toMatchObject({ view: { scale: 1.4 }, texts: [{ text: 'HẾT CA' }] })
  const laid = await json('edit_cover', { slug, id: face.id, layout: { kind: 'can-mat', flip: true }, light: { on: ['linh-nam-han'], tone: 'lua' }, texts: [{ text: 'HẾT CA', hot: 'CA' }], rev: (await json('get_publish', { slug })).rev })
  expect(laid).toMatchObject({ light: { tone: 'lua' }, texts: [{ hot: 'CA', hotColor: 'do' }], beside: [] })
  expect(((await client.callTool({ name: 'view_cover', arguments: { slug, id: face.id, beside: true } })) as any).content[0].mimeType).toBe('image/jpeg')
  const small = (await client.callTool({ name: 'view_cover', arguments: { slug, id: face.id, small: true } })) as { content: { type: string; mimeType: string }[] }
  expect(small.content[0]).toMatchObject({ type: 'image', mimeType: 'image/jpeg' })
  await json('choose_publish', { slug, title: 'Bạch Đằng: Sông có giờ tan ca', coverId: face.id, rev: (await json('get_publish', { slug })).rev, ownerSaid })
  expect(await json('get_publish', { slug })).toMatchObject({ coverId: face.id, posts: [{ title: 'Bạch Đằng: Sông có giờ tan ca', text: '#BạchĐằng' }] })
  expect((await call('export_cover', { slug, id: face.id })).text).toContain('thiếu hình')
  await json('edit_cover', { slug, id: face.id, parts: Object.fromEntries((await json('get_publish', { slug, coverId: face.id })).parts.map((p: any) => [p.id, { hidden: true }])), rev: (await json('get_publish', { slug })).rev, ownerSaid })
  // Còn thiếu hình thì không xuất được nữa: bỏ các hình chưa vẽ khỏi cảnh rồi mới rà và xuất.
  const bare = await json('get_timeline', { slug, sceneId })
  const drawn = (bare.scene ?? bare.scenes[0]).clips.filter((c: { track: string }) => ['background', 'prop', 'actor'].includes(c.track))
  await json('edit_timeline', { slug, patches: drawn.map((c: { id: string }) => ({ sceneId, id: c.id, remove: true })), rev: bare.rev, asked })
  expect((await call('start_render', { slug })).text).toContain('chưa rà xong')
  await reviewed('video')
  const movie = await json('start_render', { slug, width: 160 })
  await kit.renders.idle()
  expect((await json('list_renders', { slug }))[0]).toMatchObject({ id: movie.id, state: 'done', draft: false })
  expect((await call('remove_draft_renders', { slug })).isError).toBe(true)
  expect(await json('remove_draft_renders', { slug, ownerSaid })).toMatchObject({ removed: 0 })
  expect((await call('read_video', { slug })).text).toContain('Cảnh 1 · 0:00.0')
  expect((await call('read_video', { slug, renderId: movie.id })).text).toContain('File còn khớp')
  const moment = await json('get_moment', { slug, at: 0.5, renderId: movie.id })
  expect(moment).toMatchObject({ found: 'same', asked: { renderId: movie.id }, now: { scene: { number: 1 }, people: expect.any(Array), lines: expect.any(Array) } })
  for (const more of [{}, { renderId: movie.id }]) {
    const strip = (await client.callTool({ name: 'view_motion', arguments: { slug, from: 0, to: 1, count: 3, ...more } })) as { content: { type: string }[] }
    expect(strip.content[0]).toMatchObject({ type: 'image' })
    const still = (await client.callTool({ name: 'view_frame', arguments: { slug, at: 0.5, ...more } })) as { content: { type: string }[] }
    expect(still.content[0]).toMatchObject({ type: 'image' })
  }
  const sketched = (await client.callTool({ name: 'view_sketch', arguments: { slug, beat } })) as { content: { type: string; text?: string }[] }
  expect(sketched.content.map((c) => c.type)).toEqual(['text', 'image'])
  expect(sketched.content[0]!.text).toContain('Cảnh 1')
  const shots = (await client.callTool({ name: 'view_scenes', arguments: { slug, count: 2 } })) as { content: { type: string; text?: string }[] }
  expect(shots.content.map((c) => c.type)).toEqual(['text', 'image'])
  expect(shots.content[0]!.text).toContain('Cảnh 1')
  await json('add_video_note', { slug, from: 0, to: 0.5, text: 'Chậm lại', ownerSaid })
  let noted = await json('get_video_notes', { slug })
  expect(noted.notes).toMatchObject([{ text: 'Chậm lại', state: 'open', clock: '0:00.0 - 0:00.5', scenes: [{ scene: { number: 1 } }] }])
  const noteId = noted.notes[0].id
  expect((await call('answer_video_note', { slug, id: 'khong-co', reply: 'a' })).isError).toBe(true)
  expect(await json('answer_video_note', { slug, id: noteId, reply: 'Đã thêm khoảng nghỉ' })).toEqual({ saved: true, left: 0 })
  expect((await json('get_video_notes', { slug })).notes).toEqual([])
  await json('settle_video_note', { slug, id: noteId, ok: false, rev: (await json('get_video_notes', { slug })).rev, ownerSaid })
  await json('edit_video_note', { slug, id: noteId, text: 'Chậm nữa', rev: (await json('get_video_notes', { slug })).rev, ownerSaid })
  noted = await json('get_video_notes', { slug, all: true })
  expect(noted.notes).toMatchObject([{ text: 'Chậm nữa', state: 'open', replies: ['Đã thêm khoảng nghỉ'] }])
  await json('remove_video_note', { slug, id: noteId, rev: noted.rev, ownerSaid })
  expect((await json('add_cast', { slug, cast: [{ name: 'Linh hồn ông cụ', description: 'a ghost' }] })).cast).toContainEqual(expect.objectContaining({ slug: 'linh-hon-ong-cu' }))
  await json('cancel_render', { slug, id: movie.id })
  expect(await json('get_render_queue')).toEqual([])
  expect(await json('cancel_all_renders')).toEqual({ cancelled: 0 })
  // Style và nhân vật
  await json('check_comfyui')
  await json('seed_styles')
  await json('add_style', { name: 'Thử', prompt: 'thick ink' })
  kit.comfy.failNext('XPU out of memory')
  await json('generate_style', { id: 'net-tho' })
  await kit.queue.idle()
  await json('retry_job', { id: (await json('list_jobs')).failed[0].id })
  await kit.queue.idle()
  const style = (await json('list_styles')).candidates.find((x: any) => x.id === 'net-tho')
  const image = style.images['hoang-thao'][0]
  await json('pick_style_image', { id: 'net-tho', sample: 'hoang-thao', assetId: image.id, rev: style.rev, ownerSaid })
  await json('lock_style', { id: 'net-tho' })
  const made = await json('create_character', { name: 'Hoằng Tháo' })
  await json('draw_options', { slug: made.slug, count: 1 })
  await kit.queue.idle()
  let who = await json('get_character', { slug: made.slug })
  await json('choose_base', { slug: made.slug, assetId: who.options[0].id, rev: who.rev, ownerSaid })
  await json('set_face_box', { slug: made.slug, x: 50, y: 40, w: 90, h: 80 })
  await json('draw_expressions', { slug: made.slug, expression: 'all' })
  await kit.queue.idle()
  who = await json('get_character', { slug: made.slug })
  await json('review_image', { slug: made.slug, target: { expression: 'so', index: 0 }, status: 'approved', rev: who.rev, ownerSaid })
  expect((await json('list_characters'))[0].approved).toEqual(['so'])
  expect((await json('list_characters'))[0].size).toBe(1)
  expect(await json('set_size', { kind: 'character', slug: made.slug, size: 0.8, ownerSaid })).toMatchObject({ size: 0.8, sizeBy: 'owner' })
  expect((await call('set_size', { kind: 'character', slug: made.slug, size: 0.5 })).text).toContain('Chủ kênh đã tự đặt')
  const item = await json('create_library_item', { kind: 'prop', name: 'Cọc gỗ', description: 'a sharpened wooden stake' })
  expect(await json('set_size', { kind: 'prop', slug: item.slug, size: 0.9, asked })).toMatchObject({ size: 0.9, sizeBy: 'agent' })
  expect(await json('set_size', { kind: 'prop', slug: item.slug, size: null, asked })).toMatchObject({ size: 1 })
  await json('draw_library_item', { kind: 'prop', slug: item.slug, count: 1 })
  await kit.queue.idle()
  const [stake] = await json('list_library', { kind: 'prop' })
  await json('review_library_item', { kind: 'prop', slug: item.slug, assetId: stake.options[0].id, status: 'approved', rev: stake.rev, ownerSaid })
  const picture = join(await mkdtemp(join(tmpdir(), 'pup-hinh-')), 'nền.png')
  await writeFile(picture, await kit.store.readBytes(stake.options[0].file))
  expect((await json('add_library_image', { kind: 'prop', slug: item.slug, path: picture })).options).toHaveLength(2)
  expect((await kit.library.approved('prop', 'cọc gỗ'))!.id).toBe(stake.options[0].id)
  await call('view_image', { file: image.file })
  // Bộ khung giấy: có hình ngay, trả hình về cho agent xem.
  expect((await json('list_paper_parts', { kind: 'person' })).person.parts.hat.options['non-la']).toBe('Nón lá')
  const seen = async (name: string, args: object) => {
    const { isError, content } = (await client.callTool({ name, arguments: { ...args } })) as { isError?: boolean; content: { type: string; text: string }[] }
    if (isError) throw new Error(content[0]!.text)
    expect(content[1]).toMatchObject({ type: 'image' })
    return JSON.parse(content[0]!.text)
  }
  // Món của tôi: agent vẽ thử, cất, chủ kênh duyệt rồi mới dùng được.
  const horn = { kind: 'hat', svg: '<path d="M250 300 L420 90 L590 300 Z" fill="main"/>', colors: ['#7d1f26', '#e0ab3f'] }
  await seen('preview_my_part', horn)
  const mine = await seen('add_my_part', { ...horn, name: 'Mũ sừng', words: ['horned hat'] })
  await seen('preview_my_part', { id: mine.id })
  await seen('preview_my_part', { kind: 'hair', svg: '', back: '<path d="M230 300 H610 L650 780 H190 Z" fill="main"/>' })
  await seen('preview_my_part', { kind: 'outfit', svg: '<circle cx="420" cy="690" r="50" fill="trim"/>', sleeve: 'rong', lower: 'vay-dai' })
  const partRev = async () => (await json('list_my_parts')).rev
  expect((await call('preview_paper', { kind: 'person', recipe: { hat: mine.id } })).text).toContain('không có')
  await json('review_my_part', { id: mine.id, status: 'approved', rev: await partRev(), ownerSaid })
  await json('edit_my_part', { id: mine.id, name: 'Mũ sừng đỏ', rev: await partRev(), ownerSaid })
  expect((await json('list_paper_parts', { kind: 'person' })).person.parts.hat.options[mine.id]).toBe('Mũ sừng đỏ')
  expect((await seen('preview_paper', { kind: 'person', recipe: { hat: mine.id } })).recipe).toMatchObject({ hat: mine.id, hatColor: '#7d1f26' })
  const side = '<path d="M300 300 L470 90 L600 300 Z" fill="main"/>'
  await seen('preview_my_part', { ...horn, side })
  await json('edit_my_part', { id: mine.id, side, rev: await partRev(), ownerSaid })
  expect((await json('list_my_parts')).parts[0]).toMatchObject({ hasSide: true })
  // Kiểu quay mặt: agent thử rồi lưu, chủ kênh duyệt, sửa, bỏ.
  expect((await json('list_turns')).builtin.map((t: { id: string }) => t.id)).toContain('chech')
  expect((await json('list_turns')).builtin).toContainEqual({ id: 'quay-lung', name: 'Quay lưng', angle: 180, behind: true })
  await seen('preview_turn', { id: 'quay-lung' })
  await seen('preview_turn', { angle: 25, move: { mui: [6, 0] }, mood: 'vui' })
  expect((await call('add_turn', { name: 'Quá tay', angle: 80 })).text).toContain('10 đến 45')
  const glance = await seen('add_turn', { name: 'Liếc', angle: 25, move: { mui: [6, 0] } })
  const turnRev = async () => (await json('list_turns')).rev
  await json('review_turn', { id: glance.id, status: 'approved', rev: await turnRev(), ownerSaid })
  await json('edit_turn', { id: glance.id, angle: 28, rev: await turnRev(), ownerSaid })
  expect((await json('list_turns')).turns).toMatchObject([{ id: glance.id, status: 'approved', angle: 28, move: { mui: [6, 0] } }])
  await seen('preview_turn', { id: glance.id })
  await json('remove_turn', { id: glance.id, rev: await turnRev(), ownerSaid })
  expect((await json('list_gestures')).builtin.map((g: { id: string }) => g.id)).toContain('vay')
  const frames = [{ at: 0 }, { at: 0.4, right: { shoulder: 150, elbow: 0, hand: 'xoe' } }, { at: 0.8 }]
  expect((await seen('preview_gesture', { frames })).seconds).toBe(0.8)
  expect((await call('add_gesture', { name: 'Quá tay', frames: [{ at: 0 }, { at: 1, left: { shoulder: 500, elbow: 0 } }] })).text).toContain('-180 đến 270')
  const raise = await seen('add_gesture', { name: 'Giơ tay', frames })
  const gestureRev = async () => (await json('list_gestures')).rev
  await json('review_gesture', { id: raise.id, status: 'approved', rev: await gestureRev(), ownerSaid })
  await json('edit_gesture', { id: raise.id, loop: true, rev: await gestureRev(), ownerSaid })
  expect((await json('list_gestures')).gestures).toMatchObject([{ id: raise.id, status: 'approved', loop: true, frames }])
  await json('remove_gesture', { id: raise.id, rev: await gestureRev(), ownerSaid })
  await json('remove_my_part', { id: mine.id, rev: await partRev(), ownerSaid })
  expect((await json('list_my_parts')).parts).toEqual([])
  const trial = await seen('preview_paper', { kind: 'person', about: 'a fat cook', mood: 'vui', recipe: { hat: 'mu-bep' } })
  expect(trial.recipe).toMatchObject({ hat: 'mu-bep', build: 'map' })
  // Khuôn mặt icon: có trong danh sách, chọn mỗi head thì các món trên mặt đổi theo.
  expect((await json('list_paper_parts', { kind: 'person' })).person.parts.head.options['cat-ngang']).toBe('Mặt icon Paper Puppet')
  expect((await seen('preview_paper', { kind: 'person', about: 'a fat cook', mood: 'tuc', mouth: 'open', recipe: { head: 'cat-ngang' } })).recipe).toMatchObject({ build: 'map', nose: 'bo-trong', eyes: 'cham-to' })
  expect((await client.listTools()).tools.find((t) => t.name === 'draw_paper_character')!.inputSchema).toMatchObject({ properties: { recipe: { description: expect.stringContaining('cat-ngang') } } })
  const paperOne = await seen('draw_paper_character', { slug: made.slug, recipe: { hat: 'mu-tru' } })
  expect((await seen('draw_paper_character', { slug: made.slug, from: paperOne.assetId, recipe: '{"hat":"non-la"}' })).recipe).toEqual({ ...paperOne.recipe, hat: 'non-la' })
  await seen('draw_paper_item', { kind: 'prop', slug: item.slug, recipe: { svg: '<rect x="100" y="100" width="500" height="500" fill="#c43a3c"/>' } })
  expect((await call('draw_paper_item', { kind: 'prop', slug: item.slug, recipe: { thing: 'ufo' } })).text).toContain('không có món "ufo"'.replace('không', 'Không'))
  expect((await json('seed_paper_style')).id).toBe('giay-xep-lop')
  const filled = await json('draw_missing', { slug, source: 'paper' })
  expect(filled.drawn).toBeGreaterThan(0)
  // Đủ hình nền thì xuất được ảnh bìa, rồi bỏ mẫu.
  const camp = (await kit.library.list('background')).find((x) => x.name === 'Trại đêm')!
  await kit.library.review('background', camp.slug, camp.options.at(-1)!.id, 'approved', camp.rev)
  const bills = await mkdtemp(join(tmpdir(), 'pup-bia-'))
  expect((await json('export_cover', { slug, id: face.id, folder: bills })).path).toBe(join(bills, `${slug}-anh-bia.jpg`))
  await json('remove_cover', { slug, id: face.id, rev: (await json('get_publish', { slug })).rev, ownerSaid })
  expect((await json('get_publish', { slug })).covers).toEqual([])
  // Đổi cả tập sang style khác, rồi thôi.
  await json('lock_style', { id: 'giay-xep-lop' })
  expect((await json('get_drawing_needs', { slug })).look.behind).toBeGreaterThan(0)
  expect((await json('switch_episode_style', { slug, ownerSaid })).drawn).toBeGreaterThan(0)
  expect((await json('switch_episode_style', { slug, keepDraft: true, ownerSaid })).changing).toBe(0)
  await json('share_results')
  await json('cancel_jobs', { id: 'all' })
  await json('cancel_jobs', { id: (await kit.queue.list())[0]!.id })
  // Cài đặt
  expect(await json('get_status')).toMatchObject({ drawing: 0, lastRender: { state: 'done' } })
  const settings = await json('get_settings')
  expect(settings).toMatchObject({ tray: true, startup: false })
  await json('change_settings', { theme: 'light', tray: false, startup: true, rev: settings.rev, ownerSaid })
  expect(await json('get_settings')).toMatchObject({ theme: 'light', tray: false, startup: true })
  const saved = await json('back_up', { folder: await mkdtemp(join(tmpdir(), 'pup-luu-')), ownerSaid })
  expect(saved.files).toBeGreaterThan(5)
  const opencode = join(dirname(kit.settings.file), '.config', 'opencode')
  await mkdir(opencode, { recursive: true })
  await json('connect_agent', { agent: 'opencode', connected: true, ownerSaid })
  expect((await json('list_agents')).find((a: any) => a.id === 'opencode').state).toBe('connected')
  // Cập nhật: token đi qua file, không đi qua khung chat
  await json('set_auto_mode', { slug, on: true, ownerSaid })
  await json('log_auto_step', { slug, kind: 'did', text: 'Xong lời' })
  await json('get_auto_mode', { slug })
  await json('finish_auto_mode', { slug, summary: 'Tạm dừng', unfinished: 'Để thử' })
  const secret = join(await mkdtemp(join(tmpdir(), 'pup-token-')), 'token.txt')
  await writeFile(secret, 'github_pat_dung\n')
  expect(await json('set_update_token', { file: secret, ownerSaid })).toMatchObject({ token: true, available: { version: '9.9.9' } })
  await json('check_update')
  await json('install_update', { ownerSaid })
  await expect.poll(async () => (await json('get_update')).install).toMatchObject({ file: expect.stringContaining('9.9.9') })
  expect(await json('set_update_token', { remove: true, ownerSaid })).toMatchObject({ token: false })
  // Văn bản tới agent nguyên dạng, không bọc thành chuỗi JSON đầy dấu gạch chéo.
  for (const topic of ['style', 'script', 'dialogue', 'interaction', 'director', 'voice', 'video', 'continuity', 'publish', 'auto']) expect((await call('read_guide', { topic })).text).toMatch(/^Bạn đang dùng MCP[\s\S]*\n[\s\S]*ownerSaid/)
  // Chia sẻ tập: đo, mở link, tải lại chính link đó, bỏ; lưu ra file, mở file, nhận.
  const until = async (part: 'share' | 'incoming', state: string) => { await expect.poll(async () => { const now = (await json('get_transfer'))[part]; return now?.error ?? now?.state }, { timeout: 60_000 }).toBe(state); return (await json('get_transfer'))[part] }
  expect((await json('measure_episode', { slug })).bytes).toBeGreaterThan(1000)
  expect((await call('share_episode', { slug, way: 'cloudflare', ownerSaid })).text).toMatch(/chưa có cloudflared/)
  await json('share_episode', { slug, way: 'lan', renders: false, ownerSaid })
  const { links } = await until('share', 'on')
  await json('open_shared_episode', { link: links[0], ownerSaid })
  expect((await until('incoming', 'ready')).plan.renamed).toEqual([])
  await json('discard_shared_episode', { ownerSaid })
  expect((await json('stop_sharing', { ownerSaid })).share).toBeNull()
  await json('export_episode', { slug, folder: await mkdtemp(join(tmpdir(), 'pup gửi ')), ownerSaid })
  const { file: packed } = await until('share', 'saved')
  await json('open_shared_episode', { path: packed, ownerSaid })
  await until('incoming', 'ready')
  await json('receive_episode', { ownerSaid })
  const { result } = await until('incoming', 'done')
  expect((await json('list_episodes')).some((e: any) => e.slug === result.slug)).toBe(true)
  await json('install_tunnel', { kind: 'ngrok', ownerSaid })
  await json('set_ngrok_token', { remove: true, ownerSaid })
  const { versions, rev: channelRev } = await json('list_styles')
  await json('use_style_version', { version: versions[0].version, rev: channelRev, ownerSaid })
  settings.rev = (await json('get_settings')).rev - 1
  await json('use_data_folder', { dataDir: join(tmpdir(), `pup-moved-${Date.now()}`), rev: settings.rev + 1, ownerSaid })
  expect(await json('get_settings')).toMatchObject({ theme: 'light', nextDataDir: expect.stringContaining('pup-moved-') })
  // Nhật ký các việc làm thay
  const log = (await json('list_owner_actions')).actions
  expect(log[0]).toMatchObject({ ownerSaid, action: '/api/profile', at: expect.any(String) })
  expect(log.some((x: any) => x.action === `/api/episodes/${slug}/beats/${beat}/approve`)).toBe(true)

  expect((await json('list_episodes')).map((e: any) => e.slug)).toContain(slug)
  // Bản sao lưu: app tự chụp trước khi agent ghi; so, đọc lại, lấy lại, xóa
  const kept = await json('copy_episode', { slug, name: 'Trước khi sửa' })
  expect((await json('list_episode_copies', { slug })).copies.map((c: any) => c.id)).toContain(kept.id)
  expect((await json('compare_episode_copy', { slug, id: kept.id })).parts.length).toBeGreaterThan(3)
  expect((await json('read_episode_copy', { slug, id: kept.id, part: 'script', only: beat })).beats).toHaveLength(1)
  expect((await call('restore_episode_copy', { slug, id: kept.id })).isError).toBe(true)
  expect(await json('restore_episode_copy', { slug, id: kept.id, parts: ['script'], ownerSaid: 'lấy lại lời cũ' })).toMatchObject({ restored: [] })
  await json('remove_episode_copy', { slug, id: kept.id, ownerSaid: 'xóa bản đó đi' })
  // Quản lý tập: đổi tên, xóa, lấy lại, xóa hẳn
  const spare = (await json('create_episode', { title: 'Tập nháp', topic: 'thử' })).slug
  await json('rename_episode', { slug: spare, title: 'Tập thử', rev: (await json('get_episode', { slug: spare, part: 'research' })).episode.rev, ownerSaid })
  await json('mark_episode', { slug: spare, mark: 'paused', rev: 0, ownerSaid: 'tạm dừng tập thử' })
  expect((await json('list_episodes', { details: true })).episodes.find((e: any) => e.slug === spare)).toMatchObject({ mark: 'paused', markRev: 1 })
  expect((await call('trash_episode', { slug: spare })).isError).toBe(true)
  await json('trash_episode', { slug: spare, ownerSaid: 'xóa tập thử đi' })
  expect((await json('list_episodes', { details: true })).trash).toMatchObject([{ slug: spare, title: 'Tập thử' }])
  await json('restore_episode', { slug: spare, ownerSaid: 'lấy lại đi' })
  await json('trash_episode', { slug: spare, ownerSaid: 'xóa tập thử đi' })
  await json('delete_episode', { slug: spare, ownerSaid: 'xóa hẳn luôn' })

  const missing = app.apiRoutes.filter((r) => !used.has(r))
  expect(missing, 'Đường dẫn API chưa có công cụ MCP. Thêm công cụ rồi gọi nó trong test này').toEqual([])
  expect(app.apiRoutes.length).toBeGreaterThan(40)
}, 360_000)

test('chế độ tự động qua MCP: bật bằng lời chủ kênh, tự duyệt không cần ownerSaid, rồi báo cáo', async () => {
  const { slug } = await json('create_episode', { title: 'Chi Lăng', topic: '1427' })
  expect((await json('add_research', { slug, ...research() })).next).toMatch(/Mời chủ kênh/)
  const { rev } = await json('get_episode', { slug, part: 'research' })
  expect((await call('choose_angle', { slug, angleId: 'g1', rev })).isError).toBe(true)
  expect((await call('set_auto_mode', { slug, on: true })).isError).toBe(true)
  await json('set_auto_mode', { slug, on: true, until: 'script', ownerSaid: 'làm tự động tới hết kịch bản nhé' })
  const { beats: [{ id: beat }] } = await json('choose_angle', { slug, angleId: 'g1', rev })
  const said = { situation: 'a', conflict: 'b', punchline: 'c', acts: [{ who: 'linh-nam-han', does: 'chỉ xuống sông', changes: 'bãi cọc lộ ra' }], lines: [{ kind: 'narration', speaker: 'nguoi-dan-chuyen', text: 'Nước rút.', invented: false }] }
  const { stagings, next } = await json('propose_stagings', { slug, beat, stagings: [said], cast: [soldier] })
  expect(next).toMatch(/tự duyệt/)
  let s = await json('get_episode', { slug, part: 'script' })
  await json('choose_staging', { slug, beat, stagingId: stagings[0], rev: s.rev })
  s = await json('get_episode', { slug, part: 'script' })
  await json('approve', { slug, part: 'script', id: beat, approved: true, researchRev: s.researchRev, rev: s.rev })
  // Chỉ giao tới kịch bản thì cảnh vẫn phải mời chủ kênh.
  expect((await json('propose_scenes', { slug, beat, scenes: [{ background: 'Sông', props: [], actors: [], lineIds: (await json('get_episode', { slug, part: 'lines', beat })).beats[0].lines.map((l: any) => l.id) }] })).next).toMatch(/Mời chủ kênh/)
  expect(await json('log_auto_step', { slug, kind: 'decided', text: 'Chọn góc g1' })).toMatchObject({ saved: true, todo: expect.any(Array) })
  expect((await call('finish_auto_mode', { slug, summary: 'Xong' })).text).toMatch(/Còn thiếu/)
  await json('finish_auto_mode', { slug, summary: 'Mới chọn góc', unfinished: 'Dừng để thử' })
  expect(await json('get_auto_mode', { slug })).toMatchObject({ on: false, notes: [{ text: 'Chọn góc g1' }] })
})

test('việc của chủ kênh phải kèm lời chủ kênh đã nói; thiếu hoặc để trống thì bị từ chối', async () => {
  const { slug } = await kit.episodes.create(CHANNEL, { title: 'A', topic: 'b' })
  const { rev } = await kit.research.add(slug, research())
  for (const extra of [{}, { ownerSaid: '  ' }]) expect((await call('choose_angle', { slug, angleId: 'g1', rev, ...extra })).isError).toBe(true)
  expect(await kit.script.get(slug)).toBeNull()
  expect((await json('list_owner_actions')).actions).toEqual([])
})

test('bản đã đổi sau khi agent đọc: bị từ chối, không đè chữ chủ kênh, không ghi nhật ký', async () => {
  const { slug } = await kit.episodes.create(CHANNEL, { title: 'A', topic: 'b' })
  const r = await kit.research.add(slug, research())
  const s = await kit.script.start(slug, 'g1', {}, r.rev)
  const beat = s.beats[0]!.id
  await kit.script.setNote(slug, beat, 'Của chủ kênh', s.rev)
  expect((await call('write_note', { slug, part: 'script', beat, note: 'Của agent', rev: s.rev, ownerSaid })).isError).toBe(true)
  expect((await kit.script.get(slug))!.beats[0]!.note).toBe('Của chủ kênh')
  expect((await json('list_owner_actions')).actions).toEqual([])
})
