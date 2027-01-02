import { existsSync } from 'node:fs'
import { basename, dirname, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import fastifyStatic from '@fastify/static'
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify'
import { ZodError, z } from 'zod'
import { ArtError } from '../shared/paper/art.ts'
import { OwnPartSchema } from '../shared/paper/own.ts'
import { paperCatalog } from '../shared/paper/catalog.ts'
import { AssetStatusSchema, FaceBoxSchema, ITEM_KINDS } from '../shared/schema.ts'
import { ComfyOfflineError } from './comfy/client.ts'
import { doctor } from './comfy/workflow.ts'
import type { Permit } from './changes.ts'
import { askedFor, isAgent, ownerSaid } from './actor.ts'
import type { AutoKind } from './auto.ts'
import { AUTO, OWNER_MAY, OWNER_ONLY, episodeRoutes } from './episodeRoutes.ts'
import { copyRoutes } from './copyRoutes.ts'
import { InvalidError, NotFoundError } from './errors.ts'
import { previewPaper } from './paper.ts'
import { EXPRESSIONS, SAMPLES } from './prompts.ts'
import { publishRoutes } from './publishRoutes.ts'
import { DEFAULT_CHANNEL, type Services } from './services.ts'
import { settingsRoutes } from './settingsRoutes.ts'
import { share } from './share.ts'
import { ConflictError } from './store.ts'
import { TtsOfflineError } from './tts.ts'
import { transferRoutes } from './transferRoutes.ts'
import { videoRoutes } from './videoRoutes.ts'

const DIST = fileURLToPath(new URL('../../dist/', import.meta.url))
const MEDIA = new Set(['.png', '.wav', '.ogg', '.mp4'])
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1'])
const isLocal = (url: string) => URL.canParse(url) && LOCAL_HOSTS.has(new URL(url).hostname)

declare module 'fastify' {
  interface FastifyContextConfig { ownerOnly?: boolean; ownerMay?: boolean; auto?: AutoKind; /** Việc làm đổi video đã dựng: agent phải được chủ kênh cho phép. */ video?: 'cut' | 'build' | 'size' }
  /** Có khi agent làm việc này theo chế độ tự động của tập `slug`. `done` ghi lại phần vừa viết. */
  interface FastifyRequest {
    auto?: { slug: string; done?: () => Promise<void> }
    /** Có khi agent làm việc loại `video`: ai cho phép. */
    permit?: Permit
  }
  /** Mọi đường dẫn API, để test đối chiếu với công cụ MCP. */
  interface FastifyInstance { apiRoutes: string[] }
}

const Rev = z.number().int()
const Note = z.string().optional()
const Recipe = z.record(z.string(), z.unknown()).optional()
const Seed = z.number().int().min(0).max(1e9).optional()
const PartDraft = OwnPartSchema.pick({ kind: true, svg: true, covers: true, back: true, sleeve: true, lower: true, side: true }).extend({ colors: OwnPartSchema.shape.colors.optional() })
const Move = z.record(z.string(), z.array(z.number())).optional()
/** Các mốc do `readGesture` kiểm tra, để báo lỗi rõ hơn. */
const GestureBody = { frames: z.unknown().optional(), loop: z.boolean().optional(), item: z.boolean().optional(), empty: z.boolean().optional() }
const Bodies = {
  paper: z.object({ recipe: Recipe, seed: Seed, from: z.string().optional() }),
  preview: z.object({ kind: z.enum(['person', 'scene', 'prop']), about: z.string().optional(), recipe: Recipe, seed: Seed, mood: z.string().optional(), mouth: z.enum(['closed', 'open']).optional() }),
  part: PartDraft.extend({ name: z.string(), words: z.array(z.string()).optional() }),
  partPreview: z.union([z.object({ id: z.string() }), PartDraft]),
  reviewPart: z.object({ status: AssetStatusSchema, rev: Rev }),
  editPart: z.object({ name: z.string().optional(), words: z.array(z.string()).optional(), side: z.string().optional(), rev: Rev }),
  turn: z.object({ name: z.string(), angle: z.number(), move: Move }),
  turnPreview: z.object({ id: z.string().optional(), angle: z.number().optional(), move: Move, character: z.string().optional(), mood: z.string().optional() }),
  editTurn: z.object({ name: z.string().optional(), angle: z.number().optional(), move: Move, rev: Rev }),
  gesture: z.object({ name: z.string(), ...GestureBody }),
  gesturePreview: z.object({ id: z.string().optional(), ...GestureBody, character: z.string().optional() }),
  editGesture: z.object({ name: z.string().optional(), ...GestureBody, rev: Rev }),
  addStyle: z.object({ name: z.string(), prompt: z.string(), refs: z.array(z.string()).default([]) }),
  lock: z.object({ palette: z.array(z.string()).min(1).optional(), lineWeight: z.string().min(1).optional(), headBodyRatio: z.string().min(1).optional() }),
  generate: z.object({ sample: z.string().optional() }),
  rev: z.object({ rev: Rev }),
  pick: z.object({ sample: z.string(), assetId: z.string(), rev: Rev }),
  character: z.object({ name: z.string(), description: z.string().optional() }),
  options: z.object({ note: Note, count: z.number().optional() }),
  base: z.object({ assetId: z.string(), rev: Rev }),
  faceBox: z.object({ box: FaceBoxSchema, rev: Rev }),
  size: z.object({ size: z.number().nullable(), rev: Rev }),
  item: z.object({ name: z.string(), description: z.string() }),
  reviewItem: z.object({ assetId: z.string(), status: AssetStatusSchema, rev: Rev }),
  expression: z.object({ note: Note }),
  review: z.object({
    target: z.union([z.object({ assetId: z.string() }), z.object({ expression: z.string(), index: z.number().int() })]),
    status: AssetStatusSchema, note: Note, rev: Rev,
  }),
}

function statusOf(error: unknown): number {
  if (error instanceof ZodError || error instanceof InvalidError || error instanceof ArtError) return 400
  if (error instanceof NotFoundError) return 404
  if (error instanceof ConflictError) return 409
  if (error instanceof ComfyOfflineError || error instanceof TtsOfflineError) return 503
  return (error as { statusCode?: number }).statusCode ?? 500
}

export function createApp(services: Omit<Services, 'start'>, resultsDir?: string): FastifyInstance {
  const { client, queue, styles, characters, library, parts, turns, gestures, store, ownerActions, auto, changes, copies, timeline } = services
  const app = Fastify()
  app.decorate('apiRoutes', [])
  app.addHook('onRoute', ({ method, url }) => {
    if (method !== 'HEAD' && url.startsWith('/api/')) app.apiRoutes.push(`${method} ${url}`)
  })
  const channel = DEFAULT_CHANNEL.slug
  const byAgent = (req: FastifyRequest) => isAgent(req) && Boolean(req.routeOptions.config.ownerOnly)
  type Id = { Params: { id: string } }
  type Slug = { Params: { slug: string } }

  // Server chạy trên máy cá nhân: chặn trang web khác mượn trình duyệt để gọi vào.
  app.addHook('onRequest', async (req, reply) => {
    const { host, origin } = req.headers
    if (!isLocal(`http://${host}`) || (origin && !isLocal(origin))) return reply.code(403).send({ error: 'Chỉ dùng được từ máy này' })
    // Rào chống agent làm nhầm việc của chủ kênh, không phải bảo mật.
    const kind = req.routeOptions.config.auto
    if (kind && isAgent(req) && !ownerSaid(req.headers)) {
      const slug = req.routeOptions.url?.startsWith('/api/episodes/') ? (req.params as { slug: string }).slug : String(req.headers['x-paper-puppet-auto'] ?? '')
      if (await auto.isOn(slug)) req.auto = { slug }
    }
    if (byAgent(req) && !ownerSaid(req.headers) && !req.auto) {
      return reply.code(403).send({ error: 'Việc này của chủ kênh: chủ kênh làm trên trang, bảo agent làm thay qua MCP, hoặc bật chế độ tự động cho tập' })
    }
  })
  // Video đã dựng là của chủ kênh: agent muốn sửa thì hỏi trước, trừ tập đang bật chế độ tự động.
  app.addHook('onRequest', async (req, reply) => {
    const kind = req.routeOptions.config.video
    if (!kind || !isAgent(req)) return
    const { slug, kind: item } = req.params as { slug: string; kind?: string }
    if (item === 'background') return
    const said = ownerSaid(req.headers) || askedFor(req.headers)
    const touched = kind === 'size' ? (await changes.using(item ? 'prop' : 'character', slug)).slugs : (await timeline.rev(slug)) === undefined ? [] : [slug]
    const free = await Promise.all(touched.map((s) => auto.isOn(s, 'video')))
    req.permit = said ? { said } : { auto: true }
    if (said || free.every(Boolean)) return
    // Dựng lại mà không có gì mới thì video không đổi.
    if (kind === 'build' && !(await timeline.get(slug))?.stale) return
    return reply.code(403).send({ error: 'Tập này đã có video. Trước khi sửa, hỏi chủ kênh: nói rõ định đổi gì, ở đoạn nào. Họ đồng ý thì gọi lại, chép nguyên văn câu họ nói vào asked. Câu họ vừa nhờ sửa, hay ghi chú họ đánh dấu trên video, cũng dùng được' })
  })
  app.addHook('preHandler', async (req) => {
    const { auto: kind } = req.routeOptions.config
    if (kind && req.auto) req.auto.done = await auto.guard(req.auto.slug, kind, req.params as never, req.body)
  })
  // Agent có thể làm hỏng tập: chụp lại trước khi ghi. Các việc với chính bản sao lưu thì tự lo.
  const writesTo = (req: FastifyRequest) => (req.method === 'POST' && /^\/api\/episodes\/:slug\/(?!copies)/.test(req.routeOptions.url ?? '') ? (req.params as { slug: string }).slug : undefined)
  app.addHook('preHandler', async (req) => {
    const slug = writesTo(req)
    if (slug && isAgent(req)) await copies.beforeAgent(slug)
  })
  app.addHook('onResponse', async (req, reply) => {
    const slug = writesTo(req)
    if (slug && !isAgent(req) && reply.statusCode < 400) copies.ownerTouched(slug)
  })
  app.addHook('onSend', async (req, reply) => {
    const forOwner = byAgent(req) || (isAgent(req) && req.routeOptions.config.ownerMay && ownerSaid(req.headers))
    if (reply.statusCode >= 400) return
    if (forOwner) await ownerActions.add(req.url, ownerSaid(req.headers), req.auto?.slug)
    const { auto: kind } = req.routeOptions.config
    if (req.auto) await req.auto.done?.()
    // Việc của agent không kèm lời chủ kênh (gửi đề xuất) thì không phải là chủ kênh làm.
    else if (kind && (!isAgent(req) || ownerSaid(req.headers))) await auto.claim(kind, req.params as never, req.body)
  })
  app.setErrorHandler((error, _req, reply) => {
    const code = statusOf(error)
    if (code >= 500 && code !== 503) console.error(error)
    const message = code === 413 ? 'File quá lớn. Bản thu tối đa 20 MB, hình tối đa 30 MB'
      : error instanceof ZodError
      ? `Dữ liệu gửi lên không đúng: ${error.issues.map((i) => i.path.join('.') || 'nội dung').join(', ')}`
      : (error as Error).message
    return reply.code(code).send({ error: message })
  })

  app.get('/api/meta', () => ({ samples: SAMPLES, expressions: EXPRESSIONS }))
  app.get('/api/owner-actions', () => ownerActions.list())
  let device: string | null = null
  app.get('/api/doctor', async () => {
    device = null
    const found = await doctor(client)
    device = found.device
    return found
  })
  app.get('/api/jobs', () => queue.list())
  app.post('/api/jobs/cancel-all', async () => ({ cancelled: await queue.cancelAll() }))
  app.post<Id>('/api/jobs/:id/cancel', async (req) => {
    await queue.cancel(req.params.id)
    return { cancelled: 1 }
  })
  app.post<Id>('/api/jobs/:id/retry', (req) => queue.retry(req.params.id))

  app.post('/api/share', async () => {
    const folder = resultsDir ?? services.settings.resultsDir
    return { folder, files: await share(services, folder) }
  })

  app.get('/api/styles', async () => ({
    rev: (await styles.channel(channel)).rev, versions: (await styles.locked(channel)).map(({ version, name, lockedAt, refs, samples }) => ({ version, name, lockedAt, file: Object.values(samples).find((s) => s.file === refs[0])?.cutoutFile ?? refs[0] })),
    active: await styles.active(channel), candidates: await styles.list(channel),
  }))
  app.post<{ Params: { version: string } }>('/api/styles/versions/:version/use', OWNER_ONLY, (req) =>
    styles.use(channel, z.coerce.number().int().min(1).parse(req.params.version), Bodies.rev.parse(req.body).rev))
  app.post('/api/styles', (req) => styles.add(channel, Bodies.addStyle.parse(req.body)))
  app.post('/api/styles/seed', () => styles.seed(channel))
  app.post('/api/styles/paper', () => styles.seedPaper(channel))
  app.post<Id>('/api/styles/:id/generate', (req) => styles.generate(channel, req.params.id, Bodies.generate.parse(req.body ?? {}).sample))
  app.post<Id>('/api/styles/:id/pick', OWNER_ONLY, (req) => {
    const { sample, assetId, rev } = Bodies.pick.parse(req.body)
    return styles.pick(channel, req.params.id, sample, assetId, rev)
  })
  app.post<Id>('/api/styles/:id/lock', (req) => styles.lock(channel, req.params.id, Bodies.lock.parse(req.body ?? {})))

  app.get('/api/paper/parts', async () => paperCatalog(await parts.approved()))
  app.post('/api/paper/preview', async (req) => previewPaper(Bodies.preview.parse(req.body), await parts.approved()))
  app.get('/api/parts', () => parts.view())
  app.post('/api/parts', (req) => parts.add(Bodies.part.parse(req.body)))
  app.post('/api/parts/preview', (req) => parts.preview(Bodies.partPreview.parse(req.body)))
  app.post<Id>('/api/parts/:id/review', OWNER_ONLY, (req) => {
    const { status, rev } = Bodies.reviewPart.parse(req.body)
    return parts.review(req.params.id, status, rev)
  })
  app.post<Id>('/api/parts/:id/edit', OWNER_ONLY, (req) => {
    const { rev, ...change } = Bodies.editPart.parse(req.body)
    return parts.edit(req.params.id, change, rev)
  })
  app.post<Id>('/api/parts/:id/remove', OWNER_ONLY, (req) => parts.remove(req.params.id, z.object({ rev: Rev }).parse(req.body).rev))

  app.get('/api/turns', () => turns.view())
  app.post('/api/turns', (req) => turns.add(Bodies.turn.parse(req.body)))
  app.post('/api/turns/preview', (req) => turns.preview(Bodies.turnPreview.parse(req.body)))
  app.post<Id>('/api/turns/:id/review', OWNER_ONLY, (req) => {
    const { status, rev } = Bodies.reviewPart.parse(req.body)
    return turns.review(req.params.id, status, rev)
  })
  app.post<Id>('/api/turns/:id/edit', OWNER_ONLY, (req) => {
    const { rev, ...change } = Bodies.editTurn.parse(req.body)
    return turns.edit(req.params.id, change, rev)
  })
  app.post<Id>('/api/turns/:id/remove', OWNER_ONLY, (req) => turns.remove(req.params.id, z.object({ rev: Rev }).parse(req.body).rev))

  app.get('/api/gestures', () => gestures.view())
  app.post('/api/gestures', (req) => { const { frames, ...rest } = Bodies.gesture.parse(req.body); return gestures.add({ ...rest, frames }) })
  app.post('/api/gestures/preview', (req) => gestures.preview(Bodies.gesturePreview.parse(req.body)))
  app.post<Id>('/api/gestures/:id/review', OWNER_ONLY, (req) => {
    const { status, rev } = Bodies.reviewPart.parse(req.body)
    return gestures.review(req.params.id, status, rev)
  })
  app.post<Id>('/api/gestures/:id/edit', OWNER_ONLY, (req) => {
    const { rev, ...change } = Bodies.editGesture.parse(req.body)
    return gestures.edit(req.params.id, change, rev)
  })
  app.post<Id>('/api/gestures/:id/remove', OWNER_ONLY, (req) => gestures.remove(req.params.id, z.object({ rev: Rev }).parse(req.body).rev))

  app.get('/api/characters', () => characters.list())
  app.post('/api/characters', (req) => characters.create(channel, Bodies.character.parse(req.body)))
  app.get<Slug>('/api/characters/:slug', (req) => characters.get(req.params.slug))
  app.post<Slug>('/api/characters/:slug/options', (req) => characters.generateOptions(req.params.slug, Bodies.options.parse(req.body ?? {})))
  app.post<Slug>('/api/characters/:slug/paper', (req) => characters.addPaper(req.params.slug, Bodies.paper.parse(req.body ?? {})))
  app.post<Slug>('/api/characters/:slug/base', AUTO('base'), (req) => {
    const { assetId, rev } = Bodies.base.parse(req.body)
    return characters.chooseBase(req.params.slug, assetId, rev)
  })
  app.post<Slug>('/api/characters/:slug/face-box', (req) => {
    const { box, rev } = Bodies.faceBox.parse(req.body)
    return characters.setFaceBox(req.params.slug, box, rev)
  })
  const sizedBy = (req: FastifyRequest) => (isAgent(req) && !ownerSaid(req.headers) ? 'agent' as const : 'owner' as const)
  /** Đổi cỡ thì mọi video có người hay đồ vật đó đổi theo. */
  const resize = async <T extends { name: string }>(req: FastifyRequest, kind: 'character' | 'prop', slug: string, work: () => Promise<T>): Promise<T> => {
    const { slugs } = req.permit ? await changes.using(kind, slug) : { slugs: [] }
    const done = await work()
    for (const s of slugs) await changes.sized(s, req.permit!, done.name)
    return done
  }
  const SIZED = { config: { ...OWNER_MAY.config, video: 'size' as const } }
  app.post<Slug>('/api/characters/:slug/size', SIZED, (req) => {
    const { size, rev } = Bodies.size.parse(req.body)
    return resize(req, 'character', req.params.slug, () => characters.setSize(req.params.slug, size, sizedBy(req), rev))
  })
  app.post<{ Params: { slug: string; name: string } }>('/api/characters/:slug/expressions/:name', (req) =>
    characters.generateExpression(req.params.slug, req.params.name, Bodies.expression.parse(req.body ?? {})))
  app.post<Slug>('/api/characters/:slug/review', AUTO('character'), (req) => {
    const { target, status, note, rev } = Bodies.review.parse(req.body)
    return characters.review(req.params.slug, target, status, note, rev)
  })

  type Item = { Params: { kind: string; slug: string } }
  const kindOf = (kind: string) => z.enum(ITEM_KINDS).parse(kind)
  app.get<Item>('/api/library/:kind', (req) => library.list(kindOf(req.params.kind)))
  app.post<Item>('/api/library/:kind', (req) => library.create(channel, kindOf(req.params.kind), Bodies.item.parse(req.body)))
  app.post<Item>('/api/library/:kind/:slug/draw', (req) => library.draw(kindOf(req.params.kind), req.params.slug, Bodies.options.parse(req.body ?? {})))
  app.post<Item>('/api/library/:kind/:slug/paper', (req) => library.addPaper(kindOf(req.params.kind), req.params.slug, Bodies.paper.parse(req.body ?? {})))
  app.post<Item>('/api/library/:kind/:slug/image', { bodyLimit: 30_000_000 }, (req) => {
    if (!Buffer.isBuffer(req.body)) throw new InvalidError('Hãy gửi nguyên file hình')
    return library.addImage(kindOf(req.params.kind), req.params.slug, req.body)
  })
  app.post<Item>('/api/library/:kind/:slug/review', AUTO('item'), (req) => {
    const { assetId, status, rev } = Bodies.reviewItem.parse(req.body)
    return library.review(kindOf(req.params.kind), req.params.slug, assetId, status, rev)
  })

  app.post<Item>('/api/library/:kind/:slug/size', SIZED, (req) => {
    const { size, rev } = Bodies.size.parse(req.body)
    const work = () => library.setSize(kindOf(req.params.kind), req.params.slug, size, sizedBy(req), rev)
    return req.params.kind === 'prop' ? resize(req, 'prop', req.params.slug, work) : work()
  })

  episodeRoutes(app, services)
  copyRoutes(app, services)
  transferRoutes(app, services)
  videoRoutes(app, services)
  publishRoutes(app, services)
  settingsRoutes(app, services, () => device)

  app.get<{ Params: { '*': string } }>('/media/*', async (req, reply) => {
    const rel = req.params['*']
    const path = MEDIA.has(extname(rel)) ? mediaFile(rel) : undefined
    if (!path) throw new NotFoundError('Không có file này')
    // File không bao giờ bị ghi đè nên trình duyệt giữ lại được. sendFile tự lo Range để tua tiếng và video.
    return reply.sendFile(basename(path), dirname(path), { immutable: true, maxAge: '365d' })
  })
  const mediaFile = (rel: string) => {
    try {
      const path = store.mediaPath(rel)
      return existsSync(path) ? path : undefined
    } catch {
      return undefined
    }
  }
  app.register(fastifyStatic, { root: DIST, serve: existsSync(DIST) })
  return app
}
