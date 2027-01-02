import { once } from 'node:events'
import { mkdir, rm, stat, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { availableParallelism } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Worker } from 'node:worker_threads'
import { imageKeys } from '../shared/draw.ts'
import { musicSpans, soundParts } from '../shared/mix.ts'
import { clock, marksOf } from '../shared/moment.ts'
import type { Crowd } from '../shared/crowd.ts'
import { personOf } from '../shared/cast.ts'
import { backward, brokenLinks, longTakes, lostPeople, sameLooking, stillParts, type LongTake, type LostPerson } from '../shared/watch.ts'
import { EpisodeSchema } from '../shared/episode.ts'
import { RenderSchema, type QueuedRender, type Render, type RenderCheck, type RenderIssue, type RenderView } from '../shared/render.ts'
import { creditOf } from '../shared/music.ts'
import type { StatusView } from '../shared/settings.ts'
import type { Sound } from '../shared/sound.ts'
import { heardIn } from '../shared/fight.ts'
import { FPS, clipEnd, forShort, layoutTimes, totalSeconds, type Timeline } from '../shared/timeline.ts'
import { chosenTake, type VideoAssets } from '../shared/voice.ts'
import { mutate } from './assets.ts'
import { ffmpeg, mixAudio, probe } from './audio.ts'
import { InvalidError, NotFoundError } from './errors.ts'
import type { FrameService } from './frames.ts'
import type { Chunk, WorkerInput, WorkerReply } from './renderWorker.ts'
import { hash, newId, type ScriptService } from './script.ts'
import { chosenFolder, saveInto } from './saveTo.ts'
import type { ShortService } from './shorts.ts'
import { slugify } from './slug.ts'
import type { SoundService } from './sounds.ts'
import { replaceFile, type Store } from './store.ts'
import type { StoryboardService } from './storyboard.ts'
import type { TimelineService } from './timeline.ts'
import type { VoiceService } from './voice.ts'

const MAX_SHORT_SECONDS = 180
const CHUNK_SECONDS = 20
const THREADS = Math.max(1, Math.min(4, Math.floor(availableParallelism() / 3)))
const TSX = pathToFileURL(createRequire(import.meta.url).resolve('tsx')).href
const DIED = 'Server đã tắt giữa chừng. Hãy xuất lại'

interface Task { slug: string; /** Tên tập lúc bấm xuất. */ episode: string; render: Render; input: WorkerInput; voices: Record<string, string>; sounds: Record<string, string>; soundSeconds?: Record<string, number>; soundLevels?: Record<string, number>; chunkSeconds: number; threads: number; abort: AbortController; saving: Promise<void> }

const linesOf = (t: Timeline) => new Set(t.scenes.flatMap((s) => s.clips.filter((c) => c.track === 'voice').map((c) => c.ref)))
/** Chỉ tính hình và giọng mà timeline này thật sự dùng. */
function basisOf(timeline: Timeline, { images, voices, sounds, gestures }: VideoAssets): string {
  const pick = (all: Record<string, string>, keys: Iterable<string | undefined>) => [...keys].map((k) => all[k ?? ''] ?? null)
  return hash([timeline.scenes, pick(images, imageKeys(timeline)), pick(voices, linesOf(timeline)), pick(sounds, timeline.scenes.flatMap((s) => heardIn(s).filter((c) => c.track === 'sound').map((c) => c.ref))), ...(Object.keys(gestures).length ? [gestures] : []), ...(timeline.music?.length ? [timeline.music, pick(sounds, timeline.music.map((m) => m.sound))] : [])])
}

/** Âm thanh kéo dài qua các cảnh của short, nhưng thuộc về một cảnh đứng trước không được chọn. */
function lostSounds(full: Timeline, kept: Set<string>, sounds: Sound[]): string[] {
  const times = layoutTimes(full)
  const names = full.scenes.flatMap((s, i) => (kept.has(s.id) ? [] : s.clips.filter((c) => {
    const [from, to] = [times[i]!.start + c.start, times[i]!.start + clipEnd(c)]
    return c.track === 'sound' && times.some((x) => kept.has(x.sceneId) && x.start < to && x.start + x.seconds > from)
  }).map((c) => sounds.find((x) => x.id === c.ref)?.name ?? 'không tên')))
  return [...new Set(names)]
}

