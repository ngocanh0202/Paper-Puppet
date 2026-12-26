import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { z } from 'zod'
import { ITEM_KINDS } from '../shared/schema.ts'
import { ComfyOfflineError, type ComfyClient } from './comfy/client.ts'
import { buildGraph } from './comfy/workflow.ts'
import { InvalidError, NotFoundError } from './errors.ts'
import type { Store } from './store.ts'

export const JobTargetSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('style'), channel: z.string(), candidateId: z.string(), sample: z.string() }),
  z.object({ kind: z.literal('option'), character: z.string() }),
  z.object({
    kind: z.literal('expression'), character: z.string(), expression: z.string(),
    mouth: z.enum(['closed', 'open']), index: z.number(),
  }),
  z.object({ kind: z.literal('item'), itemKind: z.enum(ITEM_KINDS), item: z.string() }),
])
export type JobTarget = z.infer<typeof JobTargetSchema>

export const JobSchema = z.object({
  id: z.string(),
  state: z.enum(['queued', 'waiting', 'running', 'done', 'failed', 'cancelled']),
  workflow: z.string(),
  params: z.object({ prompt: z.string(), seed: z.number(), width: z.number(), height: z.number(), refs: z.array(z.string()) }),
  refFiles: z.array(z.string()),
  target: JobTargetSchema,
  /** Style lúc xếp hàng. Hình về sau khi đổi style vẫn thuộc style này. */
  styleVersion: z.number().optional(),
  promptId: z.string().optional(),
  error: z.string().optional(),
  createdAt: z.string(),
  ms: z.number().optional(),
  /** Số lần đã gửi sang ComfyUI. */
  attempts: z.number().default(0),
})
export type Job = z.infer<typeof JobSchema>
export type JobState = Job['state']

const FILE = 'jobs.json'
const FileSchema = z.object({ rev: z.number(), jobs: z.array(JobSchema) })
const KEEP_FINISHED = 200
const MAX_ATTEMPTS = 3
const isCancelled = (job: Job) => job.state === 'cancelled'
const isActive = (job: Job) => job.state === 'queued' || job.state === 'waiting' || job.state === 'running'

/**
 * Gửi từng job sang ComfyUI. `onImage` có thể được gọi lại cho cùng một job nếu server tắt
 * đúng lúc đang lưu, nên bên nhận phải dùng `job.id` để không lưu trùng.
 */
export class JobQueue {
  private jobs: Job[] = []
  private rev = 0
  private stopping = false
  private loop: Promise<void> | null = null
  private wake: () => void = () => {}
  private idleWaiters: (() => void)[] = []
  private saving: Promise<unknown> = Promise.resolve()

  constructor(
    private readonly store: Store,
    private readonly client: ComfyClient,
    private readonly onImage: (job: Job, image: Buffer) => Promise<void>,
    private readonly pollMs?: number,
  ) {}

  async start(): Promise<void> {
    const saved = await this.store.read(FILE, FileSchema)
    this.jobs = saved?.jobs ?? []
    this.rev = saved?.rev ?? 0
    this.stopping = false
    this.loop = this.run()
  }

  async stop(): Promise<void> {
    this.stopping = true
    this.wake()
    await this.loop
    await this.saving
  }

  async add(input: Pick<Job, 'workflow' | 'params' | 'refFiles' | 'target' | 'styleVersion'>): Promise<Job> {
    const job: Job = { ...input, attempts: 0, id: randomUUID(), state: 'queued', createdAt: new Date().toISOString() }
    this.jobs.push(job)
    try {
      await this.save()
    } catch (e) {
      this.jobs = this.jobs.filter((j) => j !== job)
      throw e
    }
    this.wake()
    return structuredClone(job)
  }

  async retry(id: string): Promise<Job> {
    const job = this.jobs.find((j) => j.id === id)
    if (!job) throw new NotFoundError('Không tìm thấy lượt vẽ này')
    if (job.state !== 'failed' && job.state !== 'cancelled') throw new InvalidError('Chỉ vẽ lại được lượt vẽ đã bị lỗi hoặc đã hủy')
    job.state = 'queued'
    job.attempts = 0
    delete job.error
    delete job.promptId
    await this.save()
    this.wake()
    return structuredClone(job)
  }

  async cancel(id: string): Promise<void> {
    const job = this.jobs.find((j) => j.id === id)
    if (!job) throw new NotFoundError('Không tìm thấy lượt vẽ này')
    if (isActive(job)) await this.cancelJobs([job])
  }

