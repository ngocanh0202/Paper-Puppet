import { createWriteStream } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { ZipFile } from 'yazl'

/** Ghi một file zip. `texts` được nén; `media` đọc thẳng từ đĩa và để nguyên vì đã nén sẵn. */
export async function writeZip(file: string, texts: Iterable<[name: string, data: Buffer]>, media: Iterable<[name: string, path: string]>): Promise<void> {
  const zip = new ZipFile()
  const failed = new Promise<never>((_, reject) => zip.on('error', reject))
  const written = pipeline(zip.outputStream, createWriteStream(file))
  written.catch(() => {})
  const add = async () => {
    for (const [name, data] of texts) zip.addBuffer(data, name)
    for (const [name, path] of media) zip.addFile(path, name, { compress: false })
    zip.end()
    await written
  }
  try {
    await Promise.race([add(), failed])
  } catch (e) {
    ;(zip.outputStream as unknown as { destroy(e: Error): void }).destroy(e as Error)
    await written.catch(() => {})
    throw e
  }
}
