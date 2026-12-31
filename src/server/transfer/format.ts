import type { ZodType } from 'zod'
import { z } from 'zod'
import { EpisodeSchema, ResearchSchema, ScriptSchema, ShortsSchema, StoryReviewsSchema, StoryboardSchema } from '../../shared/episode.ts'
import { VideoChangesSchema } from '../../shared/changes.ts'
import { VideoNotesSchema } from '../../shared/notes.ts'
import { OwnGesturesSchema } from '../../shared/paper/gesture.ts'
import { OwnTurnsSchema } from '../../shared/paper/turn.ts'
import { PublishSchema } from '../../shared/publish.ts'
import { RenderSchema } from '../../shared/render.ts'
import { CharacterSchema, LibraryItemSchema, StyleSetSchema } from '../../shared/schema.ts'
import { SoundsSchema } from '../../shared/sound.ts'
import { VoiceSchema } from '../../shared/voice.ts'
import { TimelineDocSchema } from '../timeline.ts'

/** Đổi cách xếp gói mà bản cũ không đọc được thì tăng số này. */
export const FORMAT = 1
export const PACKAGE = '.paperpuppet'
export const MANIFEST = 'manifest.json'
export const ManifestSchema = z.object({
  format: z.number().int(),
  /** Phiên bản app đã gói. */
  app: z.string(),
  title: z.string(),
  slug: z.string().regex(/^[a-z0-9-]+$/),
  /** Ở máy gửi, timeline và những bản xuất nào đang khớp với lời, cảnh, giọng. */
  timelineFresh: z.boolean(),
  freshRenders: z.array(z.string()),
  files: z.array(z.object({ path: z.string(), size: z.number().int().min(0), sha256: z.string().regex(/^[0-9a-f]{64}$/) })).max(100_000),
})
export type Manifest = z.infer<typeof ManifestSchema>

const NAME = String.raw`[a-zA-Z0-9][\w-]*`
const DOCS: [RegExp, ZodType<any>][] = ([
  ['episodes/N/episode', EpisodeSchema], ['episodes/N/research', ResearchSchema], ['episodes/N/script', ScriptSchema], ['episodes/N/storyboard', StoryboardSchema],
  ['episodes/N/voice', VoiceSchema], ['episodes/N/timeline', TimelineDocSchema], ['episodes/N/shorts', ShortsSchema], ['episodes/N/story-review', StoryReviewsSchema],
  ['episodes/N/video-notes', VideoNotesSchema], ['episodes/N/changes', VideoChangesSchema], ['episodes/N/publish', PublishSchema],
  [String.raw`episodes/N/versions/script-\d+`, ScriptSchema], [String.raw`episodes/N/versions/timeline-\d+`, TimelineDocSchema], ['episodes/N/renders/N', RenderSchema],
  ['library/characters/N/character', CharacterSchema], ['library/(?:backgrounds|props)/N/item', LibraryItemSchema],
  ['library/sounds', SoundsSchema], ['library/turns', OwnTurnsSchema], ['library/gestures', OwnGesturesSchema], [String.raw`channels/N/styles/v\d+`, StyleSetSchema],
] as [string, ZodType][]).map(([path, schema]) => [new RegExp(`^${path.replace(/\bN\b/g, NAME)}\\.json$`), schema])
/** Tài liệu này theo mẫu nào; không có là gói không được chứa nó. */
export const schemaOf = (path: string): ZodType<any> | undefined => DOCS.find(([at]) => at.test(path))?.[1]

const MEDIA = new RegExp(String.raw`^(?:episodes/${NAME}/(?:voice|renders)|library/sounds|library/(?:characters|backgrounds|props)/${NAME}|channels/${NAME}/images/${NAME})(?:/${NAME})*/[a-zA-Z0-9][\w.-]*\.(?:png|wav|ogg|mp3|m4a|mp4)$`)
export const isMedia = (path: string) => MEDIA.test(path) && !path.includes('..')

/** Chuỗi trỏ tới một file hình, tiếng trong kho. */
const looksLikeFile = (s: string) => /^(?:episodes|library|channels)\/[^\s]+\.\w{3,4}$/.test(s)
/** Mọi file mà một tài liệu nhắc tới. */
export function filesIn(value: unknown, found = new Set<string>()): Set<string> {
  if (typeof value === 'string') { if (looksLikeFile(value)) found.add(value) }
  else if (value && typeof value === 'object') for (const x of Object.values(value)) filesIn(x, found)
  return found
}
/** Đổi đường dẫn file ở mọi chỗ trong một tài liệu. */
export function moveFiles<T>(value: T, to: Map<string, string>): T {
  if (typeof value === 'string') return (to.get(value) ?? value) as T
  if (Array.isArray(value)) return value.map((x) => moveFiles(x, to)) as T
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, x]) => [k, moveFiles(x, to)])) as T
  return value
}
