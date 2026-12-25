import type { AddressInfo } from 'node:net'
import Fastify, { type FastifyInstance } from 'fastify'
import type { Graph } from '../src/server/comfy/client.ts'

/** Đúng dạng ComfyUI thật trả về khi kiểm tra workflow không đạt. */
export const REJECTION = {
  unet: {
    class_type: 'UNETLoader', dependent_outputs: ['save'],
    errors: [{ type: 'value_not_in_list', message: 'Value not in list', details: "unet_name: 'a.safetensors' not in []", extra_info: {} }],
  },
}

export interface FakeComfy {
  url: string
  submitted: Graph[]
  uploads: string[]
  setOnline(online: boolean): Promise<void>
  setImage(make: (graph: Graph) => Buffer | Promise<Buffer>): void
  /** Khi giữ, job nằm trong hàng đợi của ComfyUI và chưa xong. */
  hold(on: boolean): void
  /** Lượt vẽ kế tiếp kết thúc bằng lỗi này. */
  failNext(message: string): void
  forgetHistory(): void
  /** Lần tải hình kế tiếp bị cắt giữa chừng. */
  cutNextDownload(): void
  /** Nhận prompt này xong là quên ngay, như ComfyUI bị sập rồi mở lại. */
  crashOn(prompt: string): void
  interrupts: number
  deleted: string[]
  objectInfo: Record<string, unknown>
  device: { name: string; type: string; vram_total: number; vram_free: number }
  close(): Promise<void>
}

export async function startFakeComfy(port = 0): Promise<FakeComfy> {
  const submitted: Graph[] = []
  const uploads: string[] = []
  const prompts = new Map<string, { graph: Graph; error?: string }>()
  const uploaded = new Map<string, Buffer>()
  let make: (graph: Graph) => Buffer | Promise<Buffer> = () => Buffer.from('hình-giả')
  let held = false
  let nextError: string | undefined
  let cut = false
  let crash: string | undefined
  let app: FastifyInstance | undefined

  const fake: FakeComfy = {
    url: '',
    submitted,
    uploads,
    objectInfo: {},
    device: { name: 'xpu Intel(R) Arc(TM) B580 Graphics', type: 'xpu', vram_total: 12 * 2 ** 30, vram_free: 11 * 2 ** 30 },
    async setOnline(online) {
      if (online && !app) app = await listen()
      if (!online && app) {
        const old = app
        app = undefined
        await old.close()
      }
    },
    setImage: (fn) => void (make = fn),
    hold: (on) => void (held = on),
    failNext: (message) => void (nextError = message),
    forgetHistory: () => prompts.clear(),
    crashOn: (prompt) => void (crash = prompt),
    cutNextDownload: () => void (cut = true),
    interrupts: 0,
    deleted: [],
    close: () => fake.setOnline(false),
  }

  async function listen() {
    const server = Fastify({ forceCloseConnections: true, bodyLimit: 50_000_000 })
    server.addContentTypeParser('multipart/form-data', { parseAs: 'buffer' }, (_req, body, done) => done(null, body))
    server.get('/system_stats', () => ({ system: { comfyui_version: '0.45.0' }, devices: [fake.device] }))
    server.get('/object_info', () => fake.objectInfo)
    server.post('/upload/image', async (req) => {
      const form = await new Response(new Uint8Array(req.body as Buffer), { headers: { 'content-type': req.headers['content-type']! } }).formData()
      const file = form.get('image') as File
      uploads.push(file.name)
      uploaded.set(file.name, Buffer.from(await file.arrayBuffer()))
      return { name: file.name, subfolder: '', type: 'input' }
    })
    server.post('/prompt', async (req, reply) => {
      const { prompt } = req.body as { prompt: Graph }
      if (Object.keys(prompt).length === 0) {
        return reply.code(400).send({ error: { message: 'Prompt has no outputs' }, node_errors: REJECTION })
      }
      const id = `p${submitted.push(prompt)}`
      prompts.set(id, { graph: prompt, error: nextError })
      nextError = undefined
      if (crash && prompt.pos?.inputs.text === crash) prompts.delete(id)
      return { prompt_id: id, number: submitted.length, node_errors: {} }
    })
    server.post('/queue', (req) => {
      const ids = (req.body as { delete?: string[] }).delete ?? []
      fake.deleted.push(...ids)
      ids.forEach((id) => prompts.delete(id))
      return {}
    })
    server.post('/interrupt', () => {
      fake.interrupts++
      return {}
    })
    server.get('/queue', () => ({
      queue_running: [],
      queue_pending: held ? [...prompts.keys()].map((id, i) => [i, id, {}, {}, []]) : [],
    }))
    server.get<{ Params: { id: string } }>('/history/:id', ({ params: { id } }) => {
      const found = prompts.get(id)
      if (!found || held) return {}
      if (found.error) {
        const messages = [['execution_error', { node_id: 'sample', node_type: 'SamplerCustomAdvanced', exception_message: found.error }]]
        return { [id]: { outputs: {}, status: { status_str: 'error', completed: false, messages } } }
      }
      const images = [{ filename: `${id}.png`, subfolder: '', type: 'output' }]
      return { [id]: { outputs: { save: { images } }, status: { status_str: 'success', completed: true, messages: [] } } }
    })
    server.get<{ Querystring: { filename: string } }>('/view', async (req, reply) => {
      const found = prompts.get(req.query.filename.replace('.png', ''))
      if (!found) return reply.code(404).send()
      if (cut) {
        cut = false
        reply.hijack()
        reply.raw.writeHead(200, { 'content-type': 'image/png', 'content-length': '1000' })
        reply.raw.write('nửa')
        setTimeout(() => reply.raw.destroy(), 20)
        return
      }
      return reply.type('image/png').send(await make(found.graph))
    })
    await server.listen({ port, host: '127.0.0.1' })
    port = (server.server.address() as AddressInfo).port
    fake.url = `http://127.0.0.1:${port}`
    return server
  }

  app = await listen()
  return fake
}
