import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Settings } from '../shared/settings.ts'
import { OMNI_URL, VOICE_URL, type TtsEngine, type VoiceHostView } from '../shared/voice.ts'
import { InvalidError } from './errors.ts'
import type { SettingsService } from './settings.ts'
import type { Speaker } from './tts.ts'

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

/** Cũng nhận bản tải mã nguồn về rồi `uv sync`. */
export function checkOmniDir(dir: string): string {
  if (!isAbsolute(dir)) throw new InvalidError('Thư mục OmniVoice: cần đường dẫn đầy đủ, ví dụ D:\\OmniVoice')
  const found = process.platform !== 'win32' || [join(dir, '.venv', 'Lib', 'site-packages', 'omnivoice'), join(dir, 'omnivoice')].some((p) => existsSync(p))
  if (!existsSync(pythonOf(dir)) || !found) throw new InvalidError(`"${dir}" chưa cài OmniVoice. Làm theo phần Chưa cài OmniVoice trong Cài đặt, rồi chọn lại đúng thư mục có .venv bên trong`)
  return resolve(dir)
}

/** Phần khác nhau giữa các bên đọc giọng. */
export interface VoiceEngine {
  id: TtsEngine
  name: string
  /** Gọi trong câu: "Bật giọng AI". */
  called: string
  address: string
  /** Dung lượng model phải tải một lần. */
  model: string
  /** Lệnh sửa khi thiếu thư viện. */
  repair: string
  url(s: Settings): string
  dir(s: Settings): string | undefined
  check(dir: string): string
  args: string[]
  env: Record<string, string>
}
export const VIENEU: VoiceEngine = {
  id: 'vieneu', name: 'VieNeu', called: 'giọng AI', address: VOICE_URL, model: '0,5 GB', repair: 'uv sync',
  url: (s) => s.voiceUrl, dir: (s) => s.voiceDir, check: checkVoiceDir, args: ['-m', 'apps.openai_speech'], env: { VIENEU_BACKEND: 'onnx' },
}
export const OMNIVOICE: VoiceEngine = {
  id: 'omnivoice', name: 'OmniVoice', called: 'giọng OmniVoice', address: OMNI_URL, model: '3,3 GB', repair: 'uv pip install omnivoice num2words',
  url: (s) => s.omniUrl, dir: (s) => s.omniDir, check: checkOmniDir, args: [fileURLToPath(new URL('../../assets/omnivoice/server.py', import.meta.url))], env: {},
}

interface Run { child: ChildProcess; url: string; log: string; download: boolean; ready: boolean; stopping: boolean; gone: Promise<void> }

/** Bật và tắt một dịch vụ đọc giọng đã cài trên máy. Chỉ tắt tiến trình do chính app bật. */
export class VoiceHost {
  private run?: Run
  private failure?: { error: string; needsModel?: boolean }

  /** `command`: chỉ để thử, thay cho Python của dịch vụ. */
  constructor(private readonly engine: VoiceEngine, private readonly settings: SettingsService, private readonly tts: Speaker, private readonly command?: string[]) {}

  private get url(): string { return this.engine.url(this.settings.get()) }
  /** Dung lượng model, để hỏi chủ kênh trước khi tải. */
  get model(): string { return this.engine.model }

  async view(): Promise<VoiceHostView> {
    const folder = this.engine.dir(this.settings.get())
    const found = await this.tts.probe()
    const base = { mine: Boolean(this.run), ...(folder && { folder }) }
    if (found.voices) return { ...base, state: 'on' }
    if (this.run) return { ...base, state: 'starting', ...(this.run.download && { downloading: true }) }
    if (found.wrong) return { ...base, state: 'wrong' }
    return this.failure ? { ...base, state: 'failed', ...this.failure } : { ...base, state: 'off' }
  }

