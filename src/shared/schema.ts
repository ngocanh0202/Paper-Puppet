import { z } from 'zod'

export const AssetStatusSchema = z.enum(['pending', 'approved', 'rejected'])
export type AssetStatus = z.infer<typeof AssetStatusSchema>

export const ImageAssetSchema = z.object({
  id: z.string(),
  file: z.string(),
  cutoutFile: z.string().optional(),
  status: AssetStatusSchema,
  seed: z.number(),
  prompt: z.string(),
  workflow: z.string(),
  styleVersion: z.number().nullable(),
  note: z.string().optional(),
  warning: z.string().optional(),
  createdAt: z.string(),
  /** Có khi hình lắp từ bộ khung giấy: đủ để vẽ lại y hệt, đổi một món, hoặc vẽ biểu cảm. */
  recipe: z.record(z.string(), z.unknown()).optional(),
})
export type ImageAsset = z.infer<typeof ImageAssetSchema>

export const StyleCandidateSchema = z.object({
  rev: z.number(),
  id: z.string(),
  name: z.string(),
  prompt: z.string(),
  refs: z.array(z.string()),
  images: z.record(z.string(), z.array(ImageAssetSchema)),
  /** Hình chủ kênh đã chọn cho từng nhân vật mẫu; chưa chọn thì dùng hình tốt mới nhất. */
  picks: z.record(z.string(), z.string()).default({}),
})
export type StyleCandidate = z.infer<typeof StyleCandidateSchema>

export function pickedImage(style: StyleCandidate, sample: string): ImageAsset | undefined {
  const images = style.images[sample] ?? []
  return images.find((a) => a.id === style.picks[sample]) ?? images.findLast((a) => a.cutoutFile) ?? images.at(-1)
}

export const StyleSetSchema = z.object({
  rev: z.number(),
  version: z.number(),
  name: z.string(),
  prompt: z.string(),
  palette: z.array(z.string()),
  lineWeight: z.string(),
  headBodyRatio: z.string(),
  refs: z.array(z.string()),
  /** Hình của từng nhân vật mẫu tại thời điểm khóa style. */
  samples: z.record(z.string(), ImageAssetSchema),
  workflows: z.object({ create: z.string(), edit: z.string() }),
  lockedAt: z.string(),
})
export type StyleSet = z.infer<typeof StyleSetSchema>

/** Tính bằng pixel trên hình gốc. */
export const FaceBoxSchema = z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() })
export type FaceBox = z.infer<typeof FaceBoxSchema>

export const ExpressionSchema = z.object({
  closed: ImageAssetSchema.optional(),
  open: ImageAssetSchema.optional(),
  status: AssetStatusSchema,
  note: z.string().optional(),
  /** Khung mặt dùng cho cả cặp hình, giữ nguyên dù chủ kênh dời khung sau đó. */
  faceBox: FaceBoxSchema,
  /** Hình gốc đã dùng để vẽ. */
  baseId: z.string(),
  /** Bị cất đi vì đổi hình gốc, không phải chủ kênh trả lại. Chọn lại hình gốc cũ thì lại chờ duyệt. */
  shelved: z.boolean().optional(),
})
export type Expression = z.infer<typeof ExpressionSchema>

/** Cỡ do người đặt; không có thì app đoán (`size.ts`). Chủ kênh đã đặt thì agent chỉ đổi khi được bảo. */
const Sized = { size: z.number().optional(), sizeBy: z.enum(['owner', 'agent']).optional() }

export const CharacterSchema = z.object({
  ...Sized,
  rev: z.number(),
  channel: z.string(),
  slug: z.string(),
  name: z.string(),
  description: z.string(),
  styleVersion: z.number(),
  options: z.array(ImageAssetSchema),
  baseId: z.string().optional(),
  faceBox: FaceBoxSchema.optional(),
  /** Đang vẽ lại theo style khác: bản cũ này vẫn dùng trong video cho tới khi bản mới được duyệt đủ biểu cảm. */
  previous: z.object({ styleVersion: z.number(), baseId: z.string(), faceBox: FaceBoxSchema.optional() }).optional(),
  /** Mỗi biểu cảm có nhiều lượt vẽ, lượt cuối là mới nhất. */
  expressions: z.record(z.string(), z.array(ExpressionSchema)),
})
export type Character = z.infer<typeof CharacterSchema>

export const ITEM_KINDS = ['background', 'prop'] as const
export type ItemKind = (typeof ITEM_KINDS)[number]
/** Một nền hoặc đạo cụ trong kho. `name` là đúng chữ dùng trong storyboard. */
export const LibraryItemSchema = z.object({
  ...Sized,
  rev: z.number(),
  channel: z.string(),
  kind: z.enum(ITEM_KINDS),
  slug: z.string(),
  name: z.string(),
  description: z.string(),
  styleVersion: z.number(),
  /** Đang vẽ lại theo style khác: style trước khi đổi, để đổi ý thì quay về. */
  previousStyle: z.number().optional(),
  options: z.array(ImageAssetSchema),
})
export type LibraryItem = z.infer<typeof LibraryItemSchema>

export const ChannelSchema = z.object({
  rev: z.number(),
  slug: z.string(),
  name: z.string(),
  activeStyle: z.number().nullable(),
})
export type Channel = z.infer<typeof ChannelSchema>
