import type { Mood } from './light.ts'
import type { Gesture } from './paper/gesture.ts'
import type { Puppet } from './puppet.ts'
import { z } from 'zod'
import { NARRATOR } from './episode.ts'

/** Số khung miệng trong một giây của `Take.mouth`. */
export const MOUTH_FPS = 15

export const TakeSchema = z.object({
  id: z.string(),
  file: z.string(),
  seconds: z.number(),
  peakDb: z.number(),
  /** Mỗi ký tự là một khung miệng: 1 mở, 0 đóng. */
  mouth: z.string(),
  source: z.enum(['record', 'upload', 'vieneu', 'omnivoice']),
  voice: z.string().optional(),
  /** Lời của câu lúc đọc. Khác lời hiện tại nghĩa là bản này đã cũ. */
  text: z.string(),
  nonCommercial: z.boolean().optional(),
  createdAt: z.string(),
})
export type Take = z.infer<typeof TakeSchema>
export const VoiceLineSchema = z.object({
  takes: z.array(TakeSchema),
  chosen: z.string().optional(),
  /** Bản đang dùng là do chủ kênh tự bấm chọn. */
  chosenByOwner: z.boolean().optional(),
})
export type VoiceLine = z.infer<typeof VoiceLineSchema>
/** Khóa của `lines` là `Line.id`. */
export const VoiceSchema = z.object({ rev: z.number(), lines: z.record(z.string(), VoiceLineSchema),
  /** Giọng AI của từng người nói trong tập, khóa là slug người gốc hoặc người dẫn chuyện. */
  voices: z.record(z.string(), z.string()).optional() })
export type VoiceDoc = z.infer<typeof VoiceSchema>

export interface VoiceLineView {
  lineId: string
  beatId: string
  speaker: string
  text: string
  takes: Take[]
  chosen?: string
  stale: boolean
  /** Độ dài bản đang dùng, chưa có thì là ước tính. Không gồm khoảng nghỉ. */
  seconds: number
}
/** `seconds` gồm cả khoảng nghỉ sau mỗi câu. */
export interface VoiceView { rev: number; seconds: number; pauseSeconds: number; recorded: number; voices: Record<string, string>; lines: VoiceLineView[] }

/** Những gì cần để vẽ và phát một tập. Khóa hình theo `imageKey`, giọng theo id câu, nhạc và tiếng động theo id âm thanh. */
/** `puppets`: bộ rối theo `puppetKey`, cho người có cử chỉ; hình của nó nằm trong `images` cùng khóa. `gestures`: cử chỉ tự tạo đang dùng. */
export interface VideoAssets { /** Không khí của từng nền, theo khóa hình. */ moods?: Record<string, Mood>; /** Khung mặt theo slug nhân vật. */ faces?: Record<string, { x: number; y: number; w: number; h: number }>; puppets: Record<string, Puppet>; gestures: Record<string, Gesture>; images: Record<string, string>; mouths: Record<string, string>; voices: Record<string, string>; sounds: Record<string, string>; soundSeconds?: Record<string, number>; soundLevels?: Record<string, number>; names: Record<string, string>; missing: string[] }

export interface TtsVoice { name: string; description: string }
export interface TtsStatus { online: boolean; voices: TtsVoice[]; waiting: number; failed: { slug: string; lineId: string; error: string }[] }
/** `wrong`: ở địa chỉ đó là chương trình khác. `mine`: do app bật, nên app tắt được. */
export interface VoiceHostView { state: 'off' | 'starting' | 'on' | 'wrong' | 'failed'; mine: boolean; folder?: string; error?: string; needsModel?: boolean; downloading?: boolean }
/** `service`: VieNeu. `omni`: OmniVoice, không bắt buộc. */
export interface TtsView extends TtsStatus { service: VoiceHostView; omni: VoiceHostView }
export const VOICE_URL = 'http://127.0.0.1:8100'
export const OMNI_URL = 'http://127.0.0.1:8101'

export const TtsEngineSchema = z.enum(['vieneu', 'omnivoice'])
export type TtsEngine = z.infer<typeof TtsEngineSchema>
/** Tên giọng OmniVoice có phần đầu này, nên giữ chung chỗ với tên giọng VieNeu mà vẫn biết bên nào đọc. */
const OMNI = 'omni:'
export const omniName = (name: string) => OMNI + name
export const isOmni = (voice: string) => voice.startsWith(OMNI)
/** Tên giọng để người đọc. */
export const voiceLabel = (voice: string) => (isOmni(voice) ? `${voice.slice(OMNI.length)} (OmniVoice)` : voice)
/** Model OmniVoice là CC-BY-NC. */
export const NO_MONEY = 'không dùng cho video kiếm tiền'

