import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync } from 'node:fs'
import { mkdir, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { z } from 'zod'
import type { UpdateView } from '../shared/settings.ts'
import { InvalidError } from './errors.ts'
import { Secret } from './secret.ts'
import { VERSION } from './settings.ts'
import { replaceFile } from './store.ts'

const REPO = 'ngocanh0202/Paper-Puppet'
const TIMEOUT = 20_000
const DOWNLOAD_TIMEOUT = 30 * 60_000
const EVERY = 6 * 3600_000
const TOKEN = /^(github_pat_|gh[pousr]_)\w+$/
const SETUP = /^Paper-Puppet-Setup-(\d+\.\d+\.\d+)\.exe(\.\d+\.part)?$/

const Release = z.object({
  tag_name: z.string(), body: z.string().nullish(),
  assets: z.array(z.object({ id: z.number().int(), name: z.string(), size: z.number(), digest: z.string().nullish() })),
})
interface Latest { version: string; notes: string; size: number; asset: number; sumAsset: number; digest?: string }

export function isNewer(a: string, b: string): boolean {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number))
  for (let i = 0; i < 3; i++) if (x![i] !== y![i]) return x![i]! > y![i]!
  return false
}

export interface UpdateOptions { api?: string }

/** Tìm bản mới ở GitHub Releases, tải về và so mã. Việc đóng app và chạy bộ cài là của vỏ. */
export class UpdateService {
  private readonly secret: Secret
  private readonly dir: string
  private latest: Latest | null = null
  private checkedAt?: string
  private tokenUntil?: string
  private hasToken = false
  private error?: string
  private downloading: number | null = null
  private wanted: UpdateView['install'] = null
  private asked = 0
  private timer?: NodeJS.Timeout
  private readonly halt = new AbortController()

  constructor(private readonly home: string, private readonly inApp: boolean, private readonly opts: UpdateOptions = {}) {
    const file = join(home, 'github-token.dat')
    this.secret = new Secret(file)
    this.hasToken = inApp && existsSync(file)
    this.dir = join(home, 'updates')
  }

  /** Như vừa mở lại app: chỉ còn những gì đã lưu. */
  reopen = () => new UpdateService(this.home, this.inApp, this.opts)

  /** Tự kiểm tra sau khi mở app, rồi vài giờ một lần. */
  watch(): void {
    const look = () => void this.check().catch(console.error)
    setTimeout(look, 5000).unref()
    this.timer = setInterval(look, EVERY).unref()
  }

  stop(): void {
    clearInterval(this.timer)
    this.halt.abort()
  }

  private get available(): Latest | null { return this.latest && isNewer(this.latest.version, VERSION) ? this.latest : null }

  view(): UpdateView {
    const { available } = this
    return {
      current: VERSION, canInstall: this.inApp, token: this.hasToken, tokenUntil: this.tokenUntil, checkedAt: this.checkedAt, error: this.error,
      available: available && { version: available.version, notes: available.notes, size: available.size }, downloading: this.downloading, install: this.wanted,
    }
  }

  /** Phần gọn cho thanh trạng thái. */
  brief = () => (this.available ? { version: this.available.version, install: this.wanted } : null)

  private needApp(): void {
    if (!this.inApp) throw new InvalidError('Bản chạy từ mã nguồn thì cập nhật bằng git pull, rồi chạy lại npm start')
  }

  async check(): Promise<UpdateView> {
    this.needApp()
    const token = await this.secret.get()
    this.hasToken = token !== null
    try {
      this.accept(await this.ask(token))
      this.error = undefined
      await this.tidy()
    } catch (e) {
      this.error = (e as Error).message
    }
    return this.view()
  }

  async setToken(text: string | null): Promise<UpdateView> {
    this.needApp()
    const token = text?.trim() ?? null
    if (token === null) {
      await this.secret.set(null)
      this.hasToken = false
      this.tokenUntil = this.error = undefined
      return this.view()
    }
    if (!TOKEN.test(token)) throw new InvalidError('Đây không phải token GitHub. Token bắt đầu bằng github_pat_ hoặc ghp_')
    const found = await this.ask(token, false)
    await this.secret.set(token)
    this.accept(found)
    this.hasToken = true
    this.error = undefined
    return this.view()
  }

  /** Bắt đầu tải rồi trả lời ngay. `busy`: những việc sẽ mất nếu đóng app lúc này. */
  install(busy: () => string[]): UpdateView {
    this.needApp()
    if (this.downloading !== null) throw new InvalidError('Đang tải bản mới. Đợi một chút')
    const target = this.available
    if (!target) throw new InvalidError('Chưa thấy bản nào mới hơn. Bấm Kiểm tra bản mới trước')
    this.refuse(busy)
    this.error = undefined
    this.wanted = null
    this.downloading = 0
    void this.fetchSetup(target).then((file) => {
      this.refuse(busy)
      this.wanted = { file, id: ++this.asked }
    }).catch((e: Error) => { this.error = e instanceof InvalidError ? e.message : `Chưa tải được bản mới: ${e.message}` }).finally(() => { this.downloading = null })
    return this.view()
  }

  private refuse(busy: () => string[]): void {
    const now = busy()
    if (now.length) throw new InvalidError(`Chưa cài được vì ${now.join(', ')}. Xong việc đó thì bấm lại`)
  }

