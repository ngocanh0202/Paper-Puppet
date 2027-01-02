import { mkdir, stat } from 'node:fs/promises'
import sharp from 'sharp'
import { cameraAt } from '../shared/camera.ts'
import { arrangeCover, LayoutError, type Arranged } from '../shared/coverLayout.ts'
import { COVER, MOUTH, checkCover, drawCoverText, freeze, lensOf, litIds, readCoverText, sameAs, sceneOf, textBox, type Cover, type CoverLayout, type CoverLight, type CoverPart, type CoverTextSchema, type CoverPartView, type CoverView } from '../shared/cover.ts'
import { boundsOf, drawFrame, mountOf, placeOf, screenBox, type FrameInput } from '../shared/draw.ts'
import type { Episode } from '../shared/episode.ts'
import { FX, isPlaced, type FxName } from '../shared/fx.ts'
import { LIMITS, LONG, POST_FIELDS, PublishSchema, checkPost, cleanTags, postText, type Post, type PostField, type Publish, type PublishView } from '../shared/publish.ts'
import { forShort, layoutTimes, totalSeconds, type LensSchema, type TimelineScene } from '../shared/timeline.ts'
import type { z } from 'zod'
import { mutate } from './assets.ts'
import { contextOf, newCanvas } from './canvas.ts'
import { drawLit, standOut } from './coverLight.ts'
import type { EpisodeService } from './episodes.ts'
import { InvalidError, NotFoundError } from './errors.ts'
import type { FrameService } from './frames.ts'
import type { ProfileService } from './profile.ts'
import { EXPRESSIONS } from './prompts.ts'
import type { RenderService } from './render.ts'
import { chosenFolder, saveInto } from './saveTo.ts'
import { hash, newId } from './script.ts'
import type { ShortService } from './shorts.ts'
import { ConflictError, type Store } from './store.ts'

/** Vẽ người đó ngậm miệng rồi há miệng, chỗ khác nhau là miệng. */
function mouthAt(input: FrameInput, scene: TimelineScene, at: number, id: string): { x: number; y: number } | undefined {
  const [width, height] = [COVER.width / 4, COVER.height / 4]
  const who = scene.clips.find((c) => c.id === id)
  const draw = (open: boolean) => {
    const canvas = newCanvas(width, height)
    const clips = [...scene.clips.filter((c) => c.track !== 'voice'), { id: 'mieng', track: 'voice' as const, start: 0, duration: at + 1, auto: false, locked: [], kept: [], effects: [], ref: MOUTH, ...(open && who?.ref && { speaker: who.ref }) }]
    const timeline = { ...input.timeline, scenes: [{ ...scene, clips }] }
    drawFrame(contextOf(canvas), { ...input, timeline, width, height, mouths: { [MOUTH]: '1'.repeat(Math.ceil((at + 2) * 60)) }, only: { ids: new Set([id]), chosen: true } }, at)
    return contextOf(canvas).getImageData(0, 0, width, height).data
  }
  const [shut, open] = [draw(false), draw(true)]
  let [x, y, n] = [0, 0, 0]
  for (let i = 0; i < shut.length; i += 4) {
    if (Math.abs(shut[i]! - open[i]!) + Math.abs(shut[i + 1]! - open[i + 1]!) + Math.abs(shut[i + 2]! - open[i + 2]!) < 90) continue
    x += (i / 4) % width
    y += Math.floor(i / 4 / width)
    n++
  }
  return n ? { x: x / n / width, y: y / n / height } : undefined
}

type By = 'owner' | 'agent'
export interface CoverChange { name?: string; at?: number; view?: z.infer<typeof LensSchema>; /** Khóa là id của khối, slug nhân vật hoặc tên đồ vật. `null` là trả về như trong video. */ parts?: Record<string, CoverPart | null>; texts?: z.input<typeof CoverTextSchema>[]; /** `null` là thôi làm nổi. */ light?: Pick<CoverLight, 'on'> & Partial<CoverLight> | null; /** Xếp lại người và chữ một lần; các phần chỉnh khác áp sau. */ layout?: CoverLayout }
export interface PostChange { shortId?: string; title?: string; description?: string; hashtags?: string[]; coverId?: string }

