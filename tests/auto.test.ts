import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { createApp } from '../src/server/app.ts'
import { NARRATOR } from '../src/shared/episode.ts'
import { CHANNEL } from './kit.ts'
import { scene, soldier, staging, startEpisodeKit, type EpisodeKit } from './episodeKit.ts'

let kit: EpisodeKit
let app: FastifyInstance
let slug: string
beforeEach(async () => {
  kit = await startEpisodeKit()
  slug = kit.slug
  app = createApp(kit)
})
afterEach(async () => {
  await app.close()
  await kit.close()
})

type Who = { said?: string; episode?: string; page?: boolean }
async function send(url: string, payload: object, { said, episode, page }: Who = {}) {
  const res = await app.inject({
    method: 'POST', url, payload,
    headers: page ? {} : { 'x-paper-puppet-actor': 'agent', ...(said && { 'x-paper-puppet-owner-said': encodeURIComponent(said) }), ...(episode && { 'x-paper-puppet-auto': episode }) },
  })
  return { status: res.statusCode, body: res.json() }
}
const ok = async (...args: Parameters<typeof send>) => {
  const { status, body } = await send(...args)
  if (status >= 400) throw new Error(`${args[0]}: ${body.error}`)
  return body
}
const at = (rest: string, episode = slug) => `/api/episodes/${episode}/${rest}`
const script = async () => (await kit.script.get(slug))!
const board = () => kit.board.get(slug)
const turnOn = () => ok(at('auto'), { on: true }, { said: 'làm tự động tập này đi' })
const pickAngle = async () => ok(at('angle'), { angleId: 'g1', rev: (await kit.research.get(slug)).rev })
/** Agent xem phác thảo và rà từng cảnh của một ý, rồi mới duyệt được. */
async function look(id: string) {
  const headers = { 'x-paper-puppet-actor': 'agent' }
  expect((await app.inject({ url: at(`board/${id}/sketch/sheet?count=16&width=100`), headers })).statusCode).toBe(200)
  const scenes = (await board()).beats.find((b) => b.beatId === id)!.current!.scenes
  await ok(at('scene-review'), { stage: 'board', scenes: scenes.map((s) => ({ sceneId: s.id, doing: `Lính báo tin nước rút, chỉ cọc gỗ (${s.id})`, said: 'Nước rút, thấy ở nền', joins: 'Cảnh đầu của ý', keep: 'Cố ý' })) })
}
/** Agent viết và chọn lời cho một ý. */
async function write(id: string, text?: string) {
  await ok(at(`beats/${id}/stagings`), { stagings: [staging(text)], cast: [soldier] })
  const s = await script()
  return ok(at(`beats/${id}/choose`), { stagingId: s.beats.find((b) => b.id === id)!.stagings.at(-1)!.id, discardEdits: true, rev: s.rev })
}
const approveLines = async (id: string, who?: Who) => send(at(`beats/${id}/approve`), { approved: true, rev: (await script()).rev, researchRev: (await kit.research.get(slug)).rev }, who)

test('chưa bật thì agent vẫn phải có lời chủ kênh; bật cũng cần lời chủ kênh, tắt thì không', async () => {
  expect((await send(at('angle'), { angleId: 'g1', rev: 1 })).status).toBe(403)
  expect((await send(at('auto'), { on: true })).status).toBe(400)
  expect(await turnOn()).toMatchObject({ on: true })
  await pickAngle()
  expect((await script()).angleId).toBe('g1')
  expect((await kit.ownerActions.list()).actions).toMatchObject([
    { ownerSaid: 'làm tự động tập này đi' }, { action: at('angle'), auto: slug, ownerSaid: '' },
  ])
  expect(await ok(at('auto'), { on: false })).toMatchObject({ on: false })
  const { beats, rev } = await script()
  expect((await send(at(`beats/${beats[0]!.id}/note`), { note: 'a', rev })).status).toBe(403)
  expect((await approveLines(beats[0]!.id)).status).toBe(403)
})

