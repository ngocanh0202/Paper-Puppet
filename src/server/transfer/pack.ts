import { createHash } from 'node:crypto'
import { createReadStream, existsSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import type { ZodType } from 'zod'
import { EpisodeSchema, ResearchSchema, ScriptSchema, ShortsSchema, StoryReviewsSchema, StoryboardSchema } from '../../shared/episode.ts'
import { VideoChangesSchema } from '../../shared/changes.ts'
import { nameKey } from '../../shared/names.ts'
import { VideoNotesSchema } from '../../shared/notes.ts'
import { OwnGesturesSchema } from '../../shared/paper/gesture.ts'
import type { PersonRecipe } from '../../shared/paper/person.ts'
import { OwnTurnsSchema } from '../../shared/paper/turn.ts'
import { PublishSchema } from '../../shared/publish.ts'
import { RenderSchema } from '../../shared/render.ts'
import type { Character, LibraryItem } from '../../shared/schema.ts'
import { SoundsSchema } from '../../shared/sound.ts'
import { VoiceSchema } from '../../shared/voice.ts'
import { InvalidError } from '../errors.ts'
import type { Services } from '../services.ts'
import { VERSION } from '../settings.ts'
import { TimelineDocSchema } from '../timeline.ts'
import { writeZip } from '../zip.ts'
import { FORMAT, MANIFEST, filesIn, type Manifest } from './format.ts'
import { mapBoard, mapPublish, mapScript, mapTimeline, type Names } from './names.ts'

export type PackServices = Pick<Services, 'store' | 'episodes' | 'profiles' | 'characters' | 'library' | 'styles' | 'timeline' | 'renders' | 'turns'>

/** Ghi lại mọi tên được nhắc tới, thay vì đổi tên. */
export function recorder() {
  const used = { character: new Set<string>(), background: new Set<string>(), prop: new Set<string>(), sound: new Set<string>(), turn: new Set<string>(), gesture: new Set<string>() }
  const note = (set: Set<string>, key = (x: string) => x) => (x: string) => (set.add(key(x)), x)
  const names: Names = {
    character: note(used.character), background: note(used.background, nameKey), prop: note(used.prop, nameKey), sound: note(used.sound), turn: note(used.turn), gesture: note(used.gesture),
  }
  return { used, names }
}

/** Những phiên bản style mà một nhân vật hoặc món nhắc tới. */
export const versionsOf = (doc: Character | LibraryItem): number[] => [
  doc.styleVersion, ...('previous' in doc && doc.previous ? [doc.previous.styleVersion] : []), ...('previousStyle' in doc && doc.previousStyle !== undefined ? [doc.previousStyle] : []),
  ...[...doc.options, ...('expressions' in doc ? Object.values(doc.expressions).flat().flatMap((e) => [e.closed, e.open]) : [])].flatMap((a) => a?.styleVersion ?? []),
]

/** Gom mọi tài liệu của tập và của những thứ tập dùng. JSON đọc trước, hình và tiếng tính sau, nên không bao giờ có JSON nhắc tới file chưa kể. */
async function collect({ store, episodes, profiles, characters, library, styles, turns: turning }: PackServices, slug: string, withRenders: boolean) {
  const docs = new Map<string, object>()
  const { names, used } = recorder()
  const at = (rest: string) => `episodes/${slug}/${rest}`
  const take = async <T extends object>(path: string, schema: ZodType<T>, clean = (x: T): T => x) => {
    const doc = await store.read(path, schema)
    if (doc) docs.set(path, clean(doc))
    return doc
  }
  const episode = await episodes.get(slug)
  const { host = null, secondsPerWord, pauseSeconds } = await profiles.of(episode)
  docs.set(at('episode.json'), EpisodeSchema.parse({ ...episode, made: { host, secondsPerWord, pauseSeconds } }))
  await take(at('research.json'), ResearchSchema)
  await take(at('voice.json'), VoiceSchema)
  await take(at('shorts.json'), ShortsSchema)
  await take(at('story-review.json'), StoryReviewsSchema)
  await take(at('video-notes.json'), VideoNotesSchema)
  // Câu chủ kênh nói để cho phép là lời riêng, đi ra ngoài thì không lấy lại được.
  await take(at('changes.json'), VideoChangesSchema, (doc) => ({ ...doc, changes: doc.changes.map(({ said, ...c }) => c) }))
  const [script, board, timeline, publish] = [await take(at('script.json'), ScriptSchema), await take(at('storyboard.json'), StoryboardSchema), await take(at('timeline.json'), TimelineDocSchema), await take(at('publish.json'), PublishSchema)]
  if (script) mapScript(script, names)
  if (board) mapBoard(board, names)
  if (timeline) mapTimeline(timeline, names)
  if (publish) mapPublish(publish, names)
  for (const file of await store.list(at('versions'))) {
    if (/^script-\d+\.json$/.test(file)) mapScript((await take(at(`versions/${file}`), ScriptSchema))!, names)
    if (/^timeline-\d+\.json$/.test(file)) mapTimeline((await take(at(`versions/${file}`), TimelineDocSchema))!, names)
  }
  const renders: string[] = []
  for (const file of (await store.list(at('renders'))).filter((f) => f.endsWith('.json'))) {
    const render = await store.read(at(`renders/${file}`), RenderSchema)
    if (render?.state !== 'done' || !render.file || !existsSync(store.mediaPath(render.file))) continue
    renders.push(render.file)
    // Nơi lưu là đường dẫn trên máy này, thường có cả tên người dùng Windows.
    const { folder, savedTo, saveError, ...rest } = render
    if (withRenders) docs.set(at(`renders/${file}`), rest)
  }

  const versions = new Set<number>()
  const channel = episode.channel
  for (const c of await characters.list()) {
    if (!used.character.has(c.slug)) continue
    // Hình nhìn từ bên của món tự vẽ có thể được thêm về sau, và chỉ nằm trong kho của máy này.
    for (const a of [...c.options, ...Object.values(c.expressions).flat().flatMap((e) => [e.closed, e.open])]) if (a?.recipe?.own) a.recipe = { ...(await turning.dressed(a.recipe as unknown as PersonRecipe)) }
    docs.set(`library/characters/${c.slug}/character.json`, c)
    versionsOf(c).forEach((v) => versions.add(v))
  }
  for (const [kind, folder] of [['background', 'backgrounds'], ['prop', 'props']] as const) for (const x of await library.list(kind)) {
    if (!used[kind].has(nameKey(x.name))) continue
    docs.set(`library/${folder}/${x.slug}/item.json`, x)
    versionsOf(x).forEach((v) => versions.add(v))
  }
  for (const s of await styles.locked(channel)) if (versions.has(s.version)) docs.set(`channels/${channel}/styles/v${s.version}.json`, s)
  const sounds = (await store.read('library/sounds.json', SoundsSchema))?.sounds.filter((s) => used.sound.has(s.id)) ?? []
  const turns = (await store.read('library/turns.json', OwnTurnsSchema))?.turns.filter((t) => used.turn.has(t.id)) ?? []
  const gestures = (await store.read('library/gestures.json', OwnGesturesSchema))?.gestures.filter((g) => used.gesture.has(g.id)) ?? []
  if (sounds.length) docs.set('library/sounds.json', { rev: 0, sounds })
  if (turns.length) docs.set('library/turns.json', { rev: 0, turns })
  if (gestures.length) docs.set('library/gestures.json', { rev: 0, gestures })
  return { episode, docs, media: [...filesIn([...docs.values()])].sort(), renders, hasTimeline: timeline !== null }
}

export async function sha256(file: string): Promise<string> {
  const hash = createHash('sha256')
  await pipeline(createReadStream(file), hash)
  return hash.digest('hex')
}

const sizeOf = async (path: string) => (await stat(path).catch(() => { throw new InvalidError(`Tập này nhắc tới file "${path}" nhưng file không còn. Lấy lại file đó từ bản sao lưu rồi thử lại`) })).size

/** Tập nặng bao nhiêu, và riêng video đã xuất nặng bao nhiêu. */
export async function measure(services: PackServices, slug: string): Promise<{ bytes: number; renders: { count: number; bytes: number } }> {
  const { docs, media, renders } = await collect(services, slug, false)
  const sum = async (files: string[]) => (await Promise.all(files.map((f) => sizeOf(services.store.mediaPath(f))))).reduce((a, b) => a + b, 0)
  const texts = [...docs.values()].reduce((n, d) => n + Buffer.byteLength(JSON.stringify(d)), 0)
  return { bytes: texts + await sum(media), renders: { count: renders.length, bytes: await sum(renders) } }
}

/** Gói trọn một tập vào file `to`. */
export async function packEpisode(services: PackServices, slug: string, { renders, to }: { renders: boolean; to: string }): Promise<{ file: string; bytes: number; manifest: Manifest }> {
  const { store } = services
  const { episode, docs, media, hasTimeline } = await collect(services, slug, renders)
  const [view, made] = await Promise.all([hasTimeline ? services.timeline.get(slug) : null, renders ? services.renders.list(slug) : []])
  const files: Manifest['files'] = []
  const texts: [string, Buffer][] = [...docs].map(([path, doc]) => [path, Buffer.from(JSON.stringify(doc))])
  for (const [path, data] of texts) files.push({ path, size: data.length, sha256: createHash('sha256').update(data).digest('hex') })
  for (const path of media) files.push({ path, size: await sizeOf(store.mediaPath(path)), sha256: await sha256(store.mediaPath(path)) })
  const manifest: Manifest = {
    format: FORMAT, app: VERSION, title: episode.title, slug, timelineFresh: view !== null && !view.stale,
    freshRenders: made.filter((r) => r.state === 'done' && !r.outdated).map((r) => r.id), files,
  }
  await writeZip(to, [[MANIFEST, Buffer.from(JSON.stringify(manifest))], ...texts.map(([path, data]): [string, Buffer] => [`data/${path}`, data])], media.map((path) => [`data/${path}`, store.mediaPath(path)]))
  return { file: to, bytes: (await stat(to)).size, manifest }
}
