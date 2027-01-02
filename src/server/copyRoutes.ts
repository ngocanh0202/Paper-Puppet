import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { COPY_PARTS, PART_NAMES, type CopyRestored } from '../shared/copies.ts'
import { isAgent, ownerSaid } from './actor.ts'
import { OWNER_ONLY } from './episodeRoutes.ts'
import type { Services } from './services.ts'

const Bodies = {
  make: z.object({ name: z.string().optional() }),
  content: z.object({ part: z.enum(COPY_PARTS), only: z.string().optional() }),
  restore: z.object({ parts: z.array(z.enum(COPY_PARTS)).min(1).optional() }),
}

/** Bản sao lưu của từng tập. Lấy lại và xóa không gắn AUTO: chế độ tự động không được làm. */
export function copyRoutes(app: FastifyInstance, { copies, changes }: Pick<Services, 'copies' | 'changes'>): void {
  type Slug = { Params: { slug: string } }
  type Item = { Params: { slug: string; id: string } }
  const all = '/api/episodes/:slug/copies'
  app.get<Slug>(all, (req) => copies.list(req.params.slug))
  app.post<Slug>(all, (req) => copies.make(req.params.slug, { ...Bodies.make.parse(req.body ?? {}), by: isAgent(req) && !ownerSaid(req.headers) ? 'agent' : 'owner' }))
  app.get<Item>(`${all}/:id/compare`, (req) => copies.compare(req.params.slug, req.params.id))
  app.get<Item>(`${all}/:id/content`, (req) => {
    const { part, only } = Bodies.content.parse(req.query)
    return copies.content(req.params.slug, req.params.id, part, only)
  })
  app.post<Item>(`${all}/:id/restore`, { config: { ...OWNER_ONLY.config, video: 'cut' } }, (req) => {
    const { slug, id } = req.params
    const touched = ({ restored, sceneIds }: CopyRestored) => (restored.length ? { what: [`Lấy lại từ bản sao lưu: ${restored.map((p) => PART_NAMES[p]).join(', ')}`], sceneIds, ...(restored.includes('timeline') && { music: true, lively: true }), always: true } : undefined)
    return changes.track(slug, req.permit, touched, () => copies.restore(slug, id, Bodies.restore.parse(req.body ?? {}).parts))
  })
  app.post<Item>(`${all}/:id/remove`, OWNER_ONLY, (req) => copies.remove(req.params.slug, req.params.id))
}
