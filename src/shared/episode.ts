import { STANCE_NAMES } from './paper/stance.ts'
import { z } from 'zod'
import { ChannelRuleSchema } from './rules.ts'
import { HeadTurnSchema } from './paper/turn.ts'
import type { AutoView } from './auto.ts'
import { standIn } from './cast.ts'
import { SceneFxSchema } from './fx.ts'
import { LightSchema } from './light.ts'
import { ReactSchema } from './alive.ts'
import { DepthSchema, GoSchema, SceneShotSchema, ShotSchema } from './shot.ts'

export const NARRATOR = 'nguoi-dan-chuyen'

/** Nhân vật cố định của kênh: vừa dẫn chuyện vừa là một người trong truyện, dù truyện gốc không có. */
export const HostSchema = z.object({
  /** Tính từ tên; dùng chung cho kho nhân vật nên mọi tập cùng một hình. */
  slug: z.string().optional(),
  name: z.string(),
  /** Ngoại hình, để vẽ. */
  description: z.string(),
  /** Tính cách, cách xưng hô, câu cửa miệng. */
  personality: z.string(),
})
export type Host = z.infer<typeof HostSchema>

export const ProfileSchema = z.object({
  rev: z.number(),
  voice: z.string(),
  humor: z.string(),
  avoid: z.array(z.string()),
  research: z.array(z.string()),
  /** Ước lượng tốc độ đọc, sẽ chỉnh theo giọng thật. */
  secondsPerWord: z.number(),
  pauseSeconds: z.number(),
  /** Giọng AI đọc mặc định của kênh. */
  narratorVoice: z.string().optional(),
  /** `null` là kênh không dùng nhân vật cố định. */
  host: HostSchema.nullable().optional(),
  /** Hashtag dùng cho mọi video của kênh, không có dấu #. */
  hashtags: z.array(z.string()).optional(),
  /** Rút ra từ những lần chủ kênh chê; AI phải theo ở mọi tập sau. */
  rules: z.array(ChannelRuleSchema).optional(),
})
export type Profile = z.infer<typeof ProfileSchema>

export const EpisodeSchema = z.object({
  rev: z.number(),
  slug: z.string(),
  channel: z.string(),
  title: z.string(),
  topic: z.string(),
  /** Tập nhận từ máy khác: nhân vật của kênh và nhịp đọc nơi nó được làm, để sửa tiếp ở đây video không đổi. */
  made: z.object({ host: HostSchema.nullable(), secondsPerWord: z.number(), pauseSeconds: z.number() }).optional(),
})
export type Episode = z.infer<typeof EpisodeSchema>

export const SourceSchema = z.object({ id: z.string(), title: z.string(), url: z.string() })
export type Source = z.infer<typeof SourceSchema>
/** `quote` là đoạn nguyên văn trong nguồn chứng minh sự kiện. */
export const CitationSchema = z.object({ sourceId: z.string(), quote: z.string(),
  /** Server đã mở trang nguồn: có câu này, không thấy, hay không đọc được trang. Chưa có là chưa kiểm. */
  found: z.enum(['yes', 'no', 'unread']).optional() })
export const CitationInputSchema = CitationSchema.omit({ found: true })
export const FactSchema = z.object({ id: z.string(), text: z.string(), citations: z.array(CitationSchema), disputed: z.boolean().default(false) })
export type Fact = z.infer<typeof FactSchema>
export const FactInputSchema = FactSchema.extend({ citations: z.array(CitationInputSchema) })
export const OutlineSchema = z.object({ id: z.string(), idea: z.string(), factIds: z.array(z.string()) })
export const AngleSchema = z.object({ id: z.string(), title: z.string(), hook: z.string(), summary: z.string(), outline: z.array(OutlineSchema),
  /** Nhân vật của kênh đứng phe nào, làm vai gì, muốn gì, bị ai cản. Phe và vai do chủ kênh chọn. */
  role: z.string().optional() })
export type Angle = z.infer<typeof AngleSchema>
export const ResearchSchema = z.object({
  rev: z.number(),
  sources: z.array(SourceSchema),
  facts: z.array(FactSchema),
  angles: z.array(AngleSchema),
  chosenAngle: z.string().optional(),
})
export type Research = z.infer<typeof ResearchSchema>

