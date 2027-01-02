import type { Script } from '../shared/episode.ts'
import { SceneReviewSchema, type ReviewStage, type ReviewedScene, type SceneNote, type SceneReview, type SceneReviewView } from '../shared/sceneReview.ts'
import { STAGING_KINDS, checkStaging } from '../shared/staging.ts'
import { layoutTimes, type TimelineScene } from '../shared/timeline.ts'
import { isAct, isStrike } from '../shared/fx.ts'
import { mutate } from './assets.ts'
import { InvalidError } from './errors.ts'
import type { MomentService, Take } from './moments.ts'
import { hash, type ScriptService } from './script.ts'
import type { Store } from './store.ts'
import type { StoryboardService } from './storyboard.ts'
import type { TimelineService } from './timeline.ts'

/** Cảnh có người đi, đánh, cầm đồ thì hai lần nhìn không được cách nhau quá bấy nhiêu giây. */
const STEP = 3
const SHORTEST = 15
const MAX_AT_ONCE = 12
const TALKING = ['noi', 'khong']
const empty = (): SceneReview => ({ rev: 0, board: {}, video: {} })

interface Now { id: string; beatId: string; number: number; basis: string; from?: number; to?: number; moves?: boolean }

/** Có chuyển động mà ảnh tĩnh không cho thấy đúng hay sai. */
const moves = ({ clips }: TimelineScene) => clips.some((c) => Boolean(c.path || c.from || c.poses?.length || c.gestures?.some((g) => !TALKING.includes(g.id))) || (c.track === 'fx' && (isStrike(c.ref) || isAct(c.ref))))
const words = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** Bảng rà từng cảnh: app tự ghi agent đã xem những khung nào, agent khai từng cảnh, và chưa đủ thì chưa duyệt, chưa xuất được. */
export class SceneReviewService {
  constructor(private readonly store: Store, private readonly script: ScriptService, private readonly board: StoryboardService, private readonly timeline: TimelineService, private readonly moments: MomentService) {}

  async get(slug: string, stage: ReviewStage): Promise<SceneReviewView> {
    const [now, doc, hints] = await Promise.all([this.now(slug, stage), this.read(slug), this.hints(slug)])
    const scenes = now.map(({ basis, moves: moving, ...s }): ReviewedScene => {
      const entry = doc[stage][s.id]
      const fresh = entry?.basis === basis ? entry : undefined
      const stills = Boolean(fresh && fresh.got.length >= fresh.shots)
      const look = !moving || (fresh && watched(fresh.at, s.to! - s.from!)) ? (stills ? undefined : stage === 'board' ? 'view_sketch của ý này, xem hết các khung' : `view_scenes với sceneId ${s.id}`)
        : `view_motion từ ${s.from!.toFixed(1)} tới ${s.to!.toFixed(1)} giây, khung cách nhau dưới ${STEP} giây${stills ? '' : `; và view_scenes với sceneId ${s.id}`}`
      const note = fresh?.note
      return { ...s, state: look ? 'unseen' : !note ? 'seen' : note.problem ? 'fix' : 'done', ...(look && { look }), hints: hints.get(s.id) ?? [], ...(note && { note }) }
    })
    return { stage, left: scenes.filter((s) => s.state !== 'done').length, scenes }
  }

