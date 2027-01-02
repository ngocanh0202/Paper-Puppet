import { createHash, randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, resolve, sep } from 'node:path'
import type { ZodType } from 'zod'
import { DamagedError, InvalidError, NotFoundError } from './errors.ts'

export class ConflictError extends Error {
  constructor() {
    super('Dữ liệu vừa được thay đổi ở nơi khác. Hãy tải lại rồi thử lại.')
  }
}

/** Những file làm nên video. Mỗi lần app ghi đều kèm dấu niêm, nên bị sửa thẳng ngoài app là biết. */
const SEALED = /^episodes\/[^/]+\/(script|storyboard|voice|timeline)\.json$/
const sealOf = (value: object) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16)

const isMissing = (e: unknown) => (e as NodeJS.ErrnoException).code === 'ENOENT'

const isBusy = (e: unknown) => ['EPERM', 'EACCES', 'EBUSY'].includes((e as NodeJS.ErrnoException).code ?? '')
const RETRIES = 20
const pause = (attempt: number) => new Promise((r) => setTimeout(r, attempt * 5))

/** Phần mềm diệt virus hoặc đồng bộ có thể đang giữ file trên Windows, nên thử lại một lát. */
export async function replaceFile(from: string, to: string): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await rename(from, to)
    } catch (e) {
      if (!isBusy(e) || attempt === RETRIES) {
        await rm(from, { force: true })
        throw e
      }
      await pause(attempt)
    }
  }
}

const EPISODE = /^episodes\/([^/]+)\//
/** Tập đang xóa hẳn mang tên này. Tên tập chỉ có chữ, số và gạch nối nên không bao giờ trùng. */
const DROPPING = '.xoa-'

export class Store {
  private readonly root: string
  private readonly locks = new Map<string, Promise<unknown>>()
  /** Tập đã vào thùng rác hay đã xóa hẳn từ lúc mở app: không nhận ghi nữa. */
  private readonly closed = new Set<string>()
  /** Những lần đọc, ghi đang chạy của từng tập. */
  private readonly active = new Map<string, Set<Promise<unknown>>>()
  /** Được gọi khi một file trong `SEALED` bị sửa thẳng. File đó đã được niêm lại, với `rev` mới. */
  onOutside?: (rel: string) => Promise<void>

  constructor(root: string) {
    this.root = resolve(root)
  }

  /** Tên thư mục đã có người dùng: tập đang có, tập trong thùng rác, và tập vừa xóa hẳn. */
  async episodeNames(): Promise<string[]> {
    const trash = (await this.list('trash')).filter((x) => !x.startsWith(DROPPING))
    return [...new Set([...(await this.list('episodes')), ...trash, ...this.closed])]
  }

  /** Dời nguyên thư mục một tập, trong cùng ổ đĩa: hoặc dời trọn, hoặc không đổi gì. */
  async moveEpisode(slug: string, to: 'trash' | 'episodes'): Promise<void> {
    const [from, dest] = [this.mediaPath(`${to === 'trash' ? 'episodes' : 'trash'}/${slug}`), this.mediaPath(`${to}/${slug}`)]
    if (!existsSync(from)) throw new NotFoundError(to === 'trash' ? `Không có tập "${slug}"` : 'Tập này không có trong Thùng rác')
    if (existsSync(dest)) throw new InvalidError(to === 'trash' ? 'Trong Thùng rác đã có một tập cùng tên thư mục. Lấy lại hoặc xóa hẳn tập đó trước' : 'Đang có một tập cùng tên thư mục nên chưa lấy lại được')
    // Chặn ghi mới, chờ những lần đang chạy xong, rồi mới dời.
    if (to === 'trash') this.closed.add(slug)
    try {
      await Promise.allSettled(this.active.get(slug) ?? [])
      await mkdir(dirname(dest), { recursive: true })
      await moveFolder(from, dest)
      if (to === 'episodes') this.closed.delete(slug)
    } catch (e) {
      if (to === 'trash') this.closed.delete(slug)
      throw e
    }
  }