/** `invented`: chi tiết thêm vào để gây cười, không phải lời khẳng định sự thật. */
export const LineSchema = z.object({ id: z.string(), kind: z.enum(['narration', 'dialogue']), speaker: z.string(), text: z.string(), invented: z.boolean() })
export type Line = z.infer<typeof LineSchema>
/** Một việc thấy được trong ý: ai làm gì bằng tay chân, và vì thế đồ vật hay cảnh vật đổi khác ra sao. */
export const ActPlanSchema = z.object({ who: z.string().min(1), does: z.string().trim().min(1).max(200), changes: z.string().trim().max(200).optional() })
export type ActPlan = z.infer<typeof ActPlanSchema>
export const StagingSchema = z.object({
  id: z.string(),
  situation: z.string(),
  conflict: z.string(),
  punchline: z.string(),
  /** Nghĩ ra trước khi viết lời. Cách diễn từ bản cũ thì không có. */
  acts: z.array(ActPlanSchema).max(8).optional(),
  lines: z.array(LineSchema),
  /** Cách diễn này đáp lại nhận xét của chủ kênh ra sao. */
  reply: z.string().optional(),
})
export type Staging = z.infer<typeof StagingSchema>
export const StagingInputSchema = StagingSchema.omit({ id: true }).extend({ lines: z.array(LineSchema.omit({ id: true })) })
export type StagingInput = z.infer<typeof StagingInputSchema>
/** Cách nói của một người, để nghe ra ai đang nói mà không cần nhìn tên. */
export const MannerSchema = z.object({
  /** Xưng hô: tự gọi mình là gì, gọi từng người kia là gì. */
  address: z.string().trim().min(1).max(300),
  /** Tật nói: hay chối, hay hỏi vặn, nói dài khi sợ... */
  habit: z.string().trim().min(1).max(300),
  /** Điều đang giấu hoặc đang sợ người khác biết. */
  hides: z.string().trim().max(300).optional(),
})
export type Manner = z.infer<typeof MannerSchema>
export const CastMemberSchema = z.object({ slug: z.string(), name: z.string(), description: z.string().optional(), manner: MannerSchema.optional(),
  /** Chỉ là một bản hình khác của người này (tay không, mặc giáp): chung tên, lời và giọng. Lời ghi người gốc, cảnh chọn bản. */
  of: z.string().optional() })
export type CastMember = z.infer<typeof CastMemberSchema>
/** Bỏ trống `slug` thì app tự đặt theo tên; `of: null` là thôi làm bản khác. */
export const CastInputSchema = CastMemberSchema.partial({ slug: true }).extend({ of: z.string().nullable().optional() })
export type CastInput = z.infer<typeof CastInputSchema>
export const BeatSchema = z.object({
  id: z.string(),
  idea: z.string(),
  factIds: z.array(z.string()),
  stagings: z.array(StagingSchema),
  chosen: z.string().optional(),
  lines: z.array(LineSchema),
  /** Chủ kênh đã tự sửa `lines` sau khi chọn cách diễn. */
  edited: z.boolean(),
  previousLines: z.array(LineSchema).optional(),
  note: z.string().optional(),
  approvedBasis: z.string().optional(),
})
export type Beat = z.infer<typeof BeatSchema>
export const ScriptSchema = z.object({ rev: z.number(), angleId: z.string(), cast: z.array(CastMemberSchema), beats: z.array(BeatSchema) })
export type Script = z.infer<typeof ScriptSchema>
export interface BeatView extends Beat { stale: boolean; approved: boolean; seconds: number; lineSeconds: Record<string, number> }
export interface ScriptView extends Omit<Script, 'beats'> { beats: BeatView[]; seconds: number; pauseSeconds: number; tooShort: boolean
  /** slug nhân vật của kênh, nếu có trong tập. */
  host?: string
  /** Phần thời lượng là lời kể, 0-1. */
  narrated: number }
/** Lời kể nhiều hơn mức này là đang thuật lại, chưa phải diễn. */
export const MAX_NARRATED = 0.35