const MAX_COVERS = 30
const MAX_TITLES = 8
/** So với ảnh bìa của bấy nhiêu tập gần nhất. */
const BESIDE = 3
const ROW = { width: 336, height: 189, gap: 12 }
/** Người khác vùng quanh mình ít hơn mức này là chìm vào nền. Đo trên các mẫu đã có. */
const SINKS = 30
/** Đã có quầng sáng tách ra thì khác ít hơn vẫn nhìn rõ. */
const SINKS_LIT = 15
/** YouTube nhận ảnh bìa tối đa 2 MB. */
const MAX_BYTES = 2_000_000
const empty = (): Publish => ({ rev: 0, posts: {}, covers: [] })
const blank = (): Post => ({ titles: [], title: '', description: '', hashtags: [], owner: [] })
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim()

/** Phần để đăng YouTube: ảnh bìa, tiêu đề, mô tả, hashtag. Không đụng tới timeline, và app không tự đăng. */
export class PublishService {
  constructor(
    private readonly store: Store, private readonly episodes: EpisodeService, private readonly profiles: ProfileService,
    private readonly shorts: ShortService, private readonly frames: FrameService, private readonly renders: RenderService,
  ) {}

  async view(slug: string): Promise<PublishView> {
    const episode = await this.episodes.get(slug)
    const [doc, { shorts }, profile] = await Promise.all([this.read(slug), this.shorts.get(slug), this.profiles.get(episode.channel)])
    const posts = [{ key: LONG, name: 'Video dài', lineIds: undefined }, ...shorts.map((s) => ({ key: s.id, name: s.title, lineIds: s.lineIds }))]
    // Đọc timeline một lần cho mọi bản: trang hỏi lại chỗ này vài giây một lần.
    const cut = await this.frames.timeline(slug).catch((e) => { if (e instanceof InvalidError) return null; throw e }) // null là chưa dựng
    return {
      rev: doc.rev, folder: this.renders.folder(slug), ...(doc.coverId && { coverId: doc.coverId }),
      covers: doc.covers.map((c) => ({ id: c.id, name: c.name, at: c.at, by: c.by, version: hash(c) })),
      posts: await Promise.all(posts.map(async ({ key, name, lineIds }) => {
        const post = doc.posts[key] ?? blank()
        const shortId = key === LONG ? undefined : key
        const allHashtags = cleanTags([...post.hashtags, ...(profile.hashtags ?? [])])
        const text = postText(post.description, allHashtags, cut ? (await this.renders.credits(slug, shortId, lineIds ? forShort(cut, lineIds) : cut)).text : '')
        return { ...post, ...(shortId && { shortId }), name, allHashtags, text, issues: checkPost({ title: post.title, hashtags: allHashtags, text }, shortId ? undefined : topicOf(episode)) }
      })),
    }
  }

  /** Gợi ý của agent. Phần chủ kênh đã tự viết thì để nguyên và báo lại ở `kept`. */
  async propose(slug: string, { shortId, titles, description, hashtags }: { shortId?: string; titles?: { text: string; why?: string }[]; description?: string; hashtags?: string[] }): Promise<{ kept: PostField[]; post: PublishView['posts'][number] }> {
    await this.mustHave(slug, shortId)
    const ideas = titles?.map(({ text, why }) => ({ id: newId(), text: oneLine(text), ...(why && { why }) }))
    if (ideas && (!ideas.length || ideas.length > MAX_TITLES || ideas.some((t) => !t.text))) throw new InvalidError(`Gửi 1-${MAX_TITLES} tiêu đề, mỗi tiêu đề phải có chữ`)
    const long = ideas?.find((t) => [...t.text].length > LIMITS.title)
    if (long) throw new InvalidError(`Tiêu đề "${long.text}" dài hơn ${LIMITS.title} ký tự, YouTube không nhận`)
    const kept: PostField[] = []
    await mutate(this.store, this.path(slug), PublishSchema, (doc) => {
      kept.length = 0
      const post = (doc.posts[shortId ?? LONG] ??= blank())
      if (ideas) post.titles = ideas
      if (description !== undefined) post.owner.includes('description') ? kept.push('description') : (post.description = description.trim())
      if (hashtags) post.owner.includes('hashtags') ? kept.push('hashtags') : (post.hashtags = cleanTags(hashtags))
    }, empty())
    const { posts } = await this.view(slug)
    return { kept, post: posts.find((p) => p.shortId === shortId)! }
  }

