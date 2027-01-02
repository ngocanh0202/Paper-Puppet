import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { OpenPage } from '../src/server/quotes.ts'
import { openSettings } from '../src/server/settings.ts'
import { createServices } from '../src/server/services.ts'
import type { TransferOptions } from '../src/server/transfer/service.ts'
import { fileURLToPath } from 'node:url'
import { startFakeComfy } from './fakeComfy.ts'
import { objectInfo } from './objectInfo.ts'
import { puppet } from './drawing.ts'

export const CHANNEL = 'lich-su-hai'

/** Toàn bộ hệ thống chạy thật trên thư mục tạm, chỉ ComfyUI là giả. */
export async function startKit({ voiceUrl, omniUrl = 'http://127.0.0.1:9', app = false, restart, github = 'http://127.0.0.1:9', transfer = { tools: { path: [] }, port: 0, addresses: () => ['127.0.0.1'] }, openPage = async () => null }: { voiceUrl?: string; omniUrl?: string; app?: boolean; restart?: () => void; github?: string; transfer?: TransferOptions; openPage?: OpenPage } = {}) {
  const comfy = await startFakeComfy()
  comfy.objectInfo = objectInfo()
  comfy.setImage(() => puppet())
  const home = await mkdtemp(join(tmpdir(), 'pup-home-'))
  await writeFile(join(home, 'settings.json'), JSON.stringify({ comfyUrl: comfy.url, voiceUrl, omniUrl }))
  const settings = await openSettings({ file: join(home, 'settings.json'), app, dataDir: await mkdtemp(join(tmpdir(), 'pup-kit-')), resultsDir: join(home, 'results') })
  const services = createServices({ settings, restart, agents: { home, path: '' }, updates: { api: github }, transfer, openPage, pollMs: 5, voiceCommand: [process.execPath, fileURLToPath(new URL('./fakeVieneu.mjs', import.meta.url))], omniCommand: [process.execPath, fileURLToPath(new URL('./fakeOmni.mjs', import.meta.url))] })
  await services.start()
  const lockedStyle = async () => {
    const [style] = await services.styles.seed(CHANNEL)
    await services.styles.generate(CHANNEL, style!.id)
    await services.queue.idle()
    return services.styles.lock(CHANNEL, style!.id, { palette: ['#a8463a'], lineWeight: 'dày', headBodyRatio: '1:2' })
  }
  /** Nhân vật đã có hình gốc và khung mặt, sẵn sàng vẽ biểu cảm. */
  const readyCharacter = async () => {
    await lockedStyle()
    let c = await services.characters.create(CHANNEL, { name: 'Hoằng Tháo' })
    c = await services.characters.chooseBase(c.slug, c.options[0]!.id, c.rev)
    return services.characters.setFaceBox(c.slug, { x: 50, y: 40, w: 90, h: 80 }, c.rev)
  }
  return {
    comfy, ...services, lockedStyle, readyCharacter,
    close: async () => { await services.renders.stop(); await services.queue.stop(); await services.voiceHost.stop(); await services.omniHost.stop(); await comfy.close() },
  }
}
export type Kit = Awaited<ReturnType<typeof startKit>>
