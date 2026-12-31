import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createWriteStream, existsSync } from 'node:fs'
import { mkdir, readdir, rm } from 'node:fs/promises'
import { delimiter, join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import yauzl from 'yauzl'
import { z } from 'zod'
import type { ToolView, TunnelKind } from '../../shared/transfer.ts'
import { InvalidError } from '../errors.ts'
import { POWERSHELL, Secret } from '../secret.ts'
import { replaceFile } from '../store.ts'

const EXE: Record<TunnelKind, string> = { cloudflare: 'cloudflared.exe', ngrok: 'ngrok.exe' }
const ABOUT = {
  cloudflare: { name: 'cloudflared', from: 'github.com/cloudflare/cloudflared', megabytes: 55 },
  ngrok: { name: 'ngrok', from: 'ngrok.com (bin.equinox.io)', megabytes: 12 },
}
const CLOUDFLARE_ASSET = 'cloudflared-windows-amd64.exe'
const BLOCKED = 'Không kiểm được chữ ký số của ngrok nên app không dùng. Thường là do Windows Security chặn ngrok. Hãy dùng Cloudflare, hoặc tự cài ngrok từ ngrok.com'
const MAX_BYTES = 300 * 1024 ** 2
const TIMEOUT = 15 * 60_000
const Release = z.object({ assets: z.array(z.object({ name: z.string(), browser_download_url: z.string(), digest: z.string().nullish() })) })

export interface ToolOptions {
  cloudflareApi?: string
  ngrokUrl?: string
  /** Chỗ tìm chương trình có sẵn trong máy. */
  path?: string[]
  /** Kiểm tra chữ ký số của file, trả về tên người ký, hoặc null. */
  signer?: (file: string) => Promise<string | null>
}

/** Người ký file, chỉ khi Windows xác nhận chữ ký còn đúng. Đường dẫn đi qua biến môi trường, không ghép vào lệnh. */
function signerOf(file: string): Promise<string | null> {
  return new Promise((resolve) => {
    const child = spawn(POWERSHELL, ['-NoProfile', '-NonInteractive', '-Command', "$s=Get-AuthenticodeSignature -LiteralPath $env:PUP_FILE;if($s.Status -eq 'Valid'){[Console]::Out.Write($s.SignerCertificate.Subject)}"], {
      windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], timeout: 60_000, env: { ...process.env, PUP_FILE: file },
    })
    let out = ''
    child.stdout.on('data', (d) => { out += d })
    child.on('error', () => resolve(null))
    child.on('close', () => resolve(out || null))
  })
}

/** Hai chương trình mở đường ra ngoài mạng nhà: tìm bản có sẵn, hoặc tải khi chủ kênh đồng ý. */
export class TunnelTools {
  private readonly dir: string
  private readonly secret: Secret
  private hasToken: boolean
  private readonly loading = new Map<TunnelKind, number>()
  private readonly errors = new Map<TunnelKind, string>()
  private readonly halt = new AbortController()

  constructor(home: string, private readonly opts: ToolOptions = {}) {
    this.dir = join(home, 'tools')
    const file = join(home, 'ngrok-token.dat')
    this.secret = new Secret(file)
    this.hasToken = existsSync(file)
  }