  async edit(slug: string, { shortId, coverId, ...given }: PostChange, by: By, rev: number): Promise<PublishView> {
    await this.mustHave(slug, shortId)
    await this.change(slug, rev, (doc) => {
      const post = (doc.posts[shortId ?? LONG] ??= blank())
      const next = { title: given.title === undefined ? undefined : oneLine(given.title), description: given.description?.trim(), hashtags: given.hashtags && cleanTags(given.hashtags) }
      for (const field of POST_FIELDS) {
        const value = next[field]
        if (value === undefined) continue
        if (by === 'agent' && post.owner.includes(field)) throw new InvalidError('Chủ kênh đã tự viết phần này nên không đổi được. Có ý khác thì gửi gợi ý')
        Object.assign(post, { [field]: value })
        // Chủ kênh xóa trắng thì phần đó lại để trống cho agent gợi ý.
        if (by === 'owner') post.owner = [...post.owner.filter((f) => f !== field), ...(value.length ? [field] : [])]
      }
      if (coverId === undefined) return
      const cover = find(doc, coverId)
      if (by === 'agent' && doc.coverByOwner) throw new InvalidError('Chủ kênh đã tự chọn ảnh bìa nên không đổi được')
      doc.coverId = coverId
      if (by === 'owner') doc.coverByOwner = cover.touched = true
    })
    return this.view(slug)
  }

  async addCover(slug: string, { at = 0, ...change }: CoverChange, by: By): Promise<CoverView> {
    const cover: Cover = { id: newId(), name: '', parts: {}, texts: [], by, ...(await this.shoot(slug, at)), ...(by === 'owner' && { touched: true }) }
    apply(cover, change, await this.arranged(slug, cover, change))
    await mutate(this.store, this.path(slug), PublishSchema, (doc) => {
      if (doc.covers.length >= MAX_COVERS) throw new InvalidError(`Tập này đã có ${MAX_COVERS} mẫu ảnh bìa. Bỏ bớt mẫu không dùng rồi thêm`)
      const used = Math.max(0, ...doc.covers.map((c) => Number(/^Mẫu (\d+)$/.exec(c.name)?.[1] ?? 0)))
      cover.name ||= `Mẫu ${used + 1}`
      doc.covers.push(cover)
    }, empty())
    return this.cover(slug, cover.id)
  }

  async editCover(slug: string, id: string, { at, ...change }: CoverChange, by: By, rev: number): Promise<CoverView> {
    const shot = at === undefined ? undefined : await this.shoot(slug, at)
    const now = (cover: Cover): Cover => { if (!shot) return cover; const { light: _, ...rest } = cover; return { ...rest, ...shot, parts: {} } }
    // Xếp bố cục cần đo hình nên làm trước; `rev` bảo đảm mẫu chưa đổi khi ghi.
    const arranged = change.layout && await this.arranged(slug, now(find(await this.read(slug), id)), change)
    await this.change(slug, rev, (doc) => {
      const cover = find(doc, id)
      if (by === 'agent' && cover.touched) throw new InvalidError('Chủ kênh đã chỉnh hoặc chọn mẫu này nên không đổi được. Muốn thử ý khác thì làm mẫu mới')
      if (shot) {
        delete cover.light
        Object.assign(cover, shot, { parts: {} })
      }
      apply(cover, change, arranged)
      if (by === 'owner') cover.touched = true
    })
    return this.cover(slug, id)
  }

  async removeCover(slug: string, id: string, rev: number): Promise<PublishView> {
    await this.change(slug, rev, (doc) => {
      find(doc, id)
      doc.covers = doc.covers.filter((c) => c.id !== id)
      if (doc.coverId !== id) return
      delete doc.coverId
      delete doc.coverByOwner
    })
    return this.view(slug)
  }

