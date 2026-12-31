import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { networkInterfaces, type NetworkInterfaceInfo } from 'node:os'
import { InvalidError } from '../errors.ts'
import type { PackageInfo } from '../../shared/transfer.ts'

const FIRST_PORT = 4320
const PORTS = 20

/** Địa chỉ chỉ dùng trong mạng nhà, hoặc trong chính máy này. */
export function isPrivate(address: string): boolean {
  const ip = address.replace(/^::ffff:/, '').replace(/^\[|\]$/g, '')
  if (ip === '::1' || ip === 'localhost') return true
  const parts = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip)?.slice(1).map(Number)
  if (!parts || parts.some((n) => n > 255)) return /^f[cde][0-9a-f]{2}:/i.test(ip)
  const [a, b] = parts as [number, number]
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254)
}

/** Những địa chỉ máy khác trong mạng có thể gọi tới, hợp lý nhất đứng đầu. Card ảo của WSL, Docker, VPN đứng cuối. */
export function lanAddresses(nets: NodeJS.Dict<NetworkInterfaceInfo[]> = networkInterfaces()): string[] {
  const rank = (name: string, ip: string) => (/vethernet|virtual|vmware|vbox|docker|wsl|hyper-v|tailscale|zerotier|vpn|tap|tun/i.test(name) ? 10 : 0) + (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : 2)
  return Object.entries(nets).flatMap(([name, list]) => (list ?? []).filter((x) => x.family === 'IPv4' && !x.internal && isPrivate(x.address) && !x.address.startsWith('169.254.')).map((x) => ({ ip: x.address, rank: rank(name, x.address) })))
    .sort((a, b) => a.rank - b.rank).map((x) => x.ip)
}

const page = ({ title, bytes }: PackageInfo) => {
  const safe = title.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Paper Puppet</title><body style="font:16px/1.6 system-ui;max-width:32rem;margin:15vh auto;padding:0 1rem"><h1 style="font-size:1.4rem">${safe}</h1><p>Một tập phim Paper Puppet, ${Math.max(1, Math.round(bytes / 1024 ** 2))} MB.</p><p>Để nhận: mở Paper Puppet, tab Kịch bản, bấm <b>Nhận tập phim</b> rồi dán địa chỉ của trang này.</p>`
}

/** Server riêng cho một gói. Chỉ có hai đường đọc nằm sau một mã ngẫu nhiên, không chạm tới kho hay API chính. */
export class ShareHost {
  readonly token = randomBytes(16).toString('base64url')
  private server?: Server
  private closed = false
  port = 0
  done = 0
  private readonly active = new Map<ServerResponse, { sent: number; total: number }>()

  constructor(private readonly file: string, private readonly info: PackageInfo, private readonly lan: boolean) {}

  async listen(first = FIRST_PORT): Promise<void> {
    for (let port = first; ; port++) {
      const server = createServer((req, res) => this.answer(req, res))
      try {
        await new Promise<void>((ok, no) => server.once('error', no).listen(port, this.lan ? '0.0.0.0' : '127.0.0.1', () => { server.off('error', no); ok() }))
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EADDRINUSE' && (e as NodeJS.ErrnoException).code !== 'EACCES') throw e
        if (port - first >= PORTS) throw new InvalidError('Không còn cổng mạng trống để chia sẻ. Khởi động lại máy, hoặc lưu ra file')
        continue
      }
      server.on('error', (e) => console.error(e))
      this.server = server
      // Bị đóng trong lúc còn đang mở cổng.
      if (this.closed) return this.close()
      this.port = (server.address() as { port: number }).port
      return
    }
  }

  path = () => `/t/${this.token}`
  /** Phần trăm của lượt tải đi xa nhất, hoặc null nếu không ai đang tải. */
  progress(): number | null {
    const all = [...this.active.values()].map((x) => Math.floor((x.sent / x.total) * 100))
    return all.length ? Math.max(...all) : null
  }

  async close(): Promise<void> {
    this.closed = true
    const { server } = this
    this.server = undefined
    if (!server) return
    const closed = new Promise<void>((ok) => server.close(() => ok()))
    server.closeAllConnections()
    await closed
  }

  private answer(req: IncomingMessage, res: ServerResponse): void {
    const nothing = () => { res.writeHead(404, { 'content-type': 'text/plain' }).end() }
    if (this.lan && !isPrivate(req.socket.remoteAddress ?? '')) return nothing()
    const found = /^\/t\/([\w-]{1,64})(\/file)?(?:\?.*)?$/.exec(req.url ?? '')
    if (!found || (req.method !== 'GET' && req.method !== 'HEAD') || !this.isToken(found[1]!)) return nothing()
    res.setHeader('cache-control', 'no-store')
    res.setHeader('x-content-type-options', 'nosniff')
    if (found[2]) return this.send(req, res)
    const html = req.headers.accept?.includes('text/html')
    const body = html ? page(this.info) : JSON.stringify(this.info)
    res.writeHead(200, { 'content-type': `${html ? 'text/html' : 'application/json'}; charset=utf-8`, 'content-length': Buffer.byteLength(body) }).end(req.method === 'HEAD' ? undefined : body)
  }

  private isToken(given: string): boolean {
    const digest = (s: string) => createHash('sha256').update(s).digest()
    return timingSafeEqual(digest(given), digest(this.token))
  }

  private send(req: IncomingMessage, res: ServerResponse): void {
    const { bytes } = this.info
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '')
    const start = range ? Number(range[1]) : 0
    const end = range?.[2] ? Math.min(Number(range[2]), bytes - 1) : bytes - 1
    if (start > end) { res.writeHead(416, { 'content-range': `bytes */${bytes}` }).end(); return }
    res.writeHead(range ? 206 : 200, {
      'content-type': 'application/octet-stream', 'accept-ranges': 'bytes', 'content-length': end - start + 1, 'content-disposition': 'attachment; filename="tap.paperpuppet"',
      ...(range && { 'content-range': `bytes ${start}-${end}/${bytes}` }),
    })
    if (req.method === 'HEAD') { res.end(); return }
    const state = { sent: start, total: bytes }
    this.active.set(res, state)
    const file = createReadStream(this.file, { start, end })
    file.on('data', (chunk) => { state.sent += chunk.length })
    file.on('error', () => res.destroy())
    res.on('close', () => {
      file.destroy()
      this.active.delete(res)
      if (res.writableFinished && end === bytes - 1) this.done++
    })
    file.pipe(res)
  }
}
