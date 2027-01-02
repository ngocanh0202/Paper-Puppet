import { sameProp, seatOf } from '../shared/seats.ts'
import { z } from 'zod'
import { NARRATOR, type BoardView, type CastMember, type Scene, type SceneActor, type SceneCut, type ScriptView } from '../shared/episode.ts'
import { personOf, standIn } from '../shared/cast.ts'
import {
  BED_SECONDS, FRAME, TimelineSceneSchema, TimelineSchema, arrange, clipEnd, findOverlaps, isFree, sceneSeconds, totalSeconds, withFill,
  type Clip, type ClipFields, type ClipPatch, type Effect, type Overlap, type Place, type Timeline, type TimelineScene, type TimelineView, type Track,
} from '../shared/timeline.ts'
import { ADULT, FOOT, MEDIUM, cameraAt, toWorld } from '../shared/camera.ts'
import { FX, FX_NAMES, actProblem, isAct, isFx, isStrike, type FxName } from '../shared/fx.ts'
import { nameKey } from '../shared/names.ts'
import { sizeOfCharacter, sizeOfProp } from '../shared/size.ts'
import { isSteps, type Sound } from '../shared/sound.ts'
import { MUSIC_VOLUME, MusicCueSchema, keepMusic, type MusicCue, type MusicInput } from '../shared/music.ts'
import type { VoiceView } from '../shared/voice.ts'
import { mutate } from './assets.ts'
import { autoCuts } from './autoCuts.ts'
import type { CharacterService } from './characters.ts'
import { InvalidError, NotFoundError } from './errors.ts'
import type { LibraryService } from './library.ts'
import { hash, newId, type ScriptService } from './script.ts'
import { ConflictError, type Store } from './store.ts'
import { BEHIND, DEFAULT_TURN } from '../shared/paper/turn.ts'
import { checkGesture, type GestureService } from './gestures.ts'
import { checkTurn, type TurnService } from './turns.ts'
import type { SoundService } from './sounds.ts'
import type { StoryboardService } from './storyboard.ts'
import type { VoiceService } from './voice.ts'

const MAX_UNDO = 100
const TAIL = 0.3
const LAST_TAIL = 0.8
const SLIDE = 0.4
/** Chỗ trên khung trung cảnh đổi ra chỗ trong toàn cảnh. */
const spread = (x: number) => 0.5 + (x - 0.5) / MEDIUM
const X = { left: spread(0.22), center: 0.5, right: spread(0.78) }
/** Đứng gần ống kính thì to hơn, chân ra dưới khung; đứng xa thì nhỏ, chân cao lên và nằm sau đạo cụ. */
const DEPTH = { gan: { y: 1.1, k: 1.45, layer: 40 }, thuong: { y: FOOT, k: 1, layer: 20 }, xa: { y: 0.85, k: 0.7, layer: 2 } }
/** Hai người cùng đứng một chỗ thì đứng cách nhau bấy nhiêu. */
const CROWD = 0.14 / MEDIUM
/** Hình to nhất cũng không cao quá khung. */
const TALLEST = 0.95
/** Ra khỏi khung thì đi quá mép bấy nhiêu; camera chạy theo thì chạy xa bấy nhiêu. */
const OUT = { past: 0.25, run: 1.3 }
/** Luôn nhỏ hơn giọng (1). */
const VOLUME = { bed: 0.2, hit: 0.6 }
const ENTER = { left: 'slide-left', center: 'slide-up', right: 'slide-right' } as const

/** Nội dung các cảnh trước và sau một lần chỉnh. */
const StepSchema = z.object({ before: z.array(TimelineSceneSchema), after: z.array(TimelineSceneSchema), music: z.object({ before: z.array(MusicCueSchema), after: z.array(MusicCueSchema) }).optional(), lively: z.object({ before: z.boolean(), after: z.boolean() }).optional() })
type Step = z.infer<typeof StepSchema>
export const TimelineDocSchema = TimelineSchema.extend({ undo: z.array(StepSchema), redo: z.array(StepSchema) })
export type TimelineDoc = Doc
type Doc = z.infer<typeof TimelineDocSchema>
export type EditedBy = 'owner' | 'agent'

/** Cao bằng bao nhiêu lần người lớn. */
interface Sizes { person(slug: string): number; prop(name: string): number }
interface Draft { scenes: TimelineScene[]; basis: string; pause: number; unplaced: number; takes: Map<string, string> }

export class TimelineService {
  constructor(
    private readonly store: Store, private readonly script: ScriptService,
    private readonly board: StoryboardService, private readonly voice: VoiceService, private readonly sounds: SoundService, private readonly turns: TurnService, private readonly gestures: GestureService,
    private readonly characters: CharacterService, private readonly library: LibraryService,
  ) {}

  async get(slug: string): Promise<TimelineView | null> {
    const doc = await this.read(slug)
    return doc && view(doc, await this.draft(slug))
  }

  /** Dựng lần đầu, hoặc cập nhật theo giọng, lời và cảnh hiện tại mà vẫn giữ mọi chỗ đã chỉnh. */
  async build(slug: string): Promise<TimelineView> {
    for (;;) {
      const [doc, draft] = await Promise.all([this.read(slug), this.draft(slug)])
      if (!draft.scenes.length) throw new InvalidError('Tập này chưa chia cảnh nào. Hãy chia cảnh ở tab Kịch bản trước')
      if (doc?.basis === draft.basis) return view(doc, draft)
      const next = doc ? stamped(merge(doc, draft)) : stamped({ rev: 0, basis: draft.basis, pause: draft.pause, scenes: draft.scenes, lively: true, undo: [], redo: [] })
      if (doc?.scenes.some((s) => isEdited(s) && !next.scenes.some((x) => x.id === s.id))) await this.archive(slug, doc)
      try {
        return view(await this.store.write(this.path(slug), next, doc?.rev ?? 0), draft)
      } catch (e) {
        if (!(e instanceof ConflictError)) throw e
      }
    }
  }

