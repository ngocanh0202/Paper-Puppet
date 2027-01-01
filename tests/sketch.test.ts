import { loadImage } from '@napi-rs/canvas'
import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { createApp } from '../src/server/app.ts'
import { NotFoundError } from '../src/server/errors.ts'
import { scene, startApprovedKit, type EpisodeKit } from './episodeKit.ts'

let kit: EpisodeKit
let app: FastifyInstance
let id: string
let lines: string[]
beforeEach(async () => {
  kit = await startApprovedKit()
  app = createApp(kit)
  const beat = (await kit.script.get(kit.slug))!.beats[0]!
  id = beat.id
  lines = beat.lines.map((l) => l.id)
})
afterEach(async () => { await app.close(); await kit.close() })
const rev = async () => (await kit.board.get(kit.slug)).rev

test('phác thảo ngay khi chưa có hình, giọng hay timeline; mỗi lần cắt khung một tấm; không lưu gì', async () => {
  await kit.board.propose(kit.slug, id, [scene([lines[0]!], { shot: { size: 'toan' } }), scene([lines[1]!], { shot: { size: 'trung' }, cuts: [{ lineId: lines[1]!, part: 0.5, size: 'can' }] })])
  const before = await rev()
  const { proposal, takes } = await kit.moments.sketch(kit.slug, id)
  expect(proposal).toBe(false)
  expect(takes.map((t) => [t.scene, t.shot, t.who])).toEqual([[1, 'Toàn cảnh', undefined], [2, 'Trung cảnh', undefined], [2, 'Cận cảnh', 'Lính Nam Hán']])
  const res = await app.inject({ url: `/api/episodes/${kit.slug}/board/${id}/sketch/sheet?width=200` })
  expect(res.headers['content-type']).toBe('image/png')
  const sheet = await loadImage(res.rawPayload)
  expect([sheet.width, sheet.height]).toEqual([3 * 206 - 6, 112])
  expect(await kit.timeline.get(kit.slug)).toBeNull()
  expect(await rev()).toBe(before)
})

test('đang có đề xuất thì phác thảo đề xuất', async () => {
  await kit.board.propose(kit.slug, id, [scene(lines)])
  await kit.board.approve(kit.slug, id, true, await rev())
  await kit.board.propose(kit.slug, id, [scene([lines[0]!]), scene([lines[1]!])])
  const { proposal, takes } = await kit.moments.sketch(kit.slug, id)
  expect(proposal).toBe(true)
  expect(takes.at(-1)!.scene).toBe(2)
})

test('ý lạ, ý chưa có cảnh, hoặc hỏi quá số khung thì báo rõ', async () => {
  await expect(kit.moments.sketch(kit.slug, 'ma')).rejects.toThrow(NotFoundError)
  await expect(kit.moments.sketch(kit.slug, id)).rejects.toThrow('chưa có cảnh')
  await kit.board.propose(kit.slug, id, [scene(lines)])
  await expect(kit.moments.sketchSheet(kit.slug, id, { from: 50, count: 4 })).rejects.toThrow('khung hình')
})
