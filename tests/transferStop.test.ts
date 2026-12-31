import { mkdtemp, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, vi } from 'vitest'
import { startApprovedKit } from './episodeKit.ts'

const hold = vi.hoisted(() => ({ saved: () => {}, go: Promise.resolve() }))
// Chỉ thêm một chỗ dừng sau khi lưu xong; việc lưu vẫn là code thật.
vi.mock('../src/server/saveTo.ts', async (real) => {
  const mod = await real<typeof import('../src/server/saveTo.ts')>()
  return { ...mod, saveInto: async (...args: Parameters<typeof mod.saveInto>) => { const path = await mod.saveInto(...args); hold.saved(); await hold.go; return path } }
})
vi.setConfig({ testTimeout: 60_000 })

test('bấm dừng lúc đang lưu ra file thì không để lại file', async () => {
  const kit = await startApprovedKit()
  const folder = await mkdtemp(join(tmpdir(), 'pup dừng '))
  let go!: () => void
  hold.go = new Promise((ok) => { go = ok })
  const saved = new Promise<void>((ok) => { hold.saved = ok })
  await kit.transfer.share(kit.slug, 'file', { folder })
  await saved
  expect(await readdir(folder)).toHaveLength(1)
  await kit.transfer.stopSharing()
  go()
  await expect.poll(() => readdir(folder)).toEqual([])
  await kit.close()
})