test('chỉ mở cho đúng tập đó và đúng loại việc đó', async () => {
  await turnOn()
  const other = await kit.episodes.create(CHANNEL, { title: 'Chi Lăng', topic: '1427' })
  expect((await send(at('angle', other.slug), { angleId: 'g1', rev: 0 })).status).toBe(403)
  expect((await send('/api/profile', { voice: 'khác', rev: 0 }, { episode: slug })).status).toBe(403)
  expect((await send('/api/settings', { theme: 'dark', rev: 0 }, { episode: slug })).status).toBe(403)
  await pickAngle()
  const s = await script()
  expect((await send(at(`beats/${s.beats[0]!.id}/note`), { note: 'tự khen', rev: s.rev })).status).toBe(403)
})

test('đi hết lời, cảnh, góp ý và short mà không cần câu nào của chủ kênh', async () => {
  await turnOn()
  await pickAngle()
  for (const { id } of (await script()).beats) {
    await write(id)
    expect((await approveLines(id)).status).toBe(200)
    const lines = (await script()).beats.find((b) => b.id === id)!.lines.map((l) => l.id)
    await ok(at(`beats/${id}/scenes`), { scenes: [scene(lines)] })
    // Chưa ai duyệt thì bản gửi sau thay thẳng, và vẫn là phần của agent.
    await ok(at(`beats/${id}/scenes`), { scenes: [scene(lines, { background: 'Trại' })] })
    await ok(at(`board/${id}/scenes`), { scenes: (await board()).beats.find((b) => b.beatId === id)!.current!.scenes.map((s) => ({ ...s, background: 'Trại đêm' })), rev: (await board()).rev })
    expect((await send(at(`board/${id}/approve`), { approved: true, rev: (await board()).rev })).body.error).toContain('chưa rà xong')
    await look(id)
    await ok(at(`board/${id}/approve`), { approved: true, rev: (await board()).rev })
    // Xem lại thấy chưa ổn: gửi bản khác rồi tự nhận.
    await ok(at(`beats/${id}/scenes`), { scenes: [scene(lines, { props: [] })] })
    const { proposal } = (await board()).beats.find((b) => b.beatId === id)!
    await ok(at(`board/${id}/accept`), { proposalId: proposal!.id, rev: (await board()).rev })
    await look(id)
    await ok(at(`board/${id}/approve`), { approved: true, rev: (await board()).rev })
  }
  expect((await board()).beats.every((b) => b.approved)).toBe(true)
  await ok(at('review'), { summary: 'Ổn', points: [{ kind: 'hook', problem: 'Chậm', suggestion: 'Mở bằng câu hỏi' }] })
  const r = await kit.review.get(slug)
  await ok(at(`review/${r.reviews[0]!.points[0]!.id}/decide`), { decision: 'fix', rev: r.rev })
  await ok(at('shorts'), { title: 'Cọc', lineIds: (await script()).beats[0]!.lines.map((l) => l.id) })
  const cuts = await kit.shorts.get(slug)
  await ok(at(`shorts/${cuts.shorts[0]!.id}/edit`), { title: 'Cọc chào sếp', rev: cuts.rev })
  await ok(at(`shorts/${cuts.shorts[0]!.id}/approve`), { approved: true, rev: cuts.rev + 1 })
  expect((await kit.shorts.get(slug)).shorts[0]).toMatchObject({ title: 'Cọc chào sếp', approved: true })
})

