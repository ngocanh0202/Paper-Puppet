import { existsSync } from 'node:fs'
import { rm, rmdir } from 'node:fs/promises'
import { dirname, extname } from 'node:path'
import type { ZodType, infer as Infer } from 'zod'
import type { Episode, Research, Script, Shorts, StoryReviews, Storyboard } from '../../shared/episode.ts'
import type { VideoChangesSchema } from '../../shared/changes.ts'
import { nameKey } from '../../shared/names.ts'
import { OwnGesturesSchema } from '../../shared/paper/gesture.ts'
import { OwnTurnsSchema } from '../../shared/paper/turn.ts'
import type { Render } from '../../shared/render.ts'
import type { Character, LibraryItem, StyleSet } from '../../shared/schema.ts'
import { SoundsSchema } from '../../shared/sound.ts'
import type { ReceivePlan, Received } from '../../shared/transfer.ts'
import { mutate } from '../assets.ts'
import { DEFAULT_CHANNEL } from '../channel.ts'
import { InvalidError } from '../errors.ts'
import { beatBasis } from '../script.ts'
import { shortBasis } from '../shorts.ts'
import { ConflictError } from '../store.ts'
import { approvalBasis, linesBasis } from '../storyboard.ts'
import { reviewBasis } from '../storyReview.ts'
import { filesIn, moveFiles } from './format.ts'
import { match, type Fate, type Match, type ReceiveServices } from './match.ts'
import { mapBoard, mapEpisode, mapNotes, mapPublish, mapRender, mapScript, mapTimeline, mapVoice } from './names.ts'
import { sha256 } from './pack.ts'
import { checkSpace, type Opened } from './unpack.ts'

type VideoChanges = Infer<typeof VideoChangesSchema>
const channel = DEFAULT_CHANNEL.slug

/** Đổi tên trong lời làm lệch dấu duyệt. Ý nào trước khi đổi còn khớp thì đóng dấu lại; ý đã cũ thì để là cũ. */
function keepScript(old: Script, now: Script, research: Research): Script {
  now.beats.forEach((beat, i) => { if (old.beats[i]!.approvedBasis === beatBasis(old.beats[i]!, research)) beat.approvedBasis = beatBasis(beat, research) })
  return now
}
function keepBoard(old: Storyboard, now: Storyboard, before: Script | undefined, after: Script | undefined): Storyboard {
  for (const [id, entry] of Object.entries(now.beats)) {
    const was = old.beats[id]!
    const lines = before?.beats.find((b) => b.id === id)
    const approved = was.approvedBasis !== undefined && was.approvedBasis === approvalBasis(was)
    if (lines && was.basis === linesBasis(lines)) entry.basis = linesBasis(after!.beats.find((b) => b.id === id)!)
    if (approved) entry.approvedBasis = approvalBasis(entry)
  }
  return now
}
function keepShorts(doc: Shorts, before: Script | undefined, after: Script | undefined): Shorts {
  const pick = (script: Script | undefined, ids: string[]) => (script?.beats ?? []).flatMap((b) => b.lines).filter((l) => ids.includes(l.id))
  return { ...doc, shorts: doc.shorts.map((s) => (s.approvedBasis === shortBasis(s.title, pick(before, s.lineIds)) ? { ...s, approvedBasis: shortBasis(s.title, pick(after, s.lineIds)) } : s)) }
}
const keepReviews = (doc: StoryReviews, before: Script | undefined, after: Script | undefined): StoryReviews => {
  const [was, now] = [reviewBasis(before ?? null), reviewBasis(after ?? null)]
  return { ...doc, reviews: doc.reviews.map((r) => (r.basis === was ? { ...r, basis: now } : r)) }
}

