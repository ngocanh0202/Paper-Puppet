import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { AGENTS, type AgentName, type AgentView } from '../shared/agents.ts'
import { InvalidError } from './errors.ts'
import { replaceFile } from './store.ts'

const KEY = 'paper-puppet'
const TIMEOUT = 30_000

export interface AgentOptions {
  home?: string
  path?: string
  node?: string
  script?: string
}

/** So đường dẫn bất kể kiểu gạch chéo và cách TOML, JSON ghi dấu \. */
const plain = (text: string) => text.replaceAll('\\\\', '\\').replaceAll('\\', '/').toLowerCase()

/** Nối các agent vào MCP của bản Paper Puppet đang chạy. */
export class AgentLinks {
  private readonly home: string
  private readonly path: string
  private readonly node: string
  private readonly script: string
  private readonly env: NodeJS.ProcessEnv

  constructor({ home, path, node, script }: AgentOptions = {}) {
    this.home = home ?? homedir()
    this.path = path ?? process.env.PATH ?? ''
    this.node = node ?? process.execPath
    this.script = script ?? fileURLToPath(new URL('../../scripts/mcp.mjs', import.meta.url))
    // Có `home` riêng thì lệnh của agent cũng chỉ được thấy chỗ đó.
    this.env = home
      ? { ...process.env, PATH: `${this.path}${delimiter}${process.env.PATH}`, HOME: home, USERPROFILE: home, CODEX_HOME: join(home, '.codex'), CLAUDE_CONFIG_DIR: home }
      : process.env
  }

  list = (): Promise<AgentView[]> => Promise.all((Object.keys(AGENTS) as AgentName[]).map((id) => this.view(id)))

  async set(id: AgentName, connected: boolean): Promise<AgentView[]> {
    const { canConnect, state, command } = await this.view(id)
    if (!canConnect) throw new InvalidError(`${AGENTS[id]}: hãy tự thêm bằng tay: ${command}`)
    if (id === 'opencode') await this.editOpencode(connected)
    else {
      const scope = id === 'claude' ? ['--scope', 'user'] : []
      // Lệnh "add" không ghi đè mục đã có.
      if (state === 'other' || !connected) await this.run(id, ['mcp', 'remove', ...scope, KEY])
      if (connected) await this.run(id, ['mcp', 'add', ...scope, KEY, '--', this.node, this.script])
    }
    const after = await this.view(id)
    if ((after.state === 'connected') !== connected) {
      throw new Error(`${AGENTS[id]} ${connected ? 'chưa nối được' : 'chưa ngắt được'}. Hãy tự làm bằng tay: ${command}`)
    }
    return this.list()
  }

  private async view(id: AgentName): Promise<AgentView> {
    const quoted = `"${this.node}" "${this.script}"`
    const base = { id, name: AGENTS[id] }
    if (id === 'strata') return { ...base, state: 'manual', canConnect: false, command: `strata add --type stdio ${KEY} ${quoted}` }
    if (id === 'opencode') return { ...base, ...(await this.viewOpencode()) }
    const command = `${id} mcp add ${id === 'claude' ? '--scope user ' : ''}${KEY} -- ${quoted}`
    const cli = this.find(id)
    const file = id === 'codex' ? join(this.env.CODEX_HOME ?? join(this.home, '.codex'), 'config.toml') : join(this.env.CLAUDE_CONFIG_DIR ?? this.home, '.claude.json')
    const text = await readFile(file, 'utf8').catch(() => '')
    const entry = id === 'codex' ? codexEntry(text) : claudeEntry(text)
    return { ...base, command, canConnect: Boolean(cli), state: entry !== null ? this.stateOf(entry) : cli || text ? 'off' : 'missing' }
  }

  private stateOf = (entry: string) => (plain(entry).includes(plain(this.script)) ? 'connected' : 'other')

  private async viewOpencode(): Promise<Pick<AgentView, 'state' | 'canConnect' | 'command'>> {
    const entry = { type: 'local', command: [this.node, this.script] }
    const command = JSON.stringify({ mcp: { servers: { [KEY]: entry } } }, null, 2)
    const { exists, data } = await this.readOpencode()
    if (!exists && !this.find('opencode')) return { state: 'missing', canConnect: false, command }
    if (!data) return { state: 'off', canConnect: false, command }
    const now = slot(data)[KEY]
    return { state: now === undefined ? 'off' : this.stateOf(JSON.stringify(now)), canConnect: true, command }
  }