/** Xuất MP4, mỗi lần một video. */
/** Gộp thành một dòng, vì tập nào cũ thì có tới hàng chục chỗ. */
const slowTalk = (takes: LongTake[]): RenderIssue[] => (takes.length ? [{
  message: `${takes.length} đoạn đối đáp giữ nguyên một khung hình từ 5 giây trở lên, xem dễ chùng: ${takes.slice(0, 8).map((x) => clock(x.start)).join(', ')}${takes.length > 8 ? '...' : ''}. Cắt sang mặt người nói hoặc người nghe (cuts của cảnh)`, sceneId: takes[0]!.sceneId, go: 'timeline',
}] : [])

export class RenderService {
  private readonly tasks: Task[] = []
  private running?: Promise<void>

  constructor(
    private readonly store: Store, private readonly script: ScriptService, private readonly board: StoryboardService,
    private readonly voice: VoiceService, private readonly timelines: TimelineService, private readonly shorts: ShortService, private readonly frames: FrameService, private readonly sounds: SoundService,
  ) {}

  async check(slug: string, shortId?: string): Promise<RenderCheck> {
    const view = await this.timelines.get(slug)
    if (!view) return { blockers: [{ message: 'Chưa dựng timeline', go: 'timeline' }], warnings: [], folder: this.folder(slug) }
    const cut = await this.frames.timeline(slug, shortId)
    const [assets, script, board, voice, { shorts }] = await Promise.all([
      this.frames.assets(slug, cut), this.script.get(slug), this.board.get(slug), this.voice.get(slug), this.shorts.get(slug),
    ])
    const blockers: RenderIssue[] = []
    if (!cut.scenes.length) blockers.push({ message: shortId ? 'Không câu nào của bản short nằm trong timeline' : 'Timeline đang trống', go: 'timeline' })
    const { missing } = assets
    if (missing.length) {
      const more = missing.length > 5 ? ` và ${missing.length - 5} hình khác` : ''
      blockers.push({ message: `Còn thiếu ${missing.length} hình đã duyệt: ${missing.slice(0, 5).join(', ')}${more}`, go: 'library' })
    }
    const warnings: RenderIssue[] = []
    const warn = (count: number, message: string, go: RenderIssue['go']) => { if (count) warnings.push({ message: message.replace('#', String(count)), go }) }
    if (view.stale) warnings.push({ message: 'Timeline đã cũ: giọng, lời hoặc cảnh đã đổi. Hãy cập nhật timeline', go: 'timeline' })
    if (!shortId) warn(view.unplaced, '# câu chưa nằm trong cảnh nào nên không có trong video', 'script')
    const used = linesOf(cut)
    const lines = voice.lines.filter((l) => used.has(l.lineId))
    warn(lines.filter((l) => !l.chosen).length, '# câu chưa có giọng', 'voice')
    warn(lines.filter((l) => l.stale).length, '# câu có giọng đã cũ, không khớp lời hiện tại', 'voice')
    warn(lines.filter((l) => chosenTake(l)?.nonCommercial).length, 'Có # câu dùng giọng không được phép kiếm tiền', 'voice')
    const heard = await this.heard(cut)
    for (const s of heard) if (s.nonCommercial) warnings.push({ message: `Âm thanh "${s.name}" không được phép kiếm tiền (${s.license})`, go: 'timeline' })
    const owed = heard.filter(creditOf)
    if (owed.length) warnings.push({ message: `Video dùng ${owed.length} âm thanh phải ghi nguồn. Chép phần ghi nguồn vào mô tả lúc đăng` })
    const beats = new Set(cut.scenes.map((s) => s.beatId))
    warn(script!.beats.filter((b) => beats.has(b.id) && !b.approved).length, '# ý có lời chưa duyệt', 'script')
    warn(board.beats.filter((b) => beats.has(b.beatId) && !b.approved).length, '# ý có cảnh chưa duyệt', 'script')
    if (shortId && !shorts.find((s) => s.id === shortId)!.approved) warnings.push({ message: 'Bản short này chưa duyệt', go: 'script' })
    if (shortId && totalSeconds(cut) > MAX_SHORT_SECONDS) warnings.push({ message: 'Dài quá 3 phút, YouTube sẽ không coi là Shorts', go: 'script' })
    const scenes = new Set(cut.scenes.map((s) => s.id))
    if (shortId) for (const name of lostSounds(view.timeline, scenes, await this.sounds.all())) {
      warnings.push({ message: `Âm thanh "${name}" bắt đầu ở cảnh không có trong bản short này nên short sẽ không có nó`, go: 'timeline' })
    }
    warnings.push(...await this.watch(cut, assets, Boolean(shortId), personOf(script?.cast ?? [])))
    for (const { sceneId, message } of view.overlaps) if (scenes.has(sceneId)) warnings.push({ message, sceneId, go: 'timeline' })
    return { blockers, warnings, folder: this.folder(slug) }
  }

