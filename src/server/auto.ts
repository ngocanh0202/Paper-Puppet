import { AUTO_STOPS, AutoSchema, reaches, type Auto, type AutoNoteKind, type AutoStatus, type AutoStop, type AutoView } from '../shared/auto.ts'
import { checkDialogue } from '../shared/dialogue.ts'
import { hostScenes, type Beat, type BoardBeat } from '../shared/episode.ts'
import { sameName } from '../shared/names.ts'
import { checkStaging, stagingText } from '../shared/staging.ts'
import type { ItemKind } from '../shared/schema.ts'
import { approvedNow } from '../shared/takes.ts'
import { mutate } from './assets.ts'
import type { CharacterService } from './characters.ts'
import type { EpisodeService } from './episodes.ts'
import { InvalidError } from './errors.ts'
import type { LibraryService } from './library.ts'
import type { ProfileService } from './profile.ts'
import type { PublishService } from './publish.ts'
import type { RenderService } from './render.ts'
import type { ResearchService } from './research.ts'
import { hash, newId, type ScriptService } from './script.ts'
import type { ShortService } from './shorts.ts'
import type { Store } from './store.ts'
import type { StoryReviewService } from './storyReview.ts'
import type { StoryboardService } from './storyboard.ts'
import type { StyleService } from './styles.ts'
import type { TimelineService } from './timeline.ts'
import type { VoiceService } from './voice.ts'

/** Loại việc, ghi ở `config.auto` của đường dẫn. Đường dẫn không ghi thì chế độ tự động không mở. */
export type AutoKind = 'angle' | 'beats' | 'stagings' | 'lines' | 'linesOk' | 'scenesNew' | 'scenes' | 'scenesOk' | 'shortNew' | 'short' | 'shortOk' | 'point' | 'base' | 'character' | 'item' | 'post' | 'voices'
interface Params { slug: string; id: string; kind: string }
/** Nội dung hiện tại của các phần sắp bị đổi; `null` là còn trống. */
type Parts = Record<string, string | null>
type Body = Record<string, unknown>

/** Việc nào thuộc chặng nào. Không ghi là chặng video. */
const STAGE: Partial<Record<AutoKind, AutoStop>> = { angle: 'script', beats: 'script', stagings: 'script', lines: 'script', linesOk: 'script', point: 'script', scenesNew: 'scenes', scenes: 'scenes', scenesOk: 'scenes' }
/** Gửi đề xuất là việc thường của agent, không cần phép. */
const isOffer = (kind: AutoKind) => kind === 'stagings' || kind === 'scenesNew' || kind === 'shortNew'
const MAX_TRIES = 5
const MAX_NOTES = 300
const empty = (): Auto => ({ rev: 0, on: false, notes: [], mine: {}, held: {}, tries: {} })
const ideaOf = ({ idea, factIds }: Pick<Beat, 'idea' | 'factIds'>) => hash([idea, factIds])
const linesOf = (beat?: Beat) => (beat?.lines.length ? hash(beat.lines) : null)
const scenesOf = (entry?: BoardBeat) => (entry?.current ? hash(entry.current.scenes) : null)
const OWNERS = 'Phần này chủ kênh đã tự làm, sửa hoặc duyệt nên không đổi được. Giữ nguyên, có ý kiến thì ghi bằng log_auto_step'
const isOk = (kind: AutoKind) => kind === 'linesOk' || kind === 'scenesOk' || kind === 'shortOk'

/** Chế độ tự động: tập nào đang bật thì agent được làm thay các bước duyệt của tập đó, trừ phần chủ kênh đã đụng tới. */
export class AutoService {
  constructor(
    private readonly store: Store, private readonly channel: string, private readonly episodes: EpisodeService, private readonly research: ResearchService,
    private readonly script: ScriptService, private readonly board: StoryboardService, private readonly review: StoryReviewService, private readonly shorts: ShortService,
    private readonly characters: CharacterService, private readonly library: LibraryService, private readonly voice: VoiceService, private readonly timeline: TimelineService,
    private readonly renders: RenderService, private readonly styles: StyleService, private readonly profiles: ProfileService, private readonly publish: PublishService,
  ) {}

