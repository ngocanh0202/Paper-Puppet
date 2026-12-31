import { mkdir } from 'node:fs/promises'
import sharp from 'sharp'
import { cameraAt } from '../shared/camera.ts'
import { COVER, CoverTextSchema, MOUTH, checkCover, drawCoverText, freeze, lensOf, sceneOf, textBox, type Cover, type CoverPart, type CoverPartView, type CoverView } from '../shared/cover.ts'
import { boundsOf, mountOf, placeOf, screenBox } from '../shared/draw.ts'
import type { Episode } from '../shared/episode.ts'
import { FX, isPlaced, type FxName } from '../shared/fx.ts'
import { LIMITS, LONG, POST_FIELDS, PublishSchema, checkPost, cleanTags, postText, type Post, type PostField, type Publish, type PublishView } from '../shared/publish.ts'
import { forShort, layoutTimes, totalSeconds, type LensSchema } from '../shared/timeline.ts'
import type { z } from 'zod'
import { mutate } from './assets.ts'
import { contextOf } from './canvas.ts'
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

type By = 'owner' | 'agent'
export interface CoverChange { name?: string; at?: number; view?: z.infer<typeof LensSchema>; /** Khóa là id của khối, slug nhân vật hoặc tên đồ vật. `null` là trả về như trong video. */ parts?: Record<string, CoverPart | null>; texts?: z.input<typeof CoverTextSchema>[] }
export interface PostChange { shortId?: string; title?: string; description?: string; hashtags?: string[]; coverId?: string }

const MAX_COVERS = 30
const MAX_TITLES = 8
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
    apply(cover, change)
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
    await this.change(slug, rev, (doc) => {
      const cover = find(doc, id)
      if (by === 'agent' && cover.touched) throw new InvalidError('Chủ kênh đã chỉnh hoặc chọn mẫu này nên không đổi được. Muốn thử ý khác thì làm mẫu mới')
      if (shot) Object.assign(cover, shot, { parts: {} })
      apply(cover, change)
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
    const { canvas, input, scene, missing } = await this.draw(slug, cover)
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
    return {
      id, name: cover.name, at: cover.at, view: lensOf(view), texts: cover.texts, by: cover.by, rev: doc.rev, version: hash(cover), owner: Boolean(cover.touched),
      parts, boxes, missing, issues: checkCover(cover.texts, boxes, parts.flatMap((p) => (p.track === 'actor' && p.box ? [{ name: p.name, box: p.box }] : []))),
    }
  }

  /** Ảnh bìa để xem, JPG. Còn thiếu hình đã duyệt thì có khung thế chỗ và chữ NHÁP. */
  async picture(slug: string, id: string): Promise<Buffer> {
    return (await this.draw(slug, find(await this.read(slug), id))).canvas.encode('jpeg', 90)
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
    for (const t of cover.texts) drawCoverText(contextOf(made.canvas), t, COVER.width, COVER.height)
    return { ...made, scene }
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

function apply(cover: Cover, { name, view, parts, texts }: CoverChange): void {
  if (name?.trim()) cover.name = oneLine(name)
  if (view) cover.view = view
  if (texts) cover.texts = texts.map((t) => CoverTextSchema.parse(t))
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