  /** Nhạc và tiếng động mà video này thật sự dùng. */
  private async heard(cut: Timeline): Promise<Sound[]> {
    const used = new Set([...cut.scenes.flatMap((s) => heardIn(s).filter((c) => c.track === 'sound').map((c) => c.ref)), ...musicSpans(cut).map(({ cue }) => cue.sound)])
    return (await this.sounds.all()).filter((s) => used.has(s.id))
  }

  /** Phần phải ghi ở mô tả khi đăng video; trống là không phải ghi gì. */
  async credits(slug: string, shortId?: string, cut?: Timeline): Promise<{ text: string; sounds: string[] }> {
    const owed = (await this.heard(cut ?? await this.frames.timeline(slug, shortId))).filter(creditOf)
    return { text: owed.length ? `Nhạc và âm thanh:\n${[...new Set(owed.map(creditOf))].join('\n\n')}` : '', sounds: owed.map((s) => s.name) }
  }

  /** Những lỗi chỉ thấy khi xem phim: hình đứng yên, người tự nhiên biến mất, người đè lên đồ vật, con vật trong nền quá to. */
  private async watch(cut: Timeline, { names, gestures, images }: VideoAssets, tall: boolean, person: (slug: string) => string): Promise<RenderIssue[]> {
    const lost = new Map<string, LostPerson[]>()
    for (const l of lostPeople(cut, person)) lost.set(l.sceneId, [...(lost.get(l.sceneId) ?? []), l])
    const crowds = new Map<string, Crowd[]>()
    if (!tall) for (const c of await this.frames.crowded(cut, images)) crowds.set(`${c.sceneId}|${c.who}`, [...(crowds.get(`${c.sceneId}|${c.who}`) ?? []), c])
    return [
      ...stillParts(cut, gestures).map(({ sceneId, start, seconds }): RenderIssue => ({ message: `${clock(start)}: hình đứng yên ${seconds.toFixed(1).replace('.', ',')} giây, dễ tưởng video bị treo. Cho người cử động, hoặc cắt sang cỡ cảnh khác`, sceneId, go: 'timeline' })),
      ...[...lost].map(([sceneId, all]): RenderIssue => ({ message: `${clock(all[0]!.start)}: ${all.map(({ who }) => names[who] ?? who).join(', ')} đang ở cảnh trước bỗng biến mất, dù vẫn chỗ đó. Nếu không cố ý thì thêm lại vào cảnh, hoặc cho đi ra`, sceneId, go: 'timeline' })),
      ...sameLooking(cut).map(({ sceneId, start, count }): RenderIssue => ({ message: `${clock(start)}: ${count} cảnh liền nhau cùng cỡ khung, cùng chỗ đứng, xem dễ chán. Đổi vài cảnh sang cận cảnh, qua vai, hoặc cho người đứng gần, đứng xa`, sceneId, go: 'timeline' })),
      ...slowTalk(longTakes(cut)),
      ...(tall || !cut.scenes.length || cut.scenes.at(-1)!.clips.some((c) => c.track === 'fx' && c.ref === 'khep-man') ? [] : [{ message: 'Video dừng đột ngột ở cảnh cuối. Thêm hiệu ứng "Khép màn, hết phim" vào sau câu cuối, và để cảnh cuối nghỉ khoảng 2 giây', sceneId: cut.scenes.at(-1)!.id, go: 'timeline' } as RenderIssue]),
      ...backward(cut).map((b): RenderIssue => ({ message: `${clock(b.start)}: ${names[b.who] ?? b.who} đang đi lùi, mặt quay ngược hướng đi. Thêm vào faces một dòng quay theo hướng đi, đúng giây bắt đầu đi`, sceneId: b.sceneId, go: 'timeline' })),
      ...brokenLinks(cut, person).map((j): RenderIssue => ({ message: `${clock(j.start)}: ${j.who.map((w) => names[w] ?? w).join(', ')} ${j.kind === 'place' ? `đang ở "${j.from}" bỗng sang "${j.to}" mà không có chuyển cảnh. Dùng cùng một nền, thêm chuyển cảnh, hoặc cho họ đi ra rồi đi vào` : 'đang nằm ở cảnh trước bỗng đứng ở cảnh này. Cho nằm tiếp, bò dậy, hoặc đi vào từ ngoài khung'}`, sceneId: j.sceneId, go: 'timeline' })),
      ...[...crowds].map(([, all]): RenderIssue => {
        const { sceneId, start, who, to } = all[0]!
        const on = all.filter((c) => c.kind !== 'face').map((c) => `"${c.what}"${c.kind === 'backdrop' ? ' có sẵn trong nền' : ''}`)
        const faces = all.filter((c) => c.kind === 'face').map((c) => names[c.what] ?? c.what)
        const what = [on.length && `đè lên ${on.join(', ')}`, faces.length && `che mất ${faces.join(', ')}`].filter(Boolean).join(' và ')
        return { message: `${clock(start)}: ${names[who] ?? who} ${what}. ${to === undefined ? 'Cảnh đang chật: bớt đồ, hoặc cho đứng gần, đứng xa' : `Dời sang x = ${String(to).replace('.', ',')} là hết`}`, sceneId, go: 'timeline', ...(to !== undefined && { tidy: true as const }) }
      }),
      ...(await this.frames.doubled(cut)).map(({ sceneId, background, prop }): RenderIssue => ({ message: `Đạo cụ "${prop}" cũng đang được vẽ sẵn trong nền "${background}", nên người xem thấy hai cái. Bỏ đạo cụ, hoặc vẽ lại nền không có nó`, sceneId, go: 'timeline' })),
      ...(await this.frames.oversized(cut)).map(({ sceneId, background, name, times }): RenderIssue => ({ message: `Nền "${background}": ${name.toLowerCase()} to gấp ${String(times).replace('.', ',')} lần cỡ thật. Vẽ lại nền với size nhỏ hơn`, sceneId, go: 'library' })),
    ]
  }