test('không đè lời và cảnh chủ kênh đã sửa hay đã tự duyệt', async () => {
  await turnOn()
  await pickAngle()
  const [a, b] = (await script()).beats
  await write(a!.id)
  let s = await script()
  const lines = s.beats[0]!.lines.map((l, i) => (i ? l : { ...l, text: 'Câu của chủ kênh.' }))
  await ok(at(`beats/${a!.id}/lines`), { lines, rev: s.rev }, { page: true })
  await expect(write(a!.id, 'Câu của agent.')).rejects.toThrow(/chủ kênh/)
  expect((await script()).beats[0]!.lines[0]!.text).toBe('Câu của chủ kênh.')
  // Duyệt thì được: không đổi chữ nào.
  expect((await approveLines(a!.id)).status).toBe(200)

  await write(b!.id)
  await approveLines(b!.id, { page: true })
  await expect(write(b!.id, 'Đổi lời đã duyệt.')).rejects.toThrow(/chủ kênh/)

  const ids = (await script()).beats[0]!.lines.map((l) => l.id)
  await ok(at(`beats/${a!.id}/scenes`), { scenes: [scene(ids)] })
  const now = (await board()).beats[0]!.current!.scenes
  await ok(at(`board/${a!.id}/scenes`), { scenes: now.map((x) => ({ ...x, props: ['Trống'] })), rev: (await board()).rev }, { page: true })
  expect((await send(at(`board/${a!.id}/scenes`), { scenes: now, rev: (await board()).rev })).body.error).toMatch(/chủ kênh/)
  // Bỏ ý, sửa nội dung ý của chủ kênh cũng không.
  s = await script()
  expect((await send(at('beats'), { beats: s.beats.slice(1).map(({ id, idea, factIds }) => ({ id, idea, factIds })), rev: s.rev })).status).toBe(400)
})

test('thứ có từ trước khi bật là của chủ kênh; thêm ý mới thì được', async () => {
  const { rev } = await kit.research.get(slug)
  const s = await kit.script.start(slug, 'g1', {}, rev)
  await turnOn()
  const beats = s.beats.map(({ id, idea, factIds }) => ({ id, idea, factIds }))
  expect((await send(at('beats'), { beats: beats.map((x, i) => (i ? x : { ...x, idea: 'Khác' })), rev: s.rev })).body.error).toMatch(/chủ kênh/)
  expect((await send(at('beats'), { beats: beats.toReversed(), rev: s.rev })).body.error).toMatch(/thứ tự/)
  await ok(at('beats'), { beats: [...beats, { idea: 'Ý thêm', factIds: ['f1'] }], rev: s.rev })
  expect((await script()).beats).toHaveLength(beats.length + 1)
  // Không bao giờ bỏ kịch bản đang có để làm lại.
  expect((await send(at('angle'), { angleId: 'g2', replace: true, rev: (await kit.research.get(slug)).rev })).status).toBe(400)
})

test('chủ kênh bỏ duyệt thì agent không duyệt lại; viết nhận xét là giao phần đó cho agent', async () => {
  await turnOn()
  await pickAngle()
  const { id } = (await script()).beats[0]!
  await write(id)
  await approveLines(id)
  await ok(at(`beats/${id}/approve`), { approved: false, rev: (await script()).rev }, { page: true })
  expect((await approveLines(id)).body.error).toMatch(/bỏ duyệt/)
  await ok(at(`beats/${id}/note`), { note: 'Ngắn hơn', rev: (await script()).rev }, { page: true })
  await ok(at(`beats/${id}/stagings`), { stagings: [staging('Ngắn.', { reply: 'Đã rút' })], answeredNote: 'Ngắn hơn' })
  const s = await script()
  await ok(at(`beats/${id}/choose`), { stagingId: s.beats[0]!.stagings.at(-1)!.id, rev: s.rev })
  expect((await approveLines(id)).status).toBe(200)
})

test('một phần chỉ đổi được 5 lần, để không sửa đi sửa lại mãi', async () => {
  await turnOn()
  await pickAngle()
  const { id } = (await script()).beats[0]!
  for (let i = 0; i < 5; i++) await write(id, `Lần ${i}.`)
  await expect(write(id, 'Lần nữa.')).rejects.toThrow(/5 lần/)
})

