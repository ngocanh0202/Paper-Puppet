import { SAMPLE_TEXT, isOmni, plainText, voiceLabel, voiceOf, wantsVoice, type TtsEngine, type TtsStatus, type TtsVoice, type VoiceView } from '../shared/voice.ts'
import { NARRATOR } from '../shared/episode.ts'
import { InvalidError } from './errors.ts'
import type { EpisodeService } from './episodes.ts'
import type { ProfileService } from './profile.ts'
import type { VoiceService } from './voice.ts'

export interface SpeakInput {
  lineIds?: string[]
  /** Đọc lại cho khớp giọng đang đặt của những người này. */
  speakers?: string[]
  /** Dùng một giọng này cho lần đọc này, thay cho giọng của từng người. */
  voice?: string
  /** Dịch vụ đang tắt thì bật lên rồi đọc. */
  start?: boolean
}

const SPEAK_TIMEOUT = 5 * 60_000

export class TtsOfflineError extends Error {
  constructor(url: string, name = 'giọng AI') {
    super(`Dịch vụ ${name} chưa chạy ở ${url}. Bấm Bật ${name} ở bước Giọng hoặc trong Cài đặt, hoặc tự thu giọng`)
  }
}
export class BusyError extends Error {}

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

/** Gọi một dịch vụ giọng. Không chạy thì ném `TtsOfflineError`, đang bận thì ném `BusyError`. `name` để báo lỗi. */
export async function callVoice(baseUrl: string, path: string, init: RequestInit, name?: string): Promise<Response> {
  let res: Response
  try {
    res = await fetch(new URL(path, baseUrl), { ...init, redirect: 'error' })
  } catch {
    throw new TtsOfflineError(baseUrl, name)
  }
  if (res.status === 429) throw new BusyError()
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } }
    throw new Error(`Dịch vụ ${name ?? 'giọng AI'} báo lỗi: ${body.error?.message ?? `HTTP ${res.status}`}`)
  }
  return res
}

/** Nhớ câu nghe thử của từng giọng tới khi tắt app. Đọc hỏng thì lần sau đọc lại. */
export class Samples {
  private kept = new Map<string, Promise<Buffer>>()
  clear = () => this.kept.clear()
  get(voice: string, read: () => Promise<Buffer>): Promise<Buffer> {
    const kept = this.kept.get(voice)
    if (kept) return kept
    const made = read().catch((e) => { throw e instanceof BusyError ? new InvalidError('Giọng AI đang bận đọc. Đợi đọc xong rồi nghe thử') : e })
    this.kept.set(voice, made)
    made.catch(() => this.kept.delete(voice))
    return made
  }
}

/** Một bên đọc giọng: VieNeu hoặc OmniVoice. */
export interface Speaker {
  /** Các giọng đọc được ngay lúc này. Dịch vụ tắt thì ném `TtsOfflineError`. */
  voices(): Promise<TtsVoice[]>
  probe(): Promise<{ voices: TtsVoice[] | null; wrong: boolean }>
  speak(text: string, voice: string, signal: AbortSignal): Promise<Buffer>
}
/** OmniVoice biết tên giọng cả khi dịch vụ tắt, vì đoạn mẫu do app giữ. */
export interface OmniSpeaker extends Speaker { known(): Promise<TtsVoice[]> }

/** Gọi server giọng nói kiểu OpenAI của VieNeu-TTS (`apps/openai_speech.py`). */
export class TtsClient implements Speaker {
  private baseUrl = ''
  private samples = new Samples()

  constructor(baseUrl: string) {
    this.connect(baseUrl)
  }

  /** Đổi địa chỉ khi đang chạy. */
  connect(baseUrl: string): void {
    checkVoiceUrl(baseUrl)
    if (baseUrl !== this.baseUrl) this.samples.clear()
    this.baseUrl = baseUrl
  }

  async voices(): Promise<TtsVoice[]> {
    const { data } = (await (await this.call('/v1/voices', { signal: AbortSignal.timeout(3000) })).json()) as { data: { id: string; description?: string }[] }
    return data.map(({ id, description }) => ({ name: id, description: description ?? '' }))
  }