  async edit(slug: string, patches: ClipPatch[], rev: number, by: EditedBy): Promise<TimelineView> {
    const [usable, gestures] = await Promise.all([this.turns.usable(), this.gestures.usable()])
    return this.change(slug, rev, (doc, draft) => {
      if (!patches.length) throw new InvalidError('Chưa có gì để sửa')
      const ids = new Set(patches.map((p) => p.sceneId))
      const pick = () => structuredClone(doc.scenes.filter((s) => ids.has(s.id)))
      const before = pick()
      const inUse = new Set(doc.scenes.flatMap((s) => s.clips.flatMap((c) => [c.turn, ...(c.faces ?? []).map((f) => f.turn)])))
      const moving = new Set(doc.scenes.flatMap((s) => s.clips.flatMap((c) => c.gestures?.map((g) => g.id) ?? [])))
      for (const patch of patches) {
        for (const turn of [patch.set?.turn, ...(patch.set?.faces ?? []).map((f) => f.turn)]) checkTurn(turn, usable, inUse, true)
        for (const { id } of patch.set?.gestures ?? []) checkGesture(id, gestures, moving)
      }
      for (const patch of patches) apply(doc, patch, by, draft.takes)
      for (const { sceneId, set } of patches) {
        const people = doc.scenes.find((s) => s.id === sceneId)?.clips.filter((c) => c.track === 'actor').map((c) => c.ref) ?? []
        for (const c of doc.scenes.find((s) => s.id === sceneId)?.clips ?? []) {
          if (set && c.track === 'fx' && isAct(c.ref) && (set.ref === c.ref || (set.who !== undefined && set.who === c.who) || (set.foe !== undefined && set.foe === c.foe))) {
            const wrong = actProblem(c.ref, c, (x) => people.includes(x), (x) => doc.scenes.find((s) => s.id === sceneId)!.clips.some((p) => p.track === 'prop' && sameProp(p.ref, x)))
            if (wrong) throw new InvalidError(wrong)
          }
          if (!set || c.track !== 'fx' || !isStrike(c.ref) || !(set.ref === c.ref || set.who === c.who || set.foe === c.foe)) continue
          if (!people.includes(c.who)) throw new InvalidError(`Đòn "${FX[c.ref].name}" cần who là người ra đòn đang có trong cảnh`)
          if (c.foe === c.who || (c.foe === undefined ? c.ref !== 'don-quet' : !people.includes(c.foe))) throw new InvalidError(`Đòn "${FX[c.ref].name}" cần foe là một người khác đang có trong cảnh`)
        }
        if (set?.on?.prop && !doc.scenes.find((s) => s.id === sceneId)?.clips.some((c) => c.track === 'prop' && sameProp(c.ref, set.on!.prop))) throw new InvalidError(`Cảnh này không có đạo cụ "${set.on.prop}" để ngồi lên. Thêm khối đạo cụ trước`)
      }
      const next = patches.some((p) => p.unlock?.length) ? (isOld(doc) || doc.basis !== draft.basis ? mergeOnly(doc, draft, ids) : merge(doc, draft)) : { ...doc, scenes: doc.scenes.map((s) => (ids.has(s.id) ? arrange(s, doc.pause) : s)) }
      const after = structuredClone(next.scenes.filter((s) => ids.has(s.id)))
      return { ...next, undo: [...doc.undo, { before, after }].slice(-MAX_UNDO), redo: [] }
    })
  }

  /** Ghi những khối app dời cho khỏi đè. Khối chưa ai chỉnh thì vẫn là tự động; khối chủ kênh khóa thì chừa ra. */
  async nudge(slug: string, moves: { sceneId: string; id: string; x: number }[], rev: number, undoable: boolean): Promise<TimelineView> {
    return this.change(slug, rev, (doc) => {
      const ids = new Set(moves.map((m) => m.sceneId))
      const pick = (d: Doc) => structuredClone(d.scenes.filter((s) => ids.has(s.id)))
      const before = pick(doc)
      for (const { sceneId, id, x } of moves) {
        const clip = doc.scenes.find((s) => s.id === sceneId)?.clips.find((c) => c.id === id)
        if (!clip?.place || clip.locked.includes('place')) continue
        if (isFree(clip, 'place')) clip.nudge = { from: clip.nudge?.from ?? clip.place.x, to: x }
        clip.place = { ...clip.place, x }
      }
      const next = { ...doc, scenes: doc.scenes.map((s) => (ids.has(s.id) ? arrange(s, doc.pause) : s)) }
      return undoable ? { ...next, undo: [...doc.undo, { before, after: pick(next) }].slice(-MAX_UNDO), redo: [] } : next
    })
  }

  /** Đặt lại cả danh sách nhạc nền. Đoạn chủ kênh đã đặt thì agent phải giữ nguyên. */
  async setMusic(slug: string, cues: MusicInput[], rev: number, by: EditedBy): Promise<TimelineView> {
    const stock = new Set((await this.sounds.all()).filter((s) => !s.removed).map((s) => s.id))
    return this.change(slug, rev, (doc) => {
      const before = doc.music ?? []
      const order = doc.scenes.map((s) => s.id)
      const after = cues.map(({ id, sound, from, to = from, volume = MUSIC_VOLUME }): MusicCue => {
        const old = before.find((m) => m.id === id)
        if (!stock.has(sound) && old?.sound !== sound) throw new InvalidError(`Không có bản nhạc "${sound}" trong kho. Xem id ở list_sounds`)
        for (const scene of [from, to]) if (!order.includes(scene)) throw new InvalidError(`Không có cảnh "${scene}" trong timeline`)
        if (order.indexOf(to) < order.indexOf(from)) throw new InvalidError('Đoạn nhạc phải kết thúc sau khi bắt đầu, nhưng cảnh "to" đang đứng trước cảnh "from"')
        const next = { id: old?.id ?? newId(), sound, from, to, volume }
        return isSame(old, next) ? old! : { ...next, ...(by === 'owner' && { owner: true }) }
      })
      if (new Set(after.map((m) => m.id)).size < after.length) throw new InvalidError('Hai đoạn nhạc trùng id. Đoạn mới thì bỏ trống id')
      if (by === 'agent' && before.some((m) => m.owner && !after.includes(m))) throw new InvalidError('Đoạn nhạc này do chủ kênh đặt. Gửi lại y nguyên, chỉ đổi khi chủ kênh bảo')
      return { ...doc, music: after, undo: [...doc.undo, { before: [], after: [], music: { before, after } }].slice(-MAX_UNDO), redo: [] }
    })
  }

