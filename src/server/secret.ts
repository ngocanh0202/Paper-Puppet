import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { replaceFile } from './store.ts'

export const POWERSHELL = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')

/** Mã hóa bằng DPAPI của Windows: chỉ tài khoản Windows này trên máy này mở được. Dữ liệu đi qua stdin, không nằm trong tham số lệnh. */
function dpapi(verb: 'Protect' | 'Unprotect', data: Buffer): Promise<Buffer> {
  const script = `$ErrorActionPreference='Stop';[void][Reflection.Assembly]::LoadWithPartialName('System.Security');`
    + `$b=[Convert]::FromBase64String([Console]::In.ReadToEnd());[Console]::Out.Write([Convert]::ToBase64String([Security.Cryptography.ProtectedData]::${verb}($b,$null,'CurrentUser')))`
  return new Promise((resolve, reject) => {
    const child = spawn(POWERSHELL, ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'], timeout: 20_000 })
    let out = ''
    child.stdout.on('data', (d) => { out += d })
    child.on('error', reject)
    child.on('close', (code) => (code === 0 && out ? resolve(Buffer.from(out, 'base64')) : reject(new Error('Windows không mã hóa được token'))))
    child.stdin.on('error', () => {}).end(data.toString('base64'))
  })
}

/** Một chuỗi bí mật nằm trong một file riêng, đã mã hóa. */
export class Secret {
  private value: Promise<string | null> | null = null
  constructor(private readonly file: string) {}

  /** Không mở được, ví dụ file chép từ máy khác, thì coi như chưa có. */
  get(): Promise<string | null> {
    return this.value ??= existsSync(this.file)
      ? readFile(this.file, 'utf8').then((text) => dpapi('Unprotect', Buffer.from(text, 'base64'))).then((b) => b.toString('utf8'), () => null)
      : Promise.resolve(null)
  }

  async set(text: string | null): Promise<void> {
    if (text === null) await rm(this.file, { force: true })
    else {
      const part = `${this.file}.tmp`
      await writeFile(part, (await dpapi('Protect', Buffer.from(text, 'utf8'))).toString('base64'))
      await replaceFile(part, this.file)
    }
    this.value = Promise.resolve(text)
  }
}