  /** `draft` (thiếu hình vẫn vẽ, có chữ NHÁP) chỉ còn cho bài test khỏi phải vẽ đủ hình; đường dẫn API không nhận nữa. */
  async start(slug: string, { shortId, draft = false, width: wanted, folder: asked }: { shortId?: string; draft?: boolean; width?: number; /** Chép thêm một bản sang đây. */ folder?: string }, speed: { chunkSeconds?: number; threads?: number } = {}): Promise<Render> {
    const { blockers } = await this.check(slug, shortId)
    const stop = draft ? blockers.filter((b) => b.go === 'timeline') : blockers
    if (stop.length) throw new InvalidError(`Chưa xuất được. ${stop.map((b) => b.message).join('. ')}`)
    const folder = await chosenFolder(asked, this.folder(slug))
    const timeline = await this.frames.timeline(slug, shortId)
    const assets = await this.frames.assets(slug, timeline, true)
    const width = Math.round((wanted ?? (shortId ? 1080 : 1920)) / 2) * 2
    const height = Math.round((shortId ? (width * 16) / 9 : (width * 9) / 16) / 2) * 2
    const title = shortId ? (await this.shorts.get(slug)).shorts.find((s) => s.id === shortId)!.title : 'Video dài'
    const episode = (await this.store.read(`episodes/${slug}/episode.json`, EpisodeSchema))?.title ?? slug
    const id = newId()
    const render = await this.store.write<Render>(this.path(slug, id), {
      rev: 0, id, shortId, title, draft, ...(folder && { folder }), state: 'waiting', progress: 0, width, height, seconds: totalSeconds(timeline),
      basis: basisOf(timeline, assets), createdAt: new Date().toISOString(), marks: marksOf(timeline, await this.said(slug)),
    }, 0)
    const absolute = (files: Record<string, string>) => Object.fromEntries(Object.entries(files).map(([k, f]) => [k, this.store.mediaPath(f)]))
    this.tasks.push({
      slug, episode, render, voices: absolute(assets.voices), sounds: absolute(assets.sounds), soundSeconds: assets.soundSeconds, soundLevels: assets.soundLevels, abort: new AbortController(), saving: Promise.resolve(), threads: speed.threads ?? THREADS, chunkSeconds: speed.chunkSeconds ?? CHUNK_SECONDS,
      input: { timeline, files: absolute(assets.images), mouths: assets.mouths, names: assets.names, faces: assets.faces, puppets: assets.puppets, gestures: assets.gestures, moods: assets.moods, width, height, draft },
    })
    const saved = structuredClone(render)
    this.wake()
    return saved
  }