  /** Bật hoặc tắt chớp mắt, thở, ánh sáng cho cả tập. Là một bước hoàn tác được. */
  async setLively(slug: string, on: boolean, rev: number): Promise<TimelineView> {
    return this.change(slug, rev, (doc) => {
      const before = Boolean(doc.lively)
      if (before === on) return doc
      return { ...glow(doc, on), undo: [...doc.undo, { before: [], after: [], lively: { before, after: on } }].slice(-MAX_UNDO), redo: [] }
    })
  }

  undo(slug: string, rev: number): Promise<TimelineView> {
    return this.change(slug, rev, (doc, draft) => {
      const step = doc.undo.at(-1)
      if (!step) throw new InvalidError('Không còn gì để hoàn tác')
      return { ...restore(doc, step.before, draft, step.music?.before, step.lively?.before), undo: doc.undo.slice(0, -1), redo: [...doc.redo, step] }
    })
  }

  redo(slug: string, rev: number): Promise<TimelineView> {
    return this.change(slug, rev, (doc, draft) => {
      const step = doc.redo.at(-1)
      if (!step) throw new InvalidError('Không có gì để làm lại')
      return { ...restore(doc, step.after, draft, step.music?.after, step.lively?.after), undo: [...doc.undo, step], redo: doc.redo.slice(0, -1) }
    })
  }

  /** `rev` của timeline; chưa dựng thì không có. */
  rev = async (slug: string) => (await this.read(slug))?.rev
  /** Bản hiện tại, để cất lại nếu nó sắp bị sửa. */
  async snapshot(slug: string): Promise<Timeline | null> {
    const doc = await this.read(slug)
    if (!doc) return null
    const { undo, redo, ...timeline } = doc
    return timeline
  }
  keep = (slug: string, timeline: Timeline) => this.archive(slug, { ...timeline, undo: [], redo: [] })
  /** Trả các cảnh `ids` (và nhạc) về như ở bản đã cất. Là một bước hoàn tác được. */
  async restore(slug: string, version: number, ids: string[], { music, lively }: { music?: boolean; lively?: boolean }, rev: number): Promise<TimelineView> {
    const old = await this.store.read(this.versionPath(slug, version), TimelineDocSchema)
    if (!old) throw new InvalidError('Không còn bản cũ của đợt sửa này')
    return this.change(slug, rev, (doc, draft) => {
      const pick = (d: Doc) => structuredClone(d.scenes.filter((s) => ids.includes(s.id) && doc.scenes.some((x) => x.id === s.id)))
      const scenes = pick(old)
      if (!scenes.length && !music && !lively) throw new InvalidError('Những cảnh của đợt sửa này không còn trong video')
      const before = pick(doc)
      const next = restore(doc, scenes, draft, music ? old.music ?? [] : undefined, lively ? Boolean(old.lively) : undefined)
      const step: Step = { before, after: pick(next), ...(music && { music: { before: doc.music ?? [], after: next.music ?? [] } }), ...(lively && { lively: { before: Boolean(doc.lively), after: Boolean(old.lively) } }) }
      return { ...next, undo: [...doc.undo, step].slice(-MAX_UNDO), redo: [] }
    })
  }
  /** Những tập có khối người (kể cả bản hình khác của họ) hoặc đạo cụ này trong timeline. */
  async using(track: 'actor' | 'prop', ref: string): Promise<string[]> {
    const slugs = await this.store.list('episodes')
    const docs = await Promise.all(slugs.map((slug) => this.read(slug)))
    const people = await Promise.all(slugs.map(async (slug, i) => personOf((track === 'actor' && docs[i] && (await this.script.get(slug))?.cast) || [])))
    return slugs.filter((_, i) => docs[i]?.scenes.some((s) => s.clips.some((c) => c.track === track && (track === 'prop' ? sameProp(c.ref, ref) : c.ref === ref || (c.ref && people[i]!(c.ref) === ref)))))
  }
  /** Mỗi khối thuộc hàng nào. */
  tracks = async (slug: string) => new Map((await this.read(slug))?.scenes.flatMap((s) => s.clips.map((c) => [c.id, c.track] as const)))

  /** Tập vừa nhận từ máy khác, ở đó timeline đang khớp với lời, cảnh và giọng: ghi nhận là ở đây cũng khớp. */
  async settle(slug: string): Promise<void> {
    const { basis } = await this.draft(slug)
    await mutate(this.store, this.path(slug), TimelineDocSchema, (doc) => void (doc.basis = basis))
  }

  private async change(slug: string, rev: number, edit: (doc: Doc, draft: Draft) => Doc): Promise<TimelineView> {
    const [doc, draft] = await Promise.all([this.read(slug), this.draft(slug)])
    if (!doc) throw new InvalidError('Tập này chưa dựng timeline')
    if (doc.rev !== rev) throw new ConflictError()
    return view(await this.store.write(this.path(slug), stamped(edit(doc, draft)), rev), draft)
  }

  /** Dựng thử các cảnh của một ý, kể cả đề xuất đang chờ, khi tập chưa có hình, giọng hay timeline. Không lưu gì. */
  async sketch(slug: string, beatId: string): Promise<{ timeline: Timeline; proposal: boolean }> {
    const board = await this.board.get(slug)
    const entry = board.beats.find((b) => b.beatId === beatId)
    if (!entry) throw new NotFoundError(`Không có ý "${beatId}" trong kịch bản`)
    const scenes = entry.proposal ?? entry.current
    if (!scenes) throw new InvalidError('Ý này chưa có cảnh để phác thảo')
    const made = await this.read(slug)
    const { scenes: all, pause } = await this.draft(slug, { ...board, beats: board.beats.map((b) => (b === entry ? { ...b, current: scenes } : b)) })
    // Chưa dựng thì phác thảo đúng như lúc sẽ dựng lần đầu.
    return { timeline: stamped({ rev: 0, basis: '', pause, scenes: all.filter((s) => s.beatId === beatId), ...((!made || made.lively) && { lively: true }) }), proposal: Boolean(entry.proposal) }
  }