  async start({ download = false }: { download?: boolean } = {}): Promise<VoiceHostView> {
    const { name, called, address } = this.engine
    const folder = this.engine.dir(this.settings.get())
    const url = new URL(this.url)
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) throw new InvalidError(`Địa chỉ ${called} đang trỏ tới máy khác (${this.url}). Hãy bật ${name} ở máy đó, hoặc sửa địa chỉ thành ${address}`)
    const now = await this.view()
    if (now.state === 'on' || now.state === 'starting') return now
    if (now.state === 'wrong') throw new InvalidError(`Ở ${this.url} đang là một chương trình khác, không phải dịch vụ đọc giọng. Sửa địa chỉ ${called} thành ${address} rồi bật lại`)
    if (!folder) throw new InvalidError(`Chưa biết ${name} nằm ở đâu. Vào Cài đặt, mục Giọng AI, chọn thư mục ${name}`)
    this.engine.check(folder)
    // Hai lượt bấm cùng lúc thì chỉ mở một tiến trình.
    if (!this.run) this.launch(folder, url, download)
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
    if (this.run && this.run.url !== this.url) void this.stop()
  }

  private launch(dir: string, url: URL, download: boolean): void {
    this.failure = undefined
    const { HF_HUB_OFFLINE: _, ...env } = process.env
    const [exe, ...args] = this.command ?? [pythonOf(dir), ...this.engine.args]
    const child = spawn(exe!, args, {
      cwd: dir, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...env, HOST: '127.0.0.1', PORT: url.port || '80', ...this.engine.env, HF_HUB_DISABLE_TELEMETRY: '1',
        // Nhật ký có biểu tượng và chữ có dấu, ghi ra ống bằng bảng mã Windows thì Python dừng ngay.
        PYTHONUTF8: '1',
        // Không tải gì khi chủ kênh chưa cho phép.
        ...(!download && { HF_HUB_OFFLINE: '1' }),
      },
    })
    let left = () => {}
    const run: Run = { child, url: this.url, log: '', download, ready: false, stopping: false, gone: new Promise((r) => { left = r }) }
    this.run = run
    const end = (reason?: string) => {
      if (this.run === run) {
        this.run = undefined
        if (!run.stopping) this.failure = reason ? { error: reason } : explain(run, dir, this.engine)
      }
      left()
    }
    const hear = (chunk: Buffer) => { run.log = (run.log + chunk).slice(-LOG) }
    child.stdout!.on('data', hear)
    child.stderr!.on('data', hear)
    child.once('error', (e) => end(`Không chạy được Python của ${this.engine.name}: ${e.message}. Mở PowerShell trong thư mục ${this.engine.name}, chạy lệnh: ${this.engine.repair}`))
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

function explain({ log, download, ready }: Run, dir: string, { name, model, repair }: VoiceEngine): { error: string; needsModel?: boolean } {
  const last = log.trim().split('\n').at(-1)?.trim().slice(0, 300) ?? ''
  if (ready) return { error: `Giọng AI vừa tắt đột ngột. Bật lại là dùng tiếp được. ${last}`.trim() }
  if (/LocalEntryNotFound|no file named|OfflineMode|HF_HUB_OFFLINE|outgoing traffic has been disabled/i.test(log)) {
    return download ? { error: 'Chưa tải được model giọng. Kiểm tra mạng rồi thử lại', needsModel: true } : { error: `Máy này chưa có model giọng, cần tải khoảng ${model} một lần`, needsModel: true }
  }
  // Vỏ python.exe do uv tạo không mở được Python gốc: Python đã bị xóa, hoặc app đang bị Windows cấm đi qua junction (xem Guard.cs).
  if (/uv trampoline/i.test(log)) return { error: `Không mở được Python của ${name}. Thoát hẳn Paper Puppet rồi mở lại từ menu Start. Vẫn vậy thì mở PowerShell trong ${dir}, chạy lệnh: ${repair}. (${last})` }
  if (/ModuleNotFoundError|ImportError/.test(log)) return { error: `${name} thiếu thư viện. Mở PowerShell trong ${dir}, chạy lệnh: ${repair}. Xong thì bật lại. (${last})` }
  if (/address already in use|10048|attempting to bind/i.test(log)) return { error: 'Cổng này đang có chương trình khác dùng. Tắt chương trình đó, hoặc đổi địa chỉ giọng AI sang cổng khác' }
  return { error: `Không bật được giọng AI. ${name} báo: ${last || 'không có gì'}` }
}