  private accept({ latest, until }: { latest: Latest; until?: string }): void {
    this.latest = latest
    this.tokenUntil = until
    this.checkedAt = new Date().toISOString()
  }

  private async get(path: string, token: string | null, accept: string, timeout = TIMEOUT, lenient = true): Promise<Response> {
    const send = (t: string | null) => fetch(`${this.opts.api ?? 'https://api.github.com'}/repos/${REPO}/releases/${path}`, {
      // Chuyển sang kho file ở tên miền khác thì fetch tự bỏ Authorization.
      headers: { accept, 'user-agent': 'paper-puppet', 'x-github-api-version': '2022-11-28', ...(t && { authorization: `Bearer ${t}` }) },
      signal: AbortSignal.any([this.halt.signal, AbortSignal.timeout(timeout)]),
    }).catch(() => { throw new InvalidError('Không nối được GitHub. Kiểm tra mạng rồi thử lại') })
    const res = await send(token)
    if (res.status !== 401 || !token) return res
    await res.body?.cancel()
    // Token hỏng cũng không cản khi repo đã công khai.
    const open = lenient ? await send(null) : null
    if (open?.ok) return open
    await open?.body?.cancel()
    throw new InvalidError('GitHub không nhận token này: sai hoặc đã hết hạn. Tạo token mới rồi dán lại')
  }

  /** `lenient`: token hỏng thì hỏi lại như người ngoài. Lúc vừa dán token thì không, để báo ngay là sai. */
  private async ask(token: string | null, lenient = true): Promise<{ latest: Latest; until?: string }> {
    const res = await this.get('latest', token, 'application/vnd.github+json', TIMEOUT, lenient)
    if (!res.ok) {
      await res.body?.cancel()
      if (res.status === 404) throw new InvalidError(token ? 'Token này không đọc được repo Paper-Puppet. Tạo lại token, chọn đúng repo và quyền Contents: Read-only' : 'Repo đang riêng tư nên cần token GitHub để xem bản mới')
      throw new InvalidError(res.status === 403 || res.status === 429 ? 'GitHub tạm giới hạn số lần hỏi. Đợi một giờ rồi thử lại' : `GitHub đang gặp lỗi (${res.status}). Thử lại sau`)
    }
    const until = res.headers.get('github-authentication-token-expiration')
    const found = Release.safeParse(await res.json().catch(() => null))
    const version = found.data?.tag_name.match(/^v(\d+\.\d+\.\d+)$/)?.[1]
    const asset = (name: string) => found.data?.assets.find((a) => a.name === name)
    const setup = asset(`Paper-Puppet-Setup-${version}.exe`)
    const sum = asset(`Paper-Puppet-Setup-${version}.exe.sha256`)
    if (!version || !setup || !sum) throw new InvalidError('Bản phát hành trên GitHub thiếu bộ cài')
    const day = until ? new Date(until.replace(' UTC', 'Z').replace(' ', 'T')) : null
    return {
      latest: { version, notes: (found.data!.body ?? '').slice(0, 5000), size: setup.size, asset: setup.id, sumAsset: sum.id, digest: setup.digest ?? undefined },
      until: day && !Number.isNaN(day.getTime()) ? day.toISOString() : undefined,
    }
  }

  private async fetchSetup(target: Latest): Promise<string> {
    const token = await this.secret.get()
    const binary = async (id: number, timeout?: number) => {
      const res = await this.get(`assets/${id}`, token, 'application/octet-stream', timeout)
      if (!res.ok || !res.body) throw new InvalidError(`GitHub không cho tải bộ cài (${res.status}). Thử lại sau`)
      return res
    }
    const wrong = () => new InvalidError('Bộ cài tải về không khớp mã SHA-256 nên không cài. Thử lại, vẫn vậy thì tải tay từ GitHub')
    const sum = (await (await binary(target.sumAsset)).text()).match(/^[0-9a-f]{64}(?=\s)/i)?.[0].toLowerCase()
    if (!sum || (target.digest && target.digest !== `sha256:${sum}`)) throw wrong()
    const file = join(this.dir, `Paper-Puppet-Setup-${target.version}.exe`)
    if (existsSync(file) && (await hashOf(file)) === sum) return file
    await mkdir(this.dir, { recursive: true })
    const part = `${file}.${process.pid}.part`
    try {
      const hash = createHash('sha256')
      let got = 0
      const watch = new Transform({ transform: (chunk: Buffer, _, done) => {
        hash.update(chunk)
        got += chunk.length
        this.downloading = Math.min(1, got / target.size)
        done(got > target.size ? wrong() : null, chunk)
      } })
      const res = await binary(target.asset, DOWNLOAD_TIMEOUT)
      await pipeline(Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]), watch, createWriteStream(part))
      if (hash.digest('hex') !== sum) throw wrong()
      await replaceFile(part, file)
      return file
    } finally {
      await rm(part, { force: true })
    }
  }

  /** Bỏ bộ cài của bản đã cài xong và file tải dở. */
  private async tidy(): Promise<void> {
    if (this.downloading !== null || !existsSync(this.dir)) return
    for (const name of await readdir(this.dir)) {
      const [, version, part] = name.match(SETUP) ?? []
      if (version && (part || !isNewer(version, VERSION))) await rm(join(this.dir, name), { force: true }).catch(() => {})
    }
  }
}

async function hashOf(file: string): Promise<string> {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer)
  return hash.digest('hex')
}
