import { afterEach, beforeEach, expect, test } from 'vitest'
import { SAMPLES, SEED_STYLES } from '../src/server/prompts.ts'
import { puppet } from './drawing.ts'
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

test('vẽ lại riêng một nhân vật mẫu, hai hình kia giữ nguyên', async () => {
  const [a] = await kit.styles.seed(CHANNEL)
  await kit.styles.generate(CHANNEL, a!.id)
  await kit.queue.idle()
  expect(await kit.styles.generate(CHANNEL, a!.id, 'hoang-thao')).toHaveLength(1)
  await kit.queue.idle()
  const { images } = await kit.styles.get(CHANNEL, a!.id)
  expect(Object.fromEntries(Object.entries(images).map(([k, v]) => [k, v.length]))).toEqual({ 'nguoi-dan-chuyen': 1, 'hoang-thao': 2, 'linh-nam-han': 1 })
  await expect(kit.styles.generate(CHANNEL, a!.id, 'la-hoac')).rejects.toThrow('nhân vật mẫu')
})

test('khóa style dùng đúng hình chủ kênh đã chọn ở lượt cũ', async () => {
  const [a] = await kit.styles.seed(CHANNEL)
  await kit.styles.generate(CHANNEL, a!.id)
  await kit.queue.idle()
  await kit.styles.generate(CHANNEL, a!.id)
  await kit.queue.idle()
  const style = await kit.styles.get(CHANNEL, a!.id)
  const [old, latest] = style.images['hoang-thao']!
  await kit.styles.pick(CHANNEL, a!.id, 'hoang-thao', old!.id, style.rev)
  const locked = await kit.styles.lock(CHANNEL, a!.id, {})
  expect(locked.samples['hoang-thao']!.id).toBe(old!.id)
  expect(locked.samples['hoang-thao']!.id).not.toBe(latest!.id)
  await expect(kit.styles.pick(CHANNEL, a!.id, 'hoang-thao', 'khong-co', style.rev + 1)).rejects.toThrow('Không có hình')
})

test('lượt vẽ lại bị hỏng nền thì vẫn khóa được bằng hình tốt trước đó', async () => {
  const [a] = await kit.styles.seed(CHANNEL)
  await kit.styles.generate(CHANNEL, a!.id)
  await kit.queue.idle()
  kit.comfy.setImage(() => puppet({ background: '#ffffff' }))
  await kit.styles.generate(CHANNEL, a!.id, 'hoang-thao')
  await kit.queue.idle()
  const locked = await kit.styles.lock(CHANNEL, a!.id, {})
  expect(locked.samples['hoang-thao']!.cutoutFile).toBeTruthy()
})

test('khóa style không cần nhập gì: bảng màu tự đọc từ hình', async () => {
  const [a] = await kit.styles.seed(CHANNEL)
  await kit.styles.generate(CHANNEL, a!.id)
  await kit.queue.idle()
  expect((await kit.styles.lock(CHANNEL, a!.id, {})).palette).toContain('#ffffff')
})

test('đổi style của kênh sang một phiên bản đã khóa, rồi đổi lại', async () => {
  const [a, b] = await kit.styles.seed(CHANNEL)
  for (const s of [a!, b!]) await kit.styles.generate(CHANNEL, s.id)
  await kit.queue.idle()
  for (const s of [a!, b!]) await kit.styles.lock(CHANNEL, s.id, lockInfo)
  expect((await kit.styles.locked(CHANNEL)).map((s) => s.version)).toEqual([1, 2])
  const { rev } = await kit.styles.channel(CHANNEL)
  expect(await kit.styles.use(CHANNEL, 1, rev)).toMatchObject({ activeStyle: 1 })
  expect((await kit.styles.active(CHANNEL))!.name).toBe(a!.name)
  await expect(kit.styles.use(CHANNEL, 2, rev)).rejects.toThrow(/vừa được thay đổi/)
  await expect(kit.styles.use(CHANNEL, 9, rev + 1)).rejects.toThrow(/phiên bản 9/)
  expect(await kit.styles.use(CHANNEL, 2, rev + 1)).toMatchObject({ activeStyle: 2 })
  expect(await kit.styles.locked(CHANNEL)).toHaveLength(2)
})