  async cancelAll(): Promise<number> {
    const active = this.jobs.filter(isActive)
    await this.cancelJobs(active)
    return active.length
  }

  private async cancelJobs(jobs: Job[]): Promise<void> {
    for (const job of jobs) job.state = 'cancelled'
    await this.save()
    this.wake()
    for (const { promptId } of jobs) {
      // ComfyUI đang tắt thì không còn gì để dừng.
      if (promptId) await this.client.cancel(promptId).catch((e) => { if (!(e instanceof ComfyOfflineError)) throw e })
    }
  }

  /** Số lượt vẽ chưa xong. */
  active(): number {
    return this.jobs.filter(isActive).length
  }

  list(): Job[] {
    return structuredClone(this.jobs)
  }

  idle(): Promise<void> {
    if (!this.jobs.some(isActive)) return Promise.resolve()
    return new Promise((resolve) => this.idleWaiters.push(resolve))
  }

  private async run(): Promise<void> {
    while (!this.stopping) {
      const job = this.jobs.find(isActive)
      if (!job) {
        this.idleWaiters.splice(0).forEach((resolve) => resolve())
        await this.sleep(null)
        continue
      }
      try {
        await this.attempt(job)
      } catch (e) {
        // Không ghi được hàng đợi (ổ đĩa đầy, file bị khóa): giữ server sống và thử lại sau.
        console.error('Hàng đợi gặp lỗi, sẽ thử lại:', e)
        await this.sleep(this.pollMs ?? 5000)
      }
    }
  }

  private async attempt(job: Job): Promise<void> {
      try {
        await this.process(job)
      } catch (e) {
        if (isCancelled(job)) return
        if (e instanceof ComfyOfflineError) {
          if (job.state !== 'waiting') await this.update(job, { state: 'waiting' })
          await this.sleep(this.pollMs ?? 5000)
        } else {
          await this.update(job, { state: 'failed', error: e instanceof Error ? e.message : String(e) })
        }
      }
  }

  private async process(job: Job): Promise<void> {
    if (!job.promptId) {
      if (job.attempts >= MAX_ATTEMPTS) throw new Error(`ComfyUI đã làm mất lượt vẽ này ${MAX_ATTEMPTS} lần, có thể nó bị sập vì hết bộ nhớ`)
      const refs: string[] = []
      for (const [i, file] of job.refFiles.entries()) {
        refs.push(await this.client.uploadImage(`pup-${job.id}-${i + 1}.png`, await readFile(this.store.mediaPath(file))))
      }
      if (isCancelled(job)) return
      job.promptId = await this.client.submit(await buildGraph(job.workflow, { ...job.params, refs }))
      if (isCancelled(job)) return this.client.cancel(job.promptId)
      await this.update(job, { state: 'running', attempts: job.attempts + 1 })
    }
    const startedAt = Date.now()
    while (!this.stopping) {
      const status = await this.client.status(job.promptId!)
      if (isCancelled(job)) return
      if (job.state === 'waiting') await this.update(job, { state: 'running' })
      if (status.state === 'error') throw new Error(status.message)
      if (status.state === 'missing') {
        delete job.promptId
        return this.update(job, { state: 'queued' })
      }
      if (status.state === 'done') {
        const file = status.files[0]
        if (!file) throw new Error('ComfyUI chạy xong nhưng không trả về hình')
        const image = await this.client.download(file)
        if (isCancelled(job)) return
        await this.onImage(structuredClone(job), image)
        return this.update(job, { state: 'done', ms: Date.now() - startedAt })
      }
      await this.sleep(this.pollMs ?? 1000)
    }
  }

  private sleep(ms: number | null): Promise<void> {
    if (this.stopping) return Promise.resolve()
    return new Promise((resolve) => {
      const timer = ms === null ? undefined : setTimeout(resolve, ms)
      this.wake = () => {
        clearTimeout(timer)
        resolve()
      }
    })
  }

  private async update(job: Job, change: Partial<Job>): Promise<void> {
    Object.assign(job, change)
    await this.save()
  }

  private save(): Promise<void> {
    const work = this.saving.then(async () => {
      const finished = this.jobs.filter((j) => !isActive(j))
      const dropped = new Set(finished.slice(0, Math.max(0, finished.length - KEEP_FINISHED)))
      this.jobs = this.jobs.filter((j) => !dropped.has(j))
      this.rev = (await this.store.write(FILE, { rev: this.rev, jobs: this.jobs }, this.rev)).rev
    })
    this.saving = work.catch(() => {})
    return work
  }
}