export const LOOKS = ['trai', 'thang', 'phai', 'lung'] as const
export const SceneActorSchema = z.object({
  character: z.string(),
  expression: z.string(),
  position: z.enum(['left', 'center', 'right']),
  action: z.string().optional(),
  /** Nhìn sang đâu, tính theo người xem. Không có thì người trong cảnh nhìn vào nhau, đứng một mình thì nhìn thẳng. `lung` là quay lưng về phía khán giả. */
  look: z.enum(LOOKS).optional(),
  /** Kiểu quay mặt khi nhìn sang bên. */
  turn: z.string().optional(),
  /** Lúc nào riêng cái đầu quay, thân giữ nguyên. Bỏ trống là tự quay theo người đang nói; danh sách trống là đầu đứng yên. */
  heads: z.array(HeadTurnSchema).max(6).optional(),
  /** Cử chỉ của tay, làm từ câu đầu của người này. Không có thì người đang nói tự khua tay nhẹ; `khong` là đứng yên tay. */
  gesture: z.string().optional(),
  /** Cử chỉ bắt đầu cùng câu nào của cảnh, của ai nói cũng được. */
  gestureAt: z.string().optional(),
  /** Đi tới đâu trong cảnh, và bắt đầu từ câu nào; không có câu là từ đầu cảnh. */
  go: GoSchema.optional(),
  goAt: z.string().optional(),
  /** Dáng cả người. Có `on` mà bỏ trống thì theo đồ vật: ngựa thì cưỡi, nôi thì nằm, ghế thì ngồi. */
  pose: z.enum(STANCE_NAMES).optional(),
  /** Đứng gần ống kính hay xa phía sau hàng thường. */
  depth: DepthSchema.optional(),
  /** Ở trên đạo cụ nào của cảnh, viết đúng tên trong `props`. */
  on: z.string().optional(),
  /** Vào cảnh từ ngoài khung, bên nào; bỏ trống là trượt vào như thường. */
  enter: z.enum(['left', 'right']).optional(),
  /** Vào và ra bằng cách chạy thay vì đi. */
  run: z.boolean().optional(),
  /** Nghe xong một câu thì gật, lắc, giật mình, liếc, sững người; chậm một nhịp sau khi câu dứt. */
  reacts: z.array(ReactSchema).max(4).optional(),
  /** Đứng im phăng phắc: không tự chớp mắt, không thở. */
  frozen: z.boolean().optional(),
})
export type SceneActor = z.infer<typeof SceneActorSchema>
/** Tiếng động của cảnh. Không có `lineId` là đầu cảnh; `at: 'end'` là ngay khi đọc xong câu. */
export const SceneSoundSchema = z.object({
  /** id trong kho âm thanh. */
  sound: z.string(),
  lineId: z.string().optional(),
  at: z.enum(['start', 'end']).optional(),
  volume: z.number().min(0).max(2).optional(),
})
export type SceneSound = z.infer<typeof SceneSoundSchema>
/** Đổi khung hình giữa cảnh, đúng lúc một câu bắt đầu, đọc xong (`at: 'end'`), hoặc đọc được `part` phần của câu. Không nói rõ `who` thì nhìn người nói câu đó. */
export const SceneCutSchema = z.object({ lineId: z.string(), at: z.enum(['start', 'end']).optional(), part: z.number().min(0.1).max(0.9).optional(), size: ShotSchema.shape.size, who: z.string().optional(),
  /** Đi liền từ khung ngay trước thay vì cắt phắt: kéo ra để lộ thêm, hoặc lia sang người, vật khác. */
  move: z.enum(['lo-ra', 'lia-sang']).optional() })
