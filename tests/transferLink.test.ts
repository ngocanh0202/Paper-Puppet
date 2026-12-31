import { randomBytes } from 'node:crypto'
import { createServer, request } from 'node:http'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { download, readLink } from '../src/server/transfer/fetch.ts'
import { ShareHost, isPrivate, lanAddresses } from '../src/server/transfer/host.ts'
import { sha256 } from '../src/server/transfer/pack.ts'

const data = randomBytes(3_000_000)
let host: ShareHost
let link: string
let dir: string
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'pup link '))
  const file = join(dir, 'gửi.paperpuppet')
  await writeFile(file, data)
  host = new ShareHost(file, { app: 'paper-puppet', title: 'Bạch <Đằng>', bytes: data.length, sha256: await sha256(file) }, false)
  await host.listen(0)
  link = `http://127.0.0.1:${host.port}${host.path()}`
})
afterEach(() => host.close())
const never = new AbortController().signal
const into = () => mkdtemp(join(tmpdir(), 'pup về '))
const fast = { waitMs: 5, retries: 3 }

test('tải về đúng từng byte, báo tiến độ, đếm lượt đã xong', async () => {
  const seen: number[] = []
  const { file, info } = await download(link, await into(), (done) => seen.push(done), never, fast)
  expect((await readFile(file)).equals(data)).toBe(true)
  expect(info.title).toBe('Bạch <Đằng>')
  expect(seen.at(-1)).toBe(data.length)
  await expect.poll(() => host.done).toBe(1)
  expect(host.progress()).toBeNull()
})

test('chỉ có hai đường đọc; sai mã, đường khác, gửi lên đều như không có gì', async () => {
  const at = (path: string, init?: RequestInit) => fetch(`http://127.0.0.1:${host.port}${path}`, init).then((r) => r.status)
  expect(await at(host.path())).toBe(200)
  for (const path of ['/', '/api/status', '/t/', `/t/${'a'.repeat(22)}`, `${host.path()}/../..`, `${host.path()}/x`, `${host.path()}a`]) expect(await at(path), path).toBe(404)
  for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) expect(await at(host.path(), { method })).toBe(404)
  expect(host.token.length).toBeGreaterThanOrEqual(22)
  const html = await fetch(link, { headers: { accept: 'text/html' } }).then((r) => r.text())
  expect(html).toContain('Nhận tập phim')
  expect(html).not.toContain('<Đằng>')
})

test('đọc theo khúc', async () => {
  const get = (range: string) => fetch(`${link}/file`, { headers: { range } })
  const part = await get('bytes=10-19')
  expect([part.status, part.headers.get('content-range')]).toEqual([206, `bytes 10-19/${data.length}`])
  expect(Buffer.from(await part.arrayBuffer()).equals(data.subarray(10, 20))).toBe(true)
  expect((await get(`bytes=${data.length}-`)).status).toBe(416)
})

/** Đứng giữa hai máy và cắt kết nối sau mỗi `cut` byte. */
async function flaky(cut: number) {
  const ranges: (string | undefined)[] = []
  const server = createServer((req, res) => {
    if (req.url!.endsWith('/file')) ranges.push(req.headers.range)
    request({ port: host.port, path: req.url, headers: req.headers }, (from) => {
      res.writeHead(from.statusCode!, from.headers)
      let sent = 0
      from.on('data', (d: Buffer) => { sent += d.length; res.write(d, () => { if (sent >= cut) res.destroy() }) })
      from.on('end', () => res.end())
      from.on('error', () => {})
    }).end()
  })
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  const { port } = server.address() as { port: number }
  return { ranges, link: `http://127.0.0.1:${port}${host.path()}`, close: () => { server.closeAllConnections(); server.close() } }
}
test('đứt mạng giữa chừng thì tải tiếp từ chỗ dở', async () => {
  const middle = await flaky(700_000)
  try {
    const { file } = await download(middle.link, await into(), () => {}, never, fast)
    expect((await readFile(file)).equals(data)).toBe(true)
    expect(middle.ranges.length).toBeGreaterThan(1)
    expect(middle.ranges.slice(1).some((r) => /^bytes=[1-9]\d*-$/.test(r ?? ''))).toBe(true)
  } finally { middle.close() }
})

test('máy gửi đã dừng, hoặc đổi mã, thì nói rõ phải làm gì', async () => {
  await expect(download(link.slice(0, -4) + 'zzzz', await into(), () => {}, never, fast)).rejects.toThrow(/chia sẻ lại/)
  await host.close()
  await expect(download(link, await into(), () => {}, never, fast)).rejects.toThrow(/Không gọi được/)
})

test('bấm dừng khi đang tải', async () => {
  const stop = new AbortController()
  await expect(download(link, await into(), () => stop.abort(), stop.signal, fast)).rejects.toThrow()
})

test('chỉ nhận link đúng dạng, và http chỉ trong mạng nhà', () => {
  const t = '/t/abcdefghijklmnopqrstuv'
  for (const good of [`http://192.168.1.5:4320${t}`, `http://10.0.0.2:4320${t}`, ` https://a-b.trycloudflare.com${t} `]) expect(readLink(good).pathname).toBe(t)
  for (const bad of ['', 'abc', `http://example.com${t}`, 'https://example.com/', `ftp://192.168.1.5${t}`, `https://a:b@example.com${t}`, `file:///c:${t}`]) expect(() => readLink(bad), bad).toThrow(/Link/)
})

test('chọn địa chỉ mạng: wifi nhà trước, card ảo sau, không đưa địa chỉ công cộng', () => {
  const net = (address: string) => [{ address, family: 'IPv4', internal: address.startsWith('127.') }] as never
  expect(lanAddresses({ 'vEthernet (WSL)': net('172.20.0.1'), Loopback: net('127.0.0.1'), Ethernet: net('10.0.0.4'), 'Wi-Fi': net('192.168.1.5'), Dial: net('8.8.4.4'), VirtualBox: net('192.168.56.1') })).toEqual(['192.168.1.5', '10.0.0.4', '192.168.56.1', '172.20.0.1'])
  expect(['8.8.8.8', '172.32.0.1', '192.169.0.1', '2001:db8::1'].some(isPrivate)).toBe(false)
  expect(['::1', '::ffff:192.168.1.9', '172.16.0.1', 'fe80::1'].every(isPrivate)).toBe(true)
})
