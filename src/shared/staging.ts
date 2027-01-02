import { personOf, standIn } from './cast.ts'
import type { BeatView, Scene, ScriptView } from './episode.ts'
import { FX, appears, isAct, isPast, isStrike, isTransition } from './fx.ts'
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
/** Bấy nhiêu giây liền không ai làm gì ngoài nói thì là đọc truyện trước phông nền, dù chỉ nằm trong một cảnh. */
const QUIET = 15
const word = (...all: string[]) => new RegExp(`(?<!\\p{L})(?:${all.join('|')})(?!\\p{L})`, 'iu')
/** Chữ chỉ việc tay chân hoặc đồ vật mà người xem chờ được thấy. Chữ nhiều nghĩa như "đào", "kéo" thì không ghi. */
const DEED = word('gọi (?:gió|mưa|sấm|sóng)', 'hô (?:mưa|gió)', 'dâng (?:nước|sóng)', '(?:nhấc|nâng) (?:\\p{L}+ ){0,2}lên', 'đuổi theo', 'bỏ chạy', 'chạy (?:vào|ra|tới|lại)', 'lao (?:vào|tới|ra)', 'xông (?:vào|tới|ra)', 'quỳ', 'bay (?:lên|mất|sang|đi)',
  'rơi (?:xuống|trúng|vào|ra)', 'nhảy (?:ra|lên|xuống)', 'mọc lên', 'nổi lên', 'vẫy tay', 'vung tay', 'đưa đây', 'đưa cho', 'trao cho', 'cầm lấy', 'giật lấy', 'nhặt', 'bê', 'khiêng', 'vác', 'ôm', 'xách', 'quét', 'bóc', 'rót', 'gõ cửa', 'giẫm', 'ném', 'quăng', 'vớt', 'hái')
/** Lời đang chỉ tay vào một thứ. Gọi "anh kia", nói "hôm kia" thì không phải. */
const POINT = word('(?:cái|con|cây|chiếc|quả|ngọn|đống|tảng|hòn|chỗ|đằng|bên|trên|dưới)(?: \\p{L}+){0,2} kia', 'kìa', 'đây này')
/** Đồ vật là nước. */
const WATER = word('nước', 'sóng', 'giọt')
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
  deed: 'Lời nói tới một động tác mà lúc đọc câu đó không ai làm gì. Cho hình làm đúng việc đó, gắn vào đúng câu (gestureAt, goAt, lineId của fx), trừ khi câu đang kể chuyện ở nơi khác',
  pointed: 'Lời chỉ vào một thứ mà khung hình không đưa người xem tới thứ đó. Thứ đó phải là đạo cụ có trong cảnh, và có một chỗ cắt (who là tên nó) ngay ở câu này',
  magic: 'Núi, nước, đồ vật tự mọc lên mà trong cảnh không thấy ai ra tay. Cho người gây ra nó gồng, vẫy, hô (gesture, pose tan) ngay trước đó, và có mặt trong khung',
  hidden: 'Việc tay chân xảy ra lúc khung hình đang sát mặt nên không ai thấy. Để khung trung hoặc toan lúc làm, xong rồi mới cận mặt',
  sudden: 'Đồ vật bỗng hiện ra hoặc biến mất giữa hai cảnh cùng chỗ. Cho nó có mặt từ cảnh trước, hoặc cho thấy nó tới, nó đi bằng cách nào',
  moved: 'Người đang đứng một bên, sang cảnh sau cùng chỗ lại ở bên khác mà không ai thấy họ đi. Giữ nguyên position, hoặc thêm go, enter',
  hop: 'Cùng nhóm người, đang dở chuyện mà nền đổi sang nơi khác. Dùng lại đúng nền cũ (trời đổi thì vẽ bản nền cùng bố cục), hoặc cho thấy họ đi tới nơi mới',
  promised: 'Cách diễn đã chọn ghi một việc (acts) mà không cảnh nào của ý làm việc đó, hoặc không thấy thứ gì đổi khác. Thêm vào cảnh, hoặc đổi cách diễn cho khớp',
  splash: 'Nước rơi trúng, sóng đập vào một thứ mà không bắn ra gì. Thêm fx nuoc-ban ở đúng lúc chạm, who là thứ bị nước đập vào, và cho nó đổi khác sau đó (ướt, lõm, ngả)',
  quiet: 'Hơn 15 giây liền không ai làm gì ngoài nói. Cho ai đó đang dở tay một việc, cầm, đưa, đi lại, hoặc phản ứng',
} as const
export type StagingKind = keyof typeof STAGING_KINDS
export interface StagingPlace { beatId: string; sceneId: string; where: string; note?: string }
export interface StagingIssue { kind: StagingKind; message: string; places: StagingPlace[] }

type Script = Pick<ScriptView, 'cast' | 'pauseSeconds'> & { beats: (Pick<BeatView, 'id' | 'lines' | 'lineSeconds'> & Partial<Pick<BeatView, 'stagings' | 'chosen'>>)[] }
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