  async cover(slug: string, id: string): Promise<CoverView> {
    const doc = await this.read(slug)
    const cover = find(doc, id)
    const { width, height } = COVER
    const { canvas, input, scene, missing, plain, front } = await this.draw(slug, cover)
    const beside = await this.besides(slug)
    const view = cameraAt(scene, input, cover.local)
    const boxes = cover.texts.map((t) => textBox(contextOf(canvas), t, width, height))
    const parts = cover.scene.clips.flatMap((raw): CoverPartView[] => {
      if (raw.track !== 'actor' && raw.track !== 'prop' && raw.track !== 'fx') return []
      const { hidden = false, talking = false } = cover.parts[raw.id] ?? {}
      const clip = scene.clips.find((c) => c.id === raw.id) ?? raw
      const ref = clip.ref ?? ''
      const box = hidden || (raw.track === 'fx' && !isPlaced(ref)) ? undefined : screenBox(boundsOf(clip, scene, input, cover.local), view, input)
      const { x, y, scale, rotate } = raw.track === 'fx' ? { x: 0, y: 0, scale: 0, rotate: 0 } : clip.place ?? placeOf(clip, scene, input)
      const mount = hidden ? undefined : mountOf(clip, scene)
      return [{
        id: raw.id, track: raw.track, ref, name: raw.track === 'fx' ? FX[ref as FxName]?.name ?? ref : input.names[ref] ?? ref, hidden, talking,
        ...(clip.expression && { expression: clip.expression }), ...(raw.track !== 'fx' && { place: { x, y, scale, rotate } }), ...(mount && { on: mount.id }),
        ...(box && { box: { x: box.x / width, y: box.y / height, w: box.w / width, h: box.h / height } }),
      }]
    })
    const faces = parts.flatMap((p) => (p.track === 'actor' && p.box ? [{ name: p.name, box: p.box }] : []))
    const issues = checkCover(cover.texts, boxes, faces)
    const biggest = parts.filter((p) => p.box && p.track !== 'fx').sort((a, b) => Number(b.track === 'actor') - Number(a.track === 'actor') || b.box!.h - a.box!.h)[0]
    const body = front ?? (biggest && this.alone(input, cover.local, litIds(scene, [biggest.id])))
    if (body && standOut(plain, body) < (front ? SINKS_LIT : SINKS)) issues.push(`Người đang chìm vào nền vì sáng tối gần như nhau. ${front ? 'Đổi không khí của nền' : 'Bật Làm nổi'}, hoặc lấy hình ở cảnh có nền khác màu`)
    if (cover.light && !front) issues.push('Thứ được chọn làm nổi đang bị ẩn nên chưa có gì sáng lên. Chọn lại người hoặc đồ vật đang thấy')
    const twin = beside.find((b) => sameAs(cover, b.cover))
    if (twin) issues.push(`Nhìn giống ảnh bìa tập "${twin.title}": cùng màu chữ, cùng chỗ đặt chữ, cùng không khí. Đổi một thứ để người xem không tưởng đã xem rồi`)
    return {
      id, name: cover.name, at: cover.at, view: lensOf(view), texts: cover.texts, by: cover.by, rev: doc.rev, version: hash(cover), owner: Boolean(cover.touched),
      parts, boxes, missing, issues, beside: beside.map((b) => b.title), ...(cover.light && { light: cover.light }),
    }
  }

  /** Ảnh bìa để xem, JPG. Còn thiếu hình đã duyệt thì có khung thế chỗ và chữ NHÁP. */
  async picture(slug: string, id: string): Promise<Buffer> {
    return (await this.draw(slug, find(await this.read(slug), id))).canvas.encode('jpeg', 90)
  }

  /** Mẫu này đặt cạnh ảnh bìa các tập gần nhất, như lúc lướt trên điện thoại. JPG gấp đôi cỡ hiện. */
  async row(slug: string, id: string): Promise<Buffer> {
    const mine = find(await this.read(slug), id)
    const all = [{ slug, cover: mine }, ...await this.besides(slug)]
    const canvas = newCanvas(all.length * (ROW.width + ROW.gap) - ROW.gap, ROW.height)
    const ctx = canvas.getContext('2d')
    for (const [i, one] of all.entries()) {
      // Hình của tập khác hỏng hay thiếu thì để trống ô đó.
      const made = i ? await this.draw(one.slug, one.cover).catch(() => null) : await this.draw(one.slug, one.cover)
      if (made) ctx.drawImage(made.canvas, i * (ROW.width + ROW.gap), 0, ROW.width, ROW.height)
    }
    return sharp(await canvas.encode('png')).flatten({ background: '#808080' }).jpeg({ quality: 90 }).toBuffer()
  }

