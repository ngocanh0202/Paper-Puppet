import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApp } from './app.ts'
import { serve, shut } from './serve.ts'
import { createServices } from './services.ts'
import { DataDirError, openSettings } from './settings.ts'

/** Mã thoát để app desktop biết phải làm gì tiếp. */
const EXIT = { restart: 75, dataDir: 76, portBusy: 77 }

const at = (path: string) => fileURLToPath(new URL(`../../${path}`, import.meta.url))
/** App desktop đặt biến này: cấu hình nằm ở đó, thư mục cài đặt chỉ để đọc. */
const home = process.env.PAPER_PUPPET_HOME
const dataDir = process.env.PAPER_PUPPET_DATA
const port = Number(process.env.PAPER_PUPPET_PORT) || undefined

const fail = (code: number, message: string): never => {
  console.error(message)
  process.exit(code)
}

const settings = await openSettings(home
  ? { file: join(home, 'settings.json'), app: true, dataDir, resultsDir: process.env.PAPER_PUPPET_RESULTS ?? join(home, 'results'), appDir: at('..') }
  : { file: at('config.local.json'), app: false, dataDir: dataDir ?? at('data'), resultsDir: at('results') },
).catch((e: Error) => fail(e instanceof DataDirError ? EXIT.dataDir : 1, e.message))

// Chỉ để thử, nên chỉ nhận địa chỉ ở máy này: token không được gửi đi nơi khác.
const fakeUpdates = process.env.PAPER_PUPPET_UPDATES?.match(/^http:\/\/127\.0\.0\.1:\d+$/)?.[0]
const services = createServices({ settings, restart: () => void quit(EXIT.restart), updates: { api: fakeUpdates } })
const app = createApp(services)
// Chép ở phía sau để trang mở ngay. Hỏng thì lần mở sau chép tiếp.
void services.sounds.installPack(at('assets/sounds')).catch((e) => console.error('Chưa chép được bộ tiếng có sẵn:', e))
let quitting = false
async function quit(code: number): Promise<void> {
  if (quitting) return
  quitting = true
  await services.stop().catch(console.error)
  await shut(app).catch(console.error)
  process.exit(code)
}

const start = () => services.start().catch((e: Error) => fail(EXIT.dataDir, `Không mở được dữ liệu ở ${settings.dataDir}. ${e.message}`))
const url = await serve(app, start, port).catch((e: NodeJS.ErrnoException) =>
  e.code === 'EADDRINUSE' ? fail(EXIT.portBusy, 'Paper Puppet đang chạy sẵn rồi. Mở http://127.0.0.1:4310') : Promise.reject(e))
console.log(`Paper Puppet đang chạy tại ${url}. ComfyUI: ${settings.get().comfyUrl}`)

if (home) {
  services.updates.watch()
  // App đóng, kể cả khi bị tắt đột ngột, thì đường ống này đóng theo.
  process.stdin.on('end', () => void quit(0)).on('error', () => void quit(0)).resume()
}