  find(kind: TunnelKind): string | null {
    const { ProgramFiles, LOCALAPPDATA } = process.env
    const system = this.opts.path ?? [...(process.env.PATH ?? '').split(delimiter), ...[ProgramFiles, process.env['ProgramFiles(x86)']].flatMap((d) => (d ? [join(d, 'cloudflared')] : [])), ...(LOCALAPPDATA ? [join(LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links')] : [])]
    return [this.dir, ...system.filter(Boolean)].map((d) => join(d, EXE[kind])).find((f) => existsSync(f)) ?? null
  }

  view(): Record<TunnelKind, ToolView> {
    const one = (kind: TunnelKind): ToolView => ({ ...ABOUT[kind], ready: this.find(kind) !== null, downloading: this.loading.get(kind) ?? null, ...(this.errors.has(kind) && { error: this.errors.get(kind) }) })
    return { cloudflare: one('cloudflare'), ngrok: { ...one('ngrok'), token: this.hasToken } }
  }

  token = () => this.secret.get()
  async setToken(text: string | null): Promise<void> {
    const token = text?.trim() ?? null
    if (token !== null && !/^[\w-]{20,200}$/.test(token)) throw new InvalidError('Đây không phải authtoken của ngrok. Chép ở trang dashboard.ngrok.com, mục Your Authtoken')
    await this.secret.set(token)
    this.hasToken = token !== null
  }

  /** Bắt đầu tải rồi trả lời ngay; xem tiến độ ở `view`. Trả về việc đang chạy để test đợi được. */
  install(kind: TunnelKind): Promise<void> {
    if (this.loading.has(kind)) throw new InvalidError(`Đang tải ${ABOUT[kind].name}. Đợi một chút`)
    if (this.find(kind)) return Promise.resolve()
    this.errors.delete(kind)
    this.loading.set(kind, 0)
    return this.fetch(kind)
      .catch((e: Error) => void this.errors.set(kind, e instanceof InvalidError ? e.message : `Chưa tải được ${ABOUT[kind].name}: ${e.message}. Kiểm tra mạng rồi thử lại`))
      .finally(() => this.loading.delete(kind))
  }

  stop = () => this.halt.abort()

  private async fetch(kind: TunnelKind): Promise<void> {
    await mkdir(this.dir, { recursive: true })
    for (const old of await readdir(this.dir)) if (old.startsWith(EXE[kind]) && old.endsWith('.part')) await rm(join(this.dir, old), { force: true })
    const file = join(this.dir, EXE[kind])
    const part = `${file}.${process.pid}.part`
    const zip = `${file}.${process.pid}.zip.part`
    try {
      if (kind === 'cloudflare') {
        const res = await this.get(this.opts.cloudflareApi ?? 'https://api.github.com/repos/cloudflare/cloudflared/releases/latest')
        const asset = Release.safeParse(await res.json().catch(() => null)).data?.assets.find((a) => a.name === CLOUDFLARE_ASSET)
        const wanted = /^sha256:([0-9a-f]{64})$/.exec(asset?.digest ?? '')?.[1]
        if (!asset || !wanted) throw new InvalidError('GitHub không công bố mã kiểm tra của cloudflared nên app không tải. Thử lại sau, hoặc tự cài cloudflared')
        if (await this.save(kind, asset.browser_download_url, part) !== wanted) throw new InvalidError('cloudflared tải về không khớp mã SHA-256 nên app đã xóa. Thử lại')
      } else {
        await this.save(kind, this.opts.ngrokUrl ?? 'https://bin.equinox.io/c/bNyj1mQVY4c/ngrok-v3-stable-windows-amd64.zip', zip)
        await extract(zip, EXE.ngrok, part).catch((e) => { throw e instanceof InvalidError ? e : new InvalidError(BLOCKED) })
        // Không đặt đuôi .exe trước khi kiểm: file chưa tin được thì đừng để ai chạy nhầm.
        const signer = await (this.opts.signer ?? signerOf)(part)
        // Windows Security thường xóa ngrok ngay khi vừa bung ra.
        if (!signer) throw new InvalidError(BLOCKED)
        if (!/(^|,\s*)O="?ngrok,? inc\.?"?/i.test(signer)) throw new InvalidError('File ngrok tải về không có đúng chữ ký của ngrok nên app đã xóa. Dùng Cloudflare, hoặc tự cài ngrok từ ngrok.com')
      }
      await replaceFile(part, file)
    } finally {
      await rm(part, { force: true })
      await rm(zip, { force: true })
    }
  }

  private async get(url: string): Promise<Response> {
    const res = await fetch(url, { headers: { 'user-agent': 'paper-puppet' }, signal: AbortSignal.any([this.halt.signal, AbortSignal.timeout(TIMEOUT)]) })
    if (!res.ok || !res.body) throw new InvalidError(`Trang tải đang trả lỗi ${res.status}. Thử lại sau`)
    return res
  }

  /** Trả về SHA-256 của file. */
  private async save(kind: TunnelKind, url: string, to: string): Promise<string> {
    const res = await this.get(url)
    const total = Number(res.headers.get('content-length')) || ABOUT[kind].megabytes * 1024 ** 2
    const hash = createHash('sha256')
    let done = 0
    const count = new Transform({ transform: (chunk: Buffer, _, next) => {
      done += chunk.length
      hash.update(chunk)
      this.loading.set(kind, Math.min(99, Math.floor((done / total) * 100)))
      next(done > MAX_BYTES ? new InvalidError('File tải về lớn bất thường nên app đã dừng') : null, chunk)
    } })
    await pipeline(Readable.fromWeb(res.body as never), count, createWriteStream(to))
    return hash.digest('hex')
  }
}

function extract(zip: string, name: string, to: string): Promise<void> {
  return new Promise((ok, no) => yauzl.open(zip, { lazyEntries: true }, (error, file) => {
    if (error) return no(new InvalidError('File ngrok tải về bị hỏng. Thử lại'))
    file.on('error', no)
    file.on('end', () => no(new InvalidError('Trong file tải về không có ngrok')))
    file.on('entry', (entry: yauzl.Entry) => {
      if (entry.fileName !== name || entry.uncompressedSize > MAX_BYTES) return file.readEntry()
      file.openReadStream(entry, (e, stream) => (e ? no(e) : pipeline(stream!, createWriteStream(to)).then(() => { file.close(); ok() }, no)))
    })
    file.readEntry()
  }))
}
