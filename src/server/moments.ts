import { access } from 'node:fs/promises'
import { loadImage, type Canvas, type Image } from '@napi-rs/canvas'
import { FONT } from '../shared/draw.ts'
import { clock, marksOf, momentOf, moveTime, type Moment } from '../shared/moment.ts'
import { TURNS } from '../shared/paper/turn.ts'
import { SHOT_SIZES } from '../shared/shot.ts'
import { cameraClip } from '../shared/camera.ts'
import { clipEnd, layoutTimes, totalSeconds, type Clip, type Timeline } from '../shared/timeline.ts'
import { ffmpeg } from './audio.ts'
import { newCanvas } from './canvas.ts'
import { InvalidError, NotFoundError } from './errors.ts'
import type { FrameService } from './frames.ts'
import type { GestureService } from './gestures.ts'
import { EXPRESSIONS } from './prompts.ts'
import type { RenderService } from './render.ts'
import type { ScriptService } from './script.ts'
import type { SoundService } from './sounds.ts'
import type { Store } from './store.ts'
import type { TimelineService } from './timeline.ts'

/** `renderId`: giờ tính theo file đã xuất đó, thay vì timeline đang lưu. */
interface Where { shortId?: string; renderId?: string }
export interface MomentView {
  /** Chỉ có khi hỏi theo một file đã xuất. */
  asked?: { renderId: string; title: string; clock: string; outdated: boolean; sceneId?: string; text?: string }
  /** `same`: file còn khớp timeline. `line`: tìm theo câu đang đọc. `scene`: câu đã bỏ, chỉ đúng cảnh. `guess`: file cũ không ghi mốc, lấy cùng giờ. `gone`: đoạn này không còn. */
  found?: 'same' | 'line' | 'scene' | 'guess' | 'gone'
  note?: string
  now: Moment | null
}
export interface ReadLine { id: string; at: number; who: string; text: string; /** Lời bây giờ, khi đã khác lúc xuất. */ now?: string; gone?: boolean }
export interface ReadScene { number: number; id: string; from: number; to: number; gone?: boolean; background?: string; shot?: string; cuts?: { at: number; shot: string; who?: string }[]; people: string[]; props: string[]; lines: ReadLine[] }
export interface ReadView { renderId?: string; title?: string; outdated?: boolean; seconds: number; scenes: ReadScene[] }
const NOTES: Partial<Record<NonNullable<MomentView['found']>, string>> = {
  scene: 'Câu lúc đó không còn trong video. Đây là cùng cảnh đó, giờ chỉ gần đúng.',
  guess: 'File này là bản cũ, xuất từ trước khi app ghi mốc cảnh, và timeline đã đổi. Đây là cùng giờ trong timeline bây giờ, có thể không phải đoạn chủ kênh nói tới: so hình bằng view_frame có renderId.',
  gone: 'Đoạn này không còn trong timeline bây giờ. Xem hình của nó bằng view_frame có renderId.',
}
/** Một khung hình: từ lúc cắt tới tới lần cắt sau. `at` là giữa khung, theo giờ của video. */
export interface Take { number: number; scene: number; sceneId: string; at: number; seconds: number; shot: string; who?: string }
const GAP = 6
/** Ngắn hơn thế này thì không kịp thấy. */
const BLINK = 0.15
const MAX_SPAN = 60
/** Những giây mà một dải hình chụp. */
export const stripTimes = ({ from, to, count }: { from: number; to: number; count: number }) => Array.from({ length: count }, (_, i) => from + ((to - from) * i) / (count - 1))

/** Trả lời "lúc 1:48 đang có gì", cả với file đã xuất từ trước. */
export class MomentService {
  constructor(
    private readonly store: Store, private readonly script: ScriptService, private readonly frames: FrameService,
    private readonly renders: RenderService, private readonly sounds: SoundService, private readonly gestures: GestureService,
    private readonly timelines: TimelineService,
  ) {}