  async exportCover(slug: string, id: string, folder?: string): Promise<{ path: string; bytes: number }> {
    const usual = this.renders.folder(slug)
    const to = (await chosenFolder(folder, usual)) ?? usual
    const { canvas, missing } = await this.draw(slug, find(await this.read(slug), id))
    if (missing.length) throw new InvalidError(`Chưa xuất được ảnh bìa vì còn thiếu hình đã duyệt: ${missing.join(', ')}`)
    const png = await canvas.encode('png')
    let data = Buffer.alloc(0)
    for (const quality of [95, 88, 80, 65, 45]) {
      data = await sharp(png).flatten({ background: '#ffffff' }).jpeg({ quality, chromaSubsampling: '4:4:4' }).toBuffer()
      if (data.length < MAX_BYTES) break
    }
    const save = () => saveInto(to, `${slug}-anh-bia`, '.jpg', data)
    // Tập chưa xuất video lần nào thì chưa có thư mục mặc định.
    return { path: to === usual ? await this.store.inside(slug, async () => { await mkdir(to, { recursive: true }); return save() }) : await save(), bytes: data.length }
  }

  /** Còn thiếu gì để đăng, cho chế độ tự động. */
  async missing(slug: string): Promise<string[]> {
    const { posts, coverId } = await this.read(slug)
    const lacks = [...(posts[LONG]?.title ? [] : ['tiêu đề']), ...(coverId ? [] : ['ảnh bìa'])]
    return lacks.length ? [`chưa chọn ${lacks.join(' và ')} để đăng`] : []
  }

  /** Bản chụp của cảnh ở giây `at` trong video dài. */
  private async shoot(slug: string, at: number): Promise<Pick<Cover, 'at' | 'scene' | 'local' | 'view'>> {
    const timeline = await this.frames.timeline(slug)
    if (!timeline.scenes.length) throw new InvalidError('Timeline đang trống nên chưa có gì để làm ảnh bìa')
    const time = Math.max(0, Math.min(at, totalSeconds(timeline) - 1 / 30))
    const times = layoutTimes(timeline)
    const i = Math.max(0, times.findLastIndex((x) => x.start <= time + 1e-6))
    const local = Math.max(0, time - times[i]!.start)
    return { at: time, scene: freeze(timeline.scenes[i]!, local), local, view: lensOf(await this.frames.viewAt(slug, timeline.scenes[i]!, local, COVER)) }
  }

  private async draw(slug: string, cover: Cover) {
    const scene = sceneOf(cover)
    const made = await this.frames.still(slug, scene, cover.local, { ...COVER, mouths: { [MOUTH]: '1' } })
    const ids = cover.light && litIds(scene, cover.light.on)
    const lit = ids?.size ? drawLit(made.input, cover.local, ids, cover.light!) : undefined
    const plain = lit?.canvas ?? made.canvas
    const canvas = newCanvas(COVER.width, COVER.height)
    contextOf(canvas).drawImage(plain as unknown as CanvasImageSource, 0, 0)
    for (const t of cover.texts) drawCoverText(contextOf(canvas), t, COVER.width, COVER.height)
    return { ...made, canvas, plain, scene, front: lit?.front }
  }

  private alone(input: FrameInput, at: number, ids: ReadonlySet<string>) {
    const canvas = newCanvas(input.width, input.height)
    drawFrame(contextOf(canvas), { ...input, draft: true, only: { ids, chosen: true } }, at)
    return canvas
  }

  /** Người, đồ vật và chữ sau khi xếp theo bố cục. */
  private async arranged(slug: string, cover: Cover, { layout, texts }: CoverChange) {
    if (!layout) return undefined
    const whole = sceneOf({ ...cover, parts: {} })
    const { input, canvas } = await this.frames.still(slug, whole, cover.local, { ...COVER, mouths: {} })
    try {
      return arrangeCover(layout, { ...cover, texts: texts?.map(readCoverText) ?? cover.texts }, input, contextOf(canvas), (scene, id) => mouthAt(input, scene, cover.local, id))
    } catch (e) {
      throw e instanceof LayoutError ? new InvalidError(e.message) : e
    }
  }

