import { createHash, randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, resolve, sep } from 'node:path'
import type { ZodType } from 'zod'
import { DamagedError, InvalidError } from './errors.ts'

export class ConflictError extends Error {
  constructor() {
    super('Dữ liệu vừa được thay đổi ở nơi khác. Hãy tải lại rồi thử lại.')
  }
}

/** Những file làm nên video. Mỗi lần app ghi đều kèm dấu niêm, nên bị sửa thẳng ngoài app là biết. */
const SEALED = /^episodes\/[^/]+\/(script|storyboard|voice|timeline)\.json$/
const sealOf = (value: object) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16)

const isMissing = (e: unknown) => (e as NodeJS.ErrnoException).code === 'ENOENT'

/** Phần mềm diệt virus hoặc đồng bộ có thể đang giữ file trên Windows, nên thử lại một lát. */
export async function replaceFile(from: string, to: string): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await rename(from, to)
    } catch (e) {
      const busy = ['EPERM', 'EACCES', 'EBUSY'].includes((e as NodeJS.ErrnoException).code ?? '')
      if (!busy || attempt === 20) {
        await rm(from, { force: true })
        throw e
      }
      await new Promise((r) => setTimeout(r, attempt * 5))
    }
  }
}

export class Store {
  private readonly root: string
  private readonly locks = new Map<string, Promise<unknown>>()
  /** Được gọi khi một file trong `SEALED` bị sửa thẳng. File đó đã được niêm lại, với `rev` mới. */
  onOutside?: (rel: string) => Promise<void>

  constructor(root: string) {
    this.root = resolve(root)
  }

  async read<T>(rel: string, schema: ZodType<T>): Promise<T | null> {
    const path = this.mediaPath(rel)
    let text: string
    try {
      // Đọc cũng xếp hàng: Windows không cho thay file đang được đọc.
      text = await this.locked(path, () => this.intact(rel, path))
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
    return this.locked(path, () => readFile(path))
  }

  write<T extends { rev: number }>(rel: string, value: T, expectedRev: number): Promise<T> {
    const path = this.mediaPath(rel)
    return this.locked(path, async () => {
      if ((await this.currentRev(rel, path)) !== expectedRev) throw new ConflictError()
      const next = { ...value, rev: expectedRev + 1 }
      await this.put(rel, path, next)
      return next
    })
  }

  /** Tạo file mang về từ kho khác, giữ nguyên `rev`: các bản cũ và nhật ký của tập trỏ theo số đó. */
  create<T extends { rev: number }>(rel: string, value: T): Promise<T> {
    const path = this.mediaPath(rel)
    return this.locked(path, async () => {
      if (existsSync(path)) throw new ConflictError()
      await this.put(rel, path, value)
      return value
    })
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

  private async addFile(rel: string, fill: (temp: string) => Promise<void>): Promise<string> {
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