  async get(slug: string, { at, shortId, renderId }: Where & { at: number }): Promise<MomentView> {
    if (!renderId) return { now: await this.at(slug, at, shortId) }
    const render = await this.renders.one(slug, renderId)
    this.inside(at, render.seconds)
    const { marks } = render
    const old = marks?.findLast((m) => m.start <= at + 1e-6)
    const asked = { renderId: render.id, title: render.title, clock: clock(at), outdated: render.outdated, sceneId: old?.sceneId, text: old?.lines.findLast((l) => l.start <= at + 1e-6)?.text }
    if (!render.outdated) return { asked, found: 'same', now: await this.at(slug, at, render.shortId) }
    const timeline = await this.frames.timeline(slug, render.shortId)
    const moved = marks ? moveTime(marks, timeline, at) : { at: Math.min(at, totalSeconds(timeline)), how: 'guess' as const }
    if (!moved) return { asked, found: 'gone', note: NOTES.gone, now: null }
    return { asked, found: moved.how, ...(NOTES[moved.how] && { note: NOTES[moved.how] }), now: await this.at(slug, moved.at, render.shortId) }
  }

  /** Cả video theo thứ tự phát: cảnh, giờ, ai nói gì. File đã xuất thì kể theo file đó, kèm chỗ đã đổi từ lúc xuất. */
  async read(slug: string, { shortId, renderId }: Where): Promise<ReadView> {
    const render = renderId ? await this.renders.one(slug, renderId) : undefined
    const short = render ? render.shortId : shortId
    if (render && !render.marks && render.outdated) throw new InvalidError('File này xuất từ bản app cũ nên không ghi lời của từng cảnh. Đọc video hiện tại bằng cách bỏ renderId, và xem hình trong file bằng view_motion có renderId')
    const [timeline, script] = await Promise.all([this.frames.timeline(slug, short), this.script.get(slug)])
    if (!timeline.scenes.length) throw new InvalidError('Timeline đang trống')
    const { names } = await this.frames.assets(slug, { ...timeline, scenes: [] })
    const said = Object.fromEntries(script!.beats.flatMap((b) => b.lines.map((l) => [l.id, { text: l.text, speaker: l.speaker }])))
    const marks = render?.marks ?? marksOf(timeline, said)
    const placed = new Set(marksOf(timeline, said).flatMap((m) => m.lines.map((l) => l.id)))
    // Lời có thể đã sửa mà timeline chưa dựng lại, nên không dựa vào `outdated`.
    const changed = Boolean(render)
    return {
      ...(render && { renderId: render.id, title: render.title, outdated: render.outdated }), seconds: render?.seconds ?? totalSeconds(timeline),
      scenes: marks.map((m, i) => {
        const scene = timeline.scenes.find((s) => s.id === m.sceneId)
        const shot = scene?.clips.find((c) => c.track === 'camera')?.shot
        // Khung đổi giữa cảnh, theo giờ của video đang đọc.
        const cuts = (render?.outdated ? [] : scene?.clips ?? []).filter((c) => c.track === 'camera' && c.shot && c.start > 0).sort((a, b) => a.start - b.start)
          .map((c) => ({ at: m.start + c.start, shot: SHOT_SIZES[c.shot!.size], ...(c.who && { who: names[c.who] ?? c.who }) }))
        return {
          number: i + 1, id: m.sceneId, from: m.start, to: m.start + m.seconds, ...(!scene && { gone: true }),
          background: scene?.clips.find((c) => c.track === 'background')?.ref, shot: scene && SHOT_SIZES[shot?.size ?? 'toan'], ...(cuts.length && { cuts }),
          people: [...new Set(scene?.clips.filter((c) => c.track === 'actor').map((c) => names[c.ref ?? ''] ?? c.ref ?? ''))],
          props: [...new Set(scene?.clips.filter((c) => c.track === 'prop').map((c) => c.ref ?? ''))],
          lines: m.lines.map((l) => {
            const now = said[l.id]
            const speaker = l.speaker ?? now?.speaker ?? ''
            return { id: l.id, at: l.start, who: names[speaker] ?? speaker, text: l.text ?? now?.text ?? '', ...(changed && (!placed.has(l.id) ? { gone: true } : l.text && now && now.text !== l.text ? { now: now.text } : {})) }
          }),
        }
      }),
    }
  }

  /** Một khung hình PNG: vẽ từ timeline, hoặc lấy ngay trong file đã xuất. */
  async frame(slug: string, { at, shortId, renderId, width }: Where & { at: number; width?: number }): Promise<Buffer> {
    return renderId ? (await this.fromFile(slug, renderId, [at], width))[0]! : this.frames.snapshot(slug, { at, shortId, width })
  }

