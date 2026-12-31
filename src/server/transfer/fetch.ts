import { createWriteStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { z } from 'zod'
import type { PackageInfo } from '../../shared/transfer.ts'
import { InvalidError } from '../errors.ts'
import { isPrivate } from './host.ts'
import { sha256 } from './pack.ts'
import { checkSpace } from './unpack.ts'

const InfoSchema = z.object({ app: z.literal('paper-puppet'), title: z.string().max(500), bytes: z.number().int().positive().max(40 * 1024 ** 3), sha256: z.string().regex(/^[0-9a-f]{64}$/) })
/** ngrok bản miễn phí chèn một trang cảnh báo, header này bỏ qua nó. */
const HEADERS = { accept: 'application/json', 'user-agent': 'paper-puppet', 'ngrok-skip-browser-warning': '1' }
const STOPPED = 'Máy gửi không còn chia sẻ tập này: link đã hết hạn, hoặc bên đó đã bấm Dừng hay đóng app. Nhờ họ chia sẻ lại rồi dán link mới'
const UNREACHABLE = 'Không gọi được tới máy gửi. Kiểm tra app bên đó còn mở; nếu là link cùng wifi thì hai máy phải chung một mạng, và máy gửi phải cho phép ở bảng hỏi của tường lửa Windows'
const SILENT_MS = 30_000

export function readLink(link: string): URL {
  const text = link.trim()
  const url = URL.canParse(text) ? new URL(text) : null
  if (!url || !/^\/t\/[\w-]{16,64}$/.test(url.pathname) || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new InvalidError('Link không đúng. Chép nguyên link mà máy gửi hiện ra, dạng http://192.168.1.5:4320/t/...')
  if (url.protocol === 'http:' && !isPrivate(url.hostname)) throw new InvalidError('Link http:// chỉ dùng trong cùng wifi. Khác wifi thì máy gửi chọn Cloudflare hoặc ngrok, link sẽ bắt đầu bằng https://')
  url.search = ''
  url.hash = ''
  return url
}

/** Tải gói về `dir`. Đứt mạng thì tải tiếp từ chỗ dở. */
export async function download(link: string, dir: string, onProgress: (done: number, total: number) => void, signal: AbortSignal, { retries = 8, waitMs = 1000 } = {}): Promise<{ file: string; info: PackageInfo }> {
  const url = readLink(link)
  const get = async (address: string, headers: Record<string, string> = {}, silent?: AbortSignal) => {
    const res = await fetch(address, { headers: { ...HEADERS, ...headers }, redirect: 'manual', signal: AbortSignal.any([signal, ...(silent ? [silent] : [AbortSignal.timeout(SILENT_MS)])]) })
    if (res.status === 404 || res.status === 410) throw new InvalidError(STOPPED)
    return res
  }
  const info = await retry(async () => {
    const res = await get(url.href)
    if (!res.ok) throw new Error(`mã ${res.status}`)
    const found = InfoSchema.safeParse(await res.json().catch(() => null))
    if (!found.success) throw new InvalidError('Link này không phải tập phim của Paper Puppet. Chép lại link từ máy gửi')
    return found.data
  }, 2)
  await checkSpace(dir, info.bytes * 2)
  const file = join(dir, 'goi.paperpuppet')
  const size = async () => (await stat(file).catch(() => null))?.size ?? 0

  let last = 0
  for (let tries = 0; (last = await size()) < info.bytes;) {
    const from = last
    try {
      const silent = new AbortController()
      let timer = setTimeout(() => silent.abort(), SILENT_MS)
      try {
        const res = await get(`${url.href}/file`, from ? { range: `bytes=${from}-` } : {}, silent.signal)
        if (res.status !== (from ? 206 : 200) || !res.body) throw new Error(`mã ${res.status}`)
        let done = from
        const count = new Transform({
          transform(chunk: Buffer, _, next) {
            clearTimeout(timer)
            timer = setTimeout(() => silent.abort(), SILENT_MS)
            done += chunk.length
            if (done > info.bytes) return next(new InvalidError('Máy gửi trả về nhiều hơn cỡ đã báo. Nhờ họ chia sẻ lại'))
            onProgress(done, info.bytes)
            next(null, chunk)
          },
        })
        await pipeline(Readable.fromWeb(res.body as never), count, createWriteStream(file, { flags: 'a' }))
      } finally { clearTimeout(timer) }
    } catch (e) {
      signal.throwIfAborted()
      if (e instanceof InvalidError || (e as NodeJS.ErrnoException).code === 'ENOSPC') throw e
      // Còn nhích được thì chưa tính là một lần thử hỏng.
      tries = (await size()) > from ? 1 : tries + 1
      if (tries > retries) throw new InvalidError(`${UNREACHABLE}. Đã tải được ${Math.floor((from / info.bytes) * 100)}%`, { cause: e })
      await new Promise((ok) => setTimeout(ok, waitMs * Math.min(tries, 5)))
    }
  }
  if (last !== info.bytes || await sha256(file) !== info.sha256) throw new InvalidError('File tải về bị hỏng trên đường đi. Bấm Xem trước để tải lại')
  return { file, info }

  async function retry<T>(work: () => Promise<T>, times: number): Promise<T> {
    for (let n = 0; ; n++) {
      try { return await work() } catch (e) {
        signal.throwIfAborted()
        if (e instanceof InvalidError) throw e
        if (n >= times) throw new InvalidError(UNREACHABLE, { cause: e })
        await new Promise((ok) => setTimeout(ok, waitMs))
      }
    }
  }
}