  async submit(slug: string, stage: ReviewStage, notes: SceneNote[]): Promise<SceneReviewView> {
    if (!notes.length || notes.length > MAX_AT_ONCE) throw new InvalidError(`Mỗi lần rà từ 1 tới ${MAX_AT_ONCE} cảnh`)
    const { scenes } = await this.get(slug, stage)
    const said = new Map(scenes.flatMap((s) => (s.note ? [[s.id, words(s.note.doing)] as const] : [])))
    for (const note of notes) {
      const scene = scenes.find((s) => s.id === note.sceneId)
      if (!scene) throw new InvalidError(`Không có cảnh "${note.sceneId}" ở bước này`)
      const name = `Cảnh ${scene.number} (${scene.id})`
      if (scene.state === 'unseen') throw new InvalidError(`${name} chưa xem đủ nên chưa rà được. Xem bằng ${scene.look}`)
      if (note.doing.length < SHORTEST) throw new InvalidError(`${name}: doing phải kể rõ ai làm gì, với đồ vật nào, ở câu nào. Không ai làm gì thì đó là lỗi, ghi vào problem rồi sửa`)
      if (!note.said || !note.joins) throw new InvalidError(`${name}: cần đủ said (lời nhắc gì, thấy ở đâu) và joins (nối với cảnh trước thế nào)`)
      const same = [...said].find(([id, text]) => id !== scene.id && text === words(note.doing))
      if (same) throw new InvalidError(`${name}: doing giống hệt cảnh ${scenes.find((s) => s.id === same[0])!.number}. Mỗi cảnh kể đúng việc của cảnh đó`)
      said.set(scene.id, words(note.doing))
      if (scene.hints.length && !note.problem && !note.keep) throw new InvalidError(`${name}: máy còn nhắc ${scene.hints.join('; ')}. Sửa cảnh, hoặc nói vì sao để nguyên trong keep`)
    }
    await mutate(this.store, this.path(slug), SceneReviewSchema, (doc) => {
      for (const { sceneId, ...note } of notes) doc[stage][sceneId]!.note = note
    }, empty())
    return this.get(slug, stage)
  }

  /** Agent vừa xem các khung `from`... của tờ phác thảo một ý. */
  async sawSketch(slug: string, beatId: string, from: number, count: number): Promise<void> {
    const [{ takes }, now] = await Promise.all([this.moments.sketch(slug, beatId), this.now(slug, 'board', true)])
    await this.saw(slug, 'board', now, takes, takes.slice(from - 1, from - 1 + count).map((t) => t.at))
  }

  /** Agent vừa xem video ở những giây này. */
  async sawVideo(slug: string, seconds: number[]): Promise<void> {
    const [takes, now] = await Promise.all([this.moments.takes(slug), this.now(slug, 'video')])
    await this.saw(slug, 'video', now, takes, seconds)
  }

  async sawTakes(slug: string, from: number, count: number): Promise<void> {
    await this.sawVideo(slug, (await this.moments.takes(slug)).slice(from - 1, from - 1 + count).map((t) => t.at))
  }

  /** Còn cảnh chưa rà thì không cho agent đi tiếp. */
  async mustBeDone(slug: string, stage: ReviewStage, which: (s: ReviewedScene) => boolean): Promise<void> {
    const left = (await this.get(slug, stage)).scenes.filter((s) => s.state !== 'done' && which(s))
    if (!left.length) return
    const list = (all: ReviewedScene[]) => `cảnh ${all.slice(0, 8).map((s) => s.number).join(', ')}${all.length > 8 ? '...' : ''}`
    const fix = left.filter((s) => s.state === 'fix')
    const rest = left.filter((s) => s.state !== 'fix')
    throw new InvalidError([
      `Chưa ${stage === 'board' ? 'duyệt' : 'xuất'} được vì bạn chưa rà xong từng cảnh.`,
      ...(rest.length ? [`Chưa xem hoặc chưa rà ${rest.length} cảnh: ${list(rest)}. Xem bằng ${stage === 'board' ? 'view_sketch' : 'view_scenes và view_motion'}, rồi gửi review_scenes với stage ${stage}; get_scene_review cho biết còn thiếu gì.`] : []),
      ...(fix.length ? [`Bạn đã ghi ${fix.length} cảnh cần sửa: ${list(fix)}. Sửa, xem lại rồi rà lại.`] : []),
    ].join(' '))
  }

  /** Câu nhắc ở chỗ kiểm tra trước khi xuất; trống là đã rà hết, hoặc tập này AI chưa từng rà (`always` thì vẫn nhắc). */
  async warning(slug: string, always: boolean): Promise<string | undefined> {
    if (!always && !Object.keys((await this.read(slug)).video).length) return undefined
    const { left } = await this.get(slug, 'video')
    return left ? `AI chưa rà lại ${left} cảnh sau khi dựng` : undefined
  }

