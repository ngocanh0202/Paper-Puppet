import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, onTestFinished, test } from 'vitest'
import { createApp } from '../src/server/app.ts'
import type { QueuedRender } from '../src/shared/render.ts'
import { ExportStrip } from '../src/web/video/Exporting.tsx'
import { scene, startApprovedKit } from './episodeKit.ts'

const text = (queue: QueuedRender[]) => renderToStaticMarkup(createElement(ExportStrip, { queue, run: async () => true })).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const item = (id: string, extra: Partial<QueuedRender> = {}): QueuedRender => ({ id, slug: 'bach-dang', episode: 'Bạch Đằng', title: 'Video dài', draft: false, state: 'waiting', progress: 0, seconds: 65, ...extra })

test('dải báo nói đang xuất video nào của tập nào, và còn mấy video', () => {
  const all = text([item('a', { state: 'running', progress: 0.428 }), item('b', { title: 'Cọc', draft: true }), item('c', { episode: 'Hồ Gươm' })])
  expect(all).toMatch(/Đang xuất Bạch Đằng : Video dài/)
  expect(all).toContain('42%')
  expect(all).toContain('còn 2 video đang chờ')
  expect(all).toMatch(/Bạch Đằng : Cọc \(nháp\)/)
  expect(all).toMatch(/Hồ Gươm : Video dài/)
  expect(all).toContain('Hủy hết')
  const one = text([item('a', { state: 'running' })])
  expect(one).toContain('không còn video nào chờ')
  expect(one).not.toContain('Hủy hết')
})

test('hàng chờ xuất: kể đủ tên tập, đúng thứ tự; hủy một bản rồi hủy hết', async () => {
  const kit = await startApprovedKit()
  onTestFinished(kit.close)
  const { id, lines } = (await kit.script.get(kit.slug))!.beats[0]!
  await kit.board.propose(kit.slug, id, [scene(lines.map((l) => l.id))])
  await kit.timeline.build(kit.slug)
  const app = createApp(kit)
  const call = async (method: 'GET' | 'POST', url: string) => {
    const res = await app.inject({ method, url, headers: { host: '127.0.0.1' } })
    expect(res.statusCode, res.body).toBe(200)
    return res.json()
  }
  expect(await call('GET', '/api/renders')).toEqual([])
  const made = []
  for (let i = 0; i < 4; i++) made.push((await kit.renders.start(kit.slug, { draft: true, width: 320 })).id)
  const queue: QueuedRender[] = await call('GET', '/api/renders')
  expect(queue.map((r) => r.id)).toEqual(made)
  expect(queue[1]).toEqual({ id: made[1], slug: kit.slug, episode: 'Bạch Đằng', title: 'Video dài', draft: true, state: 'waiting', progress: 0, seconds: expect.any(Number) })
  expect((await call('GET', '/api/status')).render).toMatchObject({ episode: 'Bạch Đằng', title: 'Video dài', waiting: 3 })

  await kit.renders.cancel(kit.slug, made[1]!)
  expect((await call('GET', '/api/renders')).map((r: QueuedRender) => r.id)).toEqual([made[0], made[2], made[3]])
  expect(await call('POST', '/api/renders/cancel')).toEqual({ cancelled: 3 })
  expect(await call('GET', '/api/renders')).toEqual([])
  expect((await call('GET', '/api/status')).render).toBeNull()
  await kit.renders.idle()
  expect((await kit.renders.list(kit.slug)).map((r) => r.state)).toEqual(Array(4).fill('cancelled'))
  expect((await kit.store.list(`episodes/${kit.slug}/renders`)).filter((f) => !f.endsWith('.json'))).toEqual([])
  expect(await call('POST', '/api/renders/cancel')).toEqual({ cancelled: 0 })
}, 60_000)
