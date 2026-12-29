import type { Gesture } from './paper/gesture.ts'
import type { Puppet } from './puppet.ts'
import { z } from 'zod'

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
export const VoiceSchema = z.object({ rev: z.number(), lines: z.record(z.string(), VoiceLineSchema) })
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
export interface VoiceView { rev: number; seconds: number; pauseSeconds: number; recorded: number; lines: VoiceLineView[] }

/** Những gì cần để vẽ và phát một tập. Khóa hình theo `imageKey`, giọng theo id câu, nhạc và tiếng động theo id âm thanh. */
/** `puppets`: bộ rối theo `puppetKey`, cho người có cử chỉ; hình của nó nằm trong `images` cùng khóa. `gestures`: cử chỉ tự tạo đang dùng. */
export interface VideoAssets { /** Khung mặt theo slug nhân vật. */ faces?: Record<string, { x: number; y: number; w: number; h: number }>; puppets: Record<string, Puppet>; gestures: Record<string, Gesture>; images: Record<string, string>; mouths: Record<string, string>; voices: Record<string, string>; sounds: Record<string, string>; soundSeconds?: Record<string, number>; soundLevels?: Record<string, number>; names: Record<string, string>; missing: string[] }

export interface TtsVoice { name: string; description: string }
export interface TtsStatus { online: boolean; voices: TtsVoice[]; waiting: number; failed: { slug: string; lineId: string; error: string }[] }
/** `wrong`: ở địa chỉ đó là chương trình khác. `mine`: do app bật, nên app tắt được. */
export interface VoiceHostView { state: 'off' | 'starting' | 'on' | 'wrong' | 'failed'; mine: boolean; folder?: string; error?: string; needsModel?: boolean; downloading?: boolean }
export interface TtsView extends TtsStatus { service: VoiceHostView }
export const VOICE_URL = 'http://127.0.0.1:8100'
/** Câu nghe thử, có số năm và tên riêng vì đó là chỗ giọng máy hay vấp. */
export const SAMPLE_TEXT = 'Năm 938, quân Nam Hán kéo thuyền sang, và họ rất tự tin.'

export const plainText = (text: string) => text.trim().replace(/\s+/g, ' ')
export const chosenTake = ({ takes, chosen }: Pick<VoiceLine, 'takes' | 'chosen'>) => takes.find((t) => t.id === chosen)