  /** `data` là undefined khi file có chú thích hoặc không đọc hiểu được: không được ghi lại. */
  private async readOpencode(): Promise<{ file: string; exists: boolean; data?: Record<string, any> }> {
    const file = join(this.home, '.config', 'opencode', 'opencode.json')
    if (existsSync(`${file}c`)) return { file, exists: true }
    if (!existsSync(file)) return { file, exists: existsSync(join(file, '..')), data: {} }
    try {
      const data = JSON.parse(await readFile(file, 'utf8'))
      return { file, exists: true, data: data && typeof data === 'object' && !Array.isArray(data) ? data : undefined }
    } catch {
      return { file, exists: true }
    }
  }

  private async editOpencode(connected: boolean): Promise<void> {
    const { file, data } = await this.readOpencode()
    if (!data) throw new InvalidError('Không đọc hiểu được cấu hình của opencode')
    if (existsSync(file)) await copyFile(file, `${file}.${KEY}-${Date.now()}.bak`)
    if (connected) {
      data.mcp ??= {}
      if (!isOldStyle(data.mcp)) data.mcp.servers ??= {}
      slot(data)[KEY] = { type: 'local', command: [this.node, this.script] }
    } else delete slot(data)[KEY]
    const temp = `${file}.${process.pid}.tmp`
    await writeFile(temp, JSON.stringify(data, null, 2) + '\n')
    await replaceFile(temp, file)
  }

  /** Đường dẫn tới lệnh của agent. Trên Windows, lệnh cài bằng npm là file .cmd. */
  private find(name: string): string | undefined {
    const names = process.platform === 'win32' ? [`${name}.exe`, `${name}.cmd`] : [name]
    return this.path.split(delimiter).filter(Boolean).flatMap((dir) => names.map((n) => join(dir.replaceAll('"', ''), n))).find((p) => existsSync(p))
  }

  private async run(name: string, args: string[]): Promise<void> {
    const file = this.find(name)!
    const viaCmd = file.endsWith('.cmd')
    // cmd.exe hiểu % và " theo cách riêng: gặp thì thôi, đưa lệnh cho người dùng tự chạy.
    if (viaCmd && [file, ...args].some((a) => /[%"^&|<>!]/.test(a))) throw new InvalidError(`Đường dẫn có ký tự đặc biệt. Hãy tự chạy: ${name} ${args.join(' ')}`)
    const child = viaCmd
      ? spawn(process.env.ComSpec ?? 'cmd.exe', ['/d', '/s', '/c', `"${[file, ...args].map((a) => `"${a}"`).join(' ')}"`], { env: this.env, windowsVerbatimArguments: true, windowsHide: true, timeout: TIMEOUT })
      : spawn(file, args, { env: this.env, windowsHide: true, timeout: TIMEOUT })
    child.stdin.end()
    let said = ''
    for (const out of [child.stdout, child.stderr]) out.on('data', (d) => { said = (said + d).slice(-500) })
    const code = await new Promise<number | null>((resolve, reject) => child.on('error', reject).on('close', resolve))
    if (code !== 0) throw new Error(`Lệnh "${name} ${args.slice(0, 2).join(' ')}" báo lỗi: ${said.trim() || `mã ${code}`}`)
  }
}

/** Bản opencode cũ đặt tên server ngay trong `mcp`, bản mới có thêm lớp `servers`. */
const isOldStyle = (mcp: Record<string, any>) => !mcp.servers && Object.values(mcp).some((v) => v && typeof v === 'object' && 'type' in v)
const slot = (data: Record<string, any>): Record<string, unknown> => (data.mcp && isOldStyle(data.mcp) ? data.mcp : data.mcp?.servers ?? {})

/** Phần cấu hình của Paper Puppet, null nếu chưa có. */
function codexEntry(toml: string): string | null {
  const lines = toml.split(/\r?\n/)
  const start = lines.findIndex((l) => /^\s*\[mcp_servers\.(?:"paper-puppet"|'paper-puppet'|paper-puppet)\]/.test(l))
  if (start < 0) return null
  const end = lines.findIndex((l, i) => i > start && /^\s*\[/.test(l))
  return lines.slice(start, end < 0 ? undefined : end).join('\n')
}
function claudeEntry(json: string): string | null {
  try {
    const found = JSON.parse(json).mcpServers?.[KEY]
    return found ? JSON.stringify(found) : null
  } catch {
    return null
  }
}
