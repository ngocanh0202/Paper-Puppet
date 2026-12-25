import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ComfyClient } from '../src/server/comfy/client.ts'
import { JobQueue, type Job } from '../src/server/jobs.ts'
import { Store } from '../src/server/store.ts'
import { startFakeComfy, type FakeComfy } from './fakeComfy.ts'

let comfy: FakeComfy
let store: Store
let queues: JobQueue[]
let received: { prompt: string; image: string }[]

const makeQueue = (onImage?: (job: Job, image: Buffer) => Promise<void>) => {
  const queue = new JobQueue(store, new ComfyClient(comfy.url, 'test'), onImage ?? (async (job, image) => {
    received.push({ prompt: job.params.prompt, image: image.toString() })
  }), 10)
  queues.push(queue)
  return queue
}
const job = (prompt: string, refFiles: string[] = []) => ({
  workflow: refFiles.length ? 'edit-1ref' : 'create',
  params: { prompt, seed: 1, width: 832, height: 1216, refs: [] },
  refFiles,
  target: { kind: 'option' as const, character: 'linh' },
})
const promptOf = (i: number) => comfy.submitted[i]!.pos!.inputs.text

beforeEach(async () => {
  comfy = await startFakeComfy()
  comfy.setImage((g) => Buffer.from(`hình ${g.pos!.inputs.text}`))
  store = new Store(await mkdtemp(join(tmpdir(), 'pup-jobs-')))
  queues = []
  received = []
})
afterEach(async () => {
  await Promise.all(queues.map((q) => q.stop()))
  await comfy.close()
})

test('chạy tuần tự theo thứ tự thêm vào', async () => {
  const queue = makeQueue()
  await queue.start()
  for (const p of ['một', 'hai', 'ba']) await queue.add(job(p))
  await queue.idle()
  expect(received).toEqual(['một', 'hai', 'ba'].map((p) => ({ prompt: p, image: `hình ${p}` })))
  expect(queue.list().map((j) => j.state)).toEqual(['done', 'done', 'done'])
})

test('chỉ gửi một job mỗi lúc', async () => {
  comfy.hold(true)
  const queue = makeQueue()
  await queue.start()
  await queue.add(job('một'))
  await queue.add(job('hai'))
  await vi.waitFor(() => expect(comfy.submitted).toHaveLength(1))
  await new Promise((r) => setTimeout(r, 80))
  expect(comfy.submitted).toHaveLength(1)
})

test('tải hình tham chiếu lên và dùng đúng tên trong graph', async () => {
  await store.saveMedia('goc.png', Buffer.from('gốc'))
  const queue = makeQueue()
  await queue.start()
  await queue.add(job('sửa mặt', ['goc.png']))
  await queue.idle()
  expect(comfy.uploads).toHaveLength(1)
  expect(comfy.submitted[0]!.load1!.inputs.image).toBe(comfy.uploads[0])
})

test('một job lỗi không chặn job sau', async () => {
  comfy.failNext('XPU out of memory')
  const queue = makeQueue()
  await queue.start()
  await queue.add(job('hỏng'))
  await queue.add(job('tốt'))
  await queue.idle()
  expect(queue.list()).toMatchObject([{ state: 'failed', error: 'SamplerCustomAdvanced: XPU out of memory' }, { state: 'done' }])
  expect(received.map((r) => r.prompt)).toEqual(['tốt'])
})

test('ComfyUI tắt thì chờ, có lại thì xong và chỉ nhận hình một lần', async () => {
  await comfy.setOnline(false)
  const queue = makeQueue()
  await queue.start()
  await queue.add(job('đợi'))
  await vi.waitFor(() => expect(queue.list()[0]!.state).toBe('waiting'))
  await comfy.setOnline(true)
  await queue.idle()
  expect(received).toHaveLength(1)
  expect(comfy.submitted).toHaveLength(1)
})

test('mất kết nối giữa lúc vẽ: nối lại đúng lượt vẽ đó, không vẽ lại', async () => {
  comfy.hold(true)
  const queue = makeQueue()
  await queue.start()
  await queue.add(job('dở dang'))
  await vi.waitFor(() => expect(queue.list()[0]!.promptId).toBe('p1'))
  await comfy.setOnline(false)
  await vi.waitFor(() => expect(queue.list()[0]!.state).toBe('waiting'))
  comfy.hold(false)
  await comfy.setOnline(true)
  await queue.idle()
  expect(comfy.submitted).toHaveLength(1)
  expect(received).toHaveLength(1)
})

test('khởi động lại server khi đang vẽ: dùng lại promptId', async () => {
  comfy.hold(true)
  const first = makeQueue()
  await first.start()
  await first.add(job('qua đêm'))
  await vi.waitFor(() => expect(first.list()[0]!.promptId).toBe('p1'))
  await first.stop()
  comfy.hold(false)
  const second = makeQueue()
  await second.start()
  await second.idle()
  expect(comfy.submitted).toHaveLength(1)
  expect(received).toEqual([{ prompt: 'qua đêm', image: 'hình qua đêm' }])
})