export const OmniVoiceSchema = z.object({
  name: z.string(),
  /** Đoạn mẫu. Mọi câu đọc theo đoạn này nên giọng không đổi giữa các câu. */
  file: z.string(),
  /** Đúng lời trong đoạn mẫu. */
  text: z.string(),
  seconds: z.number(),
  /** file: chủ kênh đưa vào. design: app tạo theo mô tả. */
  source: z.enum(['file', 'design']),
  createdAt: z.string(),
})
export type OmniVoice = z.infer<typeof OmniVoiceSchema>
export const OmniVoicesSchema = z.object({ rev: z.number(), voices: z.array(OmniVoiceSchema) })
export type OmniVoicesView = z.infer<typeof OmniVoicesSchema>
export const SAMPLE_SECONDS = { min: 3, max: 20 }

/** Các nét giọng OmniVoice hiểu được khi tả bằng chữ. `say` là chữ gửi cho model. */
export const DESIGN = {
  gender: { male: { label: 'Nam', say: 'male' }, female: { label: 'Nữ', say: 'female' } },
  age: { child: { label: 'Trẻ con', say: 'child' }, teenager: { label: 'Thiếu niên', say: 'teenager' }, young: { label: 'Thanh niên', say: 'young adult' }, middle: { label: 'Trung niên', say: 'middle-aged' }, elderly: { label: 'Người già', say: 'elderly' } },
  pitch: { 'very-low': { label: 'Rất trầm', say: 'very low pitch' }, low: { label: 'Trầm', say: 'low pitch' }, moderate: { label: 'Vừa', say: 'moderate pitch' }, high: { label: 'Cao', say: 'high pitch' }, 'very-high': { label: 'Rất cao', say: 'very high pitch' } },
} as const
export const VoiceDesignSchema = z.object({
  gender: z.enum(['male', 'female']), age: z.enum(['child', 'teenager', 'young', 'middle', 'elderly']).default('young'),
  pitch: z.enum(['very-low', 'low', 'moderate', 'high', 'very-high']).default('moderate'),
})
export type VoiceDesign = z.infer<typeof VoiceDesignSchema>
export const designWords = ({ gender, age, pitch }: VoiceDesign) => [DESIGN.gender[gender].say, DESIGN.age[age].say, DESIGN.pitch[pitch].say].join(', ')
/** Câu đọc khi tạo giọng theo mô tả, cũng là lời của đoạn mẫu. Không có chữ số để không đọc sai. */
export const DESIGN_TEXT = 'Ngày xưa, ở một ngôi làng nhỏ ven sông, có một người rất thích kể chuyện cười cho bà con nghe mỗi tối.'

/** Câu nghe thử, có số năm và tên riêng vì đó là chỗ giọng máy hay vấp. */
export const SAMPLE_TEXT = 'Năm 938, quân Nam Hán kéo thuyền sang, và họ rất tự tin.'

export const plainText = (text: string) => text.trim().replace(/\s+/g, ' ')
/** Vai chưa chọn giọng riêng thì theo người dẫn chuyện của tập. Không có nữa thì người gọi dùng giọng của kênh. */
export const voiceOf = (voices: Record<string, string>, speaker: string): string | undefined => voices[speaker] ?? voices[NARRATOR]
/** Mỗi người đang được đọc bằng giọng AI nào nhiều nhất, tính theo bản đang dùng. */
export function voicesInUse(lines: Pick<VoiceLineView, 'speaker' | 'takes' | 'chosen'>[]): Record<string, string> {
  const counts: Record<string, Record<string, number>> = {}
  for (const l of lines) {
    const voice = chosenTake(l)?.voice
    if (voice) (counts[l.speaker] ??= {})[voice] = (counts[l.speaker]![voice] ?? 0) + 1
  }
  return Object.fromEntries(Object.entries(counts).map(([who, n]) => [who, Object.entries(n).sort((a, b) => b[1] - a[1])[0]![0]]))
}
/** Câu này đáng đọc lại bằng `voice`: chưa có bản đúng lời bằng giọng đó, và không phải câu chủ kênh tự đưa tiếng vào. */
export const wantsVoice = (line: Pick<VoiceLineView, 'text' | 'takes' | 'chosen'>, voice: string | undefined): boolean => {
  const using = chosenTake(line)
  if (!line.text.trim() || (using && using.source !== 'vieneu' && using.source !== 'omnivoice')) return false
  return !line.takes.some((t) => t.voice === voice && plainText(t.text) === plainText(line.text))
}
export const chosenTake = ({ takes, chosen }: Pick<VoiceLine, 'takes' | 'chosen'>) => takes.find((t) => t.id === chosen)
