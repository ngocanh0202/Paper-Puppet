import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingHttpHeaders, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'

const listen = async (server: Server, port = 0) => {
  await new Promise<void>((r) => server.listen(port, '127.0.0.1', r))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

/** GitHub giả: trang phát hành của repo, và kho file ở một địa chỉ khác như GitHub thật. */
export async function startFakeGithub({ version = '9.9.9', installer = Buffer.from('bộ cài giả'), port = 0 } = {}) {
  const fake = {
    url: '', version, installer, token: 'github_pat_dung' as string | null, down: false,
    /** Chữ trong file .sha256; mặc định là mã đúng. */
    sum: null as string | null, digest: null as string | null, until: '2027-06-01 08:00:00 UTC',
    /** Header mà kho file nhận được. */
    storage: [] as IncomingHttpHeaders[], hold: null as Promise<void> | null,
    close: async () => { for (const s of [api, files]) { s.closeAllConnections(); await new Promise((r) => s.close(r)) } },
  }
  const send = (res: ServerResponse, code: number, body: object, headers = {}) => res.writeHead(code, { 'content-type': 'application/json', ...headers }).end(JSON.stringify(body))
  const sha = () => createHash('sha256').update(fake.installer).digest('hex')
  const files = createServer(async (req, res) => {
    fake.storage.push(req.headers)
    const half = fake.installer.length >> 1
    res.writeHead(200, { 'content-length': fake.installer.length })
    res.write(fake.installer.subarray(0, half))
    await fake.hold
    res.end(fake.installer.subarray(half))
  })
  const store = await listen(files)
  const api = createServer((req, res) => {
    if (fake.down) return void send(res, 502, {})
    const said = req.headers.authorization
    if (said && said !== `Bearer ${fake.token}`) return void send(res, 401, { message: 'Bad credentials' })
    if (fake.token && !said) return void send(res, 404, { message: 'Not Found' })
    const name = `Paper-Puppet-Setup-${fake.version}.exe`
    if (req.url === '/repos/ngocanh0202/Paper-Puppet/releases/latest') {
      return void send(res, 200, {
        tag_name: `v${fake.version}`, body: 'Có nút cập nhật',
        assets: [
          // Địa chỉ trong câu trả lời trỏ ra ngoài: app không được gửi token tới đó.
          { id: 1, name, size: fake.installer.length, url: `${store}/bay`, digest: fake.digest ?? `sha256:${sha()}` },
          { id: 2, name: `${name}.sha256`, size: 90, url: `${store}/bay` },
        ],
      }, said ? { 'github-authentication-token-expiration': fake.until } : {})
    }
    if (req.url === '/repos/ngocanh0202/Paper-Puppet/releases/assets/1') return void res.writeHead(302, { location: `${store}/file` }).end()
    if (req.url === '/repos/ngocanh0202/Paper-Puppet/releases/assets/2') return void res.end(fake.sum ?? `${sha()}  ${name}\r\n`)
    send(res, 404, {})
  })
  fake.url = await listen(api, port)
  return fake
}
export type FakeGithub = Awaited<ReturnType<typeof startFakeGithub>>

// Chạy riêng để thử app thật: npx tsx tests/fakeGithub.ts <bộ cài> <phiên bản> <cổng>
if (process.argv[1]?.endsWith('fakeGithub.ts')) {
  const [file, version, port] = process.argv.slice(2)
  const fake = await startFakeGithub({ version, installer: await readFile(file!), port: Number(port) })
  fake.token = null
  console.log(`GitHub giả ở ${fake.url}`)
}
