import { createWriteStream } from 'node:fs'
import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { EpisodeWeight, IncomingView, ShareView, ShareWay, TransferView, TunnelKind } from '../../shared/transfer.ts'
import { InvalidError } from '../errors.ts'
import { chosenFolder, saveInto } from '../saveTo.ts'
import { slugify } from '../slug.ts'
import { download, readLink } from './fetch.ts'
import { PACKAGE } from './format.ts'
import { ShareHost, lanAddresses } from './host.ts'
import type { ReceiveServices } from './match.ts'
import { measure, packEpisode, sha256 } from './pack.ts'
import { planReceive, receive } from './receive.ts'
import { TunnelTools, type ToolOptions } from './tools.ts'
import { Tunnel } from './tunnel.ts'
import { checkSpace, openPackage, type Opened } from './unpack.ts'

const TEMP = 'paper-puppet-transfer-'
const TEMP_DIR = new RegExp(`^${TEMP}(\\d+)-\\w+$`)
const REACH_MS = 30_000

export interface TransferOptions {
  tools?: ToolOptions
  /** Thay chương trình đường hầm, để thử. */
  command?: (kind: TunnelKind) => string[]
  port?: number
  addresses?: () => string[]
  folder?: string
  reachMs?: number
  /** Thay việc gọi thử link từ ngoài vào, để thử. */
  reach?: (link: string) => Promise<boolean>
}
interface Sharing { view: ShareView; dir?: string; host?: ShareHost; tunnel?: Tunnel; stopped: boolean; /** Đường hầm đã tự chết. */ lost?: boolean }
interface Incoming { view: IncomingView; dir?: string; opened?: Opened; stop: AbortController; work: Promise<void> }

