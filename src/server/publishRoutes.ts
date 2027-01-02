import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { COVER_TONES, CoverLayoutSchema, CoverLightSchema, CoverPartSchema, CoverTextSchema, type CoverTone } from '../shared/cover.ts'
import { LensSchema } from '../shared/timeline.ts'
import { isAgent, ownerSaid } from './actor.ts'
import { AUTO, OWNER_MAY, OWNER_ONLY } from './episodeRoutes.ts'
import type { Services } from './services.ts'

const Rev = z.number().int()
const Cover = z.strictObject({ name: z.string().max(60).optional(), at: z.number().min(0).optional(), view: LensSchema.optional(), parts: z.record(z.string(), CoverPartSchema.nullable()).optional(), texts: z.array(CoverTextSchema).max(6).optional(),
  light: CoverLightSchema.extend({ tone: z.enum(Object.keys(COVER_TONES) as [CoverTone, ...CoverTone[]]).optional(), strength: z.number().min(0).max(1).optional() }).nullable().optional(), layout: CoverLayoutSchema.optional() })
const Bodies = {
  propose: z.object({ shortId: z.string().optional(), titles: z.array(z.object({ text: z.string(), why: z.string().optional() })).optional(), description: z.string().max(5000).optional(), hashtags: z.array(z.string()).max(60).optional() }),
  edit: z.object({ shortId: z.string().optional(), title: z.string().max(300).optional(), description: z.string().max(10_000).optional(), hashtags: z.array(z.string()).max(100).optional(), coverId: z.string().optional(), rev: Rev }),
  cover: Cover,
  editCover: Cover.extend({ rev: Rev }),
  export: z.object({ folder: z.string().optional() }),
  rev: z.object({ rev: Rev }),
}
const by = (req: FastifyRequest) => (isAgent(req) && !ownerSaid(req.headers) ? 'agent' as const : 'owner' as const)

/** Ảnh bìa, tiêu đề, mô tả, hashtag. Không đường dẫn nào ở đây đụng tới video đã dựng. */
export function publishRoutes(app: FastifyInstance, { publish }: Pick<Services, 'publish'>): void {
  const at = '/api/episodes/:slug/publish'
  type Slug = { Params: { slug: string } }
  type Item = { Params: { slug: string; id: string } }
  app.get<Slug>(at, (req) => publish.view(req.params.slug))
  app.post<Slug>(`${at}/propose`, (req) => publish.propose(req.params.slug, Bodies.propose.parse(req.body)))
  app.post<Slug>(`${at}/edit`, AUTO('post'), (req) => {
    const { rev, ...change } = Bodies.edit.parse(req.body)
    return publish.edit(req.params.slug, change, by(req), rev)
  })
  app.post<Slug>(`${at}/covers`, OWNER_MAY, (req) => publish.addCover(req.params.slug, Bodies.cover.parse(req.body), by(req)))
  app.get<Item>(`${at}/covers/:id`, (req) => publish.cover(req.params.slug, req.params.id))
  app.get<Item>(`${at}/covers/:id/image`, async (req, reply) => reply.type('image/jpeg').header('cache-control', 'no-store').send(await publish.picture(req.params.slug, req.params.id)))
  app.get<Item>(`${at}/covers/:id/beside`, async (req, reply) => reply.type('image/jpeg').header('cache-control', 'no-store').send(await publish.row(req.params.slug, req.params.id)))
  app.post<Item>(`${at}/covers/:id/edit`, OWNER_MAY, (req) => {
    const { rev, ...change } = Bodies.editCover.parse(req.body)
    return publish.editCover(req.params.slug, req.params.id, change, by(req), rev)
  })
  app.post<Item>(`${at}/covers/:id/remove`, OWNER_ONLY, (req) => publish.removeCover(req.params.slug, req.params.id, Bodies.rev.parse(req.body).rev))
  app.post<Item>(`${at}/covers/:id/export`, (req) => publish.exportCover(req.params.slug, req.params.id, Bodies.export.parse(req.body ?? {}).folder))
}
