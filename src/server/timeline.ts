import { z } from 'zod'
import { NARRATOR, type BoardView, type Scene, type SceneActor, type ScriptView } from '../shared/episode.ts'
import {
  BED_SECONDS, FRAME, TimelineSceneSchema, TimelineSchema, arrange, findOverlaps, totalSeconds, withFill,
  type Clip, type ClipFields, type ClipPatch, type Effect, type Overlap, type Place, type Timeline, type TimelineScene, type TimelineView, type Track,
} from '../shared/timeline.ts'
import { FX, FX_NAMES, isFx } from '../shared/fx.ts'
import type { Sound } from '../shared/sound.ts'
import type { VoiceView } from '../shared/voice.ts'
import { InvalidError, NotFoundError } from './errors.ts'
import { hash, newId, type ScriptService } from './script.ts'
import { ConflictError, type Store } from './store.ts'
import { DEFAULT_TURN } from '../shared/paper/turn.ts'
import { checkGesture, type GestureService } from './gestures.ts'
import { checkTurn, type TurnService } from './turns.ts'
import type { SoundService } from './sounds.ts'
import type { StoryboardService } from './storyboard.ts'
import type { VoiceService } from './voice.ts'

const MAX_UNDO = 100
const TAIL = 0.3
const LAST_TAIL = 0.8
const SLIDE = 0.4
const X = { left: 0.22, center: 0.5, right: 0.78 }
/** Hai người cùng đứng một chỗ thì đứng cách nhau bấy nhiêu. */
const CROWD = 0.14
/** Luôn nhỏ hơn giọng (1). */
const VOLUME = { bed: 0.2, hit: 0.6 }
const ENTER = { left: 'slide-left', center: 'slide-up', right: 'slide-right' } as const

/** Nội dung các cảnh trước và sau một lần chỉnh. */
const StepSchema = z.object({ before: z.array(TimelineSceneSchema), after: z.array(TimelineSceneSchema) })
type Step = z.infer<typeof StepSchema>
const DocSchema = TimelineSchema.extend({ undo: z.array(StepSchema), redo: z.array(StepSchema) })
type Doc = z.infer<typeof DocSchema>
export type EditedBy = 'owner' | 'agent'

interface Draft { scenes: TimelineScene[]; basis: string; pause: number; unplaced: number; takes: Map<string, string> }

export class TimelineService {
  constructor(
    private readonly store: Store, private readonly script: ScriptService,
    private readonly board: StoryboardService, private readonly voice: VoiceService, private readonly sounds: SoundService, private readonly turns: TurnService, private readonly gestures: GestureService,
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
      const next = doc ? merge(doc, draft) : { rev: 0, basis: draft.basis, pause: draft.pause, scenes: draft.scenes, undo: [], redo: [] }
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
      const inUse = new Set(doc.scenes.flatMap((s) => s.clips.map((c) => c.turn)))
      const moving = new Set(doc.scenes.flatMap((s) => s.clips.flatMap((c) => c.gestures?.map((g) => g.id) ?? [])))
      for (const patch of patches) {
        checkTurn(patch.set?.turn, usable, inUse, true)
        for (const { id } of patch.set?.gestures ?? []) checkGesture(id, gestures, moving)
      }
      for (const patch of patches) apply(doc, patch, by, draft.takes)
      const next = patches.some((p) => p.unlock?.length) ? merge(doc, draft) : { ...doc, scenes: doc.scenes.map((s) => (ids.has(s.id) ? arrange(s, doc.pause) : s)) }
      const after = structuredClone(next.scenes.filter((s) => ids.has(s.id)))
      return { ...next, undo: [...doc.undo, { before, after }].slice(-MAX_UNDO), redo: [] }
    })
  }

  undo(slug: string, rev: number): Promise<TimelineView> {
    return this.change(slug, rev, (doc, draft) => {
      const step = doc.undo.at(-1)
      if (!step) throw new InvalidError('Không còn gì để hoàn tác')
      return { ...restore(doc, step.before, draft), undo: doc.undo.slice(0, -1), redo: [...doc.redo, step] }
    })
  }

  redo(slug: string, rev: number): Promise<TimelineView> {
    return this.change(slug, rev, (doc, draft) => {
      const step = doc.redo.at(-1)
      if (!step) throw new InvalidError('Không có gì để làm lại')
      return { ...restore(doc, step.after, draft), undo: [...doc.undo, step], redo: doc.redo.slice(0, -1) }
    })
  }

  private async change(slug: string, rev: number, edit: (doc: Doc, draft: Draft) => Doc): Promise<TimelineView> {
    const [doc, draft] = await Promise.all([this.read(slug), this.draft(slug)])
    if (!doc) throw new InvalidError('Tập này chưa dựng timeline')
    if (doc.rev !== rev) throw new ConflictError()
    return view(await this.store.write(this.path(slug), edit(doc, draft), rev), draft)
  }

  /** Bản nháp dựng hoàn toàn từ kịch bản, cảnh và giọng. Cùng đầu vào thì luôn ra cùng kết quả. */
  private async draft(slug: string): Promise<Draft> {
    const [script, board, voice, sounds, gestures, own] = await Promise.all([this.script.get(slug), this.board.get(slug), this.voice.get(slug), this.sounds.all(), this.gestures.usable(), this.gestures.all()])
    const loops = (id: string) => Boolean(gestures[id]?.loop ?? own[id]?.loop)
    return script ? draftOf(script, board, voice, sounds, loops) : { scenes: [], basis: hash([]), pause: 0, unplaced: 0, takes: new Map() }
  }

  private async archive(slug: string, doc: Doc): Promise<void> {
    await this.store.write(`episodes/${slug}/versions/timeline-${doc.rev}.json`, doc, 0).catch((e) => {
      if (!(e instanceof ConflictError)) throw e // đã được cất ở lần thử trước
    })
  }

  private read = (slug: string) => this.store.read(this.path(slug), DocSchema)
  private path = (slug: string) => `episodes/${slug}/timeline.json`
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