test('duyệt hình của tập, không đụng hình của tập khác hay hình chủ kênh đã duyệt', async () => {
  await kit.lockedStyle()
  await turnOn()
  await pickAngle()
  for (const { id } of (await script()).beats.slice(0, 1)) {
    await write(id)
    await approveLines(id)
    await ok(at(`beats/${id}/scenes`), { scenes: [scene((await script()).beats[0]!.lines.map((l) => l.id))] })
  }
  const c = await kit.characters.create(CHANNEL, { name: soldier.name })
  await kit.characters.generateOptions(c.slug, { count: 2 })
  const item = await kit.library.create(CHANNEL, 'background', { name: 'Cửa sông Bạch Đằng', description: 'river' })
  const stray = await kit.library.create(CHANNEL, 'background', { name: 'Kinh thành', description: 'city' })
  for (const x of [item, stray]) await kit.library.draw('background', x.slug, { count: 2 })
  await kit.queue.idle()
  const get = async (name: string) => (await kit.library.list('background')).find((x) => x.slug === name)!

  let now = await kit.characters.get(c.slug)
  const base = (assetId: string, rev: number, who: Who) => send(`/api/characters/${c.slug}/base`, { assetId, rev }, who)
  expect((await base(now.options[0]!.id, now.rev, {})).status).toBe(403)
  expect((await base(now.options[0]!.id, now.rev, { episode: slug })).status).toBe(200)
  now = await kit.characters.get(c.slug)
  // Nhìn lại thấy hình kia hợp hơn thì đổi được, vì hình này do agent chọn.
  expect((await base(now.options[1]!.id, now.rev, { episode: slug })).status).toBe(200)
  now = await kit.characters.get(c.slug)
  await base(now.options[0]!.id, now.rev, { page: true })
  now = await kit.characters.get(c.slug)
  expect((await base(now.options[1]!.id, now.rev, { episode: slug })).status).toBe(400)

  const review = async (name: string, index: number, who: Who) => {
    const x = await get(name)
    return send(`/api/library/background/${name}/review`, { assetId: x.options[index]!.id, status: 'approved', rev: x.rev }, who)
  }
  expect((await review(stray.slug, 0, { episode: slug })).body.error).toMatch(/không dùng/)
  expect((await review(item.slug, 0, { episode: slug })).status).toBe(200)
  // Chủ kênh tự bấm duyệt đúng hình đó: từ đây là của chủ kênh.
  expect((await review(item.slug, 0, { page: true })).status).toBe(200)
  expect((await review(item.slug, 1, { episode: slug })).status).toBe(400)
})

test('nhật ký, câu hỏi và báo cáo: còn thiếu thì không báo xong được, trừ khi nói lý do', async () => {
  expect((await send(at('auto/log'), { kind: 'did', text: 'a' })).status).toBe(400)
  await turnOn()
  await ok(at('auto/log'), { kind: 'decided', text: 'Chọn góc kể "Kẻ thua kể chuyện" vì có mâu thuẫn rõ' })
  await pickAngle()
  const { todo, setup } = await ok(at('auto/log'), { kind: 'ask', text: 'Chưa có giọng: bạn chọn giọng nào?' })
  expect(todo.join()).toMatch(/lời/)
  expect(setup).toEqual([expect.stringContaining('style')]) // giọng thì agent tự chọn cho từng vai
  const refused = await send(at('auto/finish'), { summary: 'Xong' })
  expect(refused.status).toBe(400)
  expect(refused.body.error).toMatch(/Còn thiếu.*lời/)
  await kit.research.correctFact(slug, 'f1', { disputed: true })
  const done = await ok(at('auto/finish'), { summary: 'Mới có góc kể', unfinished: 'Chưa có giọng' })
  expect(done).toMatchObject({ on: false, notes: [{ kind: 'decided' }, { kind: 'ask' }], report: { summary: 'Mới có góc kể', unfinished: 'Chưa có giọng' } })
  expect(done.report.check.join()).toMatch(/tranh cãi/)
  expect(done.report.check.join()).toMatch(/10 phút/)
  expect(done).not.toHaveProperty('mine')
  // Báo cáo xong là hết phép.
  expect((await approveLines((await script()).beats[0]!.id)).status).toBe(403)
  const { auto } = (await app.inject(`/api/episodes/${slug}`)).json()
  expect(auto).toMatchObject({ on: false, report: { unfinished: 'Chưa có giọng' } })
  // Bật lại không làm mất báo cáo chưa đọc.
  expect(await turnOn()).toMatchObject({ on: true, report: { unfinished: 'Chưa có giọng' } })
})

