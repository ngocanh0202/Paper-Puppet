import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'
import type { VoiceHostView } from '../shared/voice.ts'
import { InvalidError } from './errors.ts'
import type { SettingsService } from './settings.ts'
import type { TtsClient } from './tts.ts'

const POLL = 400
/** Nạp model mất khoảng 10 giây; lần đầu tải model thì lâu hơn nhiều. */
const PATIENCE = { start: 3 * 60_000, download: 60 * 60_000 }
const LOG = 6000

const pythonOf = (dir: string) => join(dir, '.venv', ...(process.platform === 'win32' ? ['Scripts', 'python.exe'] : ['bin', 'python']))

/** Thư mục phải là VieNeu-TTS đã cài xong thư viện. */
export function checkVoiceDir(dir: string): string {
  if (!isAbsolute(dir)) throw new InvalidError('Thư mục VieNeu: cần đường dẫn đầy đủ, ví dụ D:\\VieNeu-TTS')
  if (!existsSync(join(dir, 'apps', 'openai_speech.py'))) throw new InvalidError(`"${dir}" không phải thư mục VieNeu-TTS tải từ GitHub: không thấy apps\\openai_speech.py. App VieNeu cài bằng file .exe là bản khác, không dùng được ở đây`)
  if (!existsSync(pythonOf(dir))) throw new InvalidError(`VieNeu ở "${dir}" chưa cài thư viện. Mở PowerShell trong thư mục đó, chạy lệnh: uv sync. Xong thì chọn lại`)
  return resolve(dir)
}

interface Run { child: ChildProcess; url: string; log: string; download: boolean; ready: boolean; stopping: boolean; gone: Promise<void> }

/** Bật và tắt dịch vụ đọc giọng của VieNeu đã cài trên máy. Chỉ tắt tiến trình do chính app bật. */
export class VoiceHost {
  private run?: Run
  private failure?: { error: string; needsModel?: boolean }

  /** `command`: chỉ để thử, thay cho Python của VieNeu. */
  constructor(private readonly settings: SettingsService, private readonly tts: TtsClient, private readonly command?: string[]) {}

  async view(): Promise<VoiceHostView> {
    const { voiceDir: folder } = this.settings.get()
    const found = await this.tts.probe()
    const base = { mine: Boolean(this.run), ...(folder && { folder }) }
    if (found.voices) return { ...base, state: 'on' }
    if (this.run) return { ...base, state: 'starting', ...(this.run.download && { downloading: true }) }
    if (found.wrong) return { ...base, state: 'wrong' }
    return this.failure ? { ...base, state: 'failed', ...this.failure } : { ...base, state: 'off' }
  }

