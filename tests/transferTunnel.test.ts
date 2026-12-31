import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { TunnelTools } from '../src/server/transfer/tools.ts'
import { ShareHost } from '../src/server/transfer/host.ts'
import { Tunnel } from '../src/server/transfer/tunnel.ts'
import { writeZip } from '../src/server/zip.ts'

const FAKE = fileURLToPath(new URL('./fakeTunnel.mjs', import.meta.url))
let dir: string
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'pup hầm ')) })

describe('đường hầm', () => {
  const command = (mode: string) => [process.execPath, FAKE, mode, join(dir, 'runs.txt')]
  const run = async () => JSON.parse((await readFile(join(dir, 'runs.txt'), 'utf8')).trim())
  const alive = (pid: number) => { try { process.kill(pid, 0); return true } catch { return false } }

  test('Cloudflare: đọc link, chỉ trỏ về máy này, đóng là tiến trình tắt', async () => {
    const tunnel = new Tunnel('cloudflare', command('cloudflare'), dir)
    expect(await tunnel.open(4321)).toBe('https://giay-cat-vui.trycloudflare.com')
    const { pid, args, config } = await run()
    expect(args).toEqual(expect.arrayContaining(['tunnel', '--no-autoupdate', '--url', 'http://127.0.0.1:4321']))
    expect(config).toBe('')
    expect(alive(pid)).toBe(true)
    await tunnel.close()
    expect(alive(pid)).toBe(false)
  })

  test('ngrok: đọc link, token không nằm trong tham số lệnh', async () => {
    const tunnel = new Tunnel('ngrok', command('ngrok'), dir)
    expect(await tunnel.open(4321, 'bi-mat-cua-chu-kenh')).toBe('https://abc-1.ngrok-free.app')
    const { args, token } = await run()
    expect(token).toBe('bi-mat-cua-chu-kenh')
    expect(args.join(' ')).not.toContain('bi-mat')
    await tunnel.close()
  })

  test.each([['ngrok', 'no-token', /authtoken/], ['cloudflare', 'busy', /giới hạn/]] as const)('%s tắt vì %s thì nói rõ', async (kind, mode, message) => {
    await expect(new Tunnel(kind, command(mode), dir).open(4321)).rejects.toThrow(message)
  })
  test('không có chương trình', async () => {
    await expect(new Tunnel('ngrok', [join(dir, 'khong-co.exe')], dir).open(1)).rejects.toThrow(/Lưu ra file/)
  })
  test.each(['cloudflare', 'ngrok'] as const)('%s: đóng trước khi kịp mở thì không bật chương trình nào', async (kind) => {
    const tunnel = new Tunnel(kind, command(kind), dir)
    if (kind === 'ngrok') await tunnel.close()
    const opening = expect(tunnel.open(1)).rejects.toThrow(/Đã dừng/)
    await tunnel.close()
    await opening
    expect(existsSync(join(dir, 'runs.txt'))).toBe(false)
  })
  test('server gửi bị đóng lúc đang mở cổng thì không nghe nữa', async () => {
    const host = new ShareHost(FAKE, { app: 'paper-puppet', title: 'A', bytes: 1, sha256: 'a'.repeat(64) }, false)
    const listening = host.listen(0).catch(() => {})
    await host.close()
    await listening
    await expect(fetch(`http://127.0.0.1:${host.port || 9}${host.path()}`)).rejects.toThrow()
  })
  test('chết giữa chừng thì báo', async () => {
    const lost = await new Promise<string>((ok, no) => void new Tunnel('cloudflare', command('dies'), dir, ok).open(1).catch(no))
    expect(lost).toMatch(/tắt giữa chừng/)
  })
})

