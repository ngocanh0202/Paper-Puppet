import { personOf, standIn } from './cast.ts'
import type { BeatView, Scene, ScriptView } from './episode.ts'
import { isAct, isPast, isStrike, isTransition } from './fx.ts'
import { nameKey, voices } from './names.ts'
import { STILL } from './paper/gesture.ts'
import { sameProp } from './seats.ts'
import { SHOT_SIZES } from './shot.ts'

/** Khung ngắn hơn mức này thì mắt chưa kịp nhìn. */
const SHORTEST = 0.8
/** Cảnh nghỉ thêm chừng này sau câu cuối. */
const TAIL = 0.3
/** Từ bấy nhiêu cảnh liền cùng cỡ thì xem chán. */
const SAME = 4
/** Từ bấy nhiêu cảnh liền không ai làm gì thì giống đọc truyện trước phông nền. */
const IDLE = 4
/** Từ bấy nhiêu cảnh đối thoại liền mà người nghe trơ ra thì như nói với tượng. */
const DEAF = 4
/** Kéo ra để lộ: mỗi tập nhiều nhất bấy nhiêu lần. */
const PULLS = 3
/** Chữ chỉ việc tay chân hoặc đồ vật mà người xem chờ được thấy. Chữ nhiều nghĩa như "đào", "kéo" thì không ghi. */
const DEED = new RegExp(`(?<!\\p{L})(?:${['rơi (?:xuống|trúng|vào|ra)', 'nhảy (?:ra|lên|xuống)', 'mọc lên', 'nổi lên', 'vẫy tay', 'vung tay', 'đưa đây', 'đưa cho', 'trao cho', 'cầm lấy', 'giật lấy', 'nhặt', 'bê', 'khiêng', 'vác', 'ôm', 'xách', 'quét', 'bóc', 'rót', 'gõ cửa', 'giẫm', 'ném', 'quăng', 'vớt', 'hái'].join('|')})(?!\\p{L})`, 'iu')
/** Dáng chỉ để ở yên trong cảnh, chưa phải là làm gì. */
const RESTING = new Set<string | undefined>([undefined, 'dung', 'ngoi', 'nam'])

export const STAGING_KINDS = {
  short: 'Khung hình chưa tới 0,8 giây, chỉ kịp chớp. Bỏ bớt một chỗ cắt, hoặc cắt ở câu khác',
  unseen: 'Người đang nói không có trong hình. Cho họ vào cảnh, hoặc cố ý để tiếng vọng từ ngoài thì thôi',
  same: 'Nhiều cảnh liền nhau cùng một cỡ khung mà không đổi lần nào. Xen toàn cảnh, cận cảnh hoặc thêm cuts',
  twins: 'Hai bản hình của cùng một người đứng chung một cảnh. Giữ lại một',
  swap: 'Một người bỗng đổi sang bản hình khác ngay tại chỗ. Thêm chuyển cảnh, hoặc dùng lại đúng bản cũ',
  bandage: 'Người đã dán băng gạc, ở cảnh này lại không thấy băng. Dán lại bằng fx bang-gac ở mọi cảnh sau đó, trừ khi vết thương đã lành hoặc chuyện đang lùi về trước',
  idle: 'Nhiều cảnh liền nhau mọi người chỉ đứng, ngồi nói chuyện. Cho ai đó cầm, đưa, nhặt, né một thứ, hoặc đi lại, ở ít nhất một cảnh',
  unused: 'Đạo cụ có trong hình mà cả tập không ai đụng tới. Cho ai đó cầm, dùng nó, hoặc bỏ đi, hoặc vẽ luôn vào nền',
  deaf: 'Nhiều cảnh đối thoại liền nhau mà người nghe không phản ứng gì. Cho ai đó gật, lắc, giật mình, liếc hoặc sững (reacts) ở câu đáng chú ý nhất',
  reveal: 'Camera kéo ra mà không lộ thêm ai hay thứ gì. Thêm người hoặc đồ vật bất ngờ ở quanh đó, hoặc đổi thành cắt thường',
  pulls: 'Kéo ra để lộ quá ba lần trong một tập thì hết bất ngờ. Giữ lại những chỗ đáng nhất',
  deed: 'Lời nói tới một động tác mà cảnh đó không ai làm gì. Cho hình làm đúng việc đó lúc đọc tới chữ, trừ khi câu đang kể chuyện ở nơi khác',
} as const
export type StagingKind = keyof typeof STAGING_KINDS
export interface StagingPlace { beatId: string; sceneId: string; where: string; note?: string }
export interface StagingIssue { kind: StagingKind; message: string; places: StagingPlace[] }