  /** Mới nhất đứng đầu. */
  async list(slug: string): Promise<RenderView[]> {
    const saved = await this.saved(slug)
    const now = saved.length ? await this.currentBasis(slug) : () => null
    return saved.map(({ basis, rev, marks, ...r }) => ({
      ...r, progress: this.tasks.find((t) => t.render.id === r.id)?.render.progress ?? r.progress, outdated: basis !== now(r.shortId),
    }))
  }

  /** Một bản xuất kèm mốc cảnh. Nhận cả tên file, vì đó là thứ chủ kênh nhìn thấy. */
  async one(slug: string, id: string): Promise<Render & { outdated: boolean }> {
    const found = (await this.saved(slug)).find((r) => r.id === id.replace(/\.mp4$/i, ''))
    if (!found) throw new NotFoundError(`Không có bản xuất "${id}". Xem id ở list_renders`)
    return { ...found, outdated: found.basis !== (await this.currentBasis(slug))(found.shortId) }
  }

  /** Những bản xuất đang khớp ở máy gửi thì ở đây cũng khớp, dù đường dẫn hình và giọng đã khác. */
  async settle(slug: string, ids: string[]): Promise<void> {
    if (!ids.length) return
    // Hình quay mặt, tờ mảnh phải vẽ xong trước, nếu không dấu tính ra từ hình tạm rồi lại lệch ngay sau đó.
    await this.frames.assets(slug, undefined, true)
    const now = await this.currentBasis(slug)
    for (const id of ids) await mutate(this.store, this.path(slug, id), RenderSchema, (r) => void (r.basis = now(r.shortId) ?? r.basis))
  }

  private async said(slug: string): Promise<Record<string, { text: string; speaker: string }>> {
    const script = await this.script.get(slug)
    return Object.fromEntries((script?.beats ?? []).flatMap((b) => b.lines.map(({ id, text, speaker }) => [id, { text, speaker }])))
  }