  /** Có dịch vụ giọng ở địa chỉ đó không. `wrong`: có chương trình trả lời nhưng không phải VieNeu. */
  async probe(): Promise<{ voices: TtsVoice[] | null; wrong: boolean }> {
    try {
      return { voices: await this.voices(), wrong: false }
    } catch (e) {
      return { voices: null, wrong: !(e instanceof TtsOfflineError) }
    }
  }

  /** Câu nghe thử của một giọng. Đọc một lần rồi nhớ tới khi tắt app hoặc đổi địa chỉ. */
  async sample(voice: string): Promise<Buffer> {
    if (!(await this.voices()).some((v) => v.name === voice)) throw new InvalidError(`Không có giọng "${voice}"`)
    return this.samples.get(voice, () => this.speak(SAMPLE_TEXT, voice, AbortSignal.timeout(60_000)).then(sized))
  }

  async speak(text: string, voice: string, signal: AbortSignal): Promise<Buffer> {
    const res = await this.call('/v1/audio/speech', {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.any([signal, AbortSignal.timeout(SPEAK_TIMEOUT)]),
      body: JSON.stringify({ model: 'vieneu-v3-turbo', input: text, voice, response_format: 'wav' }),
    })
    return Buffer.from(await res.arrayBuffer())
  }

  private call = (path: string, init: RequestInit) => callVoice(this.baseUrl, path, init)
}

/** VieNeu phát tới đâu ghi tới đó nên WAV không có độ dài; trình duyệt cần độ dài đúng. */
function sized(wav: Buffer): Buffer {
  const data = wav.indexOf('data', 12, 'latin1')
  if (data < 0) return wav
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.writeUInt32LE(wav.length - data - 8, data + 4)
  return wav
}

/** Bật dịch vụ giọng. `ready` chờ tới khi đọc được, trả về false nếu bật không lên hoặc bị tắt giữa chừng. */
export interface VoicePower { start(): Promise<unknown>; ready(): Promise<boolean> }

interface Item { slug: string; lineId: string; voice: string }
const engineOf = (voice: string | undefined): TtsEngine => (voice && isOmni(voice) ? 'omnivoice' : 'vieneu')
const same = (a: Pick<Item, 'slug' | 'lineId'>, b: Pick<Item, 'slug' | 'lineId'>) => a.slug === b.slug && a.lineId === b.lineId

function check(names: string[], known: TtsVoice[]): void {
  const unknown = names.find((name) => !known.some((v) => v.name === name))
  if (unknown !== undefined) throw new InvalidError(`Không có giọng "${voiceLabel(unknown)}"`)
}

/** Đọc lần lượt từng câu. Hàng đợi chỉ nằm trong bộ nhớ: tắt server thì bấm đọc lại, câu đã xong được bỏ qua. */
export class TtsQueue {
  private items: Item[] = []
  private failed: (Item & { error: string })[] = []
  private running?: Promise<void>
  private stop = new AbortController()
  /** Vừa nhờ bật những bên này, chờ lên rồi mới đọc. */
  private opening = new Set<TtsEngine>()

  constructor(
    private readonly engines: { vieneu: { client: Speaker; power: VoicePower }; omnivoice: { client: OmniSpeaker; power: VoicePower } }, private readonly voices: VoiceService,
    private readonly episodes: EpisodeService, private readonly profiles: ProfileService, private readonly retryMs = 2000,
  ) {}

