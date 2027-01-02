import { moodOf, type Mood } from '../shared/light.ts'
import { levelOf } from '../shared/music.ts'
import { cameraAt, type View } from '../shared/camera.ts'
import { type FrameInput, drawFrame, imageKey, imageKeys, isTurned, needsLegs, posesOf, puppetKey, scenesNear, sheetKeys } from '../shared/draw.ts'
import type { Canvas } from '@napi-rs/canvas'
import { oversized, type SceneRecipe } from '../shared/paper/scene.ts'
import { matchPart } from '../shared/paper/match.ts'
import type { PropRecipe } from '../shared/paper/prop.ts'
import { THINGS } from '../shared/paper/things.ts'
import { nameKey } from '../shared/names.ts'
import { flameKey } from '../shared/flame.ts'
import { gaitKey, type GaitPiece } from '../shared/gait.ts'
import { gallops, mountOf, shuts } from '../shared/layout.ts'
import { crowded, spotsOf, type Crowd } from '../shared/crowd.ts'
import type { Sprite } from '../shared/sprite.ts'
import type { Puppet } from '../shared/puppet.ts'
import { forShort, isFree, totalSeconds, type Clip, type Moved, type Timeline, type TimelineScene } from '../shared/timeline.ts'
import { chosenTake, type VideoAssets } from '../shared/voice.ts'
import { contextOf, layers, loadSprite, loadSprites, newCanvas } from './canvas.ts'
import type { BackdropService } from './backdrops.ts'
import type { CharacterService } from './characters.ts'
import { InvalidError, NotFoundError } from './errors.ts'
import type { LibraryService } from './library.ts'
import { EXPRESSIONS } from './prompts.ts'
import type { ScriptService } from './script.ts'
import type { ShortService } from './shorts.ts'
import type { SoundService } from './sounds.ts'
import type { Store } from './store.ts'
import type { TimelineService } from './timeline.ts'
import type { GestureService } from './gestures.ts'
import type { TurnService } from './turns.ts'
import type { VoiceService } from './voice.ts'

/** Những nhóm món mà thấy hai cái trong một cảnh thì lạ mắt. */
const ALONE = new Set(['Đồ dùng', 'Con vật'])

/** Dời nhiều nhất bấy nhiêu lượt, mỗi lượt một khối mỗi cảnh; xa nhất bấy nhiêu bề ngang. */
const ROUNDS = 6
const FARTHEST = 0.25
const alone = (scene: TimelineScene): Timeline => ({ rev: 0, basis: '', pause: 0, scenes: [scene] })

export class FrameService {
  /** Khuôn của từng hình đã duyệt. File hình không bao giờ bị ghi đè nên đo một lần là đủ. */
  private readonly measured = new Map<string, Sprite>()

