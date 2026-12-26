import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { FastifyInstance } from 'fastify'
import sharp from 'sharp'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { createMcpServer } from '../src/mcp/server.ts'
import { createApp } from '../src/server/app.ts'
import { startKit, type Kit } from './kit.ts'

let kit: Kit
let app: FastifyInstance
let client: Client
const connect = async (url: string) => {
  const [a, b] = InMemoryTransport.createLinkedPair()
  const c = new Client({ name: 'test', version: '1' })
  await Promise.all([createMcpServer(url).connect(a), c.connect(b)])
  return c
}
beforeEach(async () => {
  kit = await startKit()
  app = createApp(kit)
  client = await connect(await app.listen({ port: 0, host: '127.0.0.1' }))
})
afterEach(async () => {
  await client.close()
  await app.close()
  await kit.close()
})
const call = async (name: string, args: Record<string, unknown> = {}, c = client) => {
  const res = (await c.callTool({ name, arguments: args })) as { isError?: boolean; content: any[] }
  return { ...res, text: res.content.find((x) => x.type === 'text')?.text as string, image: res.content.find((x) => x.type === 'image') }
}
const json = async (name: string, args = {}) => {
  const res = await call(name, args)
  if (res.isError) throw new Error(res.text)
  return JSON.parse(res.text)
}

test('đi trọn đường từ style tới biểu cảm qua MCP', async () => {
  await json('seed_styles')
  expect(await json('generate_style', { id: 'net-tho' })).toMatchObject({ queued: 3 })
  await kit.queue.idle()
  expect(await json('lock_style', { id: 'net-tho', palette: ['#111'], line_weight: 'dày', head_body_ratio: '1:2' })).toMatchObject({ version: 1 })
  const c = await json('create_character', { name: 'Hoằng Tháo' })
  await kit.characters.chooseBase(c.slug, c.options[0].id, c.rev)
  await json('set_face_box', { slug: c.slug, x: 50, y: 40, w: 90, h: 80 })
  expect(await json('draw_expressions', { slug: c.slug, expression: 'all' })).toMatchObject({ queued: 8 })
  await kit.queue.idle()
  expect(Object.keys((await json('get_character', { slug: c.slug })).expressions)).toHaveLength(4)
})

test('list_jobs tóm tắt, không trả prompt dài của mọi lượt vẽ', async () => {
  kit.comfy.failNext('XPU out of memory')
  await json('seed_styles')
  await json('generate_style', { id: 'all' })
  await kit.queue.idle()
  const { text } = await call('list_jobs')
  expect(JSON.parse(text)).toMatchObject({ counts: { done: 14, failed: 1 }, active: [], failed: [{ error: 'SamplerCustomAdvanced: XPU out of memory' }] })
  expect(text.length).toBeLessThan(1000)
})

test('view_image trả hình thu nhỏ kèm kích thước gốc để đặt khung mặt', async () => {
  const big = await sharp({ create: { width: 832, height: 1216, channels: 3, background: '#ff00ff' } }).png().toBuffer()
  await kit.store.saveMedia('library/to.png', big)
  const { image, text } = await call('view_image', { file: 'library/to.png' })
  expect(JSON.parse(text)).toMatchObject({ original: { width: 832, height: 1216 } })
  const shown = await sharp(Buffer.from(image.data, 'base64')).metadata()
  expect(Math.max(shown.width, shown.height)).toBeLessThanOrEqual(1024)
  expect((await call('view_image', { file: '../../package.json' })).isError).toBe(true)
})

test('mọi công cụ làm việc của chủ kênh đều bắt buộc có ownerSaid', async () => {
  const { tools } = await client.listTools()
  const owner = tools.filter((t) => 'ownerSaid' in (t.inputSchema.properties ?? {}))
  expect(owner.map((t) => t.name).sort()).toEqual(['answer_scene_proposal', 'approve', 'back_up', 'change_settings', 'choose_angle', 'choose_base', 'choose_staging', 'choose_take', 'connect_agent', 'decide_story_point', 'edit_gesture', 'edit_lines', 'edit_my_part', 'edit_scenes', 'edit_short', 'edit_sound', 'edit_timeline_as_owner', 'edit_turn', 'install_update', 'pick_style_image', 'redo_timeline', 'remove_gesture', 'remove_my_part', 'remove_short', 'remove_sound', 'remove_turn', 'review_gesture', 'review_image', 'review_library_item', 'review_my_part', 'review_turn', 'set_beats', 'set_update_token', 'switch_episode_style', 'undo_lines', 'undo_timeline', 'update_profile', 'use_data_folder', 'write_note'])
  for (const t of owner) expect(t.inputSchema.required, t.name).toContain('ownerSaid')
})

test('công cụ chỉ đọc được đánh dấu để agent không hỏi phép thừa', async () => {
  const readOnly = (await client.listTools()).tools.filter((t) => t.annotations?.readOnlyHint).map((t) => t.name).sort()
  expect(readOnly).toEqual(['check_comfyui', 'check_render', 'check_voice', 'get_channel_profile', 'get_character', 'get_drawing_needs', 'get_episode', 'get_settings', 'get_status', 'get_timeline', 'get_update', 'get_video_assets', 'get_voice', 'list_agents', 'list_characters', 'list_episodes', 'list_gestures', 'list_jobs', 'list_library', 'list_my_parts', 'list_owner_actions', 'list_paper_parts', 'list_renders', 'list_sounds', 'list_styles', 'list_turns', 'preview_gesture', 'preview_my_part', 'preview_paper', 'preview_turn', 'read_episode', 'read_guide', 'view_frame', 'view_image'])
})

test('lỗi trả về dạng kết quả lỗi có lời báo, không làm rớt kết nối', async () => {
  expect(await call('get_character', { slug: 'khong-co' })).toMatchObject({ isError: true, text: 'Không có nhân vật "khong-co"' })
  expect((await call('set_face_box', { slug: 'a', x: 'hai' })).isError).toBe(true)
  const lost = await connect('http://127.0.0.1:9')
  expect((await call('list_styles', {}, lost)).text).toBe('Paper Puppet chưa mở. Hãy mở app Paper Puppet, hoặc chạy npm start nếu dùng bản mã nguồn')
  await lost.close()
  expect(await json('list_styles')).toBeTruthy()
})

test('chạy thật qua stdio từ thư mục khác', async () => {
  const c = new Client({ name: 'test', version: '1' })
  await c.connect(new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(new URL('../scripts/mcp.mjs', import.meta.url))], cwd: tmpdir() }))
  expect((await c.listTools()).tools).toHaveLength(111)
  expect(c.getInstructions()).toContain('chủ kênh')
  await c.close()
})