function draftOf(script: ScriptView, board: BoardView, voice: VoiceView, sounds: Sound[], loops: (gesture: string) => boolean): Draft {
  const pause = voice.pauseSeconds
  const placed = new Set<string>()
  let before: string[] = []
  const scenes = script.beats.flatMap((beat) => {
    const drawn = board.beats.find((b) => b.beatId === beat.id)?.current?.scenes ?? []
    return drawn.map((s, i) => {
      s.lineIds.forEach((id) => placed.add(id))
      const scene = draftScene(s, beat.id, voice, sounds, loops, before, i === drawn.length - 1 ? LAST_TAIL : TAIL)
      before = s.actors.map((a) => a.character)
      return arrange(scene, pause)
    })
  })
  const unplaced = voice.lines.filter((l) => !placed.has(l.lineId)).length
  return { scenes, pause, unplaced, takes: new Map(voice.lines.map((l) => [l.lineId, l.chosen ?? ''])), basis: hash([scenes, pause]) }
}

const SPOTS = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.12, 0.88]
/** Chỗ đứng cho `count` đạo cụ sao cho cách người và cách nhau xa nhất, ưu tiên gần giữa khung. */
function freeSpots(people: number[], count: number): number[] {
  if (count > 4) return Array.from({ length: count }, (_, i) => (i + 1) / (count + 1))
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

/** Quay sang phải hoặc trái, hay nhìn thẳng. Người dẫn chuyện nói với khán giả nên không tự quay. */
function facing({ character, look }: SceneActor, x: number, others: number[]): 'trai' | 'thang' | 'phai' {
  if (look) return look
  if (character === NARRATOR || !others.length) return 'thang'
  const aim = others.reduce((sum, o) => sum + o, 0) / others.length - x
  return Math.abs(aim) < 0.01 ? 'thang' : aim > 0 ? 'phai' : 'trai'
}

function draftScene(scene: Scene, beatId: string, voice: VoiceView, sounds: Sound[], loops: (gesture: string) => boolean, before: string[], tail: number): TimelineScene {
  const clips: Clip[] = []
  const used = new Set<string>()
  const add = (track: Track, ref: string, extra: Partial<Clip> = {}, key = ref) => {
    let id = `${scene.id}.${track}.${key}`
    while (used.has(id)) id += '+'
    used.add(id)
    clips.push({ id, track, ref, start: 0, duration: 1, effects: [], auto: true, locked: [], kept: [], ...extra })
  }
  const place = (x: number, y: number, scale: number, flip = false): Place => ({ x, y, scale, rotate: 0, flip })
  add('background', scene.background.trim(), { effects: [{ name: 'zoom-in', start: 0, duration: 0 }] })
  const spots = freeSpots(scene.actors.map((a) => X[a.position]), scene.props.length)
  scene.props.forEach((prop, i) => add('prop', prop.trim(), { place: place(spots[i]!, 0.95, 0.32), layer: 10 }))
  const stands = scene.actors.map(({ position }, i) => {
    const group = scene.actors.filter((a) => a.position === position)
    const order = scene.actors.slice(0, i).filter((a) => a.position === position).length
    return X[position] + (order - (group.length - 1) / 2) * CROWD
  })
  for (const [i, actor] of scene.actors.entries()) {
    const { character, expression, position } = actor
    const x = stands[i]!
    const look = facing(actor, x, stands.filter((_, k) => k !== i))
    const effects: Effect[] = before.includes(character) ? [] : [{ name: ENTER[position], start: 0, duration: SLIDE }]
    add('actor', character, { expression, ...(look !== 'thang' && { turn: actor.turn ?? DEFAULT_TURN, face: look }), ...(actor.gesture && { acting: { id: actor.gesture, loop: loops(actor.gesture) } }), place: place(x, 0.95, 0.72, position === 'right'), layer: 20 + i, effects })
  }
  // Câu đã bị bỏ khỏi kịch bản thì bỏ qua.
  const lines = scene.lineIds.flatMap((id) => voice.lines.find((l) => l.lineId === id) ?? []).filter((l) => l.seconds > 0)
  for (const { lineId, seconds, speaker, chosen } of lines) add('voice', lineId, { duration: seconds, speaker, volume: 1, take: chosen ?? '' })
  for (const { lineId, text, speaker } of lines) add('caption', lineId, { text, ...(speaker !== NARRATOR && { speaker }) })
  for (const { sound, lineId, at = 'start', volume } of scene.sounds ?? []) {
    const found = sounds.find((s) => s.id === sound)
    if (!found || (lineId && !lines.some((l) => l.lineId === lineId))) continue
    const { seconds } = found
    add('sound', sound, { duration: Math.max(FRAME, seconds), volume: volume ?? (seconds > BED_SECONDS ? VOLUME.bed : VOLUME.hit), anchor: { ...(lineId && { lineId }), at, seconds } }, `${sound}.${lineId ?? ''}.${at}`)
  }
  for (const { name, lineId, at = 'start', who, text } of scene.fx ?? []) {
    const line = lines.find((l) => l.lineId === lineId)
    if (lineId && !line) continue
    // Không nói rõ nhấn ai thì nhấn người đang nói, nếu họ có trong cảnh.
    const target = who ?? scene.actors.find((a) => a.character === line?.speaker)?.character
    const { seconds } = FX[name]
    add('fx', name, { duration: Math.max(1, seconds), ...(target && { who: target }), ...(text && { text }), anchor: { ...(lineId && { lineId }), at, seconds } }, `${name}.${lineId ?? ''}.${at}`)
  }
  return { id: scene.id, beatId, tail, clips, removed: [], locked: [], kept: [] }
}

/** Ghép bản nháp mới với những gì đã chỉnh trong bản cũ. */
function merge(doc: Doc, { scenes, basis, pause }: Draft): Doc {
  return {
    ...doc, basis, pause,
    scenes: scenes.map((fresh) => {
      const old = doc.scenes.find((s) => s.id === fresh.id)
      if (!old) return fresh
      const clips = fresh.clips.filter((c) => !old.removed.includes(c.id)).map((c) => {
        const edited = old.clips.find((x) => x.id === c.id)
        return edited ? { ...c, ...take(edited, [...edited.locked, ...edited.kept]), locked: edited.locked, kept: edited.kept, ...(isCut(edited) && { take: edited.take }) } : c
      })
      // Khối tự thêm đứng lại sau đúng khối nó từng đứng sau, để nửa sau của câu bị cắt đôi vẫn nối liền.
      old.clips.forEach((c, i) => {
        if (c.auto) return
        const neighbour = clips.findIndex((x) => x.id === old.clips[i - 1]?.id)
        clips.splice(neighbour < 0 ? clips.length : neighbour + 1, 0, c)
      })
      const tail = [...old.locked, ...old.kept].includes('tail') ? old.tail : fresh.tail
      return arrange({ ...fresh, clips, tail, removed: old.removed, locked: old.locked, kept: old.kept }, pause)
    }),
  }
}

const isCut = ({ track, locked, kept }: Clip) => track === 'voice' && [...locked, ...kept].some((f) => f === 'duration' || f === 'offset')
const take = (clip: Clip, fields: string[]): Partial<ClipFields> => Object.fromEntries(fields.map((f) => [f, clip[f as keyof Clip]]))

function restore(doc: Doc, scenes: TimelineScene[], draft: Draft): Doc {
  return merge({ ...doc, scenes: doc.scenes.map((s) => scenes.find((x) => x.id === s.id) ?? s) }, draft)
}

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
    if (!patch.track || patch.set?.start === undefined || patch.set.duration === undefined) throw new InvalidError('Khối mới cần có track, start và duration')
    known(patch.track, patch.set.ref)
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
  if (clip.track === 'voice' && fields.some((f) => f === 'duration' || f === 'offset')) clip.take = takes.get(clip.ref ?? '')
  mark(clip, fields)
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