  async start({ download = false }: { download?: boolean } = {}): Promise<VoiceHostView> {
    const { voiceDir, voiceUrl } = this.settings.get()
    const url = new URL(voiceUrl)
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) throw new InvalidError(`Địa chỉ giọng AI đang trỏ tới máy khác (${voiceUrl}). Hãy bật VieNeu ở máy đó, hoặc sửa địa chỉ thành http://127.0.0.1:8100`)
    const now = await this.view()
    if (now.state === 'on' || now.state === 'starting') return now
    if (now.state === 'wrong') throw new InvalidError(`Ở ${voiceUrl} đang là một chương trình khác, không phải dịch vụ đọc giọng. Sửa địa chỉ giọng AI thành http://127.0.0.1:8100 rồi bật lại`)
    if (!voiceDir) throw new InvalidError('Chưa biết VieNeu nằm ở đâu. Vào Cài đặt, mục Giọng AI, chọn thư mục VieNeu')
    checkVoiceDir(voiceDir)
    // Hai lượt bấm cùng lúc thì chỉ mở một tiến trình.
    if (!this.run) this.launch(voiceDir, url, download)
    return this.view()
  }

  /** Chờ tới khi dịch vụ đọc được. False: bật không lên, hoặc bị tắt. */
  async ready(): Promise<boolean> {
    for (;;) {
      const { state } = await this.view()
      if (state !== 'starting') return state === 'on'
      await new Promise((r) => setTimeout(r, POLL))
    }
  }

  /** Dịch vụ bật từ ngoài thì để nguyên. */
  async stop(): Promise<void> {
    this.failure = undefined
    const { run } = this
    if (!run) return
    run.stopping = true
    kill(run.child)
    await run.gone
  }

  /** Địa chỉ vừa đổi: tiến trình ở địa chỉ cũ không còn ai dùng. */
  follow(): void {
    this.failure = undefined
    if (this.run && this.run.url !== this.settings.get().voiceUrl) void this.stop()
  }

  private launch(dir: string, url: URL, download: boolean): void {
    this.failure = undefined
    const { HF_HUB_OFFLINE: _, ...env } = process.env
    const [exe, ...args] = this.command ?? [pythonOf(dir), '-m', 'apps.openai_speech']
    const child = spawn(exe!, args, {
      cwd: dir, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...env, HOST: '127.0.0.1', PORT: url.port || '80', VIENEU_BACKEND: 'onnx', HF_HUB_DISABLE_TELEMETRY: '1',
        // Nhật ký của VieNeu có biểu tượng, ghi ra ống bằng bảng mã Windows thì Python dừng ngay.
        PYTHONUTF8: '1',
        // Không tải gì khi chủ kênh chưa cho phép.
        ...(!download && { HF_HUB_OFFLINE: '1' }),
      },
    })
    let left = () => {}
    const run: Run = { child, url: this.settings.get().voiceUrl, log: '', download, ready: false, stopping: false, gone: new Promise((r) => { left = r }) }
    this.run = run
    const end = (reason?: string) => {
      if (this.run === run) {
        this.run = undefined
        if (!run.stopping) this.failure = reason ? { error: reason } : explain(run, dir)
      }
      left()
    }
    const hear = (chunk: Buffer) => { run.log = (run.log + chunk).slice(-LOG) }
    child.stdout!.on('data', hear)
    child.stderr!.on('data', hear)
    child.once('error', (e) => end(`Không chạy được Python của VieNeu: ${e.message}. Mở PowerShell trong thư mục VieNeu, chạy lệnh: uv sync`))
    child.once('close', () => end())
    void this.watch(run)
  }

  private async watch(run: Run): Promise<void> {
    const until = Date.now() + (run.download ? PATIENCE.download : PATIENCE.start)
    while (this.run === run && !run.stopping) {
      if ((await this.tts.probe()).voices) {
        run.ready = true
        return
      }
      if (Date.now() > until) {
        run.stopping = true
        kill(run.child)
        await run.gone
        this.failure = { error: 'Đợi mãi mà giọng AI chưa sẵn sàng nên app đã dừng lại. Đóng bớt chương trình nặng rồi bật lại' }
        return
      }
      await new Promise((r) => setTimeout(r, POLL))
    }
  }
}

/** Python trong `.venv` trên Windows chỉ là cái vỏ mở Python thật, nên phải tắt cả cây. Gọi bằng đường dẫn đầy đủ vì PATH của app có khi thiếu System32. */
export function kill({ pid, exitCode }: ChildProcess): void {
  if (pid === undefined || exitCode !== null) return
  if (process.platform === 'win32') spawn(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe'), ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => {})
  else process.kill(pid)
}

function explain({ log, download, ready }: Run, dir: string): { error: string; needsModel?: boolean } {
  const last = log.trim().split('\n').at(-1)?.trim().slice(0, 300) ?? ''
  if (ready) return { error: `Giọng AI vừa tắt đột ngột. Bật lại là dùng tiếp được. ${last}`.trim() }
  if (/LocalEntryNotFound|OfflineMode|HF_HUB_OFFLINE|outgoing traffic has been disabled/i.test(log)) {
    return download ? { error: 'Chưa tải được model giọng. Kiểm tra mạng rồi thử lại', needsModel: true } : { error: 'Máy này chưa có model giọng, cần tải khoảng 0,5 GB một lần', needsModel: true }
  }
  // Vỏ python.exe do uv tạo không mở được Python gốc: Python đã bị xóa, hoặc app đang bị Windows cấm đi qua junction (xem Guard.cs).
  if (/uv trampoline/i.test(log)) return { error: `Không mở được Python của VieNeu. Thoát hẳn Paper Puppet rồi mở lại từ menu Start. Vẫn vậy thì mở PowerShell trong ${dir}, chạy lệnh: uv sync. (${last})` }
  if (/ModuleNotFoundError|ImportError/.test(log)) return { error: `VieNeu thiếu thư viện. Mở PowerShell trong ${dir}, chạy lệnh: uv sync. Xong thì bật lại. (${last})` }
  if (/address already in use|10048|attempting to bind/i.test(log)) return { error: 'Cổng này đang có chương trình khác dùng. Tắt chương trình đó, hoặc đổi địa chỉ giọng AI sang cổng khác' }
  return { error: `Không bật được giọng AI. VieNeu báo: ${last || 'không có gì'}` }
}
