import { plainText, type TtsStatus, type TtsVoice } from '../shared/voice.ts'
import { InvalidError } from './errors.ts'
import type { EpisodeService } from './episodes.ts'
import type { ProfileService } from './profile.ts'
import type { VoiceService } from './voice.ts'

const SPEAK_TIMEOUT = 5 * 60_000

export class TtsOfflineError extends Error {
  constructor(url: string) {
    super(`Dịch vụ giọng AI chưa chạy ở ${url}. Xem cách bật ở mục "Giọng AI" trong README, hoặc tự thu giọng`)
  }
}
class BusyError extends Error {}

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/
function isPrivate(host: string): boolean {
  if (host === 'localhost' || host === '[::1]') return true
  const [, a, b] = (IPV4.exec(host) ?? []).map(Number)
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b! >= 16 && b! <= 31)
}

/** Lời kịch bản không được gửi ra ngoài. */
export function checkVoiceUrl(url: string): void {
  if (!URL.canParse(url) || !isPrivate(new URL(url).hostname)) {
    throw new InvalidError(`voiceUrl "${url}" không hợp lệ: chỉ nhận địa chỉ của máy này hoặc máy trong mạng nhà`)
  }
}

/** Gọi server giọng nói kiểu OpenAI của VieNeu-TTS (`apps/openai_speech.py`). */
export class TtsClient {
  private baseUrl = ''

  constructor(baseUrl: string) {
    this.connect(baseUrl)
  }

  /** Đổi địa chỉ khi đang chạy. */
  connect(baseUrl: string): void {
    checkVoiceUrl(baseUrl)
    this.baseUrl = baseUrl
  }

  async voices(): Promise<TtsVoice[]> {
    const { data } = (await (await this.call('/v1/voices', { signal: AbortSignal.timeout(3000) })).json()) as { data: { id: string; description?: string }[] }
    return data.map(({ id, description }) => ({ name: id, description: description ?? '' }))
  }

  async speak(text: string, voice: string, signal: AbortSignal): Promise<Buffer> {
    const res = await this.call('/v1/audio/speech', {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.any([signal, AbortSignal.timeout(SPEAK_TIMEOUT)]),
      body: JSON.stringify({ model: 'vieneu-v3-turbo', input: text, voice, response_format: 'wav' }),
    })
    return Buffer.from(await res.arrayBuffer())
  }

  private async call(path: string, init: RequestInit): Promise<Response> {
    let res: Response
    try {
      res = await fetch(new URL(path, this.baseUrl), { ...init, redirect: 'error' })
    } catch {
      throw new TtsOfflineError(this.baseUrl)
    }
    if (res.status === 429) throw new BusyError()
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } }
      throw new Error(`Dịch vụ giọng AI báo lỗi: ${body.error?.message ?? `HTTP ${res.status}`}`)
    }
    return res
  }
}

interface Item { slug: string; lineId: string; voice: string }
const same = (a: Pick<Item, 'slug' | 'lineId'>, b: Pick<Item, 'slug' | 'lineId'>) => a.slug === b.slug && a.lineId === b.lineId

/** Đọc lần lượt từng câu. Hàng đợi chỉ nằm trong bộ nhớ: tắt server thì bấm đọc lại, câu đã xong được bỏ qua. */
export class TtsQueue {
  private items: Item[] = []
  private failed: (Item & { error: string })[] = []
  private running?: Promise<void>
  private stop = new AbortController()

  constructor(
    private readonly client: TtsClient, private readonly voices: VoiceService,
    private readonly episodes: EpisodeService, private readonly profiles: ProfileService, private readonly retryMs = 2000,
  ) {}

  /** Bỏ `lineIds` là mọi câu chưa có giọng khớp lời hiện tại. */
  async add(slug: string, { lineIds, voice }: { lineIds?: string[]; voice?: string }): Promise<{ queued: number }> {
    const { channel } = await this.episodes.get(slug)
    const name = voice ?? (await this.profiles.get(channel)).narratorVoice
    if (!name) throw new InvalidError('Chưa chọn giọng đọc. Hãy chọn một giọng ở bước Giọng')
    if (!(await this.client.voices()).some((v) => v.name === name)) throw new InvalidError(`Không có giọng "${name}"`)
    for (const id of lineIds ?? []) await this.voices.line(slug, id)
    const wanted = lineIds ?? (await this.voices.get(slug)).lines
      .filter((l) => l.text.trim() && !l.takes.some((t) => plainText(t.text) === plainText(l.text))).map((l) => l.lineId)
    const fresh = [...new Set(wanted)].map((lineId) => ({ slug, lineId, voice: name })).filter((x) => !this.items.some((y) => same(x, y)))
    this.failed = this.failed.filter((x) => !fresh.some((y) => same(x, y)))
    this.items.push(...fresh)
    this.wake()
    return { queued: fresh.length }
  }

  async status(): Promise<TtsStatus> {
    const voices = await this.client.voices().catch(() => null)
    return {
      online: voices !== null, voices: voices ?? [], waiting: this.items.length,
      failed: this.failed.map(({ slug, lineId, error }) => ({ slug, lineId, error })),
    }
  }

  cancel(): number {
    const count = this.items.length
    this.items = []
    this.stop.abort()
    this.stop = new AbortController()
    return count
  }

  get waiting(): number { return this.items.length }

  idle = async (): Promise<void> => { while (this.running) await this.running }

  private wake(): void {
    this.running ??= this.run().finally(() => {
      this.running = undefined
      if (this.items.length) this.wake()
    })
  }

  private async run(): Promise<void> {
    for (let item = this.items[0]; item; item = this.items[0]) {
      const { signal } = this.stop
      try {
        await this.read(item, signal)
      } catch (e) {
        if (!signal.aborted) this.failed.push({ ...item, error: (e as Error).message })
      }
      this.items = this.items.filter((x) => x !== item)
    }
  }

  private async read({ slug, lineId, voice }: Item, signal: AbortSignal): Promise<void> {
    while (!signal.aborted) {
      const { text } = await this.voices.line(slug, lineId)
      try {
        const audio = await this.client.speak(text, voice, signal)
        if (signal.aborted) return
        // Lời vừa đổi trong lúc đọc thì đọc lại.
        if (plainText((await this.voices.line(slug, lineId)).text) !== plainText(text)) continue
        await this.voices.add(slug, lineId, audio, { source: 'vieneu', voice, by: 'agent', text })
        return
      } catch (e) {
        if (!(e instanceof BusyError)) throw e
        await new Promise((r) => setTimeout(r, this.retryMs))
      }
    }
  }
}
