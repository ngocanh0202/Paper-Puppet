import { afterEach, beforeEach, expect, test } from 'vitest'
import { createApp } from '../src/server/app.ts'
import { findEpisodes, type EpisodeCard, type Mark, type StudioView } from '../src/shared/studio.ts'
import { CHANNEL, startKit, type Kit } from './kit.ts'

const card = (title: string, mark: Mark = 'doing', name?: string) => ({ slug: title, title, mark, ...(name && { name }) }) as EpisodeCard
const all = [card('Thánh Gióng', 'posted', 'Đứa bé ba tuổi ăn hết gạo cả làng'), card('Tấm Cám', 'done'), card('Thạch Sanh'), card('Sự tích dưa hấu', 'paused')]
const find = (text: string, mark?: Mark) => findEpisodes(all, text, mark).shown.map((c) => c.title)

test('tìm không cần dấu, hoa thường hay đúng thứ tự từ; tìm cả tiêu đề video', () => {
  for (const text of ['giong', 'Gióng', '  GIONG thanh ', 'ba tuoi', 'đứa bé']) expect(find(text), text).toEqual(['Thánh Gióng'])
  expect(find('dua')).toEqual(['Sự tích dưa hấu', 'Thánh Gióng'])
  expect(find('không có')).toEqual([])
})

test('xem tất cả thì tập đã đăng xếp cuối, còn lại giữ thứ tự; lọc theo nhãn thì chỉ còn nhãn đó', () => {
  expect(find('')).toEqual(['Tấm Cám', 'Thạch Sanh', 'Sự tích dưa hấu', 'Thánh Gióng'])
  expect(find('', 'paused')).toEqual(['Sự tích dưa hấu'])
  expect(find('giong', 'paused')).toEqual([])
})

test('số trên nút lọc đếm theo chữ đang tìm', () => {
  expect(findEpisodes(all, '').counts).toEqual({ all: 4, doing: 1, paused: 1, done: 1, posted: 1 })
  expect(findEpisodes(all, 'th', 'paused').counts).toEqual({ all: 2, doing: 1, paused: 0, done: 0, posted: 1 })
})

let kit: Kit
beforeEach(async () => { kit = await startKit() })
afterEach(() => kit.close())
const ask = (method: 'GET' | 'POST', url: string, payload?: object, headers: Record<string, string> = {}) => createApp(kit).inject({ method, url, ...(payload && { payload }), headers })
const studio = async () => (await ask('GET', '/api/studio')).json() as StudioView
const agent = { 'x-paper-puppet-actor': 'agent' }

test('đổi nhãn: thẻ hiện ngay, tập không nhảy lên đầu, lấy lại từ Thùng rác vẫn còn nhãn', async () => {
  const a = await kit.episodes.create(CHANNEL, { title: 'Một', topic: 'x' })
  await new Promise((r) => setTimeout(r, 30))
  const b = await kit.episodes.create(CHANNEL, { title: 'Hai', topic: 'x' })
  const before = await studio()
  expect(before.episodes.map((e) => [e.slug, e.mark, e.markRev])).toEqual([[b.slug, 'doing', 0], [a.slug, 'doing', 0]])
  await new Promise((r) => setTimeout(r, 30))
  expect((await ask('POST', `/api/episodes/${a.slug}/mark`, { mark: 'posted', rev: 0 })).json()).toMatchObject({ mark: 'posted', rev: 1 })
  const after = await studio()
  expect(after.episodes.map((e) => [e.slug, e.mark, e.markRev])).toEqual([[b.slug, 'doing', 0], [a.slug, 'posted', 1]])
  expect(after.episodes[1]!.changedAt).toBe(before.episodes[1]!.changedAt)
  await kit.trash.trash(a.slug)
  await kit.trash.restore(a.slug)
  expect((await studio()).episodes.find((e) => e.slug === a.slug)!.mark).toBe('posted')
})

test('nhãn là việc của chủ kênh, kể cả khi tập đang tự động; rev cũ, nhãn lạ, tập lạ bị từ chối', async () => {
  const { slug } = await kit.episodes.create(CHANNEL, { title: 'Một', topic: 'x' })
  const url = `/api/episodes/${slug}/mark`
  await kit.auto.set(slug, true)
  expect((await ask('POST', url, { mark: 'done', rev: 0 }, agent)).statusCode).toBe(403)
  expect((await ask('POST', url, { mark: 'done', rev: 0 }, { ...agent, 'x-paper-puppet-owner-said': encodeURIComponent('đánh dấu xong đi') })).statusCode).toBe(200)
  expect((await ask('POST', url, { mark: 'paused', rev: 0 })).statusCode).toBe(409)
  expect((await ask('POST', url, { mark: 'la', rev: 1 })).statusCode).toBe(400)
  expect((await ask('POST', '/api/episodes/khong-co/mark', { mark: 'done', rev: 0 })).statusCode).toBe(404)
})