  async view(slug: string): Promise<AutoView> {
    const [{ rev, on, until = 'video', startedAt, notes, report }, style, profile] = await Promise.all([this.read(slug), this.styles.active(this.channel), this.profiles.get(this.channel)])
    const setup = until !== 'video' ? [] : [...(style ? [] : ['Chốt một style vẽ ở tab Style']), ...(profile.narratorVoice ? [] : ['Chọn giọng đọc của kênh ở tab Kịch bản, bước Giọng'])]
    return { rev, on, until, notes, setup, ...(startedAt && { startedAt }), ...(report && { report }) }
  }

  async status(slug: string): Promise<AutoStatus> {
    await this.episodes.get(slug)
    const [view, todo] = await Promise.all([this.view(slug), this.todo(slug)])
    return { ...view, todo }
  }

  /** `step`: chỉ tính là bật khi chủ kênh giao làm tới chặng đó. */
  async isOn(slug: string, step: AutoStop = 'script'): Promise<boolean> {
    if (!/^[a-z0-9-]+$/.test(slug)) return false
    const { on, until = 'video' } = await this.read(slug)
    return on && reaches(until, step)
  }

  /** Đang bật mà không nói `until` thì giữ mốc cũ. */
  async set(slug: string, on: boolean, until?: AutoStop): Promise<AutoStatus> {
    await this.episodes.get(slug)
    await this.change(slug, (a) => {
      if (on && !a.on) {
        a.startedAt = new Date().toISOString()
        a.tries = {}
        delete a.until
      }
      if (on && until) a.until = until
      a.on = on
    })
    return this.status(slug)
  }

  async log(slug: string, kind: AutoNoteKind, text: string): Promise<AutoStatus> {
    await this.mustBeOn(slug)
    if (!text.trim()) throw new InvalidError('Dòng nhật ký cần có chữ')
    await this.change(slug, (a) => {
      a.notes.push({ id: newId(), at: new Date().toISOString(), kind, text: text.trim() })
      a.notes = a.notes.slice(-MAX_NOTES)
    })
    return this.status(slug)
  }

  async finish(slug: string, summary: string, unfinished?: string): Promise<AutoStatus> {
    await this.mustBeOn(slug)
    if (!summary.trim()) throw new InvalidError('Báo cáo cần có phần tóm tắt')
    const why = unfinished?.trim()
    const todo = await this.todo(slug)
    if (todo.length && !why) throw new InvalidError(`Còn thiếu: ${todo.join('; ')}. Làm nốt rồi báo lại, hoặc ghi lý do không làm được vào unfinished`)
    const check = [...todo, ...(await this.doubts(slug))]
    await this.change(slug, (a) => {
      a.on = false
      a.report = { at: new Date().toISOString(), summary: summary.trim(), check, ...(todo.length && why && { unfinished: why }) }
    })
    return this.status(slug)
  }

