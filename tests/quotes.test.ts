import { createServer, type Server } from 'node:http'
import { gzipSync } from 'node:zlib'
import { afterEach, expect, test } from 'vitest'
import { hasQuote, isInside, openPage, pageText } from '../src/server/quotes.ts'
import { fact, source, startEpisodeKit } from './episodeKit.ts'

const closers: (() => Promise<unknown>)[] = []
afterEach(async () => { await Promise.all(closers.splice(0).map((c) => c())) })
const LONG = 'Chuyện xưa kể rằng ở quận Cao Bình có hai vợ chồng tuổi già mà chưa có con. '.repeat(6)

test('tìm câu trích: bỏ qua hoa thường, dấu câu, khoảng trắng và cách đặt dấu thanh', () => {
  const page = 'Lý Thông bèn  lừa Thạch Sanh đi canh miếu, “thế mạng” cho mình. Hoà bình trở lại, thuỷ thủ mừng.'
  expect(hasQuote(page, 'lý thông bèn lừa Thạch Sanh đi canh miếu, "thế mạng" cho mình')).toBe(true)
  expect(hasQuote(page, 'Hòa bình trở lại, thủy thủ mừng')).toBe(true)
  expect(hasQuote(page.normalize('NFD'), 'Hòa bình')).toBe(true)
  expect(hasQuote(page, 'Lý Thông bèn mời Thạch Sanh đi canh miếu')).toBe(false)
  // Khác dấu thanh là khác chữ.
  expect(hasQuote(page, 'Hoa bình trở lại')).toBe(false)
})

test('câu trích có dấu ba chấm: từng đoạn phải có, đúng thứ tự', () => {
  const page = 'Chàng gảy đàn. Quân giặc nghe tiếng đàn. Ai nấy bủn rủn chân tay.'
  expect(hasQuote(page, 'Chàng gảy đàn [...] bủn rủn chân tay')).toBe(true)
  expect(hasQuote(page, 'Chàng gảy đàn… bủn rủn…')).toBe(true)
  expect(hasQuote(page, 'bủn rủn chân tay ... Chàng gảy đàn')).toBe(false)
  expect(hasQuote(page, '...')).toBe(false)
})

test('trang web thành chữ: bỏ mã lệnh, giữ chữ bị thẻ cắt ngang, đọc mã chữ, bỏ số chú thích', () => {
  const text = pageText('<html><head><title>x</title><style>p{}</style></head><body><script>var a = "<p>giả</p>"</script><!-- ẩn --><p>Th&#7841;ch <b>S</b>anh l&agrave; con<sup>[12]</sup> c&#x1EE7;a Ng&#7885;c Ho&agrave;ng</p><p>Hết</p></body></html>')
  expect(hasQuote(text, 'Thạch Sanh là con của Ngọc Hoàng')).toBe(true)
  expect(text).not.toContain('giả')
  expect(text).not.toContain('ẩn')
  expect(pageText('<p>a</p><script>không đóng')).toContain('a')
})

test('địa chỉ trong máy và trong mạng nhà thì nhận ra', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '172.16.0.9', '169.254.169.254', '0.0.0.0', '100.64.0.1', '::1', '::', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '64:ff9b::7f00:1']) expect(isInside(ip), ip).toBe(true)
  for (const ip of ['8.8.8.8', '172.32.0.1', '2606:4700::1111']) expect(isInside(ip), ip).toBe(false)
})

async function serve(reply: (path: string) => { status?: number; headers?: Record<string, string>; body?: string | Buffer }, host = '127.0.0.1') {
  const seen: string[] = []
  const agents: string[] = []
  const server: Server = createServer((req, res) => {
    seen.push(req.url!)
    agents.push(req.headers['user-agent'] ?? '')
    const { status = 200, headers = { 'content-type': 'text/html; charset=utf-8' }, body = '' } = reply(req.url!)
    res.writeHead(status, headers).end(body)
  })
  await new Promise<void>((done) => server.listen(0, host, done))
  closers.push(() => new Promise((done) => { server.closeAllConnections(); server.close(done) }))
  return { url: `http://${host}:${(server.address() as { port: number }).port}`, seen, agents }
}
const anywhere = { inside: () => false }

test('mở trang thật: theo chuyển hướng, giải nén; PDF, trang lỗi, trang trống thì là không đọc được', async () => {
  const web = await serve((path) => ({
    '/cu': { status: 302, headers: { location: '/moi' } },
    '/moi': { headers: { 'content-type': 'text/html', 'content-encoding': 'gzip' }, body: gzipSync(`<p>${LONG}</p>`) },
    '/pdf': { headers: { 'content-type': 'application/pdf' }, body: '%PDF' },
    '/trong': { body: '<div id="root"></div>' },
    '/vong': { status: 302, headers: { location: '/vong' } },
  } as Record<string, object>)[path] ?? { status: 404, body: LONG })
  expect(await openPage(`${web.url}/cu`, anywhere)).toContain('Cao Bình')
  for (const bad of ['/pdf', '/trong', '/vong', '/mat']) expect(await openPage(web.url + bad, anywhere), bad).toBeNull()
  // Không để lộ tên công cụ cho trang lạ.
  expect(web.agents.join()).not.toMatch(/puppet/i)
})