  /** Ảnh bìa đang dùng của những tập khác vừa sửa gần đây. */
  private async besides(slug: string): Promise<{ slug: string; title: string; cover: Cover }[]> {
    const others = (await this.store.list('episodes')).filter((x) => x !== slug && /^[a-z0-9-]+$/.test(x))
    const times = await Promise.all(others.map(async (x) => ({ slug: x, at: await stat(this.store.mediaPath(this.path(x))).then((s) => s.mtimeMs, () => 0) })))
    const found: { slug: string; title: string; cover: Cover }[] = []
    for (const { slug: other } of times.filter((t) => t.at).sort((a, b) => b.at - a.at)) {
      if (found.length === BESIDE) break
      // Tập khác hỏng thì bỏ qua, đừng làm hỏng ảnh bìa của tập này.
      const doc = await this.read(other).catch(() => null)
      const cover = doc?.covers.find((c) => c.id === doc.coverId)
      if (cover) found.push({ slug: other, title: (await this.episodes.get(other)).title, cover })
    }
    return found
  }

  private async mustHave(slug: string, shortId?: string): Promise<void> {
    await this.episodes.get(slug)
    if (shortId !== undefined && !(await this.shorts.get(slug)).shorts.some((s) => s.id === shortId)) throw new NotFoundError('Không có bản short này')
  }

  private async change(slug: string, rev: number, edit: (doc: Publish) => void): Promise<void> {
    const doc = await this.read(slug)
    if (doc.rev !== rev) throw new ConflictError()
    edit(doc)
    await this.store.write(this.path(slug), doc, rev)
  }

  private async read(slug: string): Promise<Publish> {
    await this.episodes.get(slug)
    return (await this.store.read(this.path(slug), PublishSchema)) ?? empty()
  }
  private path = (slug: string) => `episodes/${slug}/publish.json`
}

/** Tên truyện: phần đầu của tên tập. */
const topicOf = ({ title }: Episode) => title.split(/[:|–—(]| - /)[0]!.trim()

function find({ covers }: Publish, id: string): Cover {
  const cover = covers.find((c) => c.id === id)
  if (!cover) throw new NotFoundError('Không có mẫu ảnh bìa này')
  return cover
}

function apply(cover: Cover, { name, view, parts, texts, light }: CoverChange, arranged?: Arranged): void {
  if (name?.trim()) cover.name = oneLine(name)
  if (texts) cover.texts = texts.map(readCoverText)
  if (arranged) {
    const { on, tone, ...rest } = arranged
    Object.assign(cover, rest)
    cover.light = { strength: 0.7, tone, ...cover.light, on }
  }
  if (view) cover.view = view
  if (light === null) delete cover.light
  else if (light) {
    const clips = cover.scene.clips.filter((c) => c.track === 'actor' || c.track === 'prop')
    const on = light.on.map((key) => {
      const clip = clips.find((c) => c.id === key) ?? clips.find((c) => c.ref === key)
      if (!clip) throw new InvalidError(`Ảnh bìa này không có "${key}" để làm nổi. Đang có: ${clips.map((c) => c.ref).join(', ') || 'chỉ có nền'}`)
      return clip.id
    })
    cover.light = { tone: light.tone ?? cover.light?.tone ?? 'dem', strength: light.strength ?? cover.light?.strength ?? 0.7, on: [...new Set(on)] }
  }
  for (const [key, change] of Object.entries(parts ?? {})) {
    const clip = cover.scene.clips.find((c) => c.id === key) ?? cover.scene.clips.find((c) => c.ref === key && c.track !== 'background')
    if (!clip || clip.track === 'background') {
      const names = cover.scene.clips.filter((c) => c.track !== 'background').map((c) => c.ref)
      throw new InvalidError(`Ảnh bìa này không có "${key}". Đang có: ${names.join(', ') || 'chỉ có nền'}`)
    }
    if (change === null) {
      delete cover.parts[clip.id]
      continue
    }
    const { hidden, expression, talking, face, ...place } = change
    if (clip.track !== 'actor' && (expression ?? talking ?? face) !== undefined) throw new InvalidError(`"${clip.ref}" không phải là người nên không đổi biểu cảm, miệng hay hướng nhìn được`)
    if (clip.track === 'fx' && Object.keys(place).length) throw new InvalidError(`Hiệu ứng "${clip.ref}" chỉ ẩn hoặc hiện được`)
    if (expression && !Object.hasOwn(EXPRESSIONS, expression)) throw new InvalidError(`Không có biểu cảm "${expression}". Có: ${Object.keys(EXPRESSIONS).join(', ')}`)
    cover.parts[clip.id] = { ...cover.parts[clip.id], ...change }
  }
}