/** Số phiên bản style ở máy gửi thành số ở máy này. Hình thuộc style không gửi kèm thì để trống. */
function restyle<T extends Character | LibraryItem>(doc: T, styles: Match['styles']): T {
  const at = (v: number) => styles.get(v)!.version
  const walk = (x: any): any => Array.isArray(x) ? x.map(walk) : x && typeof x === 'object'
    ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, k === 'recipe' ? v : k === 'styleVersion' ? (typeof v === 'number' ? styles.get(v)?.version ?? null : v) : walk(v)])) : x
  return { ...walk(doc), channel, styleVersion: at(doc.styleVersion), ...('previousStyle' in doc && doc.previousStyle !== undefined && { previousStyle: at(doc.previousStyle) }) }
}

/** Máy gửi đã bỏ những phần này. Gói nào còn là gói làm giả: đường dẫn lạ bấm vào là mở, lời chủ kênh thì không phải của người ở đây. */
const local = ({ folder, savedTo, saveError, ...render }: Render): Render => render
const unsaid = (doc: VideoChanges): VideoChanges => ({ ...doc, changes: doc.changes.map(({ said, ...c }) => c) })

/** Mọi tài liệu sẽ ghi, đã đổi tên, theo đúng thứ tự ghi. `episode.json` nằm cuối vì có nó thì tập mới hiện ra. */
function adapt({ docs, manifest }: Opened, m: Match): Map<string, any> {
  const out = new Map<string, any>()
  const from = `episodes/${manifest.slug}/`
  const to = `episodes/${m.slug}/`
  for (const [, s] of [...docs].filter(([p]) => p.startsWith('channels/'))) {
    const style = m.styles.get((s as StyleSet).version)
    if (style?.isNew) out.set(`channels/${channel}/styles/v${style.version}.json`, { ...s, version: style.version })
  }
  const list = (key: 'sounds' | 'turns' | 'gestures') => {
    const added = ((docs.get(`library/${key}.json`)?.[key] ?? []) as { id: string }[]).filter((x) => m[key].get(x.id)!.state !== 'reused').map((x) => ({ ...x, id: m[key].get(x.id)!.slug }))
    if (added.length) out.set(`library/${key}.json`, { rev: 0, [key]: added })
  }
  ;(['sounds', 'turns', 'gestures'] as const).forEach(list)
  for (const [path, doc] of docs) {
    const [root, kind, slug] = path.split('/')
    if (root !== 'library' || !slug) continue
    const fate = kind === 'characters' ? m.characters.get(doc.slug)! : m[kind === 'backgrounds' ? 'background' : 'prop'].get(nameKey(doc.name))!
    if (fate.state !== 'reused') out.set(`library/${kind}/${fate.slug}/${path.split('/').at(-1)}`, { ...restyle(doc, m.styles), slug: fate.slug, name: fate.name })
  }
  const get = <T>(name: string) => docs.get(from + name) as T | undefined
  const research = get<Research>('research.json') ?? { rev: 0, sources: [], facts: [], angles: [] }
  const before = get<Script>('script.json')
  const script = (s: Script) => keepScript(s, mapScript(s, m.names), research)
  const after = before && script(before)
  for (const [path, doc] of docs) {
    if (!path.startsWith(from) || path === `${from}episode.json`) continue
    const name = path.slice(from.length)
    const next = name === 'script.json' ? after : /^versions\/script-/.test(name) ? script(doc) : name === 'storyboard.json' ? keepBoard(doc, mapBoard(doc, m.names), before, after)
      : /^(versions\/timeline-\d+|timeline)\.json$/.test(name) ? mapTimeline(doc, m.names) : name === 'shorts.json' ? keepShorts(doc, before, after) : name === 'story-review.json' ? keepReviews(doc, before, after)
        : name === 'voice.json' ? mapVoice(doc, m.names) : name === 'publish.json' ? mapPublish(doc, m.names) : name === 'video-notes.json' ? mapNotes(doc, m.names) : name.startsWith('renders/') ? local(mapRender(doc, m.names)) : name === 'changes.json' ? unsaid(doc) : doc
    out.set(to + name, next)
  }
  out.set(`${to}episode.json`, { ...mapEpisode(get<Episode>('episode.json')!, m.names), slug: m.slug, title: m.title, channel })
  return out
}