  /** Bản nháp dựng hoàn toàn từ kịch bản, cảnh và giọng. Cùng đầu vào thì luôn ra cùng kết quả. */
  private async draft(slug: string, drawn?: BoardView): Promise<Draft> {
    const [script, board, voice, sounds, gestures, own, characters, props] = await Promise.all([
      this.script.get(slug), drawn ?? this.board.get(slug), this.voice.get(slug), this.sounds.all(), this.gestures.usable(), this.gestures.all(), this.characters.list(), this.library.list('prop'),
    ])
    const loops = (id: string) => Boolean(gestures[id]?.loop ?? own[id]?.loop)
    const sizes: Sizes = {
      // Bản chưa đặt cỡ riêng thì cao bằng người gốc.
      person: (slug) => {
        const own = characters.find((c) => c.slug === slug)?.size
        const who = own === undefined ? personOf(script?.cast ?? [])(slug) : slug
        return sizeOfCharacter(characters.find((c) => c.slug === who) ?? { description: script?.cast.find((c) => c.slug === who)?.description ?? '', options: [] })
      },
      prop: (name) => sizeOfProp(name, props.find((p) => nameKey(p.name) === nameKey(name))),
    }
    return script ? draftOf(script, board, voice, sounds, loops, sizes) : { scenes: [], basis: hash([]), pause: 0, unplaced: 0, takes: new Map() }
  }

  private async archive(slug: string, doc: Doc): Promise<void> {
    await this.store.write(this.versionPath(slug, doc.rev), doc, 0).catch((e) => {
      if (!(e instanceof ConflictError)) throw e // đã được cất ở lần thử trước
    })
  }

  private read = (slug: string) => this.store.read(this.path(slug), TimelineDocSchema)
  private path = (slug: string) => `episodes/${slug}/timeline.json`
  private versionPath = (slug: string, rev: number) => `episodes/${slug}/versions/timeline-${rev}.json`
}

/** Khối giọng đã cắt theo bản thu cũ mà câu vừa được đọc lại: có thể mất chữ, nên phải nghe lại. */
function reread({ scenes }: Timeline, takes: Draft['takes']): Overlap[] {
  return scenes.flatMap((s) => s.clips.flatMap((c) => {
    const now = takes.get(c.ref ?? '')
    if (c.track !== 'voice' || now === undefined || c.take === undefined || c.take === now) return []
    const text = s.clips.find((x) => x.track === 'caption' && x.ref === c.ref)?.text ?? ''
    return [{ sceneId: s.id, clipIds: [c.id], message: `Câu "${text}" vừa được đọc lại nhưng khối giọng vẫn cắt theo bản cũ. Nghe lại rồi chỉnh độ dài` }]
  }))
}

function view({ undo, redo, ...timeline }: Doc, { basis, unplaced, takes }: Draft): TimelineView {
  return {
    timeline, stale: timeline.basis !== basis, overlaps: [...findOverlaps(timeline), ...reread(timeline, takes)], unplaced,
    seconds: totalSeconds(timeline), canUndo: undo.length > 0, canRedo: redo.length > 0,
  }
}

const isEdited = ({ clips, removed, locked, kept }: TimelineScene) =>
  removed.length + locked.length + kept.length > 0 || clips.some((c) => !c.auto || c.locked.length > 0 || c.kept.length > 0)

function draftOf(script: ScriptView, board: BoardView, voice: VoiceView, sounds: Sound[], loops: (gesture: string) => boolean, sizes: Sizes): Draft {
  const pause = voice.pauseSeconds
  const placed = new Set<string>()
  const person = personOf(script.cast)
  /** Người ở cảnh liền trước, bản nào cũng ghi người gốc. */
  let before: string[] = []
  /** Ai nói câu cuối của cảnh liền trước, ở nền nào: cắt khung giữa cuộc nói chuyện thì đầu mọi người đang quay sẵn về phía đó. */
  let heard: { who?: string; where?: string } = {}
  const scenes = script.beats.flatMap((beat) => {
    const drawn = board.beats.find((b) => b.beatId === beat.id)?.current?.scenes ?? []
    return drawn.map((s, i) => {
      s.lineIds.forEach((id) => placed.add(id))
      const scene = draftScene(s, beat.id, script.cast, voice, sounds, loops, sizes, before, i === drawn.length - 1 ? LAST_TAIL : TAIL, script.host, heard.where === s.background && before.includes(heard.who ?? '') ? heard.who : undefined)
      const spoken = voice.lines.filter((l) => s.lineIds.includes(l.lineId) && l.speaker !== NARRATOR).at(-1)?.speaker
      heard = { who: spoken ?? (heard.where === s.background ? heard.who : undefined), where: s.background }
      before = s.actors.map((a) => person(a.character))
      return arrange(scene, pause)
    })
  })
  const unplaced = voice.lines.filter((l) => !placed.has(l.lineId)).length
  return { scenes, pause, unplaced, takes: new Map(voice.lines.map((l) => [l.lineId, l.chosen ?? ''])), basis: hash([scenes, pause]) }
}

const SPOTS = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.12, 0.88].map(spread)
/** Chỗ đứng cho `count` đạo cụ sao cho cách người và cách nhau xa nhất, ưu tiên gần giữa khung. */
function freeSpots(people: number[], count: number): number[] {
  if (count > 4) return Array.from({ length: count }, (_, i) => spread((i + 1) / (count + 1)))
  let best = { room: -1, spots: [] as number[] }
  const search = (spots: number[], from: number, room: number) => {
    if (spots.length === count) {
      if (room > best.room + 0.03) best = { room, spots }
      return
    }
    for (let i = from; i < SPOTS.length; i++) {
      const x = SPOTS[i]!
      search([...spots, x], i + 1, Math.min(room, ...[...people, ...spots].map((t) => Math.abs(t - x))))
    }
  }
  search([], 0, 1)
  return best.spots.sort((a, b) => a - b)
}