  /** Kiểm tra trước khi agent tự làm một việc của chủ kênh. Trả về việc cần ghi lại sau khi làm xong. */
  async guard(slug: string, kind: AutoKind, params: Params, given: unknown): Promise<() => Promise<void>> {
    const { until = 'video' } = await this.read(slug)
    if (!isOffer(kind) && !reaches(until, STAGE[kind] ?? 'video')) throw new InvalidError(`Tập này chủ kênh chỉ giao tới ${AUTO_STOPS[until].toLowerCase()}. Việc này phải chờ họ duyệt, hoặc họ bảo làm tiếp tới đâu thì gọi set_auto_mode với until mới`)
    if (kind === 'post') return async () => {} // PublishService tự giữ phần chủ kênh đã viết, đã chọn
    const body = (given && typeof given === 'object' ? given : {}) as Body
    const auto = await this.read(slug)
    if (isOk(kind)) {
      if (body.approved !== true) throw new InvalidError('Chế độ tự động không bỏ duyệt. Muốn đổi thì gửi bản mới rồi duyệt lại')
      if (auto.held[this.keyOf(kind, params)]) throw new InvalidError('Chủ kênh đã bỏ duyệt phần này nên không tự duyệt lại được. Để nguyên và ghi vào báo cáo, hoặc chờ nhận xét của chủ kênh')
      return async () => {}
    }
    if (kind === 'stagings' || kind === 'scenesNew') {
      const lines = kind === 'stagings'
      const note = lines ? (await this.beat(slug, params.id))?.note : (await this.entry(slug, params.id))?.note
      const answered = Boolean(note) && typeof body.answeredNote === 'string' && body.answeredNote.trim() === note
      const key = lines ? `lines:${params.id}` : `scenes:${params.id}`
      const before = lines ? null : scenesOf(await this.entry(slug, params.id))
      return async () => {
        const now = lines ? linesOf(await this.beat(slug, params.id)) : scenesOf(await this.entry(slug, params.id))
        await this.change(slug, (a) => {
          // Chủ kênh đã nhờ sửa phần này: từ giờ agent được đổi, và được tính lại từ đầu.
          if (answered) {
            delete a.held[key]
            delete a.tries[key]
          }
          if (now && (answered || (!lines && now !== before))) a.mine[key] = now
        })
      }
    }
    if (kind === 'shortNew') {
      const before = await this.shortParts(slug)
      return async () => {
        const after = await this.shortParts(slug)
        await this.change(slug, (a) => { for (const [key, value] of Object.entries(after)) if (!(key in before)) a.mine[key] = value })
      }
    }
    if (kind === 'beats') return this.guardBeats(slug, auto, body.beats)
    if (kind === 'angle' && (await this.script.get(slug))) throw new InvalidError('Tập đã có kịch bản. Chế độ tự động không đổi góc kể để khỏi mất bản đang có')
    if (kind === 'base' || kind === 'character' || kind === 'item') await this.checkUsed(slug, kind, params)
    const before = await this.parts(slug, kind, params, body)
    for (const [key, value] of Object.entries(before)) {
      if (value !== null && auto.mine[key] !== value) throw new InvalidError(OWNERS)
      this.checkTries(auto, key)
    }
    return async () => {
      const after = await this.parts(slug, kind, params, body)
      await this.change(slug, (a) => {
        for (const [key, value] of Object.entries(after)) {
          if (value === before[key]) continue
          if (value === null) delete a.mine[key]
          else a.mine[key] = value
          if (key in before) a.tries[key] = (a.tries[key] ?? 0) + 1
        }
      })
    }
  }

  /** Chủ kênh vừa tự làm một việc: phần đó là của chủ kênh. */
  async claim(kind: AutoKind, params: Params, given: unknown): Promise<void> {
    if (kind === 'beats' || kind === 'angle' || kind === 'stagings' || kind === 'scenesNew' || kind === 'shortNew' || kind === 'post' || kind === 'voices') return // nhận ra bằng giá trị băm
    const image = kind === 'base' || kind === 'character' || kind === 'item'
    const slugs = image ? (await this.episodes.list()).map((e) => e.slug) : [params.slug]
    const approved = (given as Body | null)?.approved
    for (const slug of slugs) {
      const auto = await this.saved(slug)
      if (!auto) continue
      const keys = image ? Object.keys(auto.mine).filter((k) => k.startsWith(this.keyOf(kind, params))) : [this.keyOf(kind, params)]
      if (image && !keys.length) continue
      await this.change(slug, (a) => {
        for (const key of keys) {
          delete a.mine[key]
          if (!isOk(kind)) continue
          if (approved === false) a.held[key] = true
          else delete a.held[key]
        }
      })
    }
  }

  private keyOf(kind: AutoKind, { slug, id, kind: item }: Params): string {
    if (kind === 'lines' || kind === 'linesOk') return `lines:${id}`
    if (kind === 'scenes' || kind === 'scenesOk') return `scenes:${id}`
    if (kind === 'short' || kind === 'shortOk') return `short:${id}`
    if (kind === 'point') return `point:${id}`
    if (kind === 'item') return `item:${item}:${slug}:`
    return `character:${slug}:`
  }