const say = (e: unknown, otherwise: string) => {
  if (e instanceof InvalidError) return e.message
  console.error(e)
  return (e as NodeJS.ErrnoException).code === 'ENOSPC' ? 'Đĩa đã đầy. Dọn bớt chỗ rồi thử lại' : `${otherwise}: ${(e as Error).message}`
}
const isAlive = (pid: number) => { try { process.kill(pid, 0); return true } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM' } }

/** Gửi một tập sang máy khác và nhận một tập về. Mỗi chiều mỗi lúc một tập. */
export class TransferService {
  readonly tools: TunnelTools
  private sharing: Sharing | null = null
  private incoming: Incoming | null = null
  private readonly folder: string

  constructor(home: string, private readonly services: ReceiveServices, private readonly opts: TransferOptions = {}) {
    this.tools = new TunnelTools(home, opts.tools)
    this.folder = opts.folder ?? join(homedir(), 'Paper Puppet', 'Chia sẻ')
  }

  view(): TransferView {
    const { sharing, incoming } = this
    return {
      share: sharing && { ...sharing.view, done: sharing.host?.done ?? sharing.view.done, progress: sharing.host?.progress() ?? null },
      incoming: incoming && { ...incoming.view }, tools: this.tools.view(), folder: this.folder,
    }
  }

  /** Việc sẽ hỏng nếu đóng app lúc này. */
  busy(): string | false {
    if (this.incoming && ['fetching', 'checking', 'receiving'].includes(this.incoming.view.state)) return 'đang nhận tập phim'
    return this.sharing && ['packing', 'opening', 'on'].includes(this.sharing.view.state) ? 'đang chia sẻ tập phim' : false
  }

  /** Đang gói hoặc đang gửi đúng tập này. */
  busyWith = (slug: string) => this.sharing?.view.slug === slug && ['packing', 'opening', 'on'].includes(this.sharing.view.state)

  weigh = (slug: string): Promise<EpisodeWeight> => measure(this.services, slug)

  /** Bắt đầu gói rồi trả lời ngay; xem tiếp ở `view`. */
  async share(slug: string, way: ShareWay, { renders = true, folder }: { renders?: boolean; folder?: string } = {}): Promise<TransferView> {
    if (this.sharing && ['packing', 'opening', 'on'].includes(this.sharing.view.state)) throw new InvalidError(`Đang chia sẻ "${this.sharing.view.title}". Dừng lại trước rồi hãy chia sẻ tập khác`)
    const run: Sharing = { view: { state: 'packing', way, slug, title: slug, links: [], done: 0, progress: null }, stopped: false }
    const before = this.sharing
    // Giữ chỗ trước mọi lần đợi, để bấm hai lần liền không mở hai lượt.
    this.sharing = run
    try {
      const { title } = await this.services.episodes.get(slug)
      run.view.title = title
      const to = way === 'file' ? await chosenFolder(folder, this.folder) ?? this.folder : undefined
      if (way !== 'lan' && way !== 'file' && !this.opts.command && !this.tools.find(way)) throw new InvalidError(`Máy này chưa có ${this.tools.view()[way].name}. Bấm tải trước, hoặc chọn cách khác`)
      void this.run(run, renders, to).catch(async (e) => {
        await this.release(run)
        Object.assign(run.view, { state: 'failed', links: [], error: say(e, 'Chưa chia sẻ được') })
      })
    } catch (e) {
      if (this.sharing === run) this.sharing = before
      throw e
    }
    return this.view()
  }

  private async run(run: Sharing, renders: boolean, folder?: string): Promise<void> {
    const { view } = run
    run.dir = await temp()
    const weight = await measure(this.services, view.slug)
    const bytes = weight.bytes + (renders ? weight.renders.bytes : 0)
    await checkSpace(run.dir, bytes * 1.1)
    const made = await packEpisode(this.services, view.slug, { renders, to: join(run.dir, `goi${PACKAGE}`) })
    if (run.stopped) return this.release(run)
    view.bytes = made.bytes
    if (view.way === 'file') {
      await mkdir(folder!, { recursive: true })
      await checkSpace(folder!, made.bytes)
      view.file = await saveInto(folder!, slugify(view.title), PACKAGE, made.file)
      // Bấm dừng lúc đang lưu: bỏ đúng file vừa tạo, `saveInto` không bao giờ đè lên file có sẵn.
      if (run.stopped) await rm(view.file, { force: true })
      await this.release(run)
      view.state = 'saved'
      return
    }
    view.state = 'opening'
    const lan = view.way === 'lan'
    const host = run.host = new ShareHost(made.file, { app: 'paper-puppet', title: view.title, bytes: made.bytes, sha256: await sha256(made.file) }, lan)
    await host.listen(this.opts.port)
    if (run.stopped) return this.release(run)
    if (lan) {
      const found = (this.opts.addresses ?? lanAddresses)()
      if (!found.length) throw new InvalidError('Máy này chưa nối wifi hay mạng dây nào. Nối mạng rồi thử lại, hoặc lưu ra file')
      view.links = found.map((ip) => `http://${ip}:${host.port}${host.path()}`)
      view.note = 'Lần đầu, Windows có thể hỏi tường lửa: bấm cho phép ở mạng riêng (Private)'
    } else {
      const kind = view.way as TunnelKind
      const tunnel = run.tunnel = new Tunnel(kind, this.opts.command?.(kind) ?? [this.tools.find(kind)!], run.dir, (why) => {
        if (run.stopped) return
        run.lost = true
        void this.release(run).then(() => Object.assign(view, { state: 'failed', links: [], error: why }))
      })
      const base = await tunnel.open(host.port, kind === 'ngrok' ? await this.tools.token() : undefined)
      const link = `${base}${host.path()}`
      const reached = await reaches(link, run, this.opts.reachMs ?? REACH_MS, this.opts.reach)
      // Đường hầm chết trong lúc gọi thử: `onLost` đã báo lỗi, đừng báo đè là đang chia sẻ.
      if (run.lost) return
      if (!reached) view.note = 'Link đã mở nhưng máy này chưa tự gọi thử được. Đợi một phút rồi hãy gửi; bên kia vẫn không mở được thì dừng rồi chia sẻ lại'
      view.links = [link]
    }
    if (run.stopped) return this.release(run)
    view.state = 'on'
  }

  async stopSharing(): Promise<TransferView> {
    const run = this.sharing
    this.sharing = null
    if (run) {
      run.stopped = true
      // Đang gói dở thì `run` tự dọn khi gói xong.
      if (run.view.state !== 'packing') await this.release(run)
    }
    return this.view()
  }

  private async release(run: Sharing): Promise<void> {
    run.view.done = run.host?.done ?? run.view.done
    await run.tunnel?.close()
    await run.host?.close()
    run.host = undefined
    if (run.dir) await clear(run.dir)
  }

  /** Tải gói từ link rồi kiểm tra, ở phía sau. */
  fetch(link: string): TransferView {
    readLink(link)
    this.begin('fetching', async (run, dir) => {
      const { file } = await download(link, dir, (done, total) => { run.view.progress = Math.floor((done / total) * 100) }, run.stop.signal)
      return file
    })
    return this.view()
  }

  /** Nhận gói từ một file gửi lên theo dòng. Trả lời khi đã có đủ file. */
  async upload(body: Readable, bytes?: number): Promise<TransferView> {
    let saved!: () => void
    let failed!: (e: unknown) => void
    const whole = new Promise<void>((ok, no) => { saved = ok; failed = no })
    this.begin('fetching', async (run, dir) => {
      const file = join(dir, `goi${PACKAGE}`)
      try {
        if (bytes) await checkSpace(dir, bytes * 2)
        await pipeline(body, createWriteStream(file), { signal: run.stop.signal })
      } catch (e) { failed(e); throw e }
      saved()
      return file
    })
    // Hỏng trước cả lúc đọc file gửi lên (như không tạo được chỗ tạm) thì cũng phải trả lời.
    const run = this.incoming!
    void run.work.then(() => failed(new InvalidError(run.view.error ?? 'Chưa nhận được file')))
    await whole
    return this.view()
  }

  private begin(state: IncomingView['state'], bring: (run: Incoming, dir: string) => Promise<string>): void {
    const old = this.incoming
    if (old && ['fetching', 'checking', 'receiving'].includes(old.view.state)) throw new InvalidError('Đang nhận dở một tập khác. Đợi xong hoặc bấm bỏ trước')
    const run: Incoming = { view: { state, progress: 0 }, stop: new AbortController(), work: Promise.resolve() }
    this.incoming = run
    run.work = (async () => {
      if (old?.dir) await clear(old.dir)
      run.dir = await temp()
      const file = await bring(run, run.dir)
      Object.assign(run.view, { state: 'checking', progress: null })
      run.opened = await openPackage(file, join(run.dir, 'mo'))
      // Đã bung ra hết nên bỏ gói đi cho đỡ chỗ.
      await rm(file, { force: true })
      const plan = await planReceive(this.services, run.opened)
      run.stop.signal.throwIfAborted()
      Object.assign(run.view, { state: 'ready', plan })
    })().catch(async (e) => {
      if (run.dir) await clear(run.dir)
      Object.assign(run.view, { state: 'failed', progress: null, error: run.stop.signal.aborted ? 'Đã dừng' : say(e, 'Chưa mở được gói') })
    })
  }

  /** Ghi tập đang xem trước vào kho, ở phía sau. */
  receive(): TransferView {
    const run = this.incoming
    if (!run?.opened || run.view.state !== 'ready') throw new InvalidError(run?.view.state === 'receiving' ? 'Đang nhận tập này' : 'Chưa có tập nào để nhận. Dán link hoặc chọn file trước')
    run.view.state = 'receiving'
    run.work = receive(this.services, run.opened).then(async (result) => {
      run.opened = undefined
      await clear(run.dir!)
      Object.assign(run.view, { state: 'done', result })
      // Ghi hỏng thì gói vẫn còn, bấm Nhận lại được.
    }, (e) => void Object.assign(run.view, { state: 'ready', error: say(e, 'Chưa nhận được tập') }))
    return this.view()
  }

  /** Bỏ gói đang tải hoặc đang xem. Tập đã nhận xong thì không bị gì. */
  async discard(): Promise<TransferView> {
    const run = this.incoming
    if (run?.view.state === 'receiving') throw new InvalidError('Đang ghi tập vào kho nên không bỏ giữa chừng được. Đợi một chút')
    this.incoming = null
    if (run) {
      run.stop.abort()
      await run.work
      if (run.dir) await clear(run.dir)
    }
    return this.view()
  }

  /** Dọn gói tạm của những lần chạy trước bị tắt đột ngột. */
  async tidy(): Promise<void> {
    for (const name of await readdir(tmpdir()).catch(() => [])) {
      const pid = Number(TEMP_DIR.exec(name)?.[1])
      if (pid && pid !== process.pid && !isAlive(pid)) await clear(join(tmpdir(), name))
    }
  }

  async quit(): Promise<void> {
    this.tools.stop()
    await this.stopSharing()
    // Đang ghi vào kho thì để ghi cho xong, bỏ ngang là thành tập dở.
    if (this.incoming?.view.state === 'receiving') await this.incoming.work
    await this.discard()
  }
}

const temp = () => mkdtemp(join(tmpdir(), `${TEMP}${process.pid}-`))
const clear = (dir: string) => rm(dir, { recursive: true, force: true, maxRetries: 5 }).catch((e) => console.error(e))

/** Đường hầm vừa mở cần ít giây mới gọi được từ ngoài. */
const call = (link: string) => fetch(link, { headers: { 'ngrok-skip-browser-warning': '1', 'user-agent': 'paper-puppet' }, signal: AbortSignal.timeout(5000) }).then((r) => r.ok, () => false)
async function reaches(link: string, run: Sharing, limit: number, reach = call): Promise<boolean> {
  for (const until = Date.now() + limit; Date.now() < until && !run.stopped && !run.lost;) {
    if (await reach(link)) return true
    await new Promise((r) => setTimeout(r, 1500))
  }
  return false
}
