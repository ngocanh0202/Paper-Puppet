import type { FastifyInstance } from 'fastify'
import type { Readable } from 'node:stream'
import { z } from 'zod'
import { TUNNEL_KINDS } from '../shared/transfer.ts'
import { OWNER_ONLY } from './episodeRoutes.ts'
import type { Services } from './services.ts'

const Bodies = {
  share: z.object({ slug: z.string(), way: z.enum(['lan', ...TUNNEL_KINDS]), renders: z.boolean().optional() }),
  export: z.object({ slug: z.string(), folder: z.string().optional(), renders: z.boolean().optional() }),
  fetch: z.object({ link: z.string().max(1000) }),
  token: z.object({ token: z.string().max(500).nullable() }),
}
const MAX_PACKAGE = 40 * 1024 ** 3
/** Kiểu nội dung riêng, để gói đi thẳng xuống đĩa thay vì nằm hết trong bộ nhớ. */
export const PACKAGE_TYPE = 'application/x-paper-puppet'

/** Chia sẻ trọn một tập giữa các máy. */
export function transferRoutes(app: FastifyInstance, { transfer }: Omit<Services, 'start'>): void {
  app.addContentTypeParser(PACKAGE_TYPE, (_req, body, done) => done(null, body))

  app.get('/api/transfer', () => transfer.view())
  app.get<{ Params: { slug: string } }>('/api/episodes/:slug/transfer', (req) => transfer.weigh(req.params.slug))
  app.post('/api/transfer/share', OWNER_ONLY, (req) => {
    const { slug, way, renders } = Bodies.share.parse(req.body)
    return transfer.share(slug, way, { renders })
  })
  app.post('/api/transfer/export', OWNER_ONLY, (req) => {
    const { slug, ...rest } = Bodies.export.parse(req.body)
    return transfer.share(slug, 'file', rest)
  })
  app.post('/api/transfer/stop', OWNER_ONLY, () => transfer.stopSharing())
  app.post('/api/transfer/fetch', OWNER_ONLY, async (req) => transfer.fetch(Bodies.fetch.parse(req.body).link))
  app.post('/api/transfer/upload', { ...OWNER_ONLY, bodyLimit: MAX_PACKAGE }, (req) => transfer.upload(req.body as Readable, Number(req.headers['content-length']) || undefined))
  app.post('/api/transfer/receive', OWNER_ONLY, async () => transfer.receive())
  app.post('/api/transfer/discard', OWNER_ONLY, () => transfer.discard())
  app.post<{ Params: { name: string } }>('/api/transfer/tools/:name', OWNER_ONLY, async (req) => {
    void transfer.tools.install(z.enum(TUNNEL_KINDS).parse(req.params.name))
    return transfer.view()
  })
  app.post('/api/transfer/ngrok-token', OWNER_ONLY, async (req) => {
    await transfer.tools.setToken(Bodies.token.parse(req.body).token)
    return transfer.view()
  })
}
