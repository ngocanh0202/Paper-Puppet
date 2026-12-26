import { drawFrame, imageKey, imageKeys, isTurned, scenesNear } from '../shared/draw.ts'
import { nameKey } from '../shared/names.ts'
import { forShort, type Timeline } from '../shared/timeline.ts'
import { chosenTake, type VideoAssets } from '../shared/voice.ts'
import { contextOf, layers, loadSprites, newCanvas } from './canvas.ts'
import type { CharacterService } from './characters.ts'
import { InvalidError, NotFoundError } from './errors.ts'
import type { LibraryService } from './library.ts'
import { EXPRESSIONS } from './prompts.ts'
import type { ScriptService } from './script.ts'
import type { ShortService } from './shorts.ts'
import type { SoundService } from './sounds.ts'
import type { Store } from './store.ts'
import type { TimelineService } from './timeline.ts'
import type { TurnService } from './turns.ts'
import type { VoiceService } from './voice.ts'

export class FrameService {
  constructor(
    private readonly store: Store, private readonly script: ScriptService, private readonly characters: CharacterService,
    private readonly library: LibraryService, private readonly voice: VoiceService, private readonly timelines: TimelineService, private readonly shorts: ShortService, private readonly sounds: SoundService, private readonly turns: TurnService,
  ) {}

  /** Timeline đang lưu, hoặc phần của nó thuộc một bản short. */
  async timeline(slug: string, shortId?: string): Promise<Timeline> {
    const view = await this.timelines.get(slug)
    if (!view) throw new InvalidError('Tập này chưa dựng timeline')
    if (!shortId) return view.timeline
    const short = (await this.shorts.get(slug)).shorts.find((s) => s.id === shortId)
    if (!short) throw new NotFoundError('Không có bản short này')
    return forShort(view.timeline, short.lineIds)
  }

  /** Mọi thứ cần để vẽ và phát: hình đã duyệt, giọng, khung miệng, tên nhân vật, và danh sách hình còn thiếu. `wait`: đợi vẽ xong hình quay mặt, thay vì dùng tạm hình nhìn thẳng. */
  async assets(slug: string, timeline?: Timeline, wait = false): Promise<VideoAssets> {
    const [cut, script, voice, characters, backgrounds, props, sounds] = await Promise.all([
      timeline ?? this.timeline(slug), this.script.get(slug), this.voice.get(slug), this.characters.list(), this.library.list('background'), this.library.list('prop'), this.sounds.all(),
    ])
    const names = Object.fromEntries([...characters, ...(script?.cast ?? [])].map((c) => [c.slug, c.name]))
    const images: Record<string, string> = {}
    for (const { kind, name, options } of [...backgrounds, ...props]) {
      const found = options.find((o) => o.status === 'approved')
      if (found) images[`${kind === 'background' ? 'bg' : 'prop'}:${nameKey(name)}`] = found.cutoutFile ?? found.file
    }
    for (const { slug: who } of characters) {
      for (const [expression, files] of Object.entries(await this.characters.approvedFiles(who))) {
        for (const mouth of ['closed', 'open'] as const) images[`actor:${who}:${expression}:${mouth}`] = files[mouth]
      }
    }
    const turned = new Map(cut.scenes.flatMap((s) => s.clips).filter((c) => isTurned(c) && images[imageKey({ ...c, turn: undefined })!]).map((c) => [imageKey(c)!, c]))
    await Promise.all([...turned.values()].map(async (c) => {
      const files = await this.turns.files(c.ref!, c.expression!, c.turn!, wait)
      for (const mouth of ['closed', 'open'] as const) images[imageKey(c, mouth)!] = files?.[mouth] ?? images[imageKey({ ...c, turn: undefined }, mouth)!]!
    }))
    const missing = new Map<string, string>()
    for (const clip of cut.scenes.flatMap((s) => s.clips)) {
      const key = imageKey(clip)
      if (!key || images[key]) continue
      missing.set(key, clip.track === 'actor' ? `${names[clip.ref!] ?? clip.ref}, biểu cảm "${EXPRESSIONS[clip.expression!]?.name ?? clip.expression}"`
        : `${clip.track === 'background' ? 'Nền' : 'Đạo cụ'} "${clip.ref}"`)
    }
    const takes = voice.lines.flatMap((l) => {
      const take = chosenTake(l)
      return take ? [[l.lineId, take] as const] : []
    })
    return {
      names, images, missing: [...new Set(missing.values())],
      mouths: Object.fromEntries(takes.map(([id, t]) => [id, t.mouth])), voices: Object.fromEntries(takes.map(([id, t]) => [id, t.file])), 
      sounds: Object.fromEntries(sounds.map((s) => [s.id, s.file])),
    }
  }

  /** Hình PNG của một khung nháp, đúng như trong video. */
  async snapshot(slug: string, { at, shortId, width: wanted }: { at: number; shortId?: string; width?: number }): Promise<Buffer> {
    const timeline = await this.timeline(slug, shortId)
    // Chỉ đợi hình quay mặt của cảnh đang chụp, không đợi cả tập.
    const near = scenesNear(timeline, at, at)
    const assets = await this.assets(slug, { ...timeline, scenes: near }, true)
    const width = Math.round((wanted ?? (shortId ? 540 : 960)) / 2) * 2
    const height = Math.round((shortId ? (width * 16) / 9 : (width * 9) / 16) / 2) * 2
    const files = Object.fromEntries(Object.entries(assets.images).map(([k, f]) => [k, this.store.mediaPath(f)]))
    const images = await loadSprites(files, imageKeys({ scenes: near }))
    const canvas = newCanvas(width, height)
    drawFrame(contextOf(canvas), { timeline, images, mouths: assets.mouths, names: assets.names, width, height, draft: true, layer: layers() }, at)
    return canvas.encode('png')
  }
}
