// Chạy thử server đã đóng gói bằng chính Node đi kèm, như một agent dùng qua MCP: node scripts/smoke.mjs <thư mục server>
// Mọi thứ nằm trong thư mục tạm và cổng riêng, không đụng dữ liệu hay app đang chạy.
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const server = resolve(process.argv[2] ?? '.out/app/server')
const node = join(server, 'node.exe')
const PORT = '4390'
const url = `http://127.0.0.1:${PORT}`
const home = mkdtempSync(join(tmpdir(), 'pup thử '))
const env = { ...process.env, PAPER_PUPPET_HOME: home, PAPER_PUPPET_DATA: join(home, 'dữ liệu'), PAPER_PUPPET_PORT: PORT, PAPER_PUPPET_RESULTS: join(home, 'results') }
delete env.NODE_OPTIONS
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
async function until(what, check, seconds) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await wait(250)) {
    const value = await check()
    if (value) return value
  }
  throw new Error(`Đợi ${seconds} giây mà ${what}`)
}
const ok = (text) => console.log(`OK  ${text}`)

const child = spawn(node, ['--import', 'tsx', 'src/server/main.ts'], { cwd: server, env, stdio: ['pipe', 'inherit', 'inherit'] })
const started = Date.now()
const exited = new Promise((r) => child.on('exit', r))
let client
try {
  const status = await until('server chưa trả lời', () => fetch(`${url}/api/status`).then((r) => r.json(), () => null), 40)
  if (status.app !== 'paper-puppet') throw new Error('Cổng thử đang do chương trình khác giữ')
  ok(`server ${status.version} chạy bằng Node đi kèm, mở sau ${((Date.now() - started) / 1000).toFixed(1)} giây`)
  const page = await (await fetch(url)).text()
  const script = page.match(/src="(\/assets\/[^"]+\.js)"/)?.[1]
  if (!script || !(await fetch(url + script)).ok) throw new Error('Không mở được trang')
  ok('trang mở được')

  client = new Client({ name: 'smoke', version: '1' })
  // Agent chạy ở thư mục bất kỳ.
  await client.connect(new StdioClientTransport({ command: node, args: [join(server, 'scripts', 'mcp.mjs')], env, cwd: tmpdir() }))
  const { tools } = await client.listTools()
  if (tools.length < 111) throw new Error(`MCP chỉ có ${tools.length} công cụ`)
  ok(`MCP có ${tools.length} công cụ`)
  const { messages } = await client.getPrompt({ name: 'kich-ban' })
  if (!messages[0]?.content.text?.includes('Bạn đang dùng MCP')) throw new Error('Lệnh gọi sẵn không kèm hướng dẫn')
  ok('Lệnh gọi sẵn kèm hướng dẫn')
  const call = async (name, args = {}) => {
    const { isError, content } = await client.callTool({ name, arguments: args })
    if (isError) throw new Error(`${name}: ${content[0].text}`)
    return content[0].text
  }
  const json = async (name, args) => JSON.parse(await call(name, args))
  // Kết quả dài được chia trang: đọc tới trang cuối.
  const listSounds = async (args) => {
    const first = await json('list_sounds', args)
    const all = [...first.sounds]
    for (let page = 2; page <= (first.paging?.pages ?? 1); page++) all.push(...((await json('list_sounds', { ...args, page })).sounds ?? []))
    return all
  }
  const readGuide = async (topic) => {
    let text = await call('read_guide', { topic })
    const pages = Number(text.match(/^\[trang 1\/(\d+)\./)?.[1] ?? 1)
    for (let page = 2; page <= pages; page++) text += `\n${await call('read_guide', { topic, page })}`
    return text
  }
  // Server chép bộ tiếng ở phía sau, nên chờ một lúc.
  let sounds = []
  for (let i = 0; i < 180 && sounds.length < 59; i++) {
    if (i) await new Promise((r) => setTimeout(r, 1000))
    sounds = await listSounds()
  }
  if (sounds.length < 59) throw new Error(`Kho chỉ có ${sounds.length} tiếng`)
  await call('add_sound', { path: join(server, 'assets', 'sounds', 'boing.ogg'), name: 'Tiếng tự thêm', description: 'Tiếng thử của bước kiểm tra', kind: 'comic', source: 'smoke', license: 'CC0' })
  const added = await listSounds({ text: 'tieng tu them' })
  if (added.length !== 1) throw new Error('Thêm tiếng vào kho không được')
  ok(`kho có sẵn ${sounds.length} tiếng, thêm tiếng mới được`)
  const guide = await readGuide('script')
  const [research, stage, board] = [...guide.matchAll(/```json\r?\n([\s\S]*?)```/g)].map((m) => m[1])
  ok('đọc được hướng dẫn viết kịch bản')

  // Đi hết đường từ chủ đề tới MP4 bằng ví dụ trong hướng dẫn. Đây là tập giả trong thư mục tạm, không ai duyệt thay chủ kênh.
  const ownerSaid = 'Bài thử tự động trên dữ liệu tạm'
  const batch = JSON.parse(research)
  const { slug } = await json('create_episode', { title: 'Thử', topic: 'Ngô Quyền năm 938' })
  await call('add_research', { slug, ...batch })
  await call('choose_angle', { slug, angleId: batch.angles[0].id, rev: (await json('get_episode', { slug, part: 'research' })).rev, ownerSaid })
  const read = () => json('get_episode', { slug, part: 'script' })
  let now = await read()
  const beat = now.beats[0].id
  await call('propose_stagings', { slug, beat, ...JSON.parse(stage) })
  now = await read()
  await call('choose_staging', { slug, beat, stagingId: now.beats[0].stagings[0].id, rev: now.rev, ownerSaid })
  now = await read()
  await call('approve', { slug, part: 'script', id: beat, approved: true, researchRev: now.researchRev, rev: now.rev, ownerSaid })
  const lines = now.beats[0].lines
  const drawn = JSON.parse(board.replace(/<id câu (\d+)>/g, (_, n) => lines[Number(n) - 1].id))
  // Mỗi cảnh một chuyển cảnh và một dấu, để bản xuất vẽ cả hai loại.
  for (const s of drawn.scenes) s.fx = [{ name: 'lat-trang' }, { name: 'cham-hoi' }]
  await call('propose_scenes', { slug, beat, ...drawn })
  // Bộ khung giấy: chốt style rồi vẽ hết, không cần ComfyUI.
  await call('seed_paper_style')
  await call('lock_style', { id: 'giay-xep-lop' })
  const filled = await json('draw_missing', { slug, source: 'paper' })
  if (!filled.drawn) throw new Error(`Bộ khung giấy không vẽ được: ${JSON.stringify(filled)}`)
  ok(`bộ khung giấy vẽ ${filled.drawn} hình, còn ${filled.skipped.length} thứ chưa vẽ`)
  // App chỉ xuất bản để đăng, nên phải duyệt đủ hình như chủ kênh làm.
  const rows = (r) => (Array.isArray(r) ? r : r.items)
  const people = rows(await json('list_characters'))
  for (const p of people) {
    const c = await json('get_character', { slug: p.slug })
    await call('choose_base', { slug: c.slug, assetId: c.options[0].id, rev: c.rev, ownerSaid })
  }
  await json('draw_missing', { slug, source: 'paper' })
  for (const p of people) {
    const c = await json('get_character', { slug: p.slug })
    let { rev } = c
    for (const [expression, takes] of Object.entries(c.expressions)) ({ rev } = await json('review_image', { slug: c.slug, target: { expression, index: takes.length - 1 }, status: 'approved', rev, ownerSaid }))
  }
  for (const kind of ['background', 'prop']) for (const i of rows(await json('list_library', { kind }))) {
    await call('review_library_item', { kind, slug: i.slug, assetId: i.options[0].id, status: 'approved', rev: i.rev, ownerSaid })
  }
  await call('build_timeline', { slug })
  // Agent phải xem hết khung và rà từng cảnh thì app mới cho xuất.
  const { total } = await json('get_timeline', { slug }).then(({ seconds }) => ({ total: seconds }))
  await call('view_scenes', { slug, count: 16 })
  await call('view_motion', { slug, from: 0, to: total, count: 12 })
  const { scenes } = await json('get_scene_review', { slug, stage: 'video' })
  const seen = (s, n) => ({ sceneId: s.id, doing: `Bài thử: lính ở cảnh ${n + 1} đứng cạnh bãi cọc`, said: `Lời cảnh ${n + 1} nhắc bãi cọc, thấy ở giữa khung`, joins: `Cảnh ${n + 1} dựng từ ví dụ trong hướng dẫn`, keep: `Cảnh ${n + 1} là ví dụ, để nguyên cho bài thử` })
  await call('review_scenes', { slug, stage: 'video', scenes: scenes.map(seen) })
  ok(`rà ${scenes.length} cảnh rồi mới xuất`)
  const { blockers } = await json('check_render', { slug })
  if (blockers.length) throw new Error(`Chưa xuất được: ${JSON.stringify(blockers)}`)
  await call('start_render', { slug })
  const video = await until('chưa xuất xong', async () => {
    const [r] = await (await fetch(`${url}/api/episodes/${slug}/renders`)).json()
    if (r?.state === 'failed') throw new Error(`Xuất lỗi: ${r.error}`)
    return r?.state === 'done' && r
  }, 180)
  const file = join(home, 'dữ liệu', video.file)
  if (!existsSync(file) || statSync(file).size < 10_000) throw new Error('File MP4 trống')
  ok(`xuất được MP4 ${video.seconds.toFixed(1)} giây, ${Math.round(statSync(file).size / 1024)} KB`)
} finally {
  await client?.close()
  child.stdin.end()
  const code = await Promise.race([exited, wait(15_000).then(() => 'quá giờ')])
  if (code === 0) ok('server dừng gọn khi app đóng')
  else {
    child.kill()
    console.error(`Server không dừng gọn: ${code}`)
    process.exitCode = 1
  }
  rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
