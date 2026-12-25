export type Graph = Record<string, { class_type: string; inputs: Record<string, unknown> }>
export interface OutputFile { filename: string; subfolder: string; type: string }
export interface Device { name: string; type: string; vramTotal: number; vramFree: number }
export type PromptState =
  | { state: 'pending' }
  | { state: 'missing' }
  | { state: 'error'; message: string }
  | { state: 'done'; files: OutputFile[] }

export class ComfyOfflineError extends Error {
  constructor(url: string) {
    super(`Không nối được ComfyUI tại ${url}. Hãy mở ComfyUI rồi thử lại.`)
  }
}

export class ComfyRejectedError extends Error {
  readonly nodeErrors: unknown
  constructor(message: string, nodeErrors: unknown) {
    super(`ComfyUI từ chối workflow: ${message}`)
    this.nodeErrors = nodeErrors
  }
}

interface HistoryEntry {
  outputs: Record<string, { images?: OutputFile[]; audio?: OutputFile[] }>
  status?: { status_str: string; messages: [string, { exception_message?: string }][] }
}

const TIMEOUT_MS = 15_000

export class ComfyClient {
  readonly baseUrl: string
  private readonly clientId: string

  constructor(baseUrl: string, clientId: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '')
    this.clientId = clientId
  }

  async systemStats(): Promise<{ version: string; devices: Device[] }> {
    const body = await this.json<{ system: { comfyui_version?: string }; devices: any[] }>('/system_stats')
    return {
      version: body.system.comfyui_version ?? 'không rõ',
      devices: body.devices.map((d) => ({ name: d.name, type: d.type, vramTotal: d.vram_total, vramFree: d.vram_free })),
    }
  }

  objectInfo(): Promise<Record<string, any>> {
    return this.json('/object_info')
  }

  async uploadImage(name: string, data: Buffer): Promise<string> {
    const form = new FormData()
    form.append('image', new Blob([new Uint8Array(data)], { type: 'image/png' }), name)
    form.append('overwrite', 'true')
    const saved = await this.json<{ name: string; subfolder?: string }>('/upload/image', { method: 'POST', body: form })
    return saved.subfolder ? `${saved.subfolder}/${saved.name}` : saved.name
  }

  async submit(graph: Graph): Promise<string> {
    const res = await this.request('/prompt', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt: graph, client_id: this.clientId }),
    })
    const body = (await res.json().catch(() => ({}))) as any
    if (!res.ok) throw new ComfyRejectedError(body.error?.message ?? `HTTP ${res.status}`, body.node_errors)
    return body.prompt_id
  }

  async status(promptId: string): Promise<PromptState> {
    const finished = await this.finished(promptId)
    if (finished) return finished
    const queue = await this.json<{ queue_running: unknown[][]; queue_pending: unknown[][] }>('/queue')
    if ([...queue.queue_running, ...queue.queue_pending].some((item) => item[1] === promptId)) return { state: 'pending' }
    // Có thể vừa xong giữa hai lần hỏi.
    return (await this.finished(promptId)) ?? { state: 'missing' }
  }

  async download(file: OutputFile): Promise<Buffer> {
    const res = await this.request(`/view?${new URLSearchParams({ ...file })}`)
    if (!res.ok) throw new Error(`Không tải được hình ${file.filename} từ ComfyUI (HTTP ${res.status})`)
    return Buffer.from(await res.arrayBuffer())
  }

  private async finished(promptId: string): Promise<PromptState | null> {
    const history = await this.json<Record<string, HistoryEntry>>(`/history/${encodeURIComponent(promptId)}`)
    const entry = history[promptId]
    if (!entry) return null
    if (entry.status?.status_str === 'error') {
      const failure = entry.status.messages.find(([kind]) => kind === 'execution_error')
      return { state: 'error', message: failure?.[1].exception_message?.trim() || 'ComfyUI báo lỗi không rõ nguyên nhân' }
    }
    return { state: 'done', files: Object.values(entry.outputs).flatMap((o) => [...(o.images ?? []), ...(o.audio ?? [])]) }
  }

  private async json<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await this.request(path, init)
    if (!res.ok) throw new Error(`ComfyUI trả lỗi HTTP ${res.status} ở ${path}`)
    return (await res.json()) as T
  }

  private async request(path: string, init: RequestInit = {}): Promise<Response> {
    try {
      return await fetch(this.baseUrl + path, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) })
    } catch {
      throw new ComfyOfflineError(this.baseUrl)
    }
  }
}
