import { personOf, standIn } from './cast.ts'
import type { BeatView, Scene, ScriptView } from './episode.ts'
import { isPast, isTransition } from './fx.ts'
import { nameKey, voices } from './names.ts'
import { SHOT_SIZES } from './shot.ts'

/** Khung ngắn hơn mức này thì mắt chưa kịp nhìn. */
const SHORTEST = 0.8
/** Cảnh nghỉ thêm chừng này sau câu cuối. */
const TAIL = 0.3
/** Từ bấy nhiêu cảnh liền cùng cỡ thì xem chán. */
const SAME = 4

export const STAGING_KINDS = {
  short: 'Khung hình chưa tới 0,8 giây, chỉ kịp chớp. Bỏ bớt một chỗ cắt, hoặc cắt ở câu khác',
  unseen: 'Người đang nói không có trong hình. Cho họ vào cảnh, hoặc cố ý để tiếng vọng từ ngoài thì thôi',
  same: 'Nhiều cảnh liền nhau cùng một cỡ khung mà không đổi lần nào. Xen toàn cảnh, cận cảnh hoặc thêm cuts',
  twins: 'Hai bản hình của cùng một người đứng chung một cảnh. Giữ lại một',
  swap: 'Một người bỗng đổi sang bản hình khác ngay tại chỗ. Thêm chuyển cảnh, hoặc dùng lại đúng bản cũ',
  bandage: 'Người đã dán băng gạc, ở cảnh này lại không thấy băng. Dán lại bằng fx bang-gac ở mọi cảnh sau đó, trừ khi vết thương đã lành hoặc chuyện đang lùi về trước',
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

/** Soát cách dàn cảnh bằng những thứ máy thấy được, trước khi vẽ hay dựng. Chỉ là lời nhắc. */
export function checkStaging(script: Script, board: { beatId: string; scenes: Scene[] }[]): StagingIssue[] {
  const { cast, pauseSeconds } = script
  const person = personOf(cast)
  const nameOf = (slug: string) => cast.find((c) => c.slug === slug)?.name ?? slug
  const found = new Map<StagingKind, StagingPlace[]>()
  const add = (kind: StagingKind, { place }: Shown, note?: string, where = place.where) => found.set(kind, [...(found.get(kind) ?? []), { ...place, where, ...(note && { note }) }])
  const all = script.beats.flatMap((beat, b) => (board.find((x) => x.beatId === beat.id)?.scenes ?? []).map((scene, s): Shown => ({ scene, beat, number: s + 1, place: { beatId: beat.id, sceneId: scene.id, where: `Ý ${b + 1} cảnh ${s + 1}` } })))

  const sizeOf = ({ scene }: Shown) => scene.shot?.size ?? (scene.actors.length === 1 || scene.actors.length === 2 ? 'trung' : 'toan')
  const plain = ({ scene }: Shown) => !scene.cuts?.length && (scene.shot?.move ?? 'yen') === 'yen'
  for (let i = 0; i < all.length;) {
    let end = i + 1
    while (plain(all[i]!) && end < all.length && plain(all[end]!) && sizeOf(all[end]!) === sizeOf(all[i]!)) end++
    const [first, last] = [all[i]!, all[end - 1]!]
    if (end - i >= SAME) add('same', first, SHOT_SIZES[sizeOf(first)].toLowerCase(), `${first.place.where} đến ${last.beat === first.beat ? last.number : last.place.where.toLowerCase()}`)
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
