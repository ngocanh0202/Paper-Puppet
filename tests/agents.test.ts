import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, expect, test } from 'vitest'
import { AgentLinks } from '../src/server/agents.ts'

let home: string
let bin: string
let links: AgentLinks
const script = 'C:\\Users\\Ngọc Anh\\Paper Puppet\\scripts\\mcp.mjs'
const node = 'C:\\Users\\Ngọc Anh\\Paper Puppet\\node.exe'
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'pup nhà '))
  bin = join(home, 'bin có cách')
  await mkdir(bin)
  links = new AgentLinks({ home, path: bin, node, script })
})
const config = () => join(home, '.config', 'opencode', 'opencode.json')
const opencode = async (text: string) => {
  await mkdir(join(config(), '..'), { recursive: true })
  await writeFile(config(), text)
}
const one = async (id: string) => (await links.list()).find((a) => a.id === id)!
const ours = { type: 'local', command: [node, script] }

test('opencode: thêm mục của mình, giữ mọi thứ khác, có bản sao; bỏ thì về như cũ', async () => {
  const before = { theme: 'x', mcp: { servers: { khac: { type: 'local', command: ['a'] } } } }
  await opencode(JSON.stringify(before))
  expect(await one('opencode')).toMatchObject({ state: 'off', canConnect: true })
  await links.set('opencode', true)
  expect(JSON.parse(await readFile(config(), 'utf8'))).toEqual({ ...before, mcp: { servers: { ...before.mcp.servers, 'paper-puppet': ours } } })
  expect(await one('opencode')).toMatchObject({ state: 'connected' })
  const [copy] = (await readdir(join(config(), '..'))).filter((f) => f.endsWith('.bak'))
  expect(await readFile(join(config(), '..', copy!), 'utf8')).toBe(JSON.stringify(before))
  await links.set('opencode', false)
  expect(JSON.parse(await readFile(config(), 'utf8'))).toEqual(before)
})

test('opencode kiểu cũ: đặt ngay trong mcp', async () => {
  await opencode(JSON.stringify({ mcp: { khac: { type: 'local', command: ['a'] } } }))
  await links.set('opencode', true)
  expect(JSON.parse(await readFile(config(), 'utf8')).mcp).toEqual({ khac: { type: 'local', command: ['a'] }, 'paper-puppet': ours })
})

test('opencode có chú thích hoặc dùng .jsonc: không đụng một byte, chỉ đưa đoạn để chép', async () => {
  const text = '{\n  // của tôi\n  "theme": "x"\n}'
  await opencode(text)
  expect(await one('opencode')).toMatchObject({ canConnect: false, command: expect.stringContaining('paper-puppet') })
  await expect(links.set('opencode', true)).rejects.toThrow('tự thêm')
  expect(await readFile(config(), 'utf8')).toBe(text)
})

test('opencode đang trỏ tới bản Paper Puppet khác: báo và nối lại được', async () => {
  await opencode(JSON.stringify({ mcp: { servers: { 'paper-puppet': { type: 'local', command: ['node', 'D:/cu/scripts/mcp.mjs'] } } } }))
  expect(await one('opencode')).toMatchObject({ state: 'other', canConnect: true })
  await links.set('opencode', true)
  expect(await one('opencode')).toMatchObject({ state: 'connected' })
})

test('máy không có agent nào: báo không thấy, Strata luôn chỉ đưa lệnh', async () => {
  for (const id of ['claude', 'codex', 'opencode']) expect(await one(id)).toMatchObject({ state: 'missing', canConnect: false })
  expect(await one('strata')).toMatchObject({ state: 'manual', canConnect: false, command: `strata add --type stdio paper-puppet "${node}" "${script}"` })
  expect(existsSync(join(home, '.config'))).toBe(false)
})

/** Lệnh giả: ghi lại đúng tham số nhận được, rồi ghi cấu hình như lệnh thật. */
async function fakeCli(name: string, file: string, on: string) {
  await writeFile(join(bin, `${name}.js`), `const fs=require('fs');const a=process.argv.slice(2);fs.appendFileSync(${JSON.stringify(join(home, 'calls.txt'))},JSON.stringify(a)+'\\n');
fs.mkdirSync(require('path').dirname(${JSON.stringify(file)}),{recursive:true});fs.writeFileSync(${JSON.stringify(file)},a[1]==='add'?${on}:'')`)
  await writeFile(join(bin, `${name}.cmd`), `@"${process.execPath}" "%~dp0${name}.js" %*\r\n`)
}
const calls = async () => (await readFile(join(home, 'calls.txt'), 'utf8')).trim().split('\n').map((l) => JSON.parse(l))

test('Codex: gọi lệnh của Codex, đường dẫn có dấu cách và dấu tiếng Việt tới nguyên vẹn', async () => {
  await fakeCli('codex', join(home, '.codex', 'config.toml'), "'model = \"x\"\\n[mcp_servers.paper-puppet]\\ncommand = '+JSON.stringify(a[4])+'\\nargs = ['+JSON.stringify(a[5])+']\\n'")
  expect(await one('codex')).toMatchObject({ state: 'off', canConnect: true })
  await links.set('codex', true)
  expect(await calls()).toEqual([['mcp', 'add', 'paper-puppet', '--', node, script]])
  expect(await one('codex')).toMatchObject({ state: 'connected' })
  await links.set('codex', false)
  expect((await calls()).at(-1)).toEqual(['mcp', 'remove', 'paper-puppet'])
  expect(await one('codex')).toMatchObject({ state: 'off' })
})

test('Claude Code: thêm ở mức người dùng', async () => {
  await fakeCli('claude', join(home, '.claude.json'), "JSON.stringify({mcpServers:{'paper-puppet':{type:'stdio',command:a[6],args:[a[7]]}}})")
  await links.set('claude', true)
  expect(await calls()).toEqual([['mcp', 'add', '--scope', 'user', 'paper-puppet', '--', node, script]])
  expect(await one('claude')).toMatchObject({ state: 'connected' })
})

test('lệnh chạy mà cấu hình không đổi: phải báo lỗi, không nói là đã nối', async () => {
  await fakeCli('codex', join(home, 'cho-khac.toml'), "''")
  await expect(links.set('codex', true)).rejects.toThrow('chưa nối được')
})