  async cancel(slug: string, id: string): Promise<void> {
    const task = this.tasks.find((t) => t.slug === slug && t.render.id === id)
    if (!task) {
      if ((await this.saved(slug)).some((r) => r.id === id)) return
      throw new NotFoundError('Không có bản xuất này')
    }
    task.abort.abort()
    await this.update(task, { state: 'cancelled' })
  }

  /** Dừng mọi bản đang xuất và đang chờ, của mọi tập. Trả về số bản đã hủy. */
  async cancelAll(): Promise<number> {
    const open = this.open()
    // Dừng hết trước rồi mới ghi, nếu không bản kế tiếp kịp bắt đầu.
    for (const { abort } of open) abort.abort()
    await Promise.all(open.map((task) => this.update(task, { state: 'cancelled' })))
    return open.length
  }

  /**
   * Xóa các bản nháp xuất từ trước 0.31, khi app còn cho xuất nháp. Bỏ trống `slug` là mọi tập. Bản thật không bao giờ bị đụng tới.
   * `kept` là số bản chưa xóa được vì đang có người mở xem.
   */
  async removeDrafts(slug?: string): Promise<{ removed: number; bytes: number; kept: number }> {
    const result = { removed: 0, bytes: 0, kept: 0 }
    for (const one of slug ? [slug] : await this.store.list('episodes')) {
      for (const { id, draft } of await this.saved(one)) {
        if (!draft || this.tasks.some((t) => t.render.id === id)) continue
        const file = this.store.mediaPath(`episodes/${one}/renders/${id}.mp4`)
        const bytes = (await stat(file).catch(() => null))?.size ?? 0
        try {
          await rm(file, { force: true, maxRetries: 5, retryDelay: 100 })
          await this.clean(one, id)
          await rm(this.store.mediaPath(this.path(one, id)), { force: true, maxRetries: 5, retryDelay: 100 })
        } catch (e) {
          console.error('Chưa xóa được bản nháp:', e)
          result.kept++
          continue
        }
        result.removed++
        result.bytes += bytes
      }
    }
    return result
  }

  /** Bản vừa hủy còn nằm trong `tasks` cho tới khi luồng của nó dừng hẳn. */
  private open = () => this.tasks.filter((t) => !t.abort.signal.aborted)

  /** Mọi bản chưa xong của mọi tập, theo thứ tự sẽ xuất. */
  queue = (): QueuedRender[] => this.open().map(({ slug, episode, render: { id, title, state, progress, seconds } }) => ({ id, slug, episode, title, state, progress, seconds }))

  idle = async (): Promise<void> => { while (this.running) await this.running }

  async stop(): Promise<void> {
    for (const { abort } of this.tasks) abort.abort()
    await this.idle()
  }

  /** Bản xuất vừa xong hoặc vừa hỏng, tính từ lúc bật server. Bản bị hủy thì không tính. */
  last: { id: string; title: string; seconds: number; state: 'done' | 'failed' } | null = null

  current(): StatusView['render'] {
    const [now, ...rest] = this.queue()
    return now ? { episode: now.episode, title: now.title, progress: now.progress, waiting: rest.length } : null
  }

  busyWith = (slug: string) => this.tasks.some((t) => t.slug === slug)

  private finished({ render: { id, title, seconds } }: Task, state: 'done' | 'failed'): void {
    this.last = { id, title, seconds, state }
  }

  /** Lúc khởi động: bản đang dở từ lần chạy trước không thể tiếp tục. */
  async recover(): Promise<void> {
    for (const slug of await this.store.list('episodes')) {
      for (const { id, state } of await this.saved(slug)) {
        if (state !== 'waiting' && state !== 'running') continue
        await this.clean(slug, id)
        await mutate(this.store, this.path(slug, id), RenderSchema, (r) => void Object.assign(r, { state: 'failed', error: DIED }))
      }
    }
  }