  /** Xóa hẳn một tập đang ở thùng rác. Đổi tên trước, để app tắt giữa chừng thì không còn tập dở dang nào hiện ra. */
  async dropTrash(slug: string): Promise<void> {
    const from = this.mediaPath(`trash/${slug}`)
    if (slug.startsWith(DROPPING) || !existsSync(from)) throw new NotFoundError('Tập này không có trong Thùng rác')
    this.closed.add(slug)
    const gone = this.mediaPath(`trash/${DROPPING}${slug}-${randomUUID()}`)
    await moveFolder(from, gone)
    await sweep(gone)
  }

  /** Dọn những tập xóa hẳn còn dở từ lần chạy trước. */
  async sweepTrash(): Promise<void> {
    for (const name of await this.list('trash')) if (name.startsWith(DROPPING)) await sweep(this.mediaPath(`trash/${name}`))
  }

  /** Việc tự ghi file vào thư mục của tập mà không qua các hàm ở dưới: cũng bị từ chối khi tập đã bị xóa. */
  inside = <T>(slug: string, work: () => Promise<T>): Promise<T> => this.entering(`episodes/${slug}/`, work)

  /** Ghi vào một tập: từ chối nếu tập đã bị xóa, và để `moveEpisode` biết mà chờ. */
  private entering<T>(rel: string, work: () => Promise<T>, reading = false): Promise<T> {
    const slug = EPISODE.exec(rel)?.[1]
    if (!slug) return work()
    if (!reading && (this.closed.has(slug) || existsSync(this.mediaPath(`trash/${slug}`)))) return Promise.reject(new NotFoundError('Tập này đã bị xóa nên không lưu được. Lấy lại từ Thùng rác ở tab Tập phim rồi làm tiếp'))
    const running = this.active.get(slug) ?? new Set()
    this.active.set(slug, running)
    const run = work()
    running.add(run)
    const done = () => { running.delete(run); if (!running.size) this.active.delete(slug) }
    run.then(done, done)
    return run
  }

  async read<T>(rel: string, schema: ZodType<T>): Promise<T | null> {
    const path = this.mediaPath(rel)
    let text: string
    try {
      // Đọc cũng xếp hàng: Windows không cho thay file đang được đọc.
      text = await this.entering(rel, () => this.locked(path, () => this.intact(rel, path)), true)
    } catch (e) {
      if (isMissing(e)) return null
      throw e
    }
    try {
      return schema.parse(JSON.parse(text))
    } catch (e) {
      throw new DamagedError(`File ${path} bị hỏng, không đọc được. Lấy lại file này từ bản sao lưu gần nhất`, { cause: e })
    }
  }

  /** Đọc nguyên file, xếp hàng với các lần ghi. */
  readBytes(rel: string): Promise<Buffer> {
    const path = this.mediaPath(rel)
    return this.entering(rel, () => this.locked(path, () => readFile(path)), true)
  }

  write<T extends { rev: number }>(rel: string, value: T, expectedRev: number): Promise<T> {
    const path = this.mediaPath(rel)
    return this.entering(rel, () => this.locked(path, async () => {
      if ((await this.currentRev(rel, path)) !== expectedRev) throw new ConflictError()
      const next = { ...value, rev: expectedRev + 1 }
      await this.put(rel, path, next)
      return next
    }))
  }

  /** Tạo file mang về từ kho khác, giữ nguyên `rev`: các bản cũ và nhật ký của tập trỏ theo số đó. */
  create<T extends { rev: number }>(rel: string, value: T): Promise<T> {
    const path = this.mediaPath(rel)
    return this.entering(rel, () => this.locked(path, async () => {
      if (existsSync(path)) throw new ConflictError()
      await this.put(rel, path, value)
      return value
    }))
  }

  /** Cố ý thay cả file, kể cả khi file đang hỏng hay đã mất. `rev` luôn tăng, nên ai đang mở bản cũ vẫn bị chặn khi ghi. */
  replace<T extends { rev: number }>(rel: string, value: T, atLeast = 0): Promise<T> {
    const path = this.mediaPath(rel)
    return this.entering(rel, () => this.locked(path, async () => {
      const now = await this.currentRev(rel, path).catch((e) => { if (e instanceof SyntaxError) return 0; throw e })
      const next = { ...value, rev: Math.max(now, value.rev, atLeast) + 1 }
      await this.put(rel, path, next)
      return next
    }))
  }

