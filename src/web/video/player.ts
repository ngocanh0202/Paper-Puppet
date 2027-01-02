import { FONT, drawFrame, frontKey, isCutout, imageKeys } from '../../shared/draw.ts'
import { soundKey, soundParts, type SoundPart } from '../../shared/mix.ts'
import { cutoutSprite, flatSprite, layersOf, type CanvasLike, type Context2D, type Sprite } from '../../shared/sprite.ts'
import { layoutTimes, totalSeconds, type Timeline } from '../../shared/timeline.ts'
import type { VideoAssets } from '../../shared/voice.ts'
import { media } from '../api.ts'

const newPage = (width: number, height: number) => Object.assign(document.createElement('canvas'), { width, height }) as unknown as CanvasLike
const layer = layersOf(newPage)

const AHEAD = 30
const MAX_SHEETS = 16
/** Chừa một chút để âm thanh kịp vào hàng trước khi phát. */
const LEAD = 0.06

/** Vừa đổi hướng mặt thì hình quay chưa có ngay: hiện tạm hình nhìn thẳng. */
const fileOf = (assets: VideoAssets | undefined, key: string) => assets?.images[key] ?? assets?.images[frontKey(key)]
export interface PlayerInput { timeline: Timeline; assets: VideoAssets; width: number; height: number }