  /** Trang hỏi danh sách liên tục trong lúc xuất, nên dữ liệu chỉ đọc một lần cho mọi bản short. */
  private async currentBasis(slug: string): Promise<(shortId?: string) => string | null> {
    const [view, { shorts }] = await Promise.all([this.timelines.get(slug), this.shorts.get(slug)])
    if (!view) return () => null
    const assets = await this.frames.assets(slug, view.timeline)
    const known = new Map<string | undefined, string>([[undefined, basisOf(view.timeline, assets)]])
    return (shortId) => {
      const short = shorts.find((s) => s.id === shortId)
      if (shortId && !short) return null
      if (!known.has(shortId)) known.set(shortId, basisOf(forShort(view.timeline, short!.lineIds), assets))
      return known.get(shortId)!
    }
  }

  private async saved(slug: string): Promise<Render[]> {
    const names = (await this.store.list(`episodes/${slug}/renders`)).filter((f) => f.endsWith('.json'))
    const all = await Promise.all(names.map((f) => this.store.read(`episodes/${slug}/renders/${f}`, RenderSchema)))
    return all.flatMap((r) => r ?? []).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  private wake(): void {
    this.running ??= this.run().finally(() => {
      this.running = undefined
      if (this.tasks.length) this.wake()
    })
  }

  private async run(): Promise<void> {
    for (let task = this.tasks[0]; task; task = this.tasks[0]) {
      const { slug, render, abort } = task
      try {
        abort.signal.throwIfAborted()
        await this.update(task, { state: 'running' })
        const file = await this.export(task)
        await this.update(task, { state: 'done', progress: 1, file, ...(await this.copyOut(task, file)) })
        this.finished(task, 'done')
      } catch (e) {
        await this.clean(slug, render.id).catch((x) => console.error('Không xóa được file tạm của bản xuất:', x))
        // Không ghi được trạng thái (ổ đĩa đầy) thì hàng đợi vẫn phải chạy tiếp; lần khởi động sau sẽ đánh dấu bản này bị lỗi.
        await this.update(task, abort.signal.aborted ? { state: 'cancelled' } : { state: 'failed', error: (e as Error).message })
          .catch((x) => console.error('Không ghi được trạng thái bản xuất:', x))
        if (!abort.signal.aborted) this.finished(task, 'failed')
      }
      this.tasks.splice(this.tasks.indexOf(task), 1)
    }
  }

  /** Chép bản vừa xong sang thư mục chủ kênh chọn. Không chép được thì video vẫn còn trong kho, nên không tính là hỏng. */
  private async copyOut({ slug, render: { folder, shortId, title } }: Task, file: string): Promise<Pick<Render, 'savedTo' | 'saveError'>> {
    if (!folder) return {}
    const name = `${slug}-${shortId ? `short-${slugify(title)}` : 'video-dai'}`.slice(0, 120)
    try {
      return { savedTo: await saveInto(folder, name, '.mp4', this.store.mediaPath(file)) }
    } catch (e) {
      return { saveError: (e as Error).message }
    }
  }

  /** Nơi mọi bản xuất của tập được cất. */
  folder = (slug: string) => this.store.mediaPath(`episodes/${slug}/renders`)

  private async export(task: Task): Promise<string> {
    const { slug, render: { id, seconds }, input, abort: { signal } } = task
    const frames = Math.round(seconds * FPS)
    const dir = this.store.mediaPath(this.temp(slug, id))
    const part = this.store.mediaPath(`episodes/${slug}/renders/${id}.part.mp4`)
    const file = `episodes/${slug}/renders/${id}.mp4`
    await mkdir(dir, { recursive: true })
    const size = Math.max(1, Math.round(task.chunkSeconds * FPS))
    const chunks: Chunk[] = Array.from({ length: Math.ceil(frames / size) }, (_, i) =>
      ({ from: i * size, to: Math.min(frames, (i + 1) * size), file: join(dir, `${i}.mp4`) }))
    // Một bên hỏng thì dừng bên kia luôn.
    const both = new AbortController()
    const stop = AbortSignal.any([signal, both.signal])
    const audio = join(dir, 'audio.m4a')
    const work = [this.draw(task, chunks, frames, stop), mixAudio(soundParts(input.timeline, task), frames / FPS, audio, stop)]
    await Promise.all(work).catch(async (e) => {
      both.abort()
      await Promise.allSettled(work)
      throw e
    })
    const list = join(dir, 'list.txt')
    await writeFile(list, chunks.map((_, i) => `file '${i}.mp4'`).join('\n'))
    await ffmpeg(['-y', '-f', 'concat', '-i', list, '-i', audio, '-map', '0:v', '-map', '1:a', '-c', 'copy', '-movflags', '+faststart', '-f', 'mp4', part])
    const made = await probe(part)
    if (made.frames !== frames || Math.abs(made.seconds - seconds) > 0.1) throw new Error(`File xuất ra dài ${made.seconds} giây, đáng lẽ ${seconds.toFixed(2)} giây`)
    signal.throwIfAborted()
    await replaceFile(part, this.store.mediaPath(file))
    // Video đã xong; file tạm còn sót thì không phải là lỗi của nó.
    await this.clean(slug, id).catch((e) => console.error('Không xóa được file tạm của bản xuất:', e))
    return file
  }

  /** Chia đoạn cho các luồng vẽ; luồng nào xong thì nhận đoạn kế tiếp. */
  private async draw(task: Task, chunks: Chunk[], total: number, signal: AbortSignal): Promise<void> {
    const waiting = [...chunks]
    let drawn = 0
    await Promise.all(Array.from({ length: Math.min(task.threads, chunks.length) }, async () => {
      const worker = new Worker(new URL('./renderWorker.ts', import.meta.url), { workerData: task.input, execArgv: ['--import', TSX] })
      const exited = once(worker, 'exit')
      let fail = (_: Error) => {}
      const stop = () => {
        fail(new Error('Đã hủy'))
        // Báo luồng tự dừng ffmpeg của nó rồi thoát, để không còn ai giữ file tạm.
        worker.postMessage('stop')
      }
      signal.addEventListener('abort', stop)
      try {
        for (let chunk = waiting.shift(); chunk; chunk = waiting.shift()) {
          signal.throwIfAborted()
          await new Promise<void>((resolve, reject) => {
            fail = reject
            worker.on('error', reject)
            worker.on('message', (reply: WorkerReply) => {
              if ('frames' in reply) task.render.progress = Math.min(0.99, ++drawn / total)
              else if ('error' in reply) reject(new Error(reply.error))
              else resolve()
            })
            worker.postMessage(chunk)
          }).finally(() => worker.removeAllListeners('message').removeAllListeners('error'))
        }
      } finally {
        signal.removeEventListener('abort', stop)
        worker.on('error', () => {})
        worker.postMessage('stop')
        await exited.catch(() => {})
      }
    }))
  }

  /** Bấm hủy và luồng xuất có thể ghi cùng lúc, nên ghi lần lượt. */
  private update(task: Task, change: Partial<Render>): Promise<void> {
    const saved = task.saving.then(() => this.save(task, change))
    task.saving = saved.catch(() => {})
    return saved
  }

  private async save(task: Task, change: Partial<Render>): Promise<void> {
    if (task.render.state === 'cancelled') return
    Object.assign(task.render, change)
    const { progress } = task.render
    task.render.rev = (await this.store.write(this.path(task.slug, task.render.id), { ...task.render, progress }, task.render.rev)).rev
  }

  private async clean(slug: string, id: string): Promise<void> {
    await rm(this.store.mediaPath(this.temp(slug, id)), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
    await rm(this.store.mediaPath(`episodes/${slug}/renders/${id}.part.mp4`), { force: true, maxRetries: 5, retryDelay: 100 })
  }

  private temp = (slug: string, id: string) => `episodes/${slug}/renders/${id}.tmp`
  private path = (slug: string, id: string) => `episodes/${slug}/renders/${id}.json`
}