  private async parts(slug: string, kind: AutoKind, params: Params, body: Body): Promise<Parts> {
    const key = this.keyOf(kind, params)
    if (kind === 'lines') return { [key]: linesOf(await this.beat(slug, params.id)) }
    if (kind === 'scenes') return { [key]: scenesOf(await this.entry(slug, params.id)) }
    if (kind === 'voices') {
      const { voices } = await this.voice.get(slug)
      const person = await this.voice.speaker(slug)
      return Object.fromEntries(Object.keys((body.voices ?? {}) as object).map((who) => [`voice:${person(who)}`, voices[person(who)] ?? null]))
    }
    if (kind === 'angle') return Object.fromEntries(((await this.script.get(slug))?.beats ?? []).map((b) => [`idea:${b.id}`, ideaOf(b)]))
    if (kind === 'short') return { [key]: (await this.shortParts(slug))[key] ?? null }
    if (kind === 'point') {
      const point = (await this.review.get(slug)).reviews.flatMap((r) => r.points).find((p) => p.id === params.id)
      return { [key]: !point || point.decision === 'open' ? null : point.decision }
    }
    if (kind === 'item') {
      const found = (await this.library.list(params.kind as ItemKind)).find((x) => x.slug === params.slug)
      const status = found?.options.find((o) => o.id === body.assetId)?.status
      return {
        [`${key}${String(body.assetId)}`]: !status || status === 'pending' ? null : status,
        ...(body.status === 'approved' && { [`${key}approved`]: found?.options.find((o) => o.status === 'approved')?.id ?? null }),
      }
    }
    const character = await this.characters.get(params.slug)
    if (kind === 'base') return { [`${key}base`]: character.baseId ?? null }
    const { assetId, expression, index } = (body.target ?? {}) as { assetId?: string; expression?: string; index?: number }
    const status = assetId ? character.options.find((o) => o.id === assetId)?.status : character.expressions[String(expression)]?.[Number(index)]?.status
    return {
      [`${key}${assetId ?? `${expression}#${index}`}`]: !status || status === 'pending' ? null : status,
      ...(expression && body.status === 'approved' && { [`${key}${expression}`]: approvedNow(character)[expression]?.closed?.id ?? null }),
    }
  }

  private shortParts = async (slug: string) => Object.fromEntries((await this.shorts.get(slug)).shorts.map((s) => [`short:${s.id}`, hash([s.title, s.lineIds])]))

  /** Ý của chủ kênh phải còn nguyên, đúng thứ tự; thêm ý mới thì được. */
  private async guardBeats(slug: string, auto: Auto, given: unknown): Promise<() => Promise<void>> {
    const [script, board] = await Promise.all([this.script.get(slug), this.board.get(slug)])
    const now = script?.beats ?? []
    const sent = (Array.isArray(given) ? given : []) as { id?: string; idea: string; factIds: string[] }[]
    const free = (key: string, value: string | null) => value === null || auto.mine[key] === value
    let allMine = true
    for (const beat of now) {
      const mine = free(`idea:${beat.id}`, ideaOf(beat))
      allMine &&= mine
      const next = sent.find((b) => b?.id === beat.id)
      if (next && ideaOf(next) === ideaOf(beat)) continue
      const scenes = board.beats.find((b) => b.beatId === beat.id)
      if (!mine || (!next && !(free(`lines:${beat.id}`, linesOf(beat)) && free(`scenes:${beat.id}`, scenesOf(scenes))))) {
        throw new InvalidError(`Ý "${beat.idea}" là của chủ kênh nên phải giữ nguyên. Chỉ thêm ý mới hoặc sửa ý bạn đã viết`)
      }
    }
    const order = sent.filter((b) => now.some((x) => x.id === b?.id)).map((b) => b.id)
    const kept = now.filter((b) => order.includes(b.id)).map((b) => b.id)
    if (!allMine && hash(order) !== hash(kept)) throw new InvalidError('Tập có ý của chủ kênh nên phải giữ thứ tự các ý đang có')
    this.checkTries(auto, 'beats')
    const before = new Map(now.map((b) => [b.id, ideaOf(b)]))
    return async () => {
      const after = (await this.script.get(slug))?.beats ?? []
      await this.change(slug, (a) => {
        a.tries.beats = (a.tries.beats ?? 0) + 1
        for (const b of after) if (before.get(b.id) !== ideaOf(b)) a.mine[`idea:${b.id}`] = ideaOf(b)
      })
    }
  }

  private checkTries(auto: Auto, key: string): void {
    if ((auto.tries[key] ?? 0) >= MAX_TRIES) throw new InvalidError(`Phần này đã đổi ${MAX_TRIES} lần trong lượt này. Dùng bản đang có và ghi chỗ chưa vừa ý bằng log_auto_step (unsure)`)
  }

  private async checkUsed(slug: string, kind: 'base' | 'character' | 'item', params: Params): Promise<void> {
    const used = await this.board.used(slug)
    if (kind === 'item') {
      const names = used[params.kind as ItemKind] ?? []
      const item = (await this.library.list(params.kind as ItemKind)).find((x) => x.slug === params.slug)
      if (item && names.some((name) => sameName(name, item.name))) return
    } else if (used.characters.has(params.slug) || (await this.script.get(slug))?.cast.some((c) => c.slug === params.slug)) return
    throw new InvalidError('Tập đang chạy tự động không dùng hình này nên không tự duyệt được. Hãy để chủ kênh duyệt')
  }

  /** Còn thiếu gì thì tập mới có đủ video dài và short. */
  private async todo(slug: string): Promise<string[]> {
    const [script, { until = 'video' }] = await Promise.all([this.script.get(slug), this.read(slug)])
    if (!script) return ['chưa có kịch bản']
    const todo: string[] = []
    const count = (n: number, text: string) => { if (n) todo.push(`${n} ${text}`) }
    count(script.beats.filter((b) => !b.approved).length, 'ý chưa duyệt lời')
    if (until === 'script') return todo
    count((await this.board.get(slug)).beats.filter((b) => !b.approved).length, 'ý chưa duyệt cảnh')
    if (until === 'scenes') return todo
    const [shorts, voice, timeline, check, renders] = await Promise.all([
      this.shorts.get(slug), this.voice.get(slug), this.timeline.get(slug), this.renders.check(slug), this.renders.list(slug),
    ])
    count(voice.lines.filter((l) => !l.chosen).length, 'câu chưa có giọng')
    count(voice.lines.filter((l) => l.chosen && l.stale).length, 'câu có giọng đã cũ')
    todo.push(...check.blockers.map((b) => b.message))
    if (timeline?.stale) todo.push('timeline đã cũ, cần build_timeline lại')
    const exported = (shortId?: string) => renders.some((r) => r.state === 'done' && !r.draft && !r.outdated && r.shortId === shortId)
    if (!exported()) todo.push('chưa xuất video dài bản mới nhất')
    if (!shorts.shorts.length) todo.push('chưa có bản short nào')
    for (const s of shorts.shorts) if (!s.approved || !exported(s.id)) todo.push(`short "${s.title}" chưa ${s.approved ? 'xuất' : 'duyệt'}`)
    todo.push(...(await this.publish.missing(slug)))
    return todo
  }

  /** Những điều app tự thấy mà chủ kênh nên xem lại, dù tập đã đủ. */
  private async doubts(slug: string): Promise<string[]> {
    const [script, { until = 'video' }] = await Promise.all([this.script.get(slug), this.read(slug)])
    if (!script) return []
    const [research, board, check] = await Promise.all([this.research.get(slug), this.board.get(slug), until === 'video' ? this.renders.check(slug) : undefined])
    const staged = until === 'script' ? [] : checkStaging(script, board.beats.map((b) => ({ beatId: b.beatId, scenes: b.current?.scenes ?? [] })))
    const seen = script.host && until !== 'script' ? hostScenes(board, script.host, script.cast) : null
    const used = new Set(script.beats.flatMap((b) => b.factIds))
    return [
      ...(script.tooShort ? ['Tập ngắn hơn 10 phút'] : []),
      ...checkDialogue(script).map((i) => i.message),
      ...(seen && !seen.with ? [`${script.cast.find((c) => c.slug === script.host)!.name} chưa xuất hiện trong cảnh nào`] : []),
      ...research.facts.filter((f) => f.disputed && used.has(f.id)).map((f) => `Sự kiện còn tranh cãi: ${f.text}`),
      ...research.facts.filter((f) => used.has(f.id) && f.citations.some((c) => c.found === 'no')).map((f) => `Không thấy câu trích trong trang nguồn: ${f.text}`),
      ...staged.map(stagingText),
      ...(check?.warnings ?? []).map((w) => w.message),
    ]
  }

  private beat = async (slug: string, id: string) => (await this.script.get(slug))?.beats.find((b) => b.id === id)
  private entry = async (slug: string, id: string) => (await this.board.get(slug)).beats.find((b) => b.beatId === id)
  private async mustBeOn(slug: string): Promise<void> {
    await this.episodes.get(slug)
    if (!(await this.isOn(slug))) throw new InvalidError('Tập này không bật chế độ tự động. Chủ kênh bật ở nút Tự động của tập, hoặc bảo bạn bật bằng set_auto_mode')
  }
  private change = (slug: string, edit: (auto: Auto) => void) => mutate(this.store, this.path(slug), AutoSchema, edit, empty())
  private saved = (slug: string) => this.store.read(this.path(slug), AutoSchema)
  private read = async (slug: string): Promise<Auto> => (await this.saved(slug)) ?? empty()
  private path = (slug: string) => `episodes/${slug}/auto.json`
}