async function loadSprite(url: string, cut: boolean): Promise<Sprite> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Không tải được ${url}`)
  const image = await createImageBitmap(await res.blob())
  return cut ? cutoutSprite(image, newPage) : flatSprite(image)
}

/** Phát thử: giờ lấy từ đồng hồ âm thanh, hình vẽ theo giờ đó. */
export class Player {
  private input?: PlayerInput
  private readonly sprites = new Map<string, Sprite>()
  private readonly loading = new Set<string>()
  private audio?: AudioContext
  private readonly buffers = new Map<string, Promise<AudioBuffer>>()
  private parts: SoundPart[] = []
  private scheduled = new Map<SoundPart, AudioBufferSourceNode | null>()
  private origin: { clock: number; at: number } | null = null
  private position = 0
  private frame = 0
  private timer = 0
  private ticks = new Set<(t: number, playing: boolean) => void>()
  private closed = false
  private whole?: string

  /** Đang chỉnh camera của cảnh này thì hiện nguyên cảnh; lúc phát vẫn nhìn qua camera. */
  showWhole(sceneId?: string): void {
    if (this.whole === sceneId) return
    this.whole = sceneId
    this.draw()
  }

  constructor(private readonly canvas: HTMLCanvasElement) {
    // Chữ được vẽ bằng font của bản xuất, nên phải đợi font.
    void Promise.all([600, 700].map((w) => document.fonts.load(`${w} 20px "${FONT}"`, 'Đằng'))).then(() => this.draw())
  }

  get playing(): boolean { return this.origin !== null }
  get seconds(): number { return this.input ? totalSeconds(this.input.timeline) : 0 }
  get time(): number {
    if (!this.origin) return this.position
    const heard = this.audio!.currentTime - this.origin.clock - (this.audio!.outputLatency || 0)
    return Math.min(this.seconds, this.origin.at + Math.max(0, heard))
  }

  /** Hình đã nạp, tra theo `imageKey`. */
  readonly images = { get: (key: string) => this.sprites.get(fileOf(this.input?.assets, key) ?? '') }
  get faces() { return this.input?.assets.faces }

  /** Cảnh đang xem còn hình chưa nạp xong. */
  get partial(): boolean {
    if (!this.input || !this.loading.size) return false
    const { timeline, assets } = this.input
    const t = this.time
    const scene = timeline.scenes[layoutTimes(timeline).findLastIndex((x) => x.start <= t + 1e-6)]
    return Boolean(scene) && imageKeys({ scenes: [scene!] }).some((key) => this.loading.has(fileOf(assets, key) ?? ''))
  }

  onTick(cb: (t: number, playing: boolean) => void): () => void {
    this.ticks.add(cb)
    return () => void this.ticks.delete(cb)
  }

  load(input: PlayerInput): void {
    const heard = (x?: PlayerInput) => x && soundKey(x.timeline, x.assets)
    const changed = heard(this.input) !== heard(input)
    this.input = input
    if (this.canvas.width !== input.width || this.canvas.height !== input.height) Object.assign(this.canvas, { width: input.width, height: input.height })
    this.position = Math.min(this.position, this.seconds)
    if (changed) {
      this.parts = soundParts(input.timeline, input.assets)
      if (this.playing) this.restart(this.time)
    }
    this.draw()
  }

  play(): void {
    if (!this.input || this.playing) return
    this.audio ??= new AudioContext()
    void this.audio.resume()
    this.restart(this.position >= this.seconds - 0.05 ? 0 : this.position)
    const step = () => {
      if (!this.playing) return
      if (this.time >= this.seconds) return this.pause()
      this.draw()
      this.frame = requestAnimationFrame(step)
    }
    this.frame = requestAnimationFrame(step)
    this.timer = window.setInterval(() => void this.schedule(), 1000)
  }

  pause(): void {
    if (!this.playing) return
    this.position = this.time
    this.origin = null
    cancelAnimationFrame(this.frame)
    clearInterval(this.timer)
    this.silence()
    this.draw()
  }

  seek(t: number): void {
    const to = Math.max(0, Math.min(this.seconds, t))
    if (this.playing) this.restart(to)
    else this.position = to
    this.draw()
  }

  close(): void {
    this.closed = true
    this.pause()
    this.ticks.clear()
    void this.audio?.close()
  }

  /** Bắt đầu phát từ giây `at`, đợi mẩu tiếng đầu tiên tải xong để không mất đầu câu. */
  private restart(at: number): void {
    this.silence()
    const clock = this.audio!.currentTime + LEAD
    this.origin = { clock, at }
    void this.schedule()
  }

  private silence(): void {
    for (const source of this.scheduled.values()) source?.stop()
    this.scheduled = new Map()
  }

  private buffer(file: string): Promise<AudioBuffer> {
    let found = this.buffers.get(file)
    if (!found) {
      found = fetch(media(file)).then((r) => r.arrayBuffer()).then((data) => this.audio!.decodeAudioData(data))
      found.catch(() => this.buffers.delete(file))
      this.buffers.set(file, found)
    }
    return found
  }

  private async schedule(): Promise<void> {
    const { origin, scheduled } = this
    if (!origin) return
    const now = this.time
    const near = this.parts.filter((p) => p.at + p.duration > now && p.at < now + AHEAD)
    // Tiếng đã phát qua lâu rồi thì bỏ khỏi bộ nhớ.
    const wanted = new Set(near.map((p) => p.file))
    for (const file of this.buffers.keys()) if (!wanted.has(file)) this.buffers.delete(file)
    await Promise.all(near.filter((p) => !scheduled.has(p)).map(async (part) => {
      scheduled.set(part, null)
      let buffer: AudioBuffer
      try {
        buffer = await this.buffer(part.file)
      } catch {
        scheduled.delete(part)
        return
      }
      // Trong lúc tải, người dùng có thể đã dừng hoặc tua.
      if (this.scheduled !== scheduled || !this.audio) return
      const late = Math.max(0, this.audio.currentTime - (origin.clock + part.at - origin.at))
      const length = Math.min(part.duration, buffer.duration - part.offset) - late
      if (length <= 0) return
      const when = Math.max(this.audio.currentTime, origin.clock + part.at - origin.at)
      const source = this.audio.createBufferSource()
      const gain = this.audio.createGain()
      const steps = Math.max(2, Math.min(20_000, Math.ceil(length * 20)))
      gain.gain.setValueCurveAtTime(Float32Array.from({ length: steps }, (_, i) => part.gain(late + (i / (steps - 1)) * length)), when, length)
      source.buffer = buffer
      source.connect(gain).connect(this.audio.destination)
      source.start(when, part.offset + late, length)
      scheduled.set(part, source)
    }))
  }

  private draw(): void {
    const { input } = this
    if (!input || this.closed) return
    const t = this.time
    this.preload(input, t)
    const { timeline, assets, width, height } = input
    drawFrame(this.canvas.getContext('2d') as unknown as Context2D, { timeline, images: this.images, mouths: assets.mouths, names: assets.names, faces: assets.faces, puppets: assets.puppets, gestures: assets.gestures, moods: assets.moods, width, height, draft: true, layer, ...(!this.playing && this.whole && { whole: this.whole }) }, t)
    for (const tick of this.ticks) tick(t, this.playing)
  }

  /** Tờ nền vẽ to tốn bộ nhớ nên chỉ giữ của các cảnh gần chỗ đang xem. */
  private forget(): void {
    const { timeline, assets } = this.input!
    const sheets = Object.entries(assets.images).filter(([key, file]) => key.includes('#') && this.sprites.has(file))
    if (sheets.length <= MAX_SHEETS) return
    const times = layoutTimes(timeline)
    const near = new Set(imageKeys({ scenes: timeline.scenes.filter((_, i) => times[i]!.start + times[i]!.seconds > this.time - 10 && times[i]!.start < this.time + 25) }))
    for (const [key, file] of sheets) if (!near.has(key)) this.sprites.delete(file)
  }

  /** Nạp hình của cảnh đang xem và các cảnh trong 20 giây tới; nạp xong thì vẽ lại. */
  private preload({ timeline, assets }: PlayerInput, t: number): void {
    const times = layoutTimes(timeline)
    const scenes = timeline.scenes.filter((_, i) => times[i]!.start + times[i]!.seconds >= t && times[i]!.start < t + 20)
    for (const key of imageKeys({ scenes })) {
      const file = fileOf(assets, key)
      if (!file || this.sprites.has(file) || this.loading.has(file)) continue
      this.loading.add(file)
      loadSprite(media(file), isCutout(key)).then((sprite) => {
        this.loading.delete(file)
        this.sprites.set(file, sprite)
        if (key.includes('#')) this.forget()
        if (!this.playing) this.draw()
      }, () => {
        this.loading.delete(file)
        // Không vẽ lại ở đây: vẽ là nạp lại, file hỏng sẽ bị hỏi mãi.
        for (const tick of this.ticks) tick(this.time, this.playing)
      })
    }
  }
}