/** Quay sang phải hoặc trái, hay nhìn thẳng. Người đang kể nói với khán giả nên không tự quay. */
function facing({ character, look }: SceneActor, x: number, others: number[], teller: string, goal?: number): 'trai' | 'thang' | 'phai' | 'lung' {
  if (look) return look
  if (goal !== undefined && Math.abs(goal - x) > 0.01) return goal > x ? 'phai' : 'trai'
  if (character === NARRATOR || character === teller || !others.length) return 'thang'
  const aim = others.reduce((sum, o) => sum + o, 0) / others.length - x
  return Math.abs(aim) < 0.01 ? 'thang' : aim > 0 ? 'phai' : 'trai'
}

/** Chỗ người đó đi tới. Camera chạy theo thì mọi người cùng chạy một quãng dài như nhau. */
function goalOf({ go }: SceneActor, x: number, follow: boolean): number | undefined {
  if (go !== 'out-left' && go !== 'out-right') return go && X[go]
  const side = go === 'out-right' ? 1 : -1
  return follow ? x + side * OUT.run : 0.5 + side * (0.5 + OUT.past)
}

/** Phần đầu id của khối camera do app tự cắt giữa lời kể dài. */
const SELF_CUT = 'tu-cat'
/** Em bé nằm nôi: ngả bấy nhiêu độ, ở chỗ này của nôi. */
const CRADLE = { rotate: -35, on: { x: 0.08, y: 0.62 } }
function draftScene(scene: Scene, beatId: string, cast: CastMember[], voice: VoiceView, sounds: Sound[], loops: (gesture: string) => boolean, sizes: Sizes, before: string[], tail: number, channelHost?: string, heard?: string): TimelineScene {
  const stand = standIn(cast, scene.actors)
  const person = personOf(cast)
  const last = heard && (stand(heard) ?? heard)
  const clips: Clip[] = []
  const used = new Set<string>()
  const add = (track: Track, ref: string, extra: Partial<Clip> = {}, key = ref) => {
    let id = `${scene.id}.${track}.${key}`
    while (used.has(id)) id += '+'
    used.add(id)
    clips.push({ id, track, ref, start: 0, duration: 1, effects: [], auto: true, locked: [], kept: [], ...extra })
  }
  const place = (x: number, y: number, scale: number, flip = false, rotate = 0): Place => ({ x, y, scale, rotate, flip })
  // Câu đã bị bỏ khỏi kịch bản thì bỏ qua.
  const lines = scene.lineIds.flatMap((id) => voice.lines.find((l) => l.lineId === id) ?? []).filter((l) => l.seconds > 0)
  // Nhân vật của kênh đứng trong cảnh thì chính người đó nói lời kể.
  const teller = (channelHost && lines.some((l) => l.speaker === NARRATOR) && stand(channelHost)) || NARRATOR
  const voiceOf = (speaker: string) => (speaker === NARRATOR ? teller : stand(speaker) ?? speaker)
  const { size, move = 'yen', who } = scene.shot ?? { size: scene.actors.length === 1 || scene.actors.length === 2 ? 'trung' as const : 'toan' as const }
  add('camera', 'may-quay', { shot: { size, move }, ...(who && { who }) })
  const cutTo = ({ lineId, at = 'start', part, size: near, who: target, move }: SceneCut, id: string) => {
    const line = lines.find((l) => l.lineId === lineId)
    if (!line) return
    const seen = target ?? stand(voiceOf(line.speaker))
    add('camera', 'cat', { shot: { size: near, move: move ?? 'yen' }, ...(seen && { who: seen }), anchor: { lineId, at, ...(part !== undefined && { part }), seconds: 0 } }, id)
  }
  for (const c of scene.cuts ?? []) cutTo(c, `cat.${c.lineId}.${c.part ?? c.at ?? 'start'}`)
  autoCuts(scene, lines).forEach((c, i) => cutTo(c, `${SELF_CUT}.${c.lineId}.${c.at ?? i}`))
  add('background', scene.background.trim())
  const tallness = (times: number) => Math.min(TALLEST, ADULT * times)
  const stands = scene.actors.map(({ position }, i) => {
    const group = scene.actors.filter((a) => a.position === position)
    const order = scene.actors.slice(0, i).filter((a) => a.position === position).length
    return X[position] + (order - (group.length - 1) / 2) * CROWD
  })
  const spots = freeSpots(scene.actors.map((a) => X[a.position]), scene.props.length)
  // Đồ vật có người ngồi thì nằm ở chỗ người đó.
  const seated = (prop: string) => scene.actors.findIndex((a) => sameProp(a.on, prop))
  scene.props.forEach((prop, i) => add('prop', prop.trim(), { place: place(seated(prop) < 0 ? spots[i]! : stands[seated(prop)]!, FOOT, tallness(sizes.prop(prop))), layer: 10 }))
  for (const [i, actor] of scene.actors.entries()) {
    const { character, expression, position } = actor
    const seat = actor.on ? seatOf(actor.on) : undefined
    // Nằm trong đồ vật có thành: ngả đầu lên gối ở bên trái, thân khuất sau thành. Nằm ngang hẳn thì chân thò ra ngoài, mặt xoay ngược.
    const cradled = seat?.rim !== undefined && seat.pose === 'nam' && (actor.pose ?? 'nam') === 'nam'
    const x = stands[i]!
    const depth = DEPTH[actor.on ? 'thuong' : actor.depth ?? 'thuong']
    const goal = goalOf(actor, x, move === 'theo')
    // Có vào từ ngoài, hoặc còn đứng chờ với người khác, thì tới lúc đi mới quay theo hướng đi.
    const staged = Boolean(actor.enter || (actor.goAt && (actor.look || scene.actors.length > 1)))
    const look = facing(actor, x, stands.filter((_, k) => k !== i), teller, staged ? undefined : goal)
    const entering = actor.enter && { x: 0.5 + (actor.enter === 'right' ? 1 : -1) * (0.5 + OUT.past), ...(actor.run && { fast: true }) }
    const going = goal === undefined ? undefined : { x: goal, ...(actor.goAt && { lineId: actor.goAt }), run: move === 'theo' && goal !== X[actor.go as 'left'], ...(actor.run && { fast: true }), ...(staged && { turns: true }) }
    // Vào cảnh là đi ngay thì không trượt vào nữa.
    const effects: Effect[] = before.includes(person(character)) || entering || actor.on || (going && !going.lineId) ? [] : [{ name: ENTER[position], start: 0, duration: SLIDE }]
    add('actor', character, { expression, ...(cradled ? { turn: actor.turn ?? DEFAULT_TURN, face: 'phai' as const } : look === 'lung' ? { turn: BEHIND } : look !== 'thang' && { turn: actor.turn ?? DEFAULT_TURN, face: look }), ...(entering && { entering }), ...(actor.on && { on: { prop: actor.on.trim(), ...(cradled && CRADLE.on) } }), ...((actor.pose ?? actor.on) && { posing: cradled ? 'ngoi' as const : actor.pose ?? seat!.pose }), attends: { ...(last && last !== character && { last }), ...((actor.heads || cradled) && { heads: actor.heads ?? [] }) }, ...(actor.gesture && { acting: { id: actor.gesture, loop: loops(actor.gesture), ...(actor.gestureAt && { lineId: actor.gestureAt }) } }), ...(actor.reacts?.length && { reacting: actor.reacts }), ...(actor.frozen && { frozen: true }), ...(going && { going }), place: place(x, depth.y, Math.min(TALLEST, tallness(sizes.person(character)) * depth.k), position === 'right' && !cradled, cradled ? CRADLE.rotate : 0), layer: depth.layer + i + (look === 'lung' ? 10 : 0), effects })
  }
  for (const { lineId, seconds, speaker, chosen } of lines) add('voice', lineId, { duration: seconds, speaker: voiceOf(speaker), volume: 1, take: chosen ?? '' })
  for (const { lineId, text, speaker } of lines) add('caption', lineId, { text, ...(speaker !== NARRATOR && { speaker }) })
  for (const { sound, lineId, at = 'start', volume } of scene.sounds ?? []) {
    const found = sounds.find((s) => s.id === sound)
    if (!found || (lineId && !lines.some((l) => l.lineId === lineId))) continue
    const { seconds } = found
    add('sound', sound, { duration: Math.max(FRAME, seconds), volume: volume ?? (seconds > BED_SECONDS ? VOLUME.bed : VOLUME.hit), anchor: { ...(lineId && { lineId }), at, seconds, ...(isSteps(found) && { steps: true }) } }, `${sound}.${lineId ?? ''}.${at}`)
  }
  for (const { name, lineId, at = 'start', who, foe, fall, text } of scene.fx ?? []) {
    const line = lines.find((l) => l.lineId === lineId)
    if (lineId && !line) continue
    // Không nói rõ nhấn ai thì nhấn người đang nói, nếu họ có trong cảnh.
    const target = who ?? (isAct(name) || name === 'nuoc-ban' ? undefined : stand(line?.speaker ?? ''))
    const { seconds } = FX[name]
    add('fx', name, { duration: Math.max(1, seconds), ...(target && { who: target }), ...(foe && { foe }), ...(fall !== undefined && { fall }), ...(text && { text }), anchor: { ...(lineId && { lineId }), at, seconds } }, `${name}.${lineId ?? ''}.${at}`)
  }
  return { id: scene.id, beatId, tail, framed: true, ...(scene.light && { light: scene.light }), clips, removed: [], locked: [], kept: [] }
}

