import { NARRATOR, type Episode } from '../../shared/episode.ts'
import { baseName, nameKey } from '../../shared/names.ts'
import { GESTURE_PREFIX, OwnGesturesSchema, readGesture, type OwnGesture } from '../../shared/paper/gesture.ts'
import type { PersonRecipe } from '../../shared/paper/person.ts'
import { OwnTurnsSchema, TURN_PREFIX, readTurn, type OwnTurn } from '../../shared/paper/turn.ts'
import type { Character, ImageAsset, LibraryItem, StyleSet } from '../../shared/schema.ts'
import { sizeOfCharacter, sizeOfProp } from '../../shared/size.ts'
import { isSteps, type Sound } from '../../shared/sound.ts'
import { approvedInUse } from '../../shared/takes.ts'
import { DEFAULT_CHANNEL } from '../channel.ts'
import { isOwn } from '../library.ts'
import { hash, newId } from '../script.ts'
import type { Services } from '../services.ts'
import { slugify, uniqueSlug } from '../slug.ts'
import { mapBoard, mapPublish, mapScript, mapTimeline, type Names } from './names.ts'
import { recorder, sha256, versionsOf, type PackServices } from './pack.ts'
import type { Opened } from './unpack.ts'

export type ReceiveServices = PackServices & Pick<Services, 'sounds'>
/** Món trong gói thành món nào ở máy này. `reused`: kho có sẵn y hệt. `renamed`: kho có món cùng tên nhưng khác. */
export interface Fate { slug: string; name: string; from: string; state: 'reused' | 'added' | 'renamed' }

export interface Match {
  slug: string
  title: string
  characters: Map<string, Fate>
  /** Khóa là `nameKey` của tên trong gói. */
  background: Map<string, Fate>
  prop: Map<string, Fate>
  sounds: Map<string, Fate>
  turns: Map<string, Fate>
  gestures: Map<string, Fate>
  /** Phiên bản style trong gói thành phiên bản nào ở đây, chỉ gồm những cái cần tới. */
  styles: Map<number, { version: number; name: string; isNew: boolean }>
  notes: string[]
  /** Có khi người dẫn chuyện ở đây khác bên gửi. `size`: khác cả chiều cao, nên chỗ đứng cũng khác. */
  teller?: { size: boolean }
  names: Names
}

function freeName(name: string, taken: Set<string>): string {
  const base = baseName(name)
  for (let n = 2; ; n++) if (!taken.has(nameKey(`${base} (${n})`))) return `${base} (${n})`
}
const sorted = (value: unknown): unknown => Array.isArray(value) ? value.map(sorted)
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, sorted(x)])) : value
const keyOf = (value: unknown) => hash(sorted(value))

type Sha = (path: string) => Promise<string | null>
const styleKey = async (s: StyleSet, sha: Sha) => keyOf([
  s.name, s.prompt, s.palette, s.lineWeight, s.headBodyRatio, s.workflows, await Promise.all(s.refs.map(sha)),
  await Promise.all(Object.entries(s.samples).sort(([a], [b]) => (a < b ? -1 : 1)).map(async ([name, a]) => [name, await sha(a.file), a.recipe])),
])
type StyleKeys = (version: number) => string | undefined
/** Khác nhau ở đây là khác nhau trong video. Chỉ so biểu cảm trong `faces`. */
async function characterKey(c: Character, faces: string[], sha: Sha, styles: StyleKeys): Promise<string> {
  const base = c.options.find((o) => o.id === (c.previous?.baseId ?? c.baseId))
  if (!base) return keyOf(['chưa có hình', c.description])
  const takes = approvedInUse(c)
  const picture = (a?: ImageAsset) => (a ? sha(a.cutoutFile ?? a.file) : null)
  return keyOf([await picture(base), base.recipe, c.previous?.faceBox ?? c.faceBox, sizeOfCharacter({ ...c, baseId: base.id }), styles((c.previous ?? c).styleVersion),
    await Promise.all(faces.map(async (name) => [name, takes[name] && [await picture(takes[name].closed), await picture(takes[name].open), takes[name].faceBox]]))])
}
async function itemKey(x: LibraryItem, sha: Sha, styles: StyleKeys): Promise<string> {
  const used = x.options.find((o) => o.status === 'approved')
  if (!used) return keyOf(['chưa có hình', x.description])
  return keyOf([await sha(used.cutoutFile ?? used.file), used.recipe, x.kind === 'prop' ? sizeOfProp(baseName(x.name), x) : null, isOwn(x) ? null : styles(used.styleVersion ?? x.styleVersion)])
}

/** Tập này cần những biểu cảm nào của ai, tính cả hoàn tác, bản cũ và ảnh bìa. */
function facesUsed(docs: Iterable<unknown>): Map<string, Set<string>> {
  const used = new Map<string, Set<string>>()
  const add = (who: unknown, face: unknown) => { if (typeof who === 'string' && typeof face === 'string') used.set(who, (used.get(who) ?? new Set()).add(face)) }
  const walk = (x: any): void => {
    if (!x || typeof x !== 'object') return
    if (x.expression) add(x.character ?? (x.track === 'actor' ? x.ref : undefined), x.expression)
    if (x.parts && x.scene?.clips) for (const c of x.scene.clips) if (c.track === 'actor') add(c.ref, x.parts[c.id]?.expression)
    Object.values(x).forEach(walk)
  }
  for (const doc of docs) walk(doc)
  return used
}