/** Mốc nào trong cảnh có người ra tay, đi lại, đồ vật chuyển động: gắn với câu nào. */
function doings({ scene, beat }: Shown): { lineId?: string; what: 'hand' | 'move' | 'thing' | 'react' }[] {
  const first = scene.lineIds[0]
  const speaks = (slug: string) => scene.lineIds.find((id) => beat.lines.find((l) => l.id === id)?.speaker === slug)
  return [
    ...scene.actors.flatMap((a) => [
      ...(a.gesture && a.gesture !== STILL ? [{ lineId: a.gestureAt ?? speaks(a.character) ?? first, what: 'hand' as const }] : []),
      ...(a.go ? [{ lineId: a.goAt ?? first, what: 'move' as const }] : []), ...(a.enter || a.on ? [{ lineId: first, what: 'move' as const }] : []),
      ...(a.reacts ?? []).map(({ lineId }) => ({ lineId, what: 'react' as const })),
    ]),
    ...(scene.fx ?? []).filter((f) => isStrike(f.name) || isAct(f.name)).map((f) => ({ lineId: f.lineId ?? first, what: 'thing' as const })),
  ]
}

/** Khung hình đang dùng lúc câu này bắt đầu, hoặc lúc đọc xong. */
function frameAt({ scene, beat }: Shown, lineId: string | undefined, end: boolean) {
  const order = (id: string | undefined, part: number) => Math.max(0, scene.lineIds.indexOf(id ?? '')) + part
  const now = order(lineId, end ? 1 : 0)
  const cut = (scene.cuts ?? []).map((c) => ({ ...c, at: order(c.lineId, c.part ?? (c.at === 'end' ? 1 : 0)) })).filter((c) => c.at <= now).sort((a, b) => a.at - b.at).at(-1)
  return cut ? { size: cut.size, who: cut.who ?? beat.lines.find((l) => l.id === cut.lineId)?.speaker } : { size: scene.shot?.size, who: scene.shot?.who }
}
const CLOSE = ['can', 'dac-ta']

