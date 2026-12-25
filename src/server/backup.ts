import { createWriteStream, existsSync } from 'node:fs'
import { mkdir, readdir, rm, stat } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { crc32 } from 'node:zlib'
import yauzl, { type Entry, type ZipFile as OpenZip } from 'yauzl'
import { ZipFile } from 'yazl'
import { InvalidError } from './errors.ts'
import { isInside } from './settings.ts'
import { replaceFile, type Store } from './store.ts'

export interface Backup { file: string; files: number; bytes: number }

/** Video đã xuất thì xuất lại được, file tạm thì bỏ. */
const skipped = (rel: string) => rel.endsWith('.tmp') || /^episodes\/[^/]+\/renders\//.test(rel)
const stamp = (d: Date) => {
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}`
}

/** Gói cả thư mục dữ liệu vào một file zip, mở lại kiểm tra rồi mới đặt tên thật. */
export async function backup(store: Store, dataDir: string, toDir: string, now = new Date()): Promise<Backup> {
  if (isInside(toDir, dataDir)) throw new InvalidError('Hãy chọn nơi sao lưu nằm ngoài thư mục dữ liệu')
  const found = await readdir(dataDir, { recursive: true, withFileTypes: true })
  const files = found.filter((f) => f.isFile()).map((f) => relative(dataDir, join(f.parentPath, f.name)).split(sep).join('/')).filter((rel) => !skipped(rel)).sort()
  if (!files.length) throw new InvalidError('Chưa có gì để sao lưu')
  await mkdir(toDir, { recursive: true })
  const name = (n: number) => join(toDir, `paper-puppet-${stamp(now)}${n ? `-${n + 1}` : ''}.zip`)
  let n = 0
  while (existsSync(name(n))) n++
  const file = name(n)
  const part = `${file}.${process.pid}.part`
  try {
    const zip = new ZipFile()
    const failed = new Promise<never>((_, reject) => zip.on('error', reject))
    const written = pipeline(zip.outputStream, createWriteStream(part))
    const add = async () => {
      for (const rel of files) {
        // JSON có thể đang được ghi nên đọc qua hàng đợi của Store. Hình và tiếng không bao giờ bị ghi đè.
        if (rel.endsWith('.json')) zip.addBuffer(await store.readBytes(rel), `data/${rel}`)
        else zip.addFile(store.mediaPath(rel), `data/${rel}`, { compress: false })
      }
      zip.end()
      await written
    }
    written.catch(() => {})
    try {
      await Promise.race([add(), failed])
    } catch (e) {
      ;(zip.outputStream as unknown as { destroy(e: Error): void }).destroy(e as Error)
      await written.catch(() => {})
      throw e
    }
    let read = 0
    await eachEntry(part, async () => void read++)
    if (read !== files.length) throw new Error('Bản sao lưu bị thiếu file. Hãy thử lại')
    await replaceFile(part, file)
    return { file, files: files.length, bytes: (await stat(file)).size }
  } finally {
    await rm(part, { force: true })
  }
}

/** Đọc hết từng mục và so mã CRC. `keep` nhận nội dung nếu cần. */
async function eachEntry(file: string, each: (name: string, entry: Entry) => Promise<void>, keep?: (name: string, data: Buffer) => void): Promise<void> {
  const zip = await new Promise<OpenZip>((resolve, reject) => yauzl.open(file, { lazyEntries: true, autoClose: false }, (e, z) => (e ? reject(e) : resolve(z!))))
  try {
    await new Promise<void>((resolve, reject) => {
      zip.on('error', reject)
      zip.on('end', resolve)
      zip.on('entry', (entry: Entry) => {
        const check = async () => {
          const stream = await new Promise<NodeJS.ReadableStream>((ok, no) => zip.openReadStream(entry, (e, s) => (e ? no(e) : ok(s!))))
          let sum = 0
          const parts: Buffer[] = []
          for await (const chunk of stream) {
            sum = crc32(chunk as Buffer, sum)
            if (keep) parts.push(chunk as Buffer)
          }
          if (sum !== entry.crc32) throw new Error(`Bản sao lưu bị hỏng ở ${entry.fileName}. Hãy thử lại`)
          keep?.(entry.fileName, Buffer.concat(parts))
          await each(entry.fileName, entry)
        }
        check().then(() => zip.readEntry(), reject)
      })
      zip.readEntry()
    })
  } finally {
    zip.close()
  }
}

export async function readZip(file: string): Promise<Map<string, Buffer>> {
  const files = new Map<string, Buffer>()
  await eachEntry(file, async () => {}, (name, data) => void files.set(name, data))
  return files
}