/** So mọi thứ trong gói với cả kho. Chưa ghi gì. */
export async function match(services: ReceiveServices, opened: Opened): Promise<Match> {
  const { store } = services
  const { docs, manifest } = opened
  const wanted = (docs.get(`episodes/${manifest.slug}/episode.json`) as Episode).title
  const under = <T>(head: string) => [...docs].filter(([p]) => p.startsWith(head)).map(([, d]) => d as T)
  const episodeDocs = [...docs].filter(([p]) => p.startsWith('episodes/'))
  const { used, names: noting } = recorder()
  for (const [path, doc] of episodeDocs) {
    if (/\/script(-\d+)?\.json$/.test(path)) mapScript(doc, noting)
    else if (path.endsWith('/storyboard.json')) mapBoard(doc, noting)
    else if (/\/timeline(-\d+)?\.json$/.test(path)) mapTimeline(doc, noting)
    else if (path.endsWith('/publish.json')) mapPublish(doc, noting)
  }
  const theirSha: Sha = async (p) => opened.sha(p)
  const known = new Map<string, Promise<string | null>>()
  const mySha: Sha = (p) => { if (!known.has(p)) known.set(p, sha256(store.mediaPath(p)).catch(() => null)); return known.get(p)! }

  const myStyles = await services.styles.locked(DEFAULT_CHANNEL.slug)
  const theirStyles = under<StyleSet>('channels/')
  const keysOf = async (list: StyleSet[], sha: Sha) => new Map(await Promise.all(list.map(async (s) => [s.version, await styleKey(s, sha)] as const)))
  const [mine, theirs] = await Promise.all([keysOf(myStyles, mySha), keysOf(theirStyles, theirSha)])

  /** `claimed`: một món ở đây chỉ thay cho một món trong gói, để hai món không nhập làm một. */
  const settle = async <T extends { slug: string; name: string }>(list: T[], here: T[], keep: { slugs: string[]; names: Iterable<string>; bySlug: boolean }, keys: { theirs(x: T): Promise<string>; mine(x: T, like: T): Promise<string> }) => {
    const fates = new Map<string, Fate>()
    const claimed = new Set<string>()
    const slugs = new Set(keep.slugs)
    const titles = new Set(here.map((x) => nameKey(x.name)))
    const spoken = new Set([...keep.names, ...list.map((x) => x.name)].map(nameKey))
    for (const x of list) {
      const id = keep.bySlug ? x.slug : nameKey(x.name)
      const key = await keys.theirs(x)
      const alike = here.filter((h) => nameKey(baseName(h.name)) === nameKey(baseName(x.name)) && !claimed.has(h.slug)).sort((a, b) => Number(b.slug === x.slug) - Number(a.slug === x.slug))
      let same: T | undefined
      for (const h of alike) if (!same && (await keys.mine(h, x)) === key) same = h
      if (same) {
        claimed.add(same.slug)
        fates.set(id, { slug: same.slug, name: same.name, from: x.name, state: 'reused' })
        continue
      }
      const free = !slugs.has(x.slug) && !titles.has(nameKey(x.name))
      const name = free ? x.name : freeName(x.name, new Set([...titles, ...spoken]))
      const slug = free ? x.slug : uniqueSlug(slugify(baseName(x.name)), [...slugs, ...list.map((o) => o.slug), ...(keep.bySlug ? keep.names : [])])
      slugs.add(slug)
      titles.add(nameKey(name))
      fates.set(id, { slug, name, from: x.name, state: free ? 'added' : 'renamed' })
    }
    return fates
  }

  const faces = facesUsed(episodeDocs.map(([, d]) => d))
  const facesOf = (c: Character) => [...(faces.get(c.slug) ?? [])].filter((name) => approvedInUse(c)[name]).sort()
  const notes: string[] = []
  const myCharacters = await Promise.all((await services.characters.list()).map(async (c) => {
    // Gói luôn kèm hình nhìn từ bên mới nhất của món tự vẽ, nên nhân vật ở đây cũng phải lấy bản mới nhất rồi mới so.
    const dress = async (a: ImageAsset): Promise<ImageAsset> => (a.recipe?.own ? { ...a, recipe: { ...(await services.turns.dressed(a.recipe as unknown as PersonRecipe)) } } : a)
    return { ...c, options: await Promise.all(c.options.map(dress)) }
  }))
  const theirCharacters = under<Character>('library/characters/')
  const characters = await settle(theirCharacters.filter((c) => c.slug !== NARRATOR), myCharacters, { slugs: await store.list('library/characters'), names: used.character, bySlug: true }, {
    theirs: (c) => characterKey(c, facesOf(c), theirSha, (v) => theirs.get(v)), mine: (c, like) => characterKey(c, facesOf(like), mySha, (v) => mine.get(v)),
  })
  let differs: Match['teller']
  const teller = theirCharacters.find((c) => c.slug === NARRATOR)
  if (teller) {
    const has = myCharacters.find((c) => c.slug === NARRATOR)
    characters.set(NARRATOR, { slug: NARRATOR, name: (has ?? teller).name, from: teller.name, state: has ? 'reused' : 'added' })
    if (has && await characterKey(has, facesOf(teller), mySha, (v) => mine.get(v)) !== await characterKey(teller, facesOf(teller), theirSha, (v) => theirs.get(v))) {
      notes.push(`Người dẫn chuyện "${has.name}" ở máy này khác máy gửi. App giữ hình của máy này, nên muốn video khớp thì xuất lại`)
      differs = { size: sizeOfCharacter(has) !== sizeOfCharacter(teller) }
    }
  }
  const items = async (kind: 'background' | 'prop') => settle(under<LibraryItem>(`library/${kind}s/`), await services.library.list(kind), { slugs: await store.list(`library/${kind}s`), names: used[kind], bySlug: false }, {
    theirs: (x) => itemKey(x, theirSha, (v) => theirs.get(v)), mine: (x) => itemKey(x, mySha, (v) => mine.get(v)),
  })
  const [background, prop] = [await items('background'), await items('prop')]

  const sounds = new Map<string, Fate>()
  const mySounds = await services.sounds.all()
  for (const s of (docs.get('library/sounds.json')?.sounds ?? []) as Sound[]) {
    const twin = mySounds.find((m) => m.id === s.id)
    const alike = async (m: Sound) => isSteps(m) === isSteps(s) && (await mySha(m.file)) === opened.sha(s.file)
    let same = twin && (s.id.startsWith('pack-') || await alike(twin)) ? twin : undefined
    for (const m of mySounds) if (!same && await alike(m)) same = m
    sounds.set(s.id, { slug: same?.id ?? (twin ? newId() : s.id), name: (same ?? s).name, from: s.name, state: same ? 'reused' : 'added' })
  }
  const moves = <T extends { id: string; name: string }>(list: T[], here: T[], prefix: string, content: (x: T) => unknown) => {
    const taken = [...here, ...list].map((x) => x.id.slice(prefix.length))
    return new Map(list.map((x): [string, Fate] => {
      const twin = here.find((h) => h.id === x.id)
      const same = [twin, ...here].find((h) => h && keyOf(content(h)) === keyOf(content(x)))
      const id = same?.id ?? (twin ? prefix + uniqueSlug(x.name, taken) : x.id)
      taken.push(id.slice(prefix.length))
      return [x.id, { slug: id, name: x.name, from: x.name, state: same ? 'reused' : 'added' }]
    }))
  }
  const turns = moves((docs.get('library/turns.json')?.turns ?? []) as OwnTurn[], (await store.read('library/turns.json', OwnTurnsSchema))?.turns ?? [], TURN_PREFIX, (t) => [readTurn(t), t.status])
  const gestures = moves((docs.get('library/gestures.json')?.gestures ?? []) as OwnGesture[], (await store.read('library/gestures.json', OwnGesturesSchema))?.gestures ?? [], GESTURE_PREFIX, (g) => [readGesture(g), g.status])

  // Chỉ mang về style của những món thật sự được thêm.
  const needed = new Set([
    ...theirCharacters.filter((c) => characters.get(c.slug)!.state !== 'reused').flatMap(versionsOf),
    ...under<LibraryItem>('library/backgrounds/').filter((x) => background.get(nameKey(x.name))!.state !== 'reused').flatMap(versionsOf),
    ...under<LibraryItem>('library/props/').filter((x) => prop.get(nameKey(x.name))!.state !== 'reused').flatMap(versionsOf),
  ])
  const styles: Match['styles'] = new Map()
  let next = Math.max(0, ...myStyles.map((s) => s.version))
  for (const s of theirStyles.sort((a, b) => a.version - b.version)) {
    const same = myStyles.find((m) => mine.get(m.version) === theirs.get(s.version))
    if (same || needed.has(s.version)) styles.set(s.version, { version: same?.version ?? ++next, name: s.name, isNew: !same })
  }

  const episodes = await services.episodes.list()
  const titles = new Set(episodes.map((e) => nameKey(e.title)))
  const dirs = await store.list('episodes')
  const again = titles.has(nameKey(wanted))
  const byName = (fates: Map<string, Fate>) => (name: string) => { const fate = fates.get(nameKey(name)); return !fate || nameKey(fate.name) === nameKey(name) ? name : fate.name }
  const byId = (fates: Map<string, Fate>) => (id: string) => fates.get(id)?.slug ?? id
  return {
    slug: uniqueSlug(manifest.slug, dirs), title: again ? freeName(wanted, titles) : wanted,
    characters, background, prop, sounds, turns, gestures, styles, notes, teller: differs,
    names: { character: byId(characters), background: byName(background), prop: byName(prop), sound: byId(sounds), turn: byId(turns), gesture: byId(gestures) },
  }
}