type Script = Pick<ScriptView, 'cast' | 'pauseSeconds'> & { beats: Pick<BeatView, 'id' | 'lines' | 'lineSeconds'>[] }
interface Shown { scene: Scene; beat: Script['beats'][number]; place: StagingPlace; number: number }

/** Độ dài từng khung hình của cảnh, ước lượng theo số chữ. */
function framesOf({ scene, beat }: Shown, pause: number): number[] {
  let at = 0
  const cuts = [0]
  scene.lineIds.forEach((id, i) => {
    const whole = beat.lineSeconds[id] ?? 0
    const spoken = Math.max(0, whole - pause)
    for (const c of scene.cuts ?? []) if (c.lineId === id) cuts.push(at + (c.part !== undefined ? spoken * c.part : c.at === 'end' ? spoken : 0))
    at += i < scene.lineIds.length - 1 ? whole : spoken
  })
  const times = [...cuts.sort((a, b) => a - b), at + TAIL]
  return at ? times.slice(1).map((t, i) => t - times[i]!) : []
}

/** Trong cảnh có việc gì xảy ra không, ngoài nói và khua tay theo lời. */
const isBusy = ({ actors, fx = [] }: Scene) =>
  fx.some((f) => isStrike(f.name) || isAct(f.name)) || actors.some((a) => (a.gesture && a.gesture !== STILL) || a.go || a.enter || a.on || !RESTING.has(a.pose))