  private async put(rel: string, path: string, value: object): Promise<string> {
    await mkdir(dirname(path), { recursive: true })
    const temp = `${path}.${randomUUID()}.tmp`
    const text = JSON.stringify(SEALED.test(rel) ? { ...value, seal: sealOf(value) } : value, null, 2)
    await writeFile(temp, text)
    await replaceFile(temp, path)
    return text
  }

  /** Đọc file; bị sửa ngoài app thì báo, rồi niêm lại với `rev` mới để ai đang mở bản cũ không vô tình ghi đè. Gọi khi đang giữ khóa của file. */
  private async intact(rel: string, path: string): Promise<string> {
    const text = await readFile(path, 'utf8')
    if (!SEALED.test(rel)) return text
    let doc: { seal?: unknown; rev?: number }
    try { doc = JSON.parse(text) } catch { return text } // file hỏng: để chỗ đọc báo
    // File từ bản chưa có dấu niêm, hoặc chủ kênh tự viết.
    if (!doc || typeof doc.seal !== 'string') return text
    const { seal, ...value } = doc
    if (sealOf(value) === seal) return text
    const fixed = await this.put(rel, path, { ...value, rev: (Number(value.rev) || 0) + 1 })
    await this.onOutside?.(rel).catch((e) => console.error(e))
    return fixed
  }

  saveMedia = (rel: string, data: Buffer): Promise<string> => this.addFile(rel, (temp) => writeFile(temp, data))
  /** Chép một file có sẵn trên đĩa vào kho, không đọc cả file vào bộ nhớ. */
  place = (rel: string, from: string): Promise<string> => this.addFile(rel, (temp) => copyFile(from, temp))

  private addFile = (rel: string, fill: (temp: string) => Promise<void>): Promise<string> => this.entering(rel, () => this.fillFile(rel, fill))
  private async fillFile(rel: string, fill: (temp: string) => Promise<void>): Promise<string> {
    const path = this.mediaPath(rel)
    await mkdir(dirname(path), { recursive: true })
    const temp = `${path}.${randomUUID()}.tmp`
    return this.locked(path, async () => {
      if (existsSync(path)) throw Object.assign(new Error(`Đã có file ${rel}`), { code: 'EEXIST' })
      try {
        await fill(temp)
        await replaceFile(temp, path)
      } finally {
        await rm(temp, { force: true })
      }
      return rel
    })
  }

  mediaPath(rel: string): string {
    const path = resolve(this.root, rel)
    if (isAbsolute(rel) || !path.startsWith(this.root + sep)) throw new InvalidError('Đường dẫn không hợp lệ')
    return path
  }

  async list(relDir: string): Promise<string[]> {
    try {
      return (await readdir(this.mediaPath(relDir))).sort()
    } catch (e) {
      if (isMissing(e)) return []
      throw e
    }
  }

  private async currentRev(rel: string, path: string): Promise<number> {
    try {
      return (JSON.parse(await this.intact(rel, path)) as { rev?: number }).rev ?? 0 // file chủ kênh tự viết thì chưa có rev
    } catch (e) {
      if (isMissing(e)) return 0
      throw e
    }
  }

  private locked<T>(key: string, work: () => Promise<T>): Promise<T> {
    const run = (this.locks.get(key) ?? Promise.resolve()).then(work, work)
    this.locks.set(key, run.catch(() => {}))
    return run
  }
}

/** Windows không cho đổi tên thư mục khi có file bên trong đang mở, nên thử lại một lát. Không bao giờ xóa nguồn. */
async function moveFolder(from: string, to: string): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await rename(from, to)
    } catch (e) {
      if (!isBusy(e)) throw e
      if (attempt === RETRIES) throw new InvalidError('Có file của tập đang được mở, ví dụ video đang phát hoặc thư mục đang mở trong Explorer. Đóng lại rồi thử lần nữa. Tập vẫn còn nguyên')
      await pause(attempt)
    }
  }
}
const sweep = (path: string) => rm(path, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch((e) => console.error('Chưa dọn hết tập đã xóa, lần mở app sau sẽ dọn tiếp:', e))
