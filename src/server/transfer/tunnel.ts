import { spawn, type ChildProcess } from 'node:child_process'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { TunnelKind } from '../../shared/transfer.ts'
import { InvalidError } from '../errors.ts'
import { kill } from '../voiceHost.ts'

const START_MS = 60_000
const CLOUDFLARE_LINK = /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/
const ELSE = 'Thử cách khác, hoặc chọn Lưu ra file rồi gửi qua Drive, Zalo, USB'

/** Một đường hầm từ ngoài mạng vào cổng `port` của máy này. */
export class Tunnel {
  private child?: ChildProcess
  private gone: Promise<void> = Promise.resolve()
  private log = ''
  private closing = false

  /** `command`: chương trình và các tham số đứng trước. `onLost`: đường hầm tự chết khi đang dùng. */
  constructor(private readonly kind: TunnelKind, private readonly command: string[], private readonly dir: string, private readonly onLost: (why: string) => void = () => {}) {}

  async open(port: number, token?: string | null): Promise<string> {
    const [exe, ...before] = this.command
    let args: string[]
    if (this.kind === 'cloudflare') {
      // Máy đã có config.yml của cloudflared thì Quick Tunnel đọc nhầm và từ chối chạy, nên trỏ vào một file trống.
      const config = join(this.dir, 'cloudflared.yml')
      await writeFile(config, '')
      args = ['tunnel', '--config', config, '--no-autoupdate', '--url', `http://127.0.0.1:${port}`]
    } else args = ['http', `127.0.0.1:${port}`, '--log', 'stdout', '--log-format', 'json']
    // Bấm dừng trước khi kịp bật thì đừng bật nữa: lúc đó `close` không thấy chương trình nào để tắt.
    if (this.closing) throw new InvalidError('Đã dừng chia sẻ')
    const child = spawn(exe!, [...before, ...args], {
      windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
      // Token đi qua biến môi trường: tham số lệnh thì chương trình nào trong máy cũng đọc được.
      env: { ...process.env, ...(token && { NGROK_AUTHTOKEN: token }) },
    })
    this.child = child
    let failed: Error | undefined
    this.gone = new Promise((ok) => { child.once('close', () => ok()); child.once('error', (e) => { failed = e; ok() }) })
    return new Promise<string>((ok, no) => {
      let opened = false
      const timer = setTimeout(() => { void this.close(); no(new InvalidError(`Đợi mãi mà chưa có link. Kiểm tra mạng. ${ELSE}`)) }, START_MS)
      const look = (chunk: Buffer) => {
        this.log = (this.log + chunk.toString('utf8')).slice(-20_000)
        const link = opened ? null : this.link()
        if (!link) return
        opened = true
        clearTimeout(timer)
        ok(link)
      }
      child.stdout!.on('data', look)
      child.stderr!.on('data', look)
      void this.gone.then(() => {
        clearTimeout(timer)
        if (this.closing) return no(new InvalidError('Đã dừng chia sẻ'))
        const why = failed ? `Không mở được ${this.kind === 'cloudflare' ? 'cloudflared' : 'ngrok'}: ${failed.message}. ${ELSE}` : this.explain()
        if (opened) this.onLost(why)
        else no(new InvalidError(why))
      })
    })
  }

  async close(): Promise<void> {
    this.closing = true
    if (this.child) kill(this.child)
    await this.gone
  }

  private link(): string | null {
    // cloudflared in link trước khi nối xong; phải đợi nó báo đã nối.
    if (this.kind === 'cloudflare') return /Registered tunnel connection/.test(this.log) ? CLOUDFLARE_LINK.exec(this.log)?.[0] ?? null : null
    for (const line of this.log.split('\n')) {
      try {
        const { msg, url } = JSON.parse(line) as { msg?: string; url?: string }
        if (msg === 'started tunnel' && url?.startsWith('https://')) return url
      } catch { /* dòng chưa trọn, hoặc không phải JSON */ }
    }
    return null
  }

  private explain(): string {
    const { log } = this
    if (this.kind === 'ngrok') {
      if (/ERR_NGROK_4018/.test(log)) return 'ngrok cần authtoken. Tạo tài khoản ở ngrok.com, chép authtoken rồi dán vào ô bên dưới'
      if (/ERR_NGROK_(105|106|107)\b/.test(log)) return 'ngrok không nhận authtoken này. Chép lại ở dashboard.ngrok.com, mục Your Authtoken'
      if (/ERR_NGROK_108\b/.test(log)) return 'Tài khoản ngrok này đang chạy ở chỗ khác. Tắt bên đó rồi thử lại'
      if (/ERR_NGROK_(121|334)\b/.test(log)) return /121/.test(log) ? 'Bản ngrok trong máy đã quá cũ. Cập nhật ngrok rồi thử lại' : 'Địa chỉ ngrok của bạn đang được dùng ở chỗ khác. Tắt bên đó rồi thử lại'
    }
    if (/429 Too Many Requests|error code: 1015/i.test(log)) return `Cloudflare đang giới hạn số lần mở link. Đợi vài phút rồi thử lại. ${ELSE}`
    const code = /ERR_NGROK_\d+/.exec(log)?.[0]
    return `${this.kind === 'cloudflare' ? 'Cloudflare' : 'ngrok'} đã tắt giữa chừng${code ? ` (${code})` : ''}. ${ELSE}`
  }
}