describe('tải công cụ', () => {
  let server: Server
  let files: Record<string, Buffer | object>
  let base: string
  beforeEach(async () => {
    files = {}
    server = createServer((req, res) => { const f = files[req.url!]; if (!f) res.writeHead(404).end(); else res.end(Buffer.isBuffer(f) ? f : JSON.stringify(f)) })
    await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`
  })
  afterEach(() => void server.close())
  const left = () => readdir(join(dir, 'tools'))
  const release = (body: Buffer, digest?: string) => {
    files['/exe'] = body
    files['/latest'] = { assets: [{ name: 'cloudflared-windows-amd64.exe', browser_download_url: `${base}/exe`, ...(digest && { digest }) }] }
  }
  const sum = (b: Buffer) => `sha256:${createHash('sha256').update(b).digest('hex')}`

  test('cloudflared: đúng mã SHA-256 mới giữ', async () => {
    const tools = new TunnelTools(dir, { cloudflareApi: `${base}/latest`, path: [] })
    expect(tools.view().cloudflare).toMatchObject({ ready: false, downloading: null })
    release(Buffer.from('thật'), sum(Buffer.from('khác')))
    await tools.install('cloudflare')
    expect(tools.view().cloudflare).toMatchObject({ ready: false, error: expect.stringMatching(/không khớp/) })
    expect(await left()).toEqual([])
    release(Buffer.from('thật'))
    await tools.install('cloudflare')
    expect(tools.view().cloudflare.error).toMatch(/mã kiểm tra/)
    release(Buffer.from('thật'), sum(Buffer.from('thật')))
    await tools.install('cloudflare')
    expect(tools.view().cloudflare).toMatchObject({ ready: true })
    expect(await left()).toEqual(['cloudflared.exe'])
  })

  test('ngrok: người ký không đúng thì không giữ', async () => {
    const zip = join(dir, 'a.zip')
    await writeZip(zip, [['ngrok.exe', Buffer.from('MZ')]], [])
    files['/ngrok.zip'] = await readFile(zip)
    const make = (signer: string | null) => new TunnelTools(dir, { ngrokUrl: `${base}/ngrok.zip`, path: [], signer: async () => signer })
    for (const wrong of [null, 'CN="Kẻ gian", O="not ngrok, Inc."', 'CN="ngrok, Inc.", O=Khác']) {
      const tools = make(wrong)
      await tools.install('ngrok')
      expect(tools.view().ngrok).toMatchObject({ ready: false, error: expect.stringMatching(/chữ ký/) })
      expect(await left()).toEqual([])
    }
    const tools = make('CN="ngrok, Inc.", O="ngrok, Inc.", L=San Francisco, C=US')
    await tools.install('ngrok')
    expect(tools.view().ngrok.ready).toBe(true)
  })

  test('file không có chữ ký thì Windows từ chối thật', async () => {
    const zip = join(dir, 'a.zip')
    await writeZip(zip, [['ngrok.exe', Buffer.from('MZ')]], [])
    files['/ngrok.zip'] = await readFile(zip)
    const tools = new TunnelTools(dir, { ngrokUrl: `${base}/ngrok.zip`, path: [] })
    await tools.install('ngrok')
    expect(tools.view().ngrok.ready).toBe(false)
  })

  test('dùng bản có sẵn trong máy, không tải', async () => {
    const bin = join(dir, 'có sẵn')
    await mkdir(bin)
    await writeFile(join(bin, 'cloudflared.exe'), 'x')
    const tools = new TunnelTools(dir, { cloudflareApi: `${base}/khong-co`, path: [bin] })
    expect(tools.find('cloudflare')).toBe(join(bin, 'cloudflared.exe'))
    await tools.install('cloudflare')
    expect(existsSync(join(dir, 'tools'))).toBe(false)
  })

  test.runIf(process.platform === 'win32')('authtoken được mã hóa, không trả ra ngoài', async () => {
    const tools = new TunnelTools(dir, { path: [] })
    await expect(tools.setToken('ngắn')).rejects.toThrow(/authtoken/)
    const secret = 'abcdefghijklmnopqrstuvwxyz0123456789'
    await tools.setToken(secret)
    expect(tools.view().ngrok.token).toBe(true)
    expect(JSON.stringify(tools.view())).not.toContain(secret)
    expect(await readFile(join(dir, 'ngrok-token.dat'), 'utf8')).not.toContain(secret)
    expect(await new TunnelTools(dir).token()).toBe(secret)
    await tools.setToken(null)
    expect(tools.view().ngrok.token).toBe(false)
  })
})