/** File nào trong gói nằm ở đâu trong kho. File y hệt đã có thì dùng lại, trùng tên mà khác thì đặt tên khác. */
async function placeFiles({ store }: ReceiveServices, opened: Opened, m: Match, docs: Map<string, any>) {
  const moved = new Map<string, string>()
  const fresh: { path: string; from: string }[] = []
  const taken = new Set<string>()
  const folder = (path: string): string => {
    const [root, a, b, ...rest] = path.split('/') as [string, string, string, ...string[]]
    if (root === 'episodes') return [root, m.slug, b, ...rest].join('/')
    if (root === 'channels') return [root, channel, b, ...rest].join('/')
    if (a === 'sounds') return `library/sounds/${m.sounds.get(b.slice(0, -extname(b).length))?.slug ?? b.slice(0, -extname(b).length)}${extname(b)}`
    const fates: Iterable<Fate> = a === 'characters' ? [m.characters.get(b)].flatMap((f) => f ?? []) : itemFate(opened, m, a, b)
    return [root, a, [...fates][0]?.slug ?? b, ...rest].join('/')
  }
  for (const path of filesIn([...docs.values()])) {
    const wanted = folder(path)
    const end = extname(wanted)
    for (let n = 1; ; n++) {
      const to = n === 1 ? wanted : `${wanted.slice(0, -end.length)}-${n}${end}`
      if (taken.has(to.toLowerCase())) continue
      if (existsSync(store.mediaPath(to))) {
        if (await sha256(store.mediaPath(to)) !== opened.sha(path)) continue
      } else fresh.push({ path: to, from: opened.file(path) })
      taken.add(to.toLowerCase())
      moved.set(path, to)
      break
    }
  }
  return { moved, fresh }
}
const itemFate = ({ docs }: Opened, m: Match, folder: string, slug: string): Fate[] => {
  const doc = docs.get(`library/${folder}/${slug}/item.json`) as LibraryItem | undefined
  const fate = doc && m[doc.kind].get(nameKey(doc.name))
  return fate ? [fate] : []
}

const pictures = (m: Match) => [m.characters, m.background, m.prop].flatMap((x) => [...x.values()])