  /** Bỏ `lineIds` và `speakers` là mọi câu chưa có giọng khớp lời hiện tại. Mỗi câu đọc bằng giọng của người nói. */
  async add(slug: string, { lineIds, speakers, voice, start }: SpeakInput): Promise<{ queued: number; needsVoice?: true }> {
    const { channel } = await this.episodes.get(slug)
    const { narratorVoice } = await this.profiles.get(channel)
    const { lines, voices } = await this.voices.get(slug)
    const person = await this.voices.speaker(slug)
    for (const id of lineIds ?? []) await this.voices.line(slug, id)
    const voiceFor = (speaker: string) => voice ?? voiceOf(voices, speaker) ?? narratorVoice
    const only = speakers?.map(person)
    const wanted = lines.filter((l) => (!lineIds || lineIds.includes(l.lineId)) && (!only || only.includes(l.speaker)) && (lineIds
      || (only ? wantsVoice(l, voiceFor(l.speaker)) : l.text.trim() && !l.takes.some((t) => plainText(t.text) === plainText(l.text)))))
    const names = new Set(wanted.length ? wanted.map((l) => voiceFor(l.speaker)) : (only ?? [NARRATOR]).map(voiceFor))
    const chosen = [...names].filter((v) => v !== undefined)
    await this.checkKnown(chosen)
    const opening = new Set<TtsEngine>()
    if (start) for (const engine of new Set([...names].map(engineOf))) {
      const { client, power } = this.engines[engine]
      if ((await client.probe()).voices) continue
      await power.start()
      opening.add(engine)
    }
    if (names.has(undefined)) {
      // Bật rồi mới có danh sách giọng để chọn.
      if (opening.has('vieneu')) return { queued: 0, needsVoice: true }
      throw new InvalidError('Chưa chọn giọng đọc cho người dẫn chuyện và những vai chưa có giọng riêng. Hãy chọn ở bước Giọng')
    }
    for (const voice of chosen) if (!opening.has(engineOf(voice))) await this.checkVoice(voice)
    const fresh = wanted.map(({ lineId, speaker }) => ({ slug, lineId, voice: voiceFor(speaker)! })).filter((x) => !this.items.some((y) => same(x, y)))
    this.failed = this.failed.filter((x) => !fresh.some((y) => same(x, y)))
    this.items.push(...fresh)
    for (const engine of opening) this.opening.add(engine)
    this.wake()
    return { queued: fresh.length }
  }

  /** Đặt giọng cho từng người nói. VieNeu đang tắt thì chưa kiểm được tên giọng, lúc đọc sẽ báo. */
  async assign(slug: string, voices: Record<string, string | null>, rev: number): Promise<VoiceView> {
    const names = Object.values(voices).filter((v) => v !== null)
    await this.checkKnown(names)
    const known = (await this.engines.vieneu.client.probe()).voices
    if (known) check(names.filter((v) => !isOmni(v)), known)
    return this.voices.assign(slug, voices, rev)
  }

  async status(): Promise<TtsStatus> {
    const [{ voices }, omni] = await Promise.all([this.engines.vieneu.client.probe(), this.engines.omnivoice.client.known()])
    return {
      online: voices !== null, voices: [...(voices ?? []), ...omni], waiting: this.items.length,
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

  busyWith = (slug: string) => this.items.some((x) => x.slug === slug)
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
      const engine = engineOf(item.voice)
      if (this.opening.has(engine)) {
        const stopped = new Promise<false>((r) => signal.addEventListener('abort', () => r(false), { once: true }))
        const ready = await Promise.race([this.engines[engine].power.ready(), stopped])
        this.opening.delete(engine)
        // Lý do bật không lên đã có ở trạng thái dịch vụ, không lặp lại cho từng câu.
        if (!ready) this.items = this.items.filter((x) => engineOf(x.voice) !== engine)
        continue
      }
      try {
        await this.read(item, signal)
      } catch (e) {
        if (!signal.aborted) this.failed.push({ ...item, error: (e as Error).message })
      }
      this.items = this.items.filter((x) => x !== item)
    }
  }

  /** Giọng OmniVoice gõ sai thì báo ngay, không đợi bật dịch vụ. */
  private async checkKnown(names: string[]): Promise<void> {
    const omni = names.filter(isOmni)
    if (omni.length) check(omni, await this.engines.omnivoice.client.known())
  }
  private async checkVoice(voice: string): Promise<void> {
    check([voice], await this.engines[engineOf(voice)].client.voices())
  }

  private async read({ slug, lineId, voice }: Item, signal: AbortSignal): Promise<void> {
    const source = engineOf(voice)
    while (!signal.aborted) {
      const { text } = await this.voices.line(slug, lineId)
      try {
        await this.checkVoice(voice)
        const audio = await this.engines[source].client.speak(text, voice, signal)
        if (signal.aborted) return
        // Lời vừa đổi trong lúc đọc thì đọc lại.
        if (plainText((await this.voices.line(slug, lineId)).text) !== plainText(text)) continue
        await this.voices.add(slug, lineId, audio, { source, voice, by: 'agent', text, ...(source === 'omnivoice' && { nonCommercial: true }) })
        return
      } catch (e) {
        if (!(e instanceof BusyError)) throw e
        await new Promise((r) => setTimeout(r, this.retryMs))
      }
    }
  }
}