/** Soát cách dàn cảnh bằng những thứ máy thấy được, trước khi vẽ hay dựng. Chỉ là lời nhắc. */
export function checkStaging(script: Script, board: { beatId: string; scenes: Scene[] }[]): StagingIssue[] {
  const { cast, pauseSeconds } = script
  const person = personOf(cast)
  const nameOf = (slug: string) => cast.find((c) => c.slug === slug)?.name ?? slug
  const found = new Map<StagingKind, StagingPlace[]>()
  const add = (kind: StagingKind, { place }: Shown, note?: string, where = place.where) => found.set(kind, [...(found.get(kind) ?? []), { ...place, where, ...(note && { note }) }])
  const all = script.beats.flatMap((beat, b) => (board.find((x) => x.beatId === beat.id)?.scenes ?? []).map((scene, s): Shown => ({ scene, beat, number: s + 1, place: { beatId: beat.id, sceneId: scene.id, where: `Ý ${b + 1} cảnh ${s + 1}` } })))

  const stretch = (first: Shown, last: Shown) => `${first.place.where} đến ${last.beat === first.beat ? last.number : last.place.where.toLowerCase()}`
  const sizeOf = ({ scene }: Shown) => scene.shot?.size ?? (scene.actors.length === 1 || scene.actors.length === 2 ? 'trung' : 'toan')
  const plain = ({ scene }: Shown) => !scene.cuts?.length && (scene.shot?.move ?? 'yen') === 'yen'
  for (let i = 0; i < all.length;) {
    let end = i + 1
    while (plain(all[i]!) && end < all.length && plain(all[end]!) && sizeOf(all[end]!) === sizeOf(all[i]!)) end++
    const [first, last] = [all[i]!, all[end - 1]!]
    if (end - i >= SAME) add('same', first, SHOT_SIZES[sizeOf(first)].toLowerCase(), stretch(first, last))
    i = end
  }

  all.forEach((now, i) => {
    const { scene, beat } = now
    const stand = standIn(cast, scene.actors)
    if (framesOf(now, pauseSeconds).some((t) => t > 0.01 && t < SHORTEST - 0.001)) add('short', now)
    const speakers = new Set(beat.lines.filter((l) => l.kind === 'dialogue' && scene.lineIds.includes(l.id)).map((l) => l.speaker))
    const unseen = [...speakers].filter((who) => scene.actors.length && !stand(who) && !scene.props.some((p) => voices(p, who)))
    if (unseen.length) add('unseen', now, unseen.map(nameOf).join(', '))
    const slugs = [...new Set(scene.actors.map((a) => a.character))]
    const twins = slugs.filter((a) => slugs.some((b) => a !== b && person(a) === person(b)))
    if (twins.length) add('twins', now, twins.map(nameOf).join(' và '))
    const before = all[i - 1]?.scene
    if (!before || nameKey(before.background) !== nameKey(scene.background) || scene.fx?.some((f) => isTransition(f.name) || isPast(f.name))) return
    const swapped = slugs.filter((a) => !before.actors.some((b) => b.character === a) && before.actors.some((b) => person(b.character) === person(a)))
    if (swapped.length) add('swap', now, swapped.map(nameOf).join(', '))
  })

  const still = ({ scene }: Shown) => scene.actors.length > 0 && !isBusy(scene)
  for (let i = 0; i < all.length;) {
    let end = i
    while (end < all.length && still(all[end]!)) end++
    if (end - i >= IDLE) add('idle', all[i]!, undefined, stretch(all[i]!, all[end - 1]!))
    i = Math.max(end, i + 1)
  }
  const spoken = ({ scene, beat }: Shown) => beat.lines.filter((l) => l.kind === 'dialogue' && scene.lineIds.includes(l.id))
  const talk = (s: Shown) => s.scene.actors.length > 1 && spoken(s).length > 0
  const listens = (s: Shown) => s.scene.actors.some((a) => a.reacts?.length || (a.gesture && a.gesture !== STILL && !spoken(s).some((l) => person(l.speaker) === person(a.character))))
  for (let i = 0; i < all.length;) {
    let end = i
    while (end < all.length && talk(all[end]!) && !listens(all[end]!)) end++
    if (end - i >= DEAF) add('deaf', all[i]!, undefined, stretch(all[i]!, all[end - 1]!))
    i = Math.max(end, i + 1)
  }
  const pulls = all.filter(({ scene }) => scene.shot?.move === 'lo-ra' || scene.cuts?.some((c) => c.move === 'lo-ra'))
  for (const s of pulls) if (s.scene.actors.length < 2 && !s.scene.props.length) add('reveal', s)
  for (const s of pulls.slice(PULLS)) add('pulls', s)
  for (const s of all) if (!isBusy(s.scene)) {
    const said = s.beat.lines.filter((l) => s.scene.lineIds.includes(l.id)).flatMap((l) => DEED.exec(l.text)?.[0] ?? [])
    if (said.length) add('deed', s, said.map((x) => `"${x}"`).join(', '))
  }
  const props = new Map<string, { name: string; first: Shown; scenes: number; used: boolean }>()
  for (const s of all) for (const name of s.scene.props) {
    const key = nameKey(name)
    const seen = props.get(key) ?? { name, first: s, scenes: 0, used: false }
    const { actors, fx = [] } = s.scene
    const used = actors.some((a) => sameProp(a.on, name)) || fx.some((f) => isAct(f.name) && (sameProp(f.who, name) || sameProp(f.foe, name))) || s.beat.lines.some((l) => s.scene.lineIds.includes(l.id) && voices(name, l.speaker))
    props.set(key, { ...seen, scenes: seen.scenes + 1, used: seen.used || used })
  }
  for (const { name, first, scenes, used } of props.values()) if (!used) add('unused', first, scenes > 1 ? `${name}, có ở ${scenes} cảnh` : name)

  // Băng gạc: từ cảnh đầu có dán, mọi cảnh hiện tại có người đó đều phải còn. Mất một quãng liền thì nhắc ở cảnh đầu quãng.
  const now = all.filter(({ scene }) => !scene.fx?.some((f) => isPast(f.name)))
  const wrapped = ({ scene, beat }: Shown) => new Set((scene.fx ?? []).filter((f) => f.name === 'bang-gac').map((f) => person(f.who ?? beat.lines.find((l) => l.id === f.lineId)?.speaker ?? '')))
  for (const who of new Set(now.flatMap((s) => [...wrapped(s)]))) {
    let worn: boolean | undefined
    for (const s of now) {
      if (!s.scene.actors.some((a) => person(a.character) === who)) continue
      const has = wrapped(s).has(who)
      if (worn && !has) add('bandage', s, nameOf(who))
      if (has || worn !== undefined) worn = has
    }
  }
  return (Object.keys(STAGING_KINDS) as StagingKind[]).flatMap((kind) => (found.has(kind) ? [{ kind, message: STAGING_KINDS[kind], places: found.get(kind)! }] : []))
}

/** Một dòng cho báo cáo. */
export const stagingText = ({ message, places }: StagingIssue) => `${message}: ${places.map((p) => `${p.where}${p.note ? ` (${p.note})` : ''}`).join(', ')}`
