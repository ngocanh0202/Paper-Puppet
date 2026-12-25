// Đóng gói app Windows vào .out/app: vỏ WinUI, Node đi kèm, server và trang đã build.
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Đổi phiên bản thì lấy mã mới ở https://nodejs.org/dist/v<phiên bản>/SHASUMS256.txt, dòng win-x64/node.exe. */
const NODE = { version: '26.15.1', sha256: 'b1ace379282a421fdd144e7b4b6870bec23daba268f8919e3405b307d7c5500e' }

if (process.platform !== 'win32') throw new Error('Chỉ đóng gói được trên Windows')
const root = fileURLToPath(new URL('..', import.meta.url))
const app = join(root, '.out', 'app')
const server = join(app, 'server')
const cache = join(root, '.out', 'cache')
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))

const run = (command, args, cwd = root) => {
  console.log(`> ${command} ${args.join(' ')}`)
  // npm trên Windows là file .cmd nên phải qua cmd.
  const { status, error } = command === 'npm' ? spawnSync('cmd', ['/c', 'npm', ...args], { cwd, stdio: 'inherit' }) : spawnSync(command, args, { cwd, stdio: 'inherit' })
  if (error || status) throw error ?? new Error(`${command} dừng với mã ${status}`)
}

async function node() {
  const file = join(cache, `node-${NODE.version}.exe`)
  const right = () => existsSync(file) && createHash('sha256').update(readFileSync(file)).digest('hex') === NODE.sha256
  if (!right()) {
    const from = `https://nodejs.org/dist/v${NODE.version}/win-x64/node.exe`
    console.log(`> tải ${from}`)
    const res = await fetch(from)
    if (!res.ok) throw new Error(`Không tải được Node: HTTP ${res.status}`)
    mkdirSync(cache, { recursive: true })
    writeFileSync(file, Buffer.from(await res.arrayBuffer()))
    if (!right()) throw new Error('File Node tải về không khớp mã SHA-256, không dùng')
  }
  cpSync(file, join(server, 'node.exe'))
}

if (!resolve(app).startsWith(resolve(root) + sep)) throw new Error('Thư mục ra nằm ngoài repo')
rmSync(app, { recursive: true, force: true })
run('npm', ['run', 'build'])
run('dotnet', ['publish', 'desktop/PaperPuppet', '-c', 'Release', '-p:Platform=x64', `-p:Version=${version}`, '-o', app, '--nologo', '-v', 'q'])
mkdirSync(server, { recursive: true })
for (const path of ['package.json', 'package-lock.json', 'scripts/mcp.mjs', 'dist', 'assets', 'workflows', '.claude/skills', 'src/server', 'src/shared', 'src/client', 'src/mcp']) {
  cpSync(join(root, path), join(server, path), { recursive: true })
}
cpSync(join(root, 'desktop', 'THIRD-PARTY.md'), join(app, 'THIRD-PARTY.md'))
run('npm', ['ci', '--omit=dev', '--no-audit', '--no-fund'], server)
await node()
if (!existsSync(join(server, 'node_modules', 'ffmpeg-static', 'ffmpeg.exe'))) throw new Error('Thiếu ffmpeg.exe trong bản đóng gói')
if (!statSync(join(app, 'Paper Puppet.pri'), { throwIfNoEntry: false })) throw new Error('Thiếu Paper Puppet.pri: app sẽ tắt ngay lúc mở')
console.log(`Xong: ${app}, phiên bản ${version}`)