/** Nhận gói này thì kho sẽ thêm gì, dùng lại gì. Chưa ghi gì. */
export async function planReceive(services: ReceiveServices, opened: Opened): Promise<ReceivePlan> {
  const m = await match(services, opened)
  return {
    title: m.title, bytes: opened.bytes, notes: m.notes,
    counts: { characters: m.characters.size, backgrounds: m.background.size, props: m.prop.size, sounds: m.sounds.size, renders: [...opened.docs.keys()].filter((p) => /\/renders\//.test(p)).length },
    reused: pictures(m).filter((f) => f.state === 'reused').map((f) => f.name),
    renamed: pictures(m).filter((f) => f.state === 'renamed').map((f) => ({ from: f.from, name: f.name })),
  }
}

/** Ghi tập vào kho. Hỏng giữa chừng thì gỡ đúng những gì lần này vừa thêm. */
export async function receive(services: ReceiveServices, opened: Opened): Promise<Received> {
  const { store } = services
  const m = await match(services, opened)
  const docs = adapt(opened, m)
  const { moved, fresh } = await placeFiles(services, opened, m, docs)
  await checkSpace(dirname(store.mediaPath('episodes')), opened.bytes)
  const undo: (() => Promise<unknown>)[] = []
  /** Ghi hỏng vẫn có thể để lại thư mục trống, nên hẹn dọn thư mục trước; còn file thì chỉ gỡ khi chính lần này đã ghi. */
  const add = async (path: string, write: () => Promise<unknown>) => {
    undo.push(async () => {
      // rmdir chỉ xóa được thư mục trống, nên thư mục đang có gì thì vẫn nguyên.
      for (let dir = dirname(path); dir.split('/').length > 1; dir = dirname(dir)) await rmdir(store.mediaPath(dir)).catch(() => {})
    })
    await write()
    undo.push(() => rm(store.mediaPath(path), { force: true, maxRetries: 5 }))
  }
  const join = async <K extends string>(path: string, key: K, schema: ZodType<any>, items: { id: string }[]) => {
    await mutate(store, path, schema, (doc) => {
      if (items.some((x) => doc[key].some((y: { id: string }) => y.id === x.id))) throw new ConflictError()
      doc[key].push(...items)
    }, { rev: 0, [key]: [] })
    undo.push(() => mutate(store, path, schema, (doc) => void (doc[key] = doc[key].filter((y: { id: string }) => !items.some((x) => x.id === y.id)))))
  }
  const shared: Record<string, [string, ZodType<any>]> = { 'library/sounds.json': ['sounds', SoundsSchema], 'library/turns.json': ['turns', OwnTurnsSchema], 'library/gestures.json': ['gestures', OwnGesturesSchema] }
  try {
    for (const { path, from } of fresh) await add(path, () => store.place(path, from))
    for (const [path, raw] of docs) {
      const doc = moveFiles(raw, moved)
      if (shared[path]) await join(path, ...shared[path], doc[shared[path][0]])
      else await add(path, () => store.create(path, doc))
    }
  } catch (e) {
    for (const back of undo.reverse()) await back().catch((x) => console.error(x))
    if (e instanceof ConflictError || (e as NodeJS.ErrnoException).code === 'EEXIST') throw new InvalidError('Kho vừa thay đổi trong lúc nhận nên app chưa ghi gì. Hãy bấm Nhận lại')
    if ((e as NodeJS.ErrnoException).code === 'ENOSPC') throw new InvalidError('Đĩa đầy giữa chừng nên app đã gỡ phần vừa ghi. Dọn bớt chỗ rồi nhận lại')
    throw e
  }

  // Đường dẫn hình và số liệu ở máy này khác máy gửi, nên dấu "còn mới" phải tính lại sau khi mọi thứ đã vào chỗ.
  const notes = [...m.notes]
  try {
    // Người dẫn chuyện ở đây khác bên gửi thì video cũ không còn đúng hình nữa: để nó hiện là đã cũ.
    if (opened.manifest.timelineFresh && !m.teller?.size) await services.timeline.settle(m.slug)
    if (!m.teller) await services.renders.settle(m.slug, opened.manifest.freshRenders.filter((id) => docs.has(`episodes/${m.slug}/renders/${id}.json`)))
  } catch (e) {
    console.error(e)
    notes.push('Tập đã nhận đủ, nhưng video có thể hiện là đã cũ dù không đổi gì')
  }
  return { slug: m.slug, title: m.title, notes, ...(await styleOf(services, m, opened)) }
}

/** Style mà phần lớn hình của tập thuộc về, nếu kênh ở máy này đang chốt style khác. */
async function styleOf({ styles }: ReceiveServices, m: Match, { docs }: Opened): Promise<Pick<Received, 'style'>> {
  const count = new Map<number, number>()
  for (const [path, doc] of docs) if (/^library\/(characters|backgrounds|props)\//.test(path)) {
    const used = 'previous' in doc && doc.previous ? doc.previous.styleVersion : doc.styleVersion
    count.set(used, (count.get(used) ?? 0) + 1)
  }
  const top = [...count].sort((a, b) => b[1] - a[1])[0]?.[0]
  const style = top === undefined ? undefined : m.styles.get(top)
  return style && (await styles.channel(channel)).activeStyle !== style.version ? { style: { version: style.version, name: style.name } } : {}
}