/** Ghép bản nháp mới với những gì đã chỉnh trong bản cũ. */
function merge(doc: Doc, { scenes, basis, pause }: Draft): Doc {
  const music = keepMusic(doc.music, doc.scenes.map((s) => s.id), scenes.map((s) => s.id))
  return {
    ...doc, basis, pause, ...(music && { music }),
    scenes: scenes.map((fresh) => {
      const before = doc.scenes.find((s) => s.id === fresh.id)
      if (!before) return fresh
      const old = before.framed ? before : reframe(before, fresh)
      // Đã có người đụng vào camera của cảnh thì app thôi tự cắt: giữ đúng những chỗ cắt đang có, kể cả chỗ chưa ai sửa.
      const planned = isFilmedByHand(old) ? withCuts(fresh.clips.filter((c) => !isSelfCut(c)), old.clips.filter(isSelfCut)) : fresh.clips
      const clips = planned.filter((c) => !old.removed.includes(c.id)).map((c) => {
        const edited = old.clips.find((x) => x.id === c.id)
        return edited ? { ...nudged(c, edited), ...take(edited, [...edited.locked, ...edited.kept]), locked: edited.locked, kept: edited.kept, ...(isCut(edited) && { take: edited.take }) } : c
      })
      // Khối tự thêm đứng lại sau đúng khối nó từng đứng sau, để nửa sau của câu bị cắt đôi vẫn nối liền.
      old.clips.forEach((c, i) => {
        if (c.auto) return
        const neighbour = clips.findIndex((x) => x.id === old.clips[i - 1]?.id)
        clips.splice(neighbour < 0 ? clips.length : neighbour + 1, 0, c)
      })
      const tail = [...old.locked, ...old.kept].includes('tail') ? old.tail : fresh.tail
      const next = follow(old, arrange({ ...fresh, clips, tail, removed: old.removed, locked: old.locked, kept: old.kept }, pause), pause)
      return before.framed ? next : hold(next, before, fresh)
    }),
  }
}

/** Chỗ đứng trong cảnh vẫn như lúc app dời thì giữ chỗ đã dời. */
const nudged = (c: Clip, { nudge, locked, kept }: Clip): Clip =>
  (nudge && c.place && Math.abs(c.place.x - nudge.from) < 1e-6 && ![...locked, ...kept].includes('place') ? { ...c, nudge, place: { ...c.place, x: nudge.to } } : c)