export type SceneCut = z.infer<typeof SceneCutSchema>
export const SceneSchema = z.object({
  id: z.string(),
  background: z.string(),
  props: z.array(z.string()),
  actors: z.array(SceneActorSchema),
  lineIds: z.array(z.string()),
  motion: z.string().optional(),
  /** Cỡ cảnh và camera. Không có thì 1-2 người là trung cảnh, còn lại là toàn cảnh, camera đứng yên. */
  shot: SceneShotSchema.optional(),
  cuts: z.array(SceneCutSchema).optional(),
  sounds: z.array(SceneSoundSchema).optional(),
  fx: z.array(SceneFxSchema).optional(),
  /** Ánh sáng riêng của cảnh; bỏ trống là theo trời của nền. */
  light: LightSchema.optional(),
})
export type Scene = z.infer<typeof SceneSchema>
export const SceneInputSchema = SceneSchema.omit({ id: true })
export type SceneInput = z.infer<typeof SceneInputSchema>
export const SceneSetSchema = z.object({ id: z.string(), scenes: z.array(SceneSchema) })
export const BoardBeatSchema = z.object({
  current: SceneSetSchema.optional(),
  proposal: SceneSetSchema.optional(),
  edited: z.boolean(),
  note: z.string().optional(),
  /** Chủ kênh đã duyệt, nhận, từ chối hoặc nhận xét: từ đó bản mới của AI phải chờ nhận. */
  settled: z.boolean().optional(),
  basis: z.string().optional(),
  approvedBasis: z.string().optional(),
})
export type BoardBeat = z.infer<typeof BoardBeatSchema>
/** Khóa của `beats` là `Beat.id`. */
export const StoryboardSchema = z.object({ rev: z.number(), beats: z.record(z.string(), BoardBeatSchema) })
export type Storyboard = z.infer<typeof StoryboardSchema>
export interface BoardView { rev: number; beats: (BoardBeat & { beatId: string; stale: boolean; approved: boolean })[] }
export function hostScenes({ beats }: BoardView, host: string, cast: CastMember[] = []): { with: number; all: number } {
  const scenes = beats.flatMap((b) => b.current?.scenes ?? [])
  return { with: scenes.filter((s) => standIn(cast, s.actors)(host)).length, all: scenes.length }
}
export interface Needs {
  /** Nhân vật chưa có trong kho. */
  characters: CastMember[]
  /** Nhân vật đã có nhưng biểu cảm chưa được duyệt. */
  expressions: { character: string; expression: string }[]
  backgrounds: { description: string; beatIds: string[] }[]
  props: { description: string; beatIds: string[] }[]
}

/** Bản dọc cắt từ video dài. */
export const ShortSchema = z.object({ id: z.string(), title: z.string(), reason: z.string().optional(), lineIds: z.array(z.string()), approvedBasis: z.string().optional() })
export type Short = z.infer<typeof ShortSchema>
export const ShortsSchema = z.object({ rev: z.number(), shorts: z.array(ShortSchema) })
export type Shorts = z.infer<typeof ShortsSchema>
export interface ShortsView { rev: number; shorts: (Short & { seconds: number; missing: number; approved: boolean; stale: boolean })[] }

export const POINT_KINDS = {
  hook: 'Mở đầu', conflict: 'Mâu thuẫn', pace: 'Nhịp', repeat: 'Lặp ý', punchline: 'Câu chốt', history: 'Sai sử', picture: 'Hình', sound: 'Tiếng', other: 'Khác',
} as const
export type PointKind = keyof typeof POINT_KINDS
/** Một góp ý cho cả tập. Chủ kênh đặt `decision`; agent sửa xong thì ghi `reply`. */
export const StoryPointSchema = z.object({
  id: z.string(),
  kind: z.enum(Object.keys(POINT_KINDS) as [PointKind, ...PointKind[]]),
  beatId: z.string().optional(),
  lineIds: z.array(z.string()).optional(),
  problem: z.string(),
  suggestion: z.string(),
  decision: z.enum(['open', 'fix', 'skip']),
  reply: z.string().optional(),
})
export type StoryPoint = z.infer<typeof StoryPointSchema>
export const PointInputSchema = StoryPointSchema.omit({ id: true, decision: true, reply: true })
export type PointInput = z.infer<typeof PointInputSchema>
export const StoryReviewSchema = z.object({ id: z.string(), at: z.string(), basis: z.string(), summary: z.string(), points: z.array(StoryPointSchema) })
export const StoryReviewsSchema = z.object({ rev: z.number(), reviews: z.array(StoryReviewSchema) })
export type StoryReviews = z.infer<typeof StoryReviewsSchema>
export interface StoryReviewsView { rev: number; reviews: (Omit<z.infer<typeof StoryReviewSchema>, 'basis'> & { stale: boolean })[] }

/** Kiểu vẽ của tập so với style kênh đang chốt. `behind`: số thứ còn theo style khác; `changing`: số thứ đang đổi dở, video còn dùng hình cũ. */
export interface Look { style: string | null; paper: boolean; behind: number; changing: number }
export interface EpisodeDetail { look: Look; episode: Episode; research: Research; script: ScriptView | null; board: BoardView; needs: Needs; shorts: ShortsView; review: StoryReviewsView; auto: AutoView }

export function lineSeconds(text: string, { secondsPerWord, pauseSeconds }: Pick<Profile, 'secondsPerWord' | 'pauseSeconds'>): number {
  const words = text.split(/\s+/).filter(Boolean).length
  return words ? words * secondsPerWord + pauseSeconds : 0
}
