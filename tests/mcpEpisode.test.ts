import { readFile } from 'node:fs/promises'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { createMcpServer } from '../src/mcp/server.ts'
import { createApp } from '../src/server/app.ts'
import { startKit, type Kit } from './kit.ts'

let kit: Kit
let app: FastifyInstance
let client: Client
beforeEach(async () => {
  kit = await startKit()
  app = createApp(kit)
  const [a, b] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'test', version: '1' })
  await Promise.all([createMcpServer(await app.listen({ port: 0, host: '127.0.0.1' })).connect(a), client.connect(b)])
})
afterEach(async () => {
  await client.close()
  await app.close()
  await kit.close()
})
const call = async (name: string, args: Record<string, unknown> = {}) => {
  const res = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] }
  return { isError: Boolean(res.isError), text: res.content[0]!.text }
}
const json = async (name: string, args = {}) => {
  const { isError, text } = await call(name, args)
  if (isError) throw new Error(text)
  return JSON.parse(text)
}
/** Ba ví dụ trong SKILL.md, theo thứ tự: research, stage, board. */
const examples = async () => {
  const skill = await readFile(new URL('../.claude/skills/paper-puppet-script/SKILL.md', import.meta.url), 'utf8')
  return [...skill.matchAll(/```json\r?\n([\s\S]*?)```/g)].map((m) => m[1]!)
}

test('agent làm hết phần của mình qua MCP bằng đúng ví dụ trong SKILL.md, chủ kênh duyệt qua service', async () => {
  const [research, stage, board] = (await examples()) as [string, string, string]
  expect((await json('get_channel_profile')).voice).toBeTruthy()
  const { slug } = await json('create_episode', { title: 'Bạch Đằng', topic: 'Ngô Quyền năm 938' })
  const batch = JSON.parse(research)
  await json('add_research', { slug, ...batch })
  await json('correct_fact', { slug, id: batch.facts[0].id, disputed: true })
  const { rev } = await kit.research.get(slug)
  let s = await kit.script.start(slug, batch.angles[0].id, {}, rev)
  const beat = s.beats[0]!.id
  await json('propose_stagings', { slug, beat, ...JSON.parse(stage) })
  s = (await kit.script.get(slug))!
  s = await kit.script.choose(slug, beat, s.beats[0]!.stagings[0]!.id, {}, s.rev)
  s = await kit.script.approve(slug, beat, true, s.rev)
  const filled = board.replace(/<id câu (\d+)>/g, (_, n) => s.beats[0]!.lines[Number(n) - 1]!.id)
  await json('propose_scenes', { slug, beat, ...JSON.parse(filled) })
  expect((await json('get_episode', { slug, part: 'storyboard' })).beats[0].current.scenes.length).toBeGreaterThan(0)
  expect((await json('get_drawing_needs', { slug })).characters.length).toBeGreaterThan(0)
  expect(await json('propose_short', { slug, title: 'Ngắn', lineIds: [s.beats[0]!.lines[0]!.id] })).toMatchObject({ saved: true, seconds: expect.any(Number) })
  expect(await json('set_episode_length', { slug, minMinutes: 14, maxMinutes: 16 })).toMatchObject({ minMinutes: 14 })
  expect((await json('get_episode', { slug, part: 'shorts' })).shorts).toHaveLength(1)
  expect(await json('list_episodes')).toMatchObject([{ slug, title: 'Bạch Đằng' }])
})

test('không có công cụ chọn góc kể, chọn cách diễn hay duyệt', async () => {
  const names = (await client.listTools()).tools.map((t) => t.name)
  expect(names.filter((n) => /approve|choose|accept|angle|note|edit/.test(n))).toEqual([])
})

test('get_episode trả từng phần; part sai → lỗi', async () => {
  const { slug } = await kit.episodes.create('lich-su-hai', { title: 'A', topic: 'b' })
  expect(await json('get_episode', { slug, part: 'research' })).toMatchObject({ episode: { slug }, sources: [], angles: [] })
  expect(await json('get_episode', { slug, part: 'script' })).toMatchObject({ episode: { slug }, message: expect.stringContaining('góc kể') })
  expect((await call('get_episode', { slug, part: 'tat-ca' })).isError).toBe(true)
  expect(await call('get_episode', { slug: 'khong-co', part: 'research' })).toEqual({ isError: true, text: 'Không có tập "khong-co"' })
})

test('kịch bản trả cho agent có đủ nhận xét, nhưng không kèm dữ liệu nội bộ', async () => {
  const { slug } = await kit.episodes.create('lich-su-hai', { title: 'A', topic: 'b' })
  await json('add_research', { slug, ...JSON.parse((await examples())[0]!) })
  const r = await kit.research.get(slug)
  const s = await kit.script.start(slug, r.angles[0]!.id, {}, r.rev)
  await kit.script.setNote(slug, s.beats[0]!.id, 'Ngắn hơn', s.rev)
  const { text } = await call('get_episode', { slug, part: 'script' })
  expect(JSON.parse(text).beats[0]).toMatchObject({ note: 'Ngắn hơn', approved: false, stale: false })
  expect(text).not.toContain('Basis')
})