const isSelfCut = (c: Clip) => c.track === 'camera' && c.id.includes(`.camera.${SELF_CUT}.`)
/** Có khối camera thêm tay, đã chỉnh, hoặc đã bị bỏ. */
const isFilmedByHand = ({ clips, removed }: TimelineScene) =>
  removed.some((id) => id.includes('.camera.')) || clips.some((c) => c.track === 'camera' && (!c.auto || c.locked.length + c.kept.length > 0))
/** Xếp các chỗ cắt cũ vào sau những khối camera khác. Câu không còn trong cảnh thì chỗ cắt của câu đó cũng đi. */
function withCuts(clips: Clip[], cuts: Clip[]): Clip[] {
  const spoken = new Set(clips.filter((c) => c.track === 'voice').map((c) => c.ref))
  const at = clips.findLastIndex((c) => c.track === 'camera') + 1
  return clips.toSpliced(at, 0, ...cuts.filter((c) => spoken.has(c.anchor?.lineId)))
}
/** Khối camera nằm ở giây do người đặt, chứ không do câu nói quyết định. */
const isHandCut = (c: Clip) => c.track === 'camera' && !(isFree(c, 'start') && isFree(c, 'duration'))
/** Chỗ cắt khung đặt tay là đặt theo lời: câu dài ra hay ngắn đi thì nó vẫn ở đúng phần đó của câu. */
function follow(old: TimelineScene, next: TimelineScene, pause: number): TimelineScene {
  if (!old.clips.some(isHandCut)) return next
  const span = (s: TimelineScene, ref: string | undefined): [number, number] | undefined => {
    const spoken = s.clips.filter((c) => c.track === 'voice' && c.ref === ref)
    return spoken.length ? [Math.min(...spoken.map((c) => c.start)), Math.max(...spoken.map(clipEnd))] : undefined
  }
  const marks = [{ from: 0, to: 0 }]
  const lines = [...new Set(old.clips.filter((c) => c.track === 'voice').map((c) => c.ref))]
  const pairs = lines.flatMap((ref) => { const [was, now] = [span(old, ref), span(next, ref)]; return was && now ? [{ from: was[0], to: now[0] }, { from: was[1], to: now[1] }] : [] })
  for (const m of [...pairs.sort((a, b) => a.from - b.from), { from: sceneSeconds(old), to: sceneSeconds(next) }]) {
    const last = marks.at(-1)!
    if (m.from > last.from + 1e-6 && m.to >= last.to) marks.push(m)
  }
  const move = (t: number) => {
    const i = Math.max(1, marks.findIndex((m) => m.from >= t))
    const [a, b] = [marks[i - 1]!, marks[i]]
    return b && t <= b.from ? a.to + ((t - a.from) / (b.from - a.from)) * (b.to - a.to) : marks.at(-1)!.to + t - marks.at(-1)!.from
  }
  if (marks.every((m) => Math.abs(m.from - m.to) < 1e-6)) return next
  return arrange({ ...next, clips: next.clips.map((c) => { if (!isHandCut(c)) return c; const start = move(c.start); return { ...c, start, duration: Math.max(FRAME, move(clipEnd(c)) - start) } }) }, pause)
}

/** Cỡ khung chỉ cần đúng tỉ lệ: chỗ đứng trong khung ngang không phụ thuộc hình. */
const WIDE = { images: { get: () => undefined }, width: 16, height: 9 }
const isPlacedByHand = (c: Clip) => c.track !== 'caption' && c.place !== undefined && (!c.auto || c.locked.includes('place') || c.kept.includes('place'))
/** Cảnh dựng từ bản chưa có camera: đổi số liệu của hình đã kéo tay, để qua camera nó hiện ra đúng chỗ cũ, cỡ cũ. */
const reframe = (old: TimelineScene, fresh: TimelineScene): TimelineScene =>
  ({ ...old, clips: old.clips.map((c) => (isPlacedByHand(c) ? { ...c, place: toWorld(c.place!, cameraAt(fresh, WIDE, c.start)) } : c)) })
/** Người kéo tay to nhỏ khác thường làm trung cảnh tự lùi hay tiến; giữ camera ở khung đã dùng để đổi số liệu. */
function hold(next: TimelineScene, before: TimelineScene, fresh: TimelineScene): TimelineScene {
  if (!before.clips.some(isPlacedByHand)) return next
  const [was, now] = [cameraAt(fresh, WIDE, 0), cameraAt(next, WIDE, 0)]
  if (Math.max(Math.abs(was.x - now.x), Math.abs(was.y - now.y), Math.abs(was.zoom - now.zoom)) < 1e-6) return next
  const place: Place = { x: was.x, y: was.y, scale: was.zoom, rotate: 0, flip: false }
  return { ...next, clips: next.clips.map((c) => (c.track === 'camera' && c.auto ? { ...c, place, kept: [...new Set([...c.kept, 'place'])] } : c)) }
}

const isCut = ({ track, locked, kept }: Clip) => track === 'voice' && [...locked, ...kept].some((f) => f === 'duration' || f === 'offset')
const take = (clip: Clip, fields: string[]): Partial<ClipFields> => Object.fromEntries(fields.map((f) => [f, clip[f as keyof Clip]]))

const isSame = (a: MusicCue | undefined, b: MusicCue) => a !== undefined && (['sound', 'from', 'to', 'volume'] as const).every((k) => a[k] === b[k])

const glow = <T extends Pick<Timeline, 'lively'>>({ lively: _, ...doc }: T, on: boolean) => ({ ...doc, ...(on && { lively: true }) }) as T
/** Mọi cảnh mang đúng dấu `lively` của cả timeline, kể cả cảnh mới và cảnh vừa lấy lại từ bản cũ. */
const stamped = <T extends Timeline>(doc: T): T => ({
  ...doc, scenes: doc.scenes.map((s) => (Boolean(s.lively) === Boolean(doc.lively) ? s : arrange(glow(s, Boolean(doc.lively)), doc.pause))),
})