test('câu dẫn ghi là sự thật mà ý không gắn sự kiện thì vẫn bị chặn', async () => {
  await turnOn()
  await pickAngle()
  const s = await script()
  await ok(at('beats'), { beats: [{ idea: 'Mở đầu', factIds: [] }, ...s.beats.map(({ id, idea, factIds }) => ({ id, idea, factIds }))], rev: s.rev })
  const { id } = (await script()).beats[0]!
  const claim = { kind: 'narration', speaker: NARRATOR, text: 'Năm 938 có trận lớn.', invented: false }
  expect((await send(at(`beats/${id}/stagings`), { stagings: [{ situation: 'a', conflict: 'b', punchline: 'c', lines: [claim] }] })).status).toBe(400)
})

test('qua MCP: tự chọn hình gốc và duyệt hình bằng cách ghi tập', async () => {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js')
  const { InMemoryTransport } = await import('@modelcontextprotocol/sdk/inMemory.js')
  const { createMcpServer } = await import('../src/mcp/server.ts')
  const [a, b] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'test', version: '1' })
  await Promise.all([createMcpServer(await app.listen({ port: 0, host: '127.0.0.1' })).connect(a), client.connect(b)])
  await kit.lockedStyle()
  await turnOn()
  await pickAngle()
  await write((await script()).beats[0]!.id)
  const c = await kit.characters.create(CHANNEL, { name: soldier.name })
  await kit.characters.generateOptions(c.slug, { count: 1 })
  await kit.queue.idle()
  const { options, rev } = await kit.characters.get(c.slug)
  const args = { slug: c.slug, assetId: options[0]!.id, rev }
  expect((await client.callTool({ name: 'choose_base', arguments: args })).isError).toBe(true)
  expect((await client.callTool({ name: 'choose_base', arguments: { ...args, episode: slug } })).isError).toBeFalsy()
  await client.close()
})

test('giao tới kịch bản: todo chỉ tính lời, lời duyệt xong là báo cáo được, không tự duyệt cảnh hay hình', async () => {
  const on = await ok(at('auto'), { on: true, until: 'script' }, { said: 'tự làm tới hết kịch bản thôi' })
  expect(on).toMatchObject({ on: true, until: 'script', setup: [] })
  await pickAngle()
  const { beats } = await script()
  for (const { id } of beats) { await write(id); expect((await approveLines(id)).status).toBe(200) }
  const { id } = beats[0]!
  const lines = (await script()).beats[0]!.lines.map((l) => l.id)
  // Gửi cảnh là việc thường của agent, chỉ không được tự duyệt.
  await ok(at(`beats/${id}/scenes`), { scenes: [scene(lines)] })
  const refused = await send(at(`board/${id}/approve`), { approved: true, rev: (await board()).rev })
  expect(refused.status).toBe(400)
  expect(refused.body.error).toMatch(/chỉ giao tới hết kịch bản/)
  expect((await kit.auto.status(slug)).todo).toEqual([])
  expect(await ok(at('auto/finish'), { summary: 'Xong lời' })).toMatchObject({ on: false, report: { summary: 'Xong lời' } })
  // Báo cáo không nhắc chuyện dựng video khi chưa giao tới đó.
  expect((await kit.auto.status(slug)).report!.check.join()).not.toMatch(/timeline/i)
})

test('đổi mốc dừng khi đang bật; bật lại mà không nói mốc thì làm tới video', async () => {
  await ok(at('auto'), { on: true, until: 'scenes' }, { said: 'làm tới cảnh' })
  expect((await kit.auto.status(slug)).setup).toEqual([])
  await pickAngle()
  expect((await kit.auto.status(slug)).todo.join()).toMatch(/lời.*cảnh/)
  expect((await kit.auto.status(slug)).todo).toHaveLength(2)
  expect(await ok(at('auto'), { on: true }, { said: 'cứ làm tiếp' })).toMatchObject({ until: 'scenes' })
  expect(await kit.auto.isOn(slug, 'scenes')).toBe(true)
  expect(await kit.auto.isOn(slug, 'video')).toBe(false)
  // Agent không tự nới mốc mà thiếu lời chủ kênh.
  expect((await send(at('auto'), { on: true, until: 'video' })).status).toBe(400)
  await ok(at('auto'), { on: false })
  expect(await turnOn()).toMatchObject({ until: 'video' })
  expect(await kit.auto.isOn(slug, 'video')).toBe(true)
})