  constructor(
    private readonly store: Store, private readonly script: ScriptService, private readonly characters: CharacterService,
    private readonly library: LibraryService, private readonly voice: VoiceService, private readonly timelines: TimelineService, private readonly shorts: ShortService, private readonly sounds: SoundService, private readonly turns: TurnService, private readonly gestures: GestureService, private readonly backdrops: BackdropService,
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
    const faces = Object.fromEntries(characters.flatMap((c) => { const face = c.previous?.faceBox ?? c.faceBox; return face ? [[c.slug, face]] : [] }))
    const images: Record<string, string> = {}
    const moods: Record<string, Mood> = {}
    for (const { kind, name, options } of [...backgrounds, ...props]) {
      const found = options.find((o) => o.status === 'approved')
      if (found) images[`${kind === 'background' ? 'bg' : 'prop'}:${nameKey(name)}`] = found.cutoutFile ?? found.file
      if (cut.lively && kind === 'background' && found?.recipe) moods[`bg:${nameKey(name)}`] = moodOf(found.recipe as SceneRecipe)
    }
    for (const { slug: who } of characters) {
      for (const [expression, files] of Object.entries(await this.characters.approvedFiles(who))) {
        for (const mouth of ['closed', 'open'] as const) images[`actor:${who}:${expression}:${mouth}`] = files[mouth]
      }
    }
    const backs = new Map(cut.scenes.filter((s) => s.framed).flatMap((s) => s.clips.filter((c) => c.track === 'background')).map((c) => [imageKey(c)!, c]))
    await Promise.all([...backs].map(async ([key, c]) => {
      const found = backgrounds.find((b) => `bg:${nameKey(b.name)}` === key)?.options.find((o) => o.status === 'approved')
      const files = found && await this.backdrops.files(found, wait)
      const keys = sheetKeys(c)
      for (const [part, file] of Object.entries(files ?? {})) images[part.replace(/^\w+/, (name) => keys[name as 'far'])] = file
    }))
    await Promise.all(props.map(async ({ name, options }) => {
      const key = `prop:${nameKey(name)}`
      const found = images[key] && options.find((o) => o.status === 'approved')
      for (const [shape, file] of Object.entries((found && await this.backdrops.fire(found, wait)) || {})) images[flameKey(key, Number(shape))] = file
    }))
    const running = new Set(cut.scenes.flatMap((s) => s.clips.filter((c) => gallops(c, s)).map((c) => imageKey(c)!)))
    await Promise.all([...running].map(async (key) => {
      const found = props.find((p) => `prop:${nameKey(p.name)}` === key)?.options.find((o) => o.status === 'approved')
      for (const [piece, file] of Object.entries((found && await this.backdrops.gait(found, wait)) ?? {})) images[gaitKey(key, piece as GaitPiece)] = file
    }))
    const turned = new Map(cut.scenes.flatMap((s) => s.clips.flatMap(posesOf)).filter((c) => isTurned(c) && images[imageKey({ ...c, turn: undefined })!]).map((c) => [imageKey(c)!, c]))
    await Promise.all([...turned.values()].map(async (c) => {
      const files = await this.turns.files(c.ref!, c.expression!, c.turn!, wait)
      for (const mouth of ['closed', 'open'] as const) images[imageKey(c, mouth)!] = files?.[mouth] ?? images[imageKey({ ...c, turn: undefined }, mouth)!]!
    }))
    const acting = new Map(cut.scenes.flatMap((s) => s.clips.flatMap(posesOf)).filter((c) => puppetKey(c) && images[imageKey(c)!]).map((c) => [puppetKey(c)!, c]))
    const puppets: Record<string, Puppet> = {}
    await Promise.all([...acting].map(async ([key, c]) => {
      const made = await this.gestures.puppet(c.ref!, c.expression!, isTurned(c) ? c.turn : undefined, wait, needsLegs(c), shuts(c))
      if (!made) return
      images[key] = made.file
      puppets[key] = made.puppet
    }))
    const used = new Set(cut.scenes.flatMap((s) => s.clips.flatMap((c) => c.gestures?.map((g) => g.id) ?? [])))
    const gestures = Object.fromEntries(Object.entries(await this.gestures.all()).filter(([id]) => used.has(id)))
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
      names, faces, images, puppets, gestures, ...(cut.lively && { moods }), missing: [...new Set(missing.values())],
      mouths: Object.fromEntries(takes.map(([id, t]) => [id, t.mouth])), voices: Object.fromEntries(takes.map(([id, t]) => [id, t.file])), 
      sounds: Object.fromEntries(sounds.map((s) => [s.id, s.file])), soundSeconds: Object.fromEntries(sounds.map((s) => [s.id, s.seconds])), soundLevels: Object.fromEntries(sounds.map((s) => [s.id, levelOf(s)])),
    }
  }

  /** Hình PNG của một khung nháp, đúng như trong video. */
  async snapshot(slug: string, { at, ...opts }: { at: number; shortId?: string; width?: number }): Promise<Buffer> {
    return (await this.shots(slug, [at], opts))[0]!.encode('png')
  }

  /** Con vật quá to trong các nền mà `cut` dùng, kèm cảnh đầu tiên thấy nó. */
  async oversized(cut: Timeline): Promise<{ sceneId: string; background: string; name: string; times: number }[]> {
    const first = new Map<string, string>()
    for (const s of cut.scenes) for (const c of s.clips) if (c.track === 'background' && c.ref && !first.has(nameKey(c.ref))) first.set(nameKey(c.ref), s.id)
    return (await this.library.list('background')).flatMap(({ name, options }) => {
      const sceneId = first.get(nameKey(name))
      const recipe = options.find((o) => o.status === 'approved')?.recipe as SceneRecipe | undefined
      return sceneId && Array.isArray(recipe?.things) ? oversized(recipe.things, recipe.own).map((x) => ({ sceneId, background: name, ...x })) : []
    })
  }

  /** Chỗ người hoặc đạo cụ đè lên nhau hay lên đồ vẽ sẵn trong nền. Chỉ cho video ngang. */
  async crowded(cut: Timeline, images: Record<string, string>): Promise<Crowd[]> {
    const keys = [...new Set(cut.scenes.flatMap((s) => s.clips.filter((c) => c.track === 'actor' || c.track === 'prop').map((c) => imageKey(c)!)))].filter((k) => images[k])
    const files = [...new Set(keys.map((k) => images[k]!))].filter((f) => !this.measured.has(f))
    // Từng nhóm nhỏ, để không giải nén cả trăm hình cùng lúc.
    for (let i = 0; i < files.length; i += 8) {
      await Promise.all(files.slice(i, i + 8).map(async (f) => {
        // Hình hỏng thì để lúc xuất báo, ở đây coi như chưa có hình.
        const sprite = await loadSprite(this.store.mediaPath(f), true).catch(() => undefined)
        if (sprite) this.measured.set(f, { width: sprite.width, height: sprite.height, box: sprite.box } as Sprite)
      }))
    }
    const spots = new Map((await this.library.list('background')).map(({ name, options }) => {
      const recipe = options.find((o) => o.status === 'approved')?.recipe as SceneRecipe | undefined
      return [nameKey(name), Array.isArray(recipe?.things) ? spotsOf(recipe.things, recipe.own) : []] as const
    }))
    return crowded(cut, { images: { get: (key) => this.measured.get(images[key] ?? '') }, width: 1920, height: 1080 }, (name) => spots.get(nameKey(name)) ?? [])
  }

  /**
   * Dời người và đạo cụ đang đè nhau tới chỗ trống gần nhất. `all`: dời cả khối agent từng chỉnh, và hoàn tác được; không thì chỉ khối chưa ai chỉnh.
   * Khối chủ kênh khóa, khối chưa có hình, chỗ trống quá xa hoặc phải bước qua người khác thì để nguyên và vẫn cảnh báo.
   */
  async tidy(slug: string, { all }: { all: boolean }): Promise<Moved[]> {
    const saved = await this.timeline(slug)
    const { images, names } = await this.assets(slug, saved)
    const cut = structuredClone(saved)
    const clipIn = (t: Timeline, sceneId: string, id: string) => t.scenes.find((s) => s.id === sceneId)!.clips.find((c) => c.id === id)!
    const movable = (c: Clip) => Boolean(c.place && images[imageKey(c)!]) && !c.locked.includes('place') && (all || isFree(c, 'place'))
    const crosses = (scene: TimelineScene, c: Clip, to: number) => c.track === 'actor' && scene.clips.some((o) => o.track === 'actor' && o.ref !== c.ref && ((o.place?.x ?? 0.5) - c.place!.x) * ((o.place?.x ?? 0.5) - to) <= 0)
    const first = await this.crowded(cut, images)
    let hits = first
    for (let round = 0; round < ROUNDS && hits.length; round++) {
      const done = new Set<string>()
      for (const { sceneId, clipId, to } of hits) {
        const scene = cut.scenes.find((s) => s.id === sceneId)!
        const clip = clipIn(cut, sceneId, clipId)
        if (to === undefined || done.has(sceneId) || !movable(clip) || crosses(scene, clip, to) || Math.abs(to - clipIn(saved, sceneId, clipId).place!.x) > FARTHEST) continue
        // Người ngồi trên thì đi cùng đồ vật.
        for (const c of [clip, ...scene.clips.filter((o) => mountOf(o, scene) === clip && o.place && !o.locked.includes('place'))]) c.place = { ...c.place!, x: to }
        done.add(sceneId)
      }
      if (!done.size) break
      hits = await this.crowded({ ...cut, scenes: cut.scenes.filter((s) => done.has(s.id)) }, images)
    }
    // Dời rồi mà vẫn vướng như cũ thì trả cảnh đó về.
    const count = (list: Crowd[], id: string) => list.filter((c) => c.sceneId === id).length
    const after = await this.crowded(cut, images)
    const moves = cut.scenes.flatMap((s) => (count(after, s.id) < count(first, s.id) ? s.clips.flatMap((c) => {
      const was = clipIn(saved, s.id, c.id).place?.x
      return was !== undefined && c.place!.x !== was ? [{ sceneId: s.id, id: c.id, ref: c.ref!, from: was, x: c.place!.x }] : []
    }) : []))
    if (!moves.length) return []
    await this.timelines.nudge(slug, moves, saved.rev, all)
    return moves.map(({ sceneId, ref, from, x }) => ({ sceneId, who: names[ref] ?? ref, from, to: x }))
  }

  /** Đạo cụ mà nền của cảnh đã vẽ sẵn, kèm cảnh đầu tiên thấy cả hai. Cây cỏ, nhà cửa có nhiều cái là thường nên bỏ qua. */
  async doubled(cut: Timeline): Promise<{ sceneId: string; background: string; prop: string }[]> {
    const [backgrounds, props] = await Promise.all([this.library.list('background'), this.library.list('prop')])
    const approved = <T extends { name: string; options: { status: string; recipe?: unknown }[] }>(list: T[], name: string) => list.find((x) => nameKey(x.name) === nameKey(name))?.options.find((o) => o.status === 'approved')?.recipe
    const seen = new Set<string>()
    return cut.scenes.flatMap((s) => {
      const background = s.clips.find((c) => c.track === 'background')?.ref
      const things = background && (approved(backgrounds, background) as SceneRecipe | undefined)?.things
      if (!Array.isArray(things)) return []
      const drawn = new Set(things.map((t) => t.what).filter((id) => ALONE.has(THINGS[id]?.group ?? '')))
      return s.clips.filter((c) => c.track === 'prop' && c.ref).flatMap((c) => {
        const thing = (approved(props, c.ref!) as PropRecipe | undefined)?.thing ?? matchPart(THINGS, c.ref!)
        const pair = `${nameKey(background!)}|${nameKey(c.ref!)}`
        if (!thing || !drawn.has(thing) || seen.has(pair)) return []
        seen.add(pair)
        return [{ sceneId: s.id, background: background!, prop: c.ref! }]
      })
    })
  }

  /** Nạp hình và mọi thứ cần để vẽ những cảnh này, đợi vẽ xong hình quay mặt và tờ mảnh. */
  private async inputFor(slug: string, timeline: Timeline, size: { width: number; height: number }): Promise<{ input: FrameInput; missing: string[] }> {
    const { images: found, mouths, names, faces, puppets, gestures, moods, missing } = await this.assets(slug, timeline, true)
    const files = Object.fromEntries(Object.entries(found).map(([k, f]) => [k, this.store.mediaPath(f)]))
    const images = await loadSprites(files, imageKeys(timeline))
    return { input: { timeline, images, mouths, names, faces, puppets, gestures, moods, ...size, draft: missing.length > 0, layer: layers() }, missing }
  }

  /** Một cảnh rời, vẽ ở giây `at` của nó. Đủ hình thì không có chữ NHÁP. */
  async still(slug: string, scene: TimelineScene, at: number, { mouths, ...size }: { width: number; height: number; mouths: Record<string, string> }): Promise<{ canvas: Canvas; input: FrameInput; missing: string[] }> {
    const { input, missing } = await this.inputFor(slug, alone(scene), size)
    Object.assign(input.mouths, mouths)
    const canvas = newCanvas(size.width, size.height)
    drawFrame(contextOf(canvas), input, at)
    return { canvas, input, missing }
  }

  /** Camera của cảnh đang nhìn vào đâu ở giây `at`. */
  async viewAt(slug: string, scene: TimelineScene, at: number, size: { width: number; height: number }): Promise<View> {
    return cameraAt(scene, (await this.inputFor(slug, alone(scene), size)).input, at)
  }

  /** Nhiều khung ở các giây `times` (tăng dần), nạp hình một lần. */
  async shots(slug: string, asked: number[], { shortId, width }: { shortId?: string; width?: number }): Promise<Canvas[]> {
    return this.shotsOf(slug, await this.timeline(slug, shortId), asked, { tall: Boolean(shortId), width })
  }

  /** Như `shots`, cho một timeline chưa lưu. */
  async shotsOf(slug: string, timeline: Timeline, asked: number[], { tall, width: wanted }: { tall?: boolean; width?: number } = {}): Promise<Canvas[]> {
    // Quá giờ hết video thì lấy khung cuối.
    const last = Math.max(0, totalSeconds(timeline) - 1 / 30)
    const times = asked.map((t) => Math.min(t, last))
    // Chỉ đợi hình quay mặt của cảnh đang chụp, không đợi cả tập.
    const near = scenesNear(timeline, times[0]!, times.at(-1)!)
    const width = Math.round((wanted ?? (tall ? 540 : 960)) / 2) * 2
    const height = Math.round((tall ? (width * 16) / 9 : (width * 9) / 16) / 2) * 2
    const { input } = await this.inputFor(slug, { ...timeline, scenes: near }, { width, height })
    return times.map((at) => {
      const canvas = newCanvas(width, height)
      drawFrame(contextOf(canvas), { ...input, timeline, draft: true }, at)
      return canvas
    })
  }
}