  /** Nhiều khung cách đều xếp thành một hình, có ghi giờ, để thấy chuyển động. */
  async strip(slug: string, { from, to, count, shortId, renderId, width }: Where & { from: number; to: number; count: number; width?: number }): Promise<Buffer> {
    if (to <= from) throw new InvalidError('Giờ kết thúc phải sau giờ bắt đầu')
    if (to - from > MAX_SPAN) throw new InvalidError(`Mỗi lần xem tối đa ${MAX_SPAN} giây`)
    const times = stripTimes({ from, to, count })
    const pictures: (Canvas | Image)[] = renderId
      ? await Promise.all((await this.fromFile(slug, renderId, times, width ?? 400)).map((b) => loadImage(b)))
      : await this.frames.shots(slug, times, { shortId, width: width ?? (shortId ? 240 : 400) })
    return this.sheet(pictures, times.map(clock))
  }

  /** Xếp hình thành một tờ, mỗi hình có nhãn ở góc. */
  private sheet(pictures: (Canvas | Image)[], labels: string[]): Promise<Buffer> {
    const count = pictures.length
    const { width: w, height: h } = pictures[0]!
    const columns = Math.min(count, h > w ? 6 : 4)
    const sheet = newCanvas(columns * (w + GAP) - GAP, Math.ceil(count / columns) * (h + GAP) - GAP)
    const ctx = sheet.getContext('2d')
    const px = Math.max(12, Math.round(Math.min(w, h) * 0.08))
    ctx.font = `700 ${px}px "${FONT}", sans-serif`
    ctx.textBaseline = 'top'
    pictures.forEach((picture, i) => {
      const [x, y] = [(i % columns) * (w + GAP), Math.floor(i / columns) * (h + GAP)]
      ctx.drawImage(picture, x, y, w, h)
      const label = labels[i]!
      ctx.fillStyle = '#000000'
      ctx.fillRect(x, y, ctx.measureText(label).width + px * 0.6, px * 1.4)
      ctx.fillStyle = '#ffffff'
      ctx.fillText(label, x + px * 0.3, y + px * 0.15)
    })
    return sheet.encode('png')
  }

  /** Mọi khung hình của video, theo thứ tự: đầu mỗi cảnh và mỗi lần camera đổi khung. */
  async takes(slug: string, shortId?: string): Promise<Take[]> {
    return this.takesOf(slug, await this.frames.timeline(slug, shortId))
  }

  private async takesOf(slug: string, timeline: Timeline): Promise<Take[]> {
    const { names } = await this.frames.assets(slug, { ...timeline, scenes: [] })
    const times = layoutTimes(timeline)
    const all = timeline.scenes.flatMap((scene, i) => {
      const { start, seconds } = times[i]!
      const turns = scene.clips.filter((c) => c.track === 'camera').flatMap((c) => [c.start, clipEnd(c)]).filter((t) => t > BLINK && t < seconds - BLINK)
      const spans: { from: number; to: number; camera?: Clip }[] = []
      const marks = [0, ...new Set(turns.sort((a, b) => a - b)), seconds]
      for (const [k, to] of marks.slice(1).entries()) {
        const from = marks[k]!
        const camera = cameraClip(scene, (from + to) / 2)
        const last = spans.at(-1)
        // Khối khác nhau mà vẫn cùng một khối camera thì là một khung.
        if (last && (last.camera === camera || to - from < BLINK)) last.to = to
        else spans.push({ from, to, camera })
      }
      return spans.map(({ from, to, camera }) => ({
        scene: i + 1, sceneId: scene.id, at: start + (from + to) / 2, seconds: to - from, shot: SHOT_SIZES[camera?.shot?.size ?? 'toan'], ...(camera?.who && { who: names[camera.who] ?? camera.who }),
      }))
    })
    return all.map((t, i) => ({ number: i + 1, ...t }))
  }

  /** Ghép `count` khung hình thành một tờ, bắt đầu từ khung số `from`. */
  async takeSheet(slug: string, { from, count, shortId, width }: { from: number; count: number; shortId?: string; width?: number }): Promise<Buffer> {
    return this.takesSheet(await this.takes(slug, shortId), { from, count }, (at) => this.frames.shots(slug, at, { shortId, width: width ?? (shortId ? 220 : 400) }))
  }