test('ComfyUI quên lượt vẽ thì gửi lại đúng một lần', async () => {
  comfy.hold(true)
  const queue = makeQueue()
  await queue.start()
  await queue.add(job('bị quên'))
  await vi.waitFor(() => expect(queue.list()[0]!.promptId).toBe('p1'))
  comfy.forgetHistory()
  comfy.hold(false)
  await queue.idle()
  expect(comfy.submitted).toHaveLength(2)
  expect([promptOf(0), promptOf(1)]).toEqual(['bị quên', 'bị quên'])
  expect(received).toHaveLength(1)
})

test('xử lý hình lỗi thì job hỏng kèm lý do, vẽ lại được', async () => {
  let broken = true
  const queue = makeQueue(async (j, image) => {
    if (broken) throw new Error('ổ đĩa đầy')
    received.push({ prompt: j.params.prompt, image: image.toString() })
  })
  await queue.start()
  const added = await queue.add(job('lưu'))
  await queue.idle()
  expect(queue.list()[0]).toMatchObject({ state: 'failed', error: 'ổ đĩa đầy' })
  broken = false
  await queue.retry(added.id)
  await queue.idle()
  expect(queue.list()[0]!.state).toBe('done')
  expect(received).toHaveLength(1)
})

test('chỉ vẽ lại được job đã hỏng', async () => {
  const queue = makeQueue()
  await queue.start()
  const added = await queue.add(job('xong'))
  await queue.idle()
  await expect(queue.retry(added.id)).rejects.toThrow('Chỉ vẽ lại được')
  await expect(queue.retry('khong-co')).rejects.toThrow('Không tìm thấy')
})

test('đứt kết nối giữa lúc tải hình: tự tải lại, không vẽ lại', async () => {
  comfy.cutNextDownload()
  const queue = makeQueue()
  await queue.start()
  await queue.add(job('đứt'))
  await queue.idle()
  expect(queue.list()[0]!.state).toBe('done')
  expect(comfy.submitted).toHaveLength(1)
})

test('hủy job đang vẽ và đang chờ: ComfyUI được báo dừng, job sau vẫn chạy', async () => {
  comfy.hold(true)
  const queue = makeQueue()
  await queue.start()
  const a = await queue.add(job('sai'))
  const b = await queue.add(job('cũng sai'))
  await queue.add(job('đúng'))
  await vi.waitFor(() => expect(queue.list()[0]!.promptId).toBe('p1'))
  await queue.cancel(b.id)
  await queue.cancel(a.id)
  comfy.hold(false)
  await queue.idle()
  expect(queue.list().map((j) => j.state)).toEqual(['cancelled', 'cancelled', 'done'])
  expect(comfy.deleted).toEqual(['p1'])
  expect(received.map((r) => r.prompt)).toEqual(['đúng'])
})

test('hủy được khi ComfyUI đang tắt; hủy tất cả', async () => {
  await comfy.setOnline(false)
  const queue = makeQueue()
  await queue.start()
  await queue.add(job('một'))
  await queue.add(job('hai'))
  await vi.waitFor(() => expect(queue.list()[0]!.state).toBe('waiting'))
  expect(await queue.cancelAll()).toBe(2)
  await queue.idle()
  await comfy.setOnline(true)
  await new Promise((r) => setTimeout(r, 60))
  expect(comfy.submitted).toHaveLength(0)
  await expect(queue.cancel('khong-co')).rejects.toThrow('Không tìm thấy')
})

test('lượt vẽ làm ComfyUI sập hoài thì bỏ sau 3 lần, job sau vẫn chạy', async () => {
  comfy.crashOn('sập')
  const queue = makeQueue()
  await queue.start()
  await queue.add(job('sập'))
  await queue.add(job('lành'))
  await queue.idle()
  expect(comfy.submitted.filter((g) => g.pos!.inputs.text === 'sập')).toHaveLength(3)
  expect(queue.list()).toMatchObject([{ state: 'failed', error: expect.stringContaining('3 lần') }, { state: 'done' }])
})

test('thêm job mà không lưu được thì báo lỗi và không giữ job ma', async () => {
  const queue = makeQueue()
  await queue.start()
  const write = vi.spyOn(store, 'write').mockRejectedValueOnce(new Error('ổ đĩa đầy'))
  await expect(queue.add(job('ma'))).rejects.toThrow('ổ đĩa đầy')
  write.mockRestore()
  expect(queue.list()).toEqual([])
  await queue.add(job('thật'))
  await queue.idle()
  expect(received.map((r) => r.prompt)).toEqual(['thật'])
})

test('ổ đĩa đầy giữa lúc vẽ không làm sập hàng đợi', async () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
  comfy.hold(true)
  const queue = makeQueue()
  await queue.start()
  await queue.add(job('một'))
  await vi.waitFor(() => expect(queue.list()[0]!.state).toBe('running'))
  const write = vi.spyOn(store, 'write').mockRejectedValue(new Error('ổ đĩa đầy'))
  comfy.hold(false)
  await vi.waitFor(() => expect(errors).toHaveBeenCalled())
  write.mockRestore()
  await queue.add(job('hai'))
  await queue.idle()
  expect(received.map((r) => r.prompt)).toContain('hai')
  errors.mockRestore()
})