/** Việc nối hai cảnh liền nhau của cùng một ý: đồ vật, chỗ đứng, nền. */
function seams(before: Scene, scene: Scene, known: Set<string>, person: (slug: string) => string) {
  const fx = scene.fx ?? []
  const shared = scene.actors.flatMap((now) => { const was = before.actors.find((a) => person(a.character) === person(now.character)); return was ? [{ was, now }] : [] })
  const samePlace = nameKey(before.background) === nameKey(scene.background)
  const past = fx.some((f) => isPast(f.name) || f.name === 'bang-gio') || before.fx?.some((f) => isPast(f.name))
  const turned = past || fx.some((f) => isTransition(f.name))
  const touched = (s: Scene, prop: string) => s.fx?.some((f) => isAct(f.name) && (sameProp(f.who, prop) || sameProp(f.foe, prop)))
  const has = (s: Scene, prop: string) => s.props.some((p) => sameProp(p, prop))
  const close = (s: Scene) => CLOSE.includes(s.shot?.size ?? '') && !s.cuts?.length
  const comes = (prop: string) => fx.some((f) => (appears(f.name) && sameProp(f.who, prop)) || (f.name === 'cam-lay' && sameProp(f.foe, prop)))
  const torn = (prop: string) => !known.has(nameKey(prop)) && fx.some((f) => (['bay-len', 'gay-doi'].includes(f.name) && sameProp(f.who, prop)) || (f.name === 'nho-len' && sameProp(f.foe, prop)))
  const joined = samePlace && !turned && shared.length > 0
  return {
    sudden: [
      ...scene.props.filter((p) => shared.length && !has(before, p) && !past).flatMap((p) => (torn(p) ? [`${p} chưa ai thấy đã bay, gãy`] : joined && !close(before) && !comes(p) ? [`${p} bỗng hiện ra`] : [])),
      ...before.props.filter((p) => joined && !close(scene) && !has(scene, p) && !touched(before, p)).map((p) => `${p} bỗng biến mất`),
    ],
    moved: joined ? shared.filter(({ was, now }) => was.position !== now.position && !was.go && !now.enter).map(({ now }) => now.character) : [],
    hop: shared.length > 1 && !samePlace && !past && !shared.some(({ was, now }) => now.enter || was.go) ? `${before.background} sang ${scene.background}` : undefined,
  }
}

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
  for (const s of all) {
    const { scene, beat } = s
    const done = doings(s)
    const lines = beat.lines.filter((l) => scene.lineIds.includes(l.id))
    // Dáng quỳ, ngã, xuống tấn cả cảnh cũng là đang làm.
    const posed = scene.actors.some((a) => !RESTING.has(a.pose))
    const said = scene.actors.length && !posed ? lines.filter((l) => !done.some((d) => d.what !== 'react' && d.lineId === l.id)).flatMap((l) => DEED.exec(l.text)?.[0] ?? []) : []
    if (said.length) add('deed', s, said.map((x) => `"${x}"`).join(', '))
    const points = lines.filter((l) => l.kind === 'dialogue' && !scene.cuts?.some((c) => c.lineId === l.id && c.who !== undefined && person(c.who) !== person(l.speaker)) && !(CLOSE.includes(scene.shot?.size ?? '') && scene.props.some((p) => sameProp(p, scene.shot?.who)))).flatMap((l) => POINT.exec(l.text)?.[0] ?? [])
    if (points.length) add('pointed', s, points.map((x) => `"${x}"`).join(', '))
    const acting = posed || done.some((d) => d.what === 'hand')
    const risen = scene.actors.length && !acting ? (scene.fx ?? []).filter((f) => f.name === 'moc-len').map((f) => f.who ?? '') : []
    if (risen.length) add('magic', s, risen.join(', '))
    const targets = (name: string) => (scene.fx ?? []).flatMap((f) => (f.name === name && f.who ? [f.who] : []))
    const [drops, rising] = [targets('roi-xuong').filter((x) => WATER.test(x)), targets('moc-len')]
    const clash = rising.some((x) => WATER.test(x)) && rising.some((x) => !WATER.test(x)) ? rising : []
    if ((drops.length || clash.length) && !targets('nuoc-ban').length) add('splash', s, [...drops, ...clash].join(', '))
    const unseenAt = (lineId: string | undefined, end: boolean) => { const { size, who } = frameAt(s, lineId, end); return CLOSE.includes(size ?? '') && !scene.props.some((p) => sameProp(p, who)) }
    if (scene.fx?.some((f) => (isStrike(f.name) || isAct(f.name)) && unseenAt(f.lineId, f.at === 'end')) || scene.actors.some((a) => a.gestureAt && a.gesture !== STILL && unseenAt(a.gestureAt, false))) add('hidden', s)
  }
  for (const beat of script.beats) {
    const mine = all.filter((s) => s.beat === beat)
    const acts = beat.stagings?.find((s) => s.id === beat.chosen)?.acts
    if (!mine.length || !acts?.length) continue
    const fx = mine.flatMap(({ scene }) => scene.fx ?? [])
    const moves = (slug: string) => mine.some(({ scene }) => scene.actors.some((a) => person(a.character) === person(slug) && ((a.gesture && a.gesture !== STILL) || a.go || a.enter || a.on || !RESTING.has(a.pose))))
      || fx.some((f) => (isStrike(f.name) || isAct(f.name)) && [f.who, f.foe].some((x) => x !== undefined && person(x) === person(slug)))
    // Đồ vật chuyển động, trời mưa gió, hay nền khác đi đều là cảnh vật có đổi.
    const changed = fx.some((f) => isStrike(f.name) || isAct(f.name) || FX[f.name].group === 'overlay') || new Set(mine.map(({ scene }) => nameKey(scene.background))).size > 1
    const missing = acts.flatMap(({ who, does, changes }) => { const parts = [...(moves(who) ? [] : [`${nameOf(who)}: ${does}`]), ...(changes && !changed ? [changes] : [])]; return parts.length ? [parts.join('; ')] : [] })
    if (missing.length) add('promised', mine[0]!, missing.join(' | '))
  }
  const known = new Set<string>()
  all.forEach((s, i) => {
    const before = all[i - 1]
    if (before?.beat === s.beat) {
      const { sudden, moved, hop } = seams(before.scene, s.scene, known, person)
      if (sudden.length) add('sudden', s, sudden.join(', '))
      if (moved.length) add('moved', s, moved.map(nameOf).join(', '))
      if (hop) add('hop', s, hop)
    }
    for (const p of s.scene.props) known.add(nameKey(p))
  })

  // Đếm theo giây chứ không theo số cảnh: một cảnh dài không ai nhúc nhích cũng chán như bốn cảnh ngắn.
  let [calm, from, last]: [number, Shown | undefined, Shown | undefined] = [0, undefined, undefined]
  const rest = () => {
    if (from && last && calm >= QUIET) add('quiet', from, `${Math.round(calm)} giây`, from === last ? from.place.where : stretch(from, last))
    calm = 0
    from = undefined
  }
  for (const s of all) {
    if (!s.scene.actors.length || s.scene.actors.some((a) => !RESTING.has(a.pose))) { rest(); continue }
    const done = doings(s)
    for (const id of s.scene.lineIds) {
      if (done.some((d) => d.lineId === id)) rest()
      else { from ??= s; last = s; calm += s.beat.lineSeconds[id] ?? 0 }
    }
  }
  rest()
  const props = new Map<string, { name: string; first: Shown; scenes: number; used: boolean }>()
  for (const s of all) for (const name of s.scene.props) {
    const key = nameKey(name)
    const seen = props.get(key) ?? { name, first: s, scenes: 0, used: false }
    const { actors, fx = [], cuts = [] } = s.scene
    // Camera cắt hẳn vào món đó cũng là có việc cho nó.
    const used = actors.some((a) => sameProp(a.on, name)) || cuts.some((c) => sameProp(c.who, name)) || fx.some((f) => (isAct(f.name) || f.name === 'nuoc-ban') && (sameProp(f.who, name) || sameProp(f.foe, name))) || s.beat.lines.some((l) => s.scene.lineIds.includes(l.id) && voices(name, l.speaker))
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
