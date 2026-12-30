import { constants } from 'node:fs'
import { copyFile, rm, stat, writeFile } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'
import { InvalidError } from './errors.ts'

/** Thư mục chủ kênh chọn để lưu file xuất ra. Trống, hoặc trùng `usual`, là lưu ở chỗ mặc định. */
export async function chosenFolder(folder: string | undefined, usual: string): Promise<string | undefined> {
  const wanted = folder?.trim()
  if (!wanted) return undefined
  if (!isAbsolute(wanted)) throw new InvalidError('Nơi lưu: cần đường dẫn đầy đủ, ví dụ D:\\Video')
  const path = resolve(wanted)
  if (path.toLowerCase() === resolve(usual).toLowerCase()) return undefined
  const found = await stat(path).catch(() => null)
  if (!found?.isDirectory()) throw new InvalidError(`Không có thư mục "${path}". Tạo thư mục đó trước, hoặc chọn chỗ khác`)
  return path
}

/** Ghi vào `folder` mà không đè file nào: trùng tên thì thêm (2), (3)... `from` là đường dẫn file gốc, hoặc nội dung. */
export async function saveInto(folder: string, name: string, ext: string, from: string | Buffer): Promise<string> {
  for (let n = 1; ; n++) {
    const path = join(folder, `${name}${n > 1 ? ` (${n})` : ''}${ext}`)
    // Tạo trước một file trống, để biết chắc file dọn khi hỏng là của mình.
    try {
      await writeFile(path, '', { flag: 'wx' })
    } catch (e) {
      const { code, message } = e as NodeJS.ErrnoException
      if (code === 'EEXIST') continue
      throw new InvalidError(`Không ghi được vào "${folder}": ${message}`)
    }
    try {
      if (typeof from === 'string') await copyFile(from, path, constants.COPYFILE_FICLONE)
      else await writeFile(path, from)
      return path
    } catch (e) {
      await rm(path, { force: true }).catch(() => {})
      throw new InvalidError(`Không ghi được vào "${folder}": ${(e as Error).message}`)
    }
  }
}
