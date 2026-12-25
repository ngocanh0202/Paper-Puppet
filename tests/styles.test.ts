import { afterEach, beforeEach, expect, test } from 'vitest'
import { SAMPLES, SEED_STYLES } from '../src/server/prompts.ts'
import { CHANNEL, startKit, type Kit } from './kit.ts'

const lockInfo = { palette: ['#111111'], lineWeight: 'dày', headBodyRatio: '1:2' }
let kit: Kit
beforeEach(async () => void (kit = await startKit()))
afterEach(() => kit.close())

test('seed tạo 5 style, gọi lại không nhân đôi', async () => {
  await kit.styles.seed(CHANNEL)
  await kit.styles.seed(CHANNEL)
  expect((await kit.styles.list(CHANNEL)).map((s) => s.id).sort()).toEqual(SEED_STYLES.map((s) => s.id).sort())
})

test('vẽ 3 nhân vật mẫu cho một style, cùng seed giữa các style', async () => {
  const [a, b] = await kit.styles.seed(CHANNEL)
  const jobsA = await kit.styles.generate(CHANNEL, a!.id)
  const jobsB = await kit.styles.generate(CHANNEL, b!.id)
  expect(jobsA).toHaveLength(3)
  expect(jobsA.map((j) => j.params.seed)).toEqual(jobsB.map((j) => j.params.seed))
  expect(jobsA[0]!.params.prompt).toContain(a!.prompt)
  expect(jobsA[0]!.params).toMatchObject({ width: 832, height: 1216 })
  await kit.queue.idle()
  const saved = (await kit.styles.list(CHANNEL)).find((s) => s.id === a!.id)!
  expect(Object.keys(saved.images).sort()).toEqual(Object.keys(SAMPLES).sort())
  expect(saved.images['hoang-thao']![0]!.cutoutFile).toBeTruthy()
})

test('vẽ lại một style cho hình mới, giữ hình cũ', async () => {
  const [a] = await kit.styles.seed(CHANNEL)
  const first = await kit.styles.generate(CHANNEL, a!.id)
  await kit.queue.idle()
  const second = await kit.styles.generate(CHANNEL, a!.id)
  await kit.queue.idle()
  expect(second[0]!.params.seed).not.toBe(first[0]!.params.seed)
  expect((await kit.styles.get(CHANNEL, a!.id)).images['hoang-thao']).toHaveLength(2)
})

test('trộn style: 2 hình mẫu dùng edit-2ref, 3 hình bị từ chối, hình không có thật bị từ chối', async () => {
  const [a] = await kit.styles.seed(CHANNEL)
  await kit.styles.generate(CHANNEL, a!.id)
  await kit.queue.idle()
  const files = Object.values((await kit.styles.get(CHANNEL, a!.id)).images).map((list) => list[0]!.file)
  const mix = await kit.styles.add(CHANNEL, { name: 'Trộn', prompt: 'mixed', refs: files.slice(0, 2) })
  expect((await kit.styles.generate(CHANNEL, mix.id))[0]!.workflow).toBe('edit-2ref')
  await expect(kit.styles.add(CHANNEL, { name: 'Ba', prompt: 'x', refs: files })).rejects.toThrow('tối đa 2')
  await expect(kit.styles.add(CHANNEL, { name: 'Ma', prompt: 'x', refs: ['khong-co.png'] })).rejects.toThrow('Không có hình')
})

test('khóa style cần đủ 3 hình', async () => {
  const [a] = await kit.styles.seed(CHANNEL)
  await expect(kit.styles.lock(CHANNEL, a!.id, lockInfo)).rejects.toThrow('chưa đủ hình')
})

test('khóa lần hai tạo version 2, version 1 không đổi, kênh dùng bản mới', async () => {
  const v1 = await kit.lockedStyle()
  const [, b] = await kit.styles.list(CHANNEL)
  await kit.styles.generate(CHANNEL, b!.id)
  await kit.queue.idle()
  const v2 = await kit.styles.lock(CHANNEL, b!.id, lockInfo)
  expect([v1.version, v2.version]).toEqual([1, 2])
  expect(await kit.styles.version(CHANNEL, 1)).toEqual(v1)
  expect((await kit.styles.active(CHANNEL))?.version).toBe(2)
})
