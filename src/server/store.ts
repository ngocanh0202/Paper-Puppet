import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, resolve, sep } from 'node:path'
import type { ZodType } from 'zod'
import { DamagedError, InvalidError } from './errors.ts'

export class ConflictError extends Error {
  constructor() {
    super('Dữ liệu vừa được thay đổi ở nơi khác. Hãy tải lại rồi thử lại.')
  }
}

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

  constructor(root: string) {
    this.root = resolve(root)
  }

  async read<T>(rel: string, schema: ZodType<T>): Promise<T | null> {
    const path = this.mediaPath(rel)
    let text: string
    try {
      // Đọc cũng xếp hàng: Windows không cho thay file đang được đọc.
      text = await this.locked(path, () => readFile(path, 'utf8'))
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
      if ((await this.currentRev(path)) !== expectedRev) throw new ConflictError()
      const next = { ...value, rev: expectedRev + 1 }
      await mkdir(dirname(path), { recursive: true })
      const temp = `${path}.${randomUUID()}.tmp`
      await writeFile(temp, JSON.stringify(next, null, 2))
      await replaceFile(temp, path)
      return next
    })
  }

  async saveMedia(rel: string, data: Buffer): Promise<string> {
    const path = this.mediaPath(rel)
    await mkdir(dirname(path), { recursive: true })
    const temp = `${path}.${randomUUID()}.tmp`
    return this.locked(path, async () => {
      if (existsSync(path)) throw Object.assign(new Error(`Đã có file ${rel}`), { code: 'EEXIST' })
      try {
        await writeFile(temp, data)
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

  private async currentRev(path: string): Promise<number> {
    try {
      return (JSON.parse(await readFile(path, 'utf8')) as { rev?: number }).rev ?? 0 // file chủ kênh tự viết thì chưa có rev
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