  private async takesSheet(takes: Take[], { from, count }: { from: number; count: number }, draw: (at: number[]) => Promise<Canvas[]>): Promise<Buffer> {
    const chosen = takes.slice(from - 1, from - 1 + count)
    if (!chosen.length) throw new InvalidError(`Video này chỉ có ${takes.length} khung hình`)
    return this.sheet(await draw(chosen.map((t) => t.at)), chosen.map((t) => `${t.scene} · ${clock(t.at)}`))
  }

  /** Các khung hình của một ý theo cảnh đang có, hoặc theo đề xuất đang chờ. `scene` là số cảnh trong ý. */
  async sketch(slug: string, beatId: string): Promise<{ proposal: boolean; takes: Take[] }> {
    const { timeline, proposal } = await this.timelines.sketch(slug, beatId)
    return { proposal, takes: await this.takesOf(slug, timeline) }
  }

  /** Vẽ thử các khung đó; thứ chưa có hình thì là hình người trơn có tên. */
  async sketchSheet(slug: string, beatId: string, { from, count, width = 400 }: { from: number; count: number; width?: number }): Promise<Buffer> {
    const { timeline } = await this.timelines.sketch(slug, beatId)
    return this.takesSheet(await this.takesOf(slug, timeline), { from, count }, (at) => this.frames.shotsOf(slug, timeline, at, { width }))
  }

  private inside(at: number, seconds: number): void {
    if (at > seconds + 0.5) throw new InvalidError(`Video này chỉ dài ${clock(seconds)}, không có giây thứ ${Math.round(at)}`)
  }

  /** Nhiều giây của cùng một video: tên, lời, tiếng của cả tập chỉ nạp một lần. */
  async many(slug: string, seconds: number[], shortId?: string): Promise<Moment[]> {
    const timeline = await this.frames.timeline(slug, shortId)
    if (!timeline.scenes.length) throw new InvalidError('Timeline đang trống')
    for (const at of seconds) this.inside(at, totalSeconds(timeline))
    const [assets, script, sounds, gestures] = await Promise.all([this.frames.assets(slug, { ...timeline, scenes: [] }), this.script.get(slug), this.sounds.all(), this.gestures.view()])
    const known = {
      names: assets.names, tall: Boolean(shortId), lines: Object.fromEntries(script!.beats.flatMap((b) => b.lines.map((l) => [l.id, { text: l.text, speaker: l.speaker }]))),
      sounds: Object.fromEntries(sounds.map((s) => [s.id, s.name])), gestures: await this.gestures.all(), gestureNames: Object.fromEntries(gestures.gestures.map((g) => [g.id, g.name])),
      expressions: Object.fromEntries(Object.entries(EXPRESSIONS).map(([k, v]) => [k, v.name])), turns: Object.fromEntries(Object.entries(TURNS).map(([k, v]) => [k, v.name])),
    }
    return seconds.map((at) => momentOf(timeline, at, known))
  }

  private at = async (slug: string, at: number, shortId?: string): Promise<Moment> => (await this.many(slug, [at], shortId))[0]!

  private async fromFile(slug: string, renderId: string, times: number[], width?: number): Promise<Buffer[]> {
    const { file, seconds, width: full, height } = await this.renders.one(slug, renderId)
    if (!file) throw new InvalidError('Bản này chưa xuất xong nên chưa có hình để xem')
    const path = this.store.mediaPath(file)
    const wide = Math.min(full, width ?? (height > full ? 540 : 960))
    await access(path).catch(() => { throw new NotFoundError('File của bản xuất này không còn trên máy') })
    const out: Buffer[] = []
    const cut = (t: number) => ffmpeg(['-ss', String(Math.max(0, Math.min(t, seconds - 0.1))), '-i', path, '-frames:v', '1', '-vf', `scale=${wide}:-2`, '-f', 'image2pipe', '-c:v', 'png', '-'])
    // Mỗi lượt ba khung, để không bật cả chục ffmpeg cùng lúc.
    for (let i = 0; i < times.length; i += 3) out.push(...await Promise.all(times.slice(i, i + 3).map(cut)))
    return out
  }
}
