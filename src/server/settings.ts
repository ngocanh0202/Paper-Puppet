import { existsSync, readFileSync } from 'node:fs'
import { mkdir, readdir, stat } from 'node:fs/promises'
import { basename, dirname, isAbsolute, relative, resolve } from 'node:path'
import { SettingsSchema, type Settings, type SettingsView } from '../shared/settings.ts'
import { InvalidError } from './errors.ts'
import { ConflictError, Store } from './store.ts'
import { checkVoiceUrl } from './tts.ts'
import { checkOmniDir, checkVoiceDir } from './voiceHost.ts'

/** Không mở được thư mục dữ liệu. Phải dừng và hỏi, không tự tạo kho mới thay chỗ cũ. */
export class DataDirError extends Error {}

export const VERSION: string = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version

/** `path` nằm trong `parent`, hoặc chính là nó. */
export function isInside(path: string, parent: string): boolean {
  const rel = relative(resolve(parent), resolve(path))
  return !rel.startsWith('..') && !isAbsolute(rel)
}

const KNOWN = ['channels', 'episodes', 'library']

export async function checkDataDir(dir: string, appDir?: string): Promise<void> {
  if (!isAbsolute(dir)) throw new InvalidError('Cần đường dẫn đầy đủ, ví dụ D:\\Paper Puppet\\data')
  if (appDir && isInside(dir, appDir)) throw new InvalidError('Đừng để dữ liệu trong thư mục cài app: cập nhật hoặc gỡ app có thể làm mất')
  if (!existsSync(dir)) return
  if (!(await stat(dir)).isDirectory()) throw new InvalidError(`"${dir}" không phải thư mục`)
  const names = await readdir(dir)
  if (names.length && !names.some((n) => KNOWN.includes(n))) {
    throw new InvalidError(`"${dir}" không phải dữ liệu Paper Puppet. Hãy chọn thư mục trống, hoặc thư mục data có sẵn của Paper Puppet`)
  }
}

interface Options {
  file: string
  /** Đang chạy trong app desktop: nơi để dữ liệu được nhớ trong file cấu hình. */
  app: boolean
  dataDir?: string
  resultsDir: string
  /** Thư mục cài app. */
  appDir?: string
}

export async function openSettings({ file, app, dataDir, resultsDir, appDir }: Options): Promise<SettingsService> {
  const store = new Store(dirname(file))
  const read = async () => (await store.read(basename(file), SettingsSchema)) ?? SettingsSchema.parse({})
  let saved = await read()
  checkVoiceUrl(saved.voiceUrl)
  checkVoiceUrl(saved.omniUrl)
  if (app && dataDir && dataDir !== saved.dataDir) {
    try {
      await checkDataDir(dataDir, appDir)
      await mkdir(dataDir, { recursive: true })
    } catch (e) {
      throw new DataDirError((e as Error).message)
    }
    saved = await store.write<Settings>(basename(file), { ...saved, dataDir }, saved.rev)
  }
  const dir = app ? saved.dataDir : dataDir
  if (!dir) throw new DataDirError('Chưa chọn nơi để dữ liệu')
  if (app && !existsSync(dir)) throw new DataDirError(`Không thấy thư mục dữ liệu ${dir}. Nếu nó nằm ở ổ rời thì hãy cắm vào rồi thử lại`)
  return new SettingsService(file, store, saved, { app, dataDir: dir, resultsDir, appDir })
}

const webUrl = (text: string, name: string) => {
  const url = URL.canParse(text.trim()) ? new URL(text.trim()) : null
  if (!url || !/^https?:$/.test(url.protocol)) throw new InvalidError(`Địa chỉ ${name} không đúng. Ví dụ: http://127.0.0.1:8000`)
  return text.trim().replace(/\/+$/, '')
}
const folder = (path: string, name: string) => {
  if (!isAbsolute(path)) throw new InvalidError(`${name}: cần đường dẫn đầy đủ`)
  return resolve(path)
}

export type SettingsPatch = Partial<Pick<Settings, 'theme' | 'tray' | 'startup' | 'comfyUrl' | 'voiceUrl' | 'voiceDir' | 'omniUrl' | 'omniDir' | 'resultsDir'>>

export class SettingsService {
  /** Thư mục server này đang dùng; đổi xong phải bật lại mới có hiệu lực. */
  readonly dataDir: string

  constructor(readonly file: string, private readonly store: Store, private saved: Settings, private readonly opts: Omit<Options, 'file'> & { dataDir: string }) {
    this.dataDir = opts.dataDir
  }

  get = (): Settings => this.saved
  get inApp(): boolean { return this.opts.app }
  get resultsDir(): string { return this.saved.resultsDir ?? this.opts.resultsDir }

  view(): SettingsView {
    const { rev, theme, tray, startup, comfyUrl, voiceUrl, voiceDir, omniUrl, omniDir, dataDir, backupDir, lastBackup } = this.saved
    return {
      rev, theme, tray, startup, comfyUrl, voiceUrl, voiceDir, omniUrl, omniDir, dataDir: this.dataDir, canMoveData: this.opts.app, resultsDir: this.resultsDir, backupDir, lastBackup, version: VERSION,
      ...(this.opts.app && dataDir !== this.dataDir && { nextDataDir: dataDir }),
    }
  }

  async change(patch: SettingsPatch, rev: number): Promise<Settings> {
    const next = { ...patch }
    if (patch.comfyUrl !== undefined) next.comfyUrl = webUrl(patch.comfyUrl, 'ComfyUI')
    for (const key of ['voiceUrl', 'omniUrl'] as const) {
      if (patch[key] === undefined) continue
      next[key] = webUrl(patch[key], key === 'omniUrl' ? 'giọng OmniVoice' : 'giọng AI')
      checkVoiceUrl(next[key])
    }
    if (patch.voiceDir !== undefined) next.voiceDir = checkVoiceDir(patch.voiceDir)
    if (patch.omniDir !== undefined) next.omniDir = checkOmniDir(patch.omniDir)
    if (patch.resultsDir !== undefined) next.resultsDir = folder(patch.resultsDir, 'Thư mục kết quả')
    return this.save(next, rev)
  }

  async moveData(dir: string, rev: number): Promise<Settings> {
    if (!this.opts.app) throw new InvalidError('Bản chạy từ mã nguồn lấy nơi để dữ liệu từ biến môi trường PAPER_PUPPET_DATA. Đổi biến đó rồi bật lại')
    if (rev !== this.saved.rev) throw new ConflictError()
    await checkDataDir(dir, this.opts.appDir)
    await mkdir(dir, { recursive: true })
    return this.save({ dataDir: resolve(dir) }, rev)
  }

  /** Ghi nhớ của hệ thống, không đụng lựa chọn của chủ kênh. */
  remember = (patch: Pick<Settings, 'backupDir' | 'lastBackup'>): Promise<Settings> => this.save(patch, this.saved.rev)

  private async save(patch: Partial<Settings>, rev: number): Promise<Settings> {
    if (rev !== this.saved.rev) throw new ConflictError()
    // Chủ kênh có thể vừa sửa file bằng tay: giữ những gì họ viết.
    const now = (await this.store.read(basename(this.file), SettingsSchema)) ?? this.saved
    this.saved = await this.store.write<Settings>(basename(this.file), { ...now, ...patch }, now.rev)
    return this.saved
  }
}