  private async saw(slug: string, stage: ReviewStage, now: Now[], takes: Take[], seconds: number[]): Promise<void> {
    const starts = new Map<string, number>()
    let total = 0
    for (const t of takes) {
      if (!starts.has(t.sceneId)) starts.set(t.sceneId, t.at - t.seconds / 2)
      total = Math.max(total, t.at + t.seconds / 2)
    }
    const seen = now.flatMap(({ id, basis }) => {
      const mine = takes.filter((t) => t.sceneId === id)
      if (!mine.length) return []
      const got = mine.flatMap((t, i) => (seconds.some((s) => Math.abs(s - t.at) <= t.seconds / 2) ? [i] : []))
      const last = mine.at(-1)!
      const at = seconds.filter((s) => s >= starts.get(id)! - 1e-6 && s <= last.at + last.seconds / 2 + 1e-6).map((s) => Math.round((s - starts.get(id)!) * 100) / 100)
      return got.length || at.length ? [{ id, basis, shots: mine.length, got, at }] : []
    })
    if (!seen.length) return
    await mutate(this.store, this.path(slug), SceneReviewSchema, (doc) => {
      for (const { id, basis, shots, got, at } of seen) {
        const old = doc[stage][id]
        const kept = old?.basis === basis ? old : undefined
        const union = (a: number[] = [], b: number[]) => [...new Set([...a, ...b])].sort((x, y) => x - y)
        doc[stage][id] = { basis, shots, got: union(kept?.got, got), at: union(kept?.at, at), ...(kept?.note && { note: kept.note }) }
      }
    }, empty())
  }

  /** Các cảnh bây giờ. Mỗi cảnh băm kèm chỗ nối với cảnh ngay trước, vì cảnh trước đổi thì chỗ nối cũng đổi. */
  private async now(slug: string, stage: ReviewStage, proposed = false): Promise<Now[]> {
    if (stage === 'video') {
      const scenes = (await this.timeline.get(slug))?.timeline.scenes ?? []
      const times = layoutTimes({ scenes } as Parameters<typeof layoutTimes>[0])
      const edge = (s?: TimelineScene) => s?.clips.filter((c) => ['background', 'actor', 'prop'].includes(c.track)).map((c) => [c.track, c.ref, c.place])
      return scenes.map((s, i) => ({ id: s.id, beatId: s.beatId, number: i + 1, basis: hash([s, edge(scenes[i - 1])]), from: times[i]!.start, to: times[i]!.start + times[i]!.seconds, moves: moves(s) }))
    }
    const [board, script] = await Promise.all([this.board.get(slug), this.script.get(slug)])
    const text = new Map((script?.beats ?? []).flatMap((b) => b.lines.map((l) => [l.id, l.text] as const)))
    const all = board.beats.flatMap((b) => ((proposed ? b.proposal : undefined) ?? b.current)?.scenes.map((scene) => ({ beatId: b.beatId, scene })) ?? [])
    return all.map(({ beatId, scene }, i) => {
      const before = all[i - 1]?.scene
      return { id: scene.id, beatId, number: i + 1, basis: hash([scene, scene.lineIds.map((id) => text.get(id)), before && [before.background, before.props, before.actors.map((a) => [a.character, a.position, a.go])]]) }
    })
  }

  private async hints(slug: string): Promise<Map<string, string[]>> {
    const [script, board] = await Promise.all([this.script.get(slug), this.board.get(slug)])
    const found = new Map<string, string[]>()
    if (!script) return found
    for (const { kind, places } of checkStaging(script as Script & typeof script, board.beats.map((b) => ({ beatId: b.beatId, scenes: b.current?.scenes ?? [] })))) {
      for (const { sceneId, note } of places) if (sceneId) found.set(sceneId, [...(found.get(sceneId) ?? []), `${note ? `${note}: ` : ''}${STAGING_KINDS[kind]}`])
    }
    return found
  }

  private read = async (slug: string): Promise<SceneReview> => (await this.store.read(this.path(slug), SceneReviewSchema)) ?? empty()
  private path = (slug: string) => `episodes/${slug}/scene-review.json`
}

function watched(at: number[], seconds: number): boolean {
  return [0, ...at, seconds].every((t, i, all) => i === 0 || t - all[i - 1]! <= STEP + 0.01) && at.length > 1
}
