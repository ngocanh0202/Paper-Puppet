import { readFile, rm } from 'node:fs/promises'
import { DESIGN_TEXT, NO_MONEY, OmniVoicesSchema, SAMPLE_SECONDS, SAMPLE_TEXT, designWords, isOmni, omniName, plainText, voiceLabel, type OmniVoice, type OmniVoicesView, type TtsVoice, type VoiceDesign } from '../shared/voice.ts'
import { mutate } from './assets.ts'
import { toWav } from './audio.ts'
import { InvalidError, NotFoundError } from './errors.ts'
import { newId } from './script.ts'
import { ConflictError, type Store } from './store.ts'
import { Samples, TtsOfflineError, callVoice, checkVoiceUrl, type OmniSpeaker } from './tts.ts'

const PATH = 'library/voices.json'
const NAME = 'giọng OmniVoice'
/** Không có card đồ họa thì một câu mất vài phút. */
const SPEAK_TIMEOUT = 15 * 60_000
const MAX_NAME = 40
const key = (name: string) => plainText(name).toLocaleLowerCase('vi')

/** Gọi `assets/omnivoice/server.py`. */
export class OmniClient {
  private baseUrl = ''

  constructor(baseUrl: string) {
    this.connect(baseUrl)
  }

  connect(baseUrl: string): void {
    checkVoiceUrl(baseUrl)
    this.baseUrl = baseUrl
  }

  /** Dịch vụ không chạy, hoặc ở đó là chương trình khác, thì ném lỗi. */
  async check(): Promise<void> {
    const about = (await (await callVoice(this.baseUrl, '/health', { signal: AbortSignal.timeout(3000) }, NAME)).json()) as { engine?: string }
    if (about?.engine !== 'omnivoice') throw new Error(`Ở ${this.baseUrl} là chương trình khác, không phải OmniVoice`)
  }

  async speak(body: { text: string } & ({ instruct: string } | { ref_audio: string; ref_text: string }), signal?: AbortSignal): Promise<Buffer> {
    const limit = AbortSignal.timeout(SPEAK_TIMEOUT)
    const res = await callVoice(this.baseUrl, '/speak', {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: signal ? AbortSignal.any([signal, limit]) : limit, body: JSON.stringify(body),
    }, NAME)
    return Buffer.from(await res.arrayBuffer())
  }
}

export interface OmniVoiceInput extends Pick<OmniVoice, 'name' | 'text' | 'source'> {
  /** Giọng của chủ kênh, hoặc người có giọng đã cho phép. Bắt buộc với giọng lấy từ file. */
  allowed?: boolean
}

/** Các giọng OmniVoice của kênh: mỗi giọng là một đoạn mẫu, câu nào cũng đọc theo đoạn đó. */
export class OmniVoiceService implements OmniSpeaker {
  private samples = new Samples()

  constructor(private readonly store: Store, readonly client: OmniClient) {}

  view = async (): Promise<OmniVoicesView> => (await this.store.read(PATH, OmniVoicesSchema)) ?? { rev: 0, voices: [] }

  async add(audio: Buffer, { name, text, source, allowed }: OmniVoiceInput): Promise<OmniVoicesView> {
    const [called, said] = [plainText(name), source === 'design' ? DESIGN_TEXT : plainText(text)]
    if (!called || called.length > MAX_NAME) throw new InvalidError(`Đặt tên cho giọng, tối đa ${MAX_NAME} chữ cái`)
    if (!said) throw new InvalidError('Gõ đúng lời trong đoạn mẫu. Thiếu lời thì OmniVoice đọc sai')
    if (source === 'file' && !allowed) throw new InvalidError('Chỉ dùng giọng của chính bạn hoặc của người đã cho phép. Hãy xác nhận điều đó trước khi thêm')
    const { wav, seconds } = await toWav(audio)
    if (seconds < SAMPLE_SECONDS.min || seconds > SAMPLE_SECONDS.max) throw new InvalidError(`Đoạn mẫu dài ${seconds.toFixed(1)} giây. Cần từ ${SAMPLE_SECONDS.min} tới ${SAMPLE_SECONDS.max} giây, tốt nhất là 5-10 giây`)
    const taken = ({ voices }: OmniVoicesView) => { if (voices.some((v) => key(v.name) === key(called))) throw new InvalidError(`Kho đã có giọng "${called}". Đặt tên khác`) }
    taken(await this.view())
    const voice: OmniVoice = { name: called, file: `library/voices/${newId()}.wav`, text: said, seconds, source, createdAt: new Date().toISOString() }
    await this.store.saveMedia(voice.file, wav)
    await mutate(this.store, PATH, OmniVoicesSchema, (doc) => { taken(doc); doc.voices.push(voice) }, { rev: 0, voices: [] })
    return this.view()
  }

  /** Xóa hẳn cả đoạn mẫu, vì đó có thể là giọng của người thật. Câu đã đọc vẫn còn. */
  async remove(name: string, rev: number): Promise<OmniVoicesView> {
    const doc = await this.view()
    if (doc.rev !== rev) throw new ConflictError()
    const voice = doc.voices.find((v) => v.name === name)
    if (!voice) throw new NotFoundError(`Không có giọng "${name}"`)
    await this.store.write(PATH, { ...doc, voices: doc.voices.filter((v) => v !== voice) }, rev)
    await rm(this.store.mediaPath(voice.file), { force: true })
    return this.view()
  }

  /** Đọc câu mẫu bằng giọng tả bằng chữ. Chưa lưu gì: ưng thì gửi chính đoạn này vào `add`. */
  design = (design: VoiceDesign): Promise<Buffer> => new Samples().get('', () => this.client.speak({ text: DESIGN_TEXT, instruct: designWords(design) }))

  async known(): Promise<TtsVoice[]> {
    return (await this.view()).voices.map(({ name, source }) => ({ name: omniName(name), description: `OmniVoice, ${source === 'file' ? 'giọng từ file mẫu' : 'giọng tả bằng chữ'}, ${NO_MONEY}` }))
  }

  async voices(): Promise<TtsVoice[]> {
    await this.client.check()
    return this.known()
  }

  async probe(): Promise<{ voices: TtsVoice[] | null; wrong: boolean }> {
    try {
      return { voices: await this.voices(), wrong: false }
    } catch (e) {
      return { voices: null, wrong: !(e instanceof TtsOfflineError) }
    }
  }

  async speak(text: string, voice: string, signal?: AbortSignal): Promise<Buffer> {
    const { file, text: said } = await this.find(voice)
    return this.client.speak({ text, ref_audio: (await readFile(this.store.mediaPath(file))).toString('base64'), ref_text: said }, signal)
  }

  async sample(voice: string): Promise<Buffer> {
    // Nhớ theo file: bỏ một giọng rồi thêm giọng khác trùng tên thì phải đọc lại.
    return this.samples.get((await this.find(voice)).file, () => this.speak(SAMPLE_TEXT, voice))
  }

  private async find(voice: string): Promise<OmniVoice> {
    const found = isOmni(voice) && (await this.view()).voices.find((v) => omniName(v.name) === voice)
    if (!found) throw new InvalidError(`Không có giọng "${voiceLabel(voice)}"`)
    return found
  }
}