function restore(was: Doc, scenes: TimelineScene[], draft: Draft, music = was.music, lively = Boolean(was.lively)): Doc {
  const doc = glow(was, lively)
  const ids = doc.scenes.map((s) => s.id)
  // Cảnh có thể đã bị bỏ từ lần đặt nhạc đó.
  const back = { ...doc, ...(music && { music: music.filter((m) => ids.includes(m.from) && ids.includes(m.to)) }), scenes: doc.scenes.map((s) => scenes.find((x) => x.id === s.id) ?? s) }
  // Timeline đang cũ thì chỉ trả đúng những cảnh đó: cả phim chỉ đổi theo bản mới khi bấm dựng lại.
  return isOld(doc) || doc.basis !== draft.basis ? back : merge(back, draft)
}
/** Trả một trường về tự động khi timeline đang cũ thì chỉ cảnh đó theo bản nháp mới. */
function mergeOnly(doc: Doc, draft: Draft, ids: Set<string>): Doc {
  const merged = merge(doc, draft)
  return { ...doc, scenes: doc.scenes.map((s) => (ids.has(s.id) ? merged.scenes.find((x) => x.id === s.id) ?? s : s)) }
}
/** Tập dựng từ bản chưa có camera. */
const isOld = (doc: Doc) => doc.scenes.some((s) => !s.framed)

const without = (list: string[], gone: string[]) => list.filter((x) => !gone.includes(x))
const label = (clip: Clip) => `${clip.track} "${clip.text ?? clip.ref ?? clip.id}"`

/** Áp một thay đổi thẳng vào `doc`. Ném lỗi thì cả lô bị bỏ vì `doc` chưa được ghi. */
function apply({ scenes }: Doc, patch: ClipPatch, by: EditedBy, takes: Draft['takes']): void {
  const scene = scenes.find((s) => s.id === patch.sceneId)
  if (!scene) throw new NotFoundError(`Không có cảnh "${patch.sceneId}" trong timeline`)
  const refuse = (clip: string, field: string) => {
    if (by === 'agent') throw new InvalidError(`Khối ${clip}: chủ kênh đã tự chỉnh "${field}". Chỉ đổi khi chủ kênh bảo`)
  }
  const mark = (target: { locked: string[]; kept: string[] }, fields: string[]) => {
    const list = by === 'owner' ? 'locked' : 'kept'
    target[list] = [...new Set([...target[list], ...fields])]
    if (by === 'owner') target.kept = without(target.kept, fields)
  }
  if (patch.tail !== undefined) {
    if (scene.locked.includes('tail')) refuse('khoảng nghỉ cuối cảnh', 'tail')
    scene.tail = patch.tail
    mark(scene, ['tail'])
  }
  const known = (track: Track | undefined, ref: string | undefined) => {
    if (track === 'fx' && !isFx(ref)) throw new InvalidError(`Không có hiệu ứng "${ref ?? ''}". Đặt ref là một trong: ${FX_NAMES.join(', ')}`)
  }
  if (patch.id === undefined) {
    if (!patch.set && patch.tail !== undefined) return
    if (patch.track === 'fx') known(patch.track, patch.set?.ref)
    // Hiệu ứng có độ dài vốn có; loại kéo tới hết cảnh và đòn đánh ngã thì theo cảnh.
    if (patch.track === 'fx' && patch.set && patch.set.duration === undefined) {
      const { seconds } = FX[patch.set.ref as FxName]
      patch = { ...patch, set: { ...patch.set, duration: seconds || 1, ...((!seconds || patch.set.fall) && { fill: true }) } }
    }
    if (!patch.track || patch.set?.start === undefined || patch.set.duration === undefined) throw new InvalidError('Khối mới cần có track, start và duration')
    if (patch.track === 'camera' && !scene.framed) throw new InvalidError('Cảnh này dựng từ bản chưa có camera. Bấm Cập nhật timeline (build_timeline) rồi thêm lại')
    const clip: Clip = { effects: [], ...patch.set, start: patch.set.start, duration: patch.set.duration, id: newId(), track: patch.track, auto: false, locked: [], kept: [], ...(patch.track === 'voice' && { take: takes.get(patch.set.ref ?? '') }) }
    mark(clip, Object.keys(patch.set))
    const after = scene.clips.findIndex((c) => c.id === patch.after)
    scene.clips.splice(after < 0 ? scene.clips.length : after + 1, 0, clip)
    return
  }
  const clip = scene.clips.find((c) => c.id === patch.id)
  if (!clip) throw new NotFoundError(`Không có khối "${patch.id}" trong cảnh này. Có thể nó vừa bị xóa`)
  if (patch.remove) {
    if (clip.locked.length) refuse(label(clip), clip.locked.join(', '))
    scene.clips = scene.clips.filter((c) => c !== clip)
    if (clip.auto) scene.removed.push(clip.id)
    return
  }
  const fields = Object.keys(patch.set ?? {})
  const locked = [...fields, ...(patch.unlock ?? [])].find((f) => clip.locked.includes(f))
  if (locked) refuse(label(clip), locked)
  if (patch.set && 'ref' in patch.set) known(clip.track, patch.set.ref)
  Object.assign(clip, withFill(patch.set ?? {}))
  if (patch.set?.place) delete clip.nudge
  if (clip.track === 'voice' && fields.some((f) => f === 'duration' || f === 'offset')) clip.take = takes.get(clip.ref ?? '')
  mark(clip, fields)
  // Khối tự thêm không có bản tự động; bỏ khung đã kéo thì camera tính lại theo cỡ cảnh, bỏ đường đi thì đứng yên.
  if (patch.unlock && !clip.auto) for (const f of patch.unlock) if (f === 'to' || f === 'path' || f === 'from' || f === 'faces' || f === 'poses' || f === 'on' || (clip.track === 'camera' && (f === 'place' || f === 'tall'))) delete clip[f]
  if (patch.unlock && clip.auto) {
    // `fill` đi cùng độ dài và không có nút riêng; độ dài của hiệu ứng thì đi cùng kiểu của nó.
    const back = [...patch.unlock]
    if (clip.track === 'fx' && back.includes('ref')) back.push('duration')
    if (back.includes('turn')) back.push('face')
    if (back.includes('duration')) back.push('fill')
    clip.locked = without(clip.locked, back)
    clip.kept = without(clip.kept, back)
  }
}