test('không mở địa chỉ trong máy, kể cả khi trang ngoài chuyển hướng vào hay tên miền trỏ vào', async () => {
  const home = await serve(() => ({ body: LONG }))
  expect(await openPage(home.url)).toBeNull()
  expect(await openPage(home.url.replace('127.0.0.1', 'localhost'))).toBeNull()
  expect(await openPage('file:///C:/Windows/win.ini')).toBeNull()
  const outside = await serve(() => ({ status: 302, headers: { location: home.url } }), '127.0.0.2')
  expect(await openPage(outside.url, { inside: (ip) => ip === '127.0.0.1' })).toBeNull()
  expect(outside.seen).toHaveLength(1)
  expect(home.seen).toEqual([])
})

test('trang quá nặng hoặc quá chậm thì bỏ', async () => {
  const web = await serve(() => ({ body: LONG.repeat(50) }))
  expect(await openPage(web.url, { ...anywhere, maxBytes: 1000 })).toBeNull()
  const slow = createServer(() => {})
  await new Promise<void>((done) => slow.listen(0, '127.0.0.1', done))
  closers.push(() => new Promise((done) => { slow.closeAllConnections(); slow.close(done) }))
  expect(await openPage(`http://127.0.0.1:${(slow.address() as { port: number }).port}`, { ...anywhere, timeoutMs: 50 })).toBeNull()
})

test('kiểm câu trích của tập: ghi yes, no, unread; mỗi trang mở một lần; sửa câu trích thì kiểm lại', async () => {
  const opened: string[] = []
  const kit = await startEpisodeKit({ openPage: async (url) => { opened.push(url); return url.includes('hong') ? null : `${LONG} bèn sai người đem cọc lớn vạt nhọn.` } })
  closers.push(kit.close)
  await kit.research.add(kit.slug, {
    sources: [source('s2', { url: 'https://example.org/hong' })],
    facts: [fact('f3', { citations: [{ sourceId: 's1', quote: 'câu tự bịa' }] }), fact('f4', { citations: [{ sourceId: 's2', quote: 'gì đó' }] })],
  })
  const found = async () => Object.fromEntries((await kit.research.get(kit.slug)).facts.map((f) => [f.id, f.citations[0]!.found]))
  expect(await found()).toEqual({ f1: undefined, f2: undefined, f3: undefined, f4: undefined })
  await kit.research.checkQuotes(kit.slug)
  expect(await found()).toEqual({ f1: 'yes', f2: 'yes', f3: 'no', f4: 'unread' })
  expect(opened.sort()).toEqual(['https://example.org/dvsktt', 'https://example.org/hong'])
  // Chỉ kiểm câu mới thì không mở lại trang nào; không đổi gì thì không tăng rev.
  const { rev } = await kit.research.get(kit.slug)
  await kit.research.checkQuotes(kit.slug, { fresh: true })
  expect(opened).toHaveLength(2)
  await kit.research.checkQuotes(kit.slug)
  expect((await kit.research.get(kit.slug)).rev).toBe(rev)
  await kit.research.correctFact(kit.slug, 'f3', { citations: [{ sourceId: 's1', quote: 'đem cọc lớn vạt nhọn' }] })
  expect((await found()).f3).toBeUndefined()
  await kit.research.checkQuotes(kit.slug, { fresh: true })
  expect((await found()).f3).toBe('yes')
})

test('trang chậm: hết giờ chung thì dừng, câu chưa kiểm để nguyên chứ không kết luận', async () => {
  const kit = await startEpisodeKit({ openPage: (url) => url.includes('cham') ? new Promise(() => {}) : Promise.resolve(`${LONG} bèn sai người đem cọc lớn vạt nhọn.`) })
  closers.push(kit.close)
  await kit.research.add(kit.slug, { sources: [source('s2', { url: 'https://example.org/cham' })], facts: [fact('f3', { citations: [{ sourceId: 's2', quote: 'gì đó' }] })] })
  const { facts } = await kit.research.checkQuotes(kit.slug, { withinMs: 100 })
  expect(facts.map((f) => f.citations[0]!.found)).toEqual(['yes', 'yes', undefined])
})

test('chỉ kiểm câu trích của sự kiện được nêu', async () => {
  const opened: string[] = []
  const kit = await startEpisodeKit({ openPage: async (url) => { opened.push(url); return null } })
  closers.push(kit.close)
  await kit.research.add(kit.slug, { sources: [source('s2', { url: 'https://example.org/moi' })], facts: [fact('f3', { citations: [{ sourceId: 's2', quote: 'gì đó' }] })] })
  await kit.research.checkQuotes(kit.slug, { facts: ['f3'] })
  expect(opened).toEqual(['https://example.org/moi'])
})

test('địa chỉ trong máy viết kiểu khác cũng nhận ra', () => {
  for (const ip of ['::7f00:1', '2002:7f00:1::1', 'fec0::1', '64:ff9b:1::1']) expect(isInside(ip), ip).toBe(true)
})
