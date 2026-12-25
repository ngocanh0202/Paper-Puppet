import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { OWNER_ONLY } from './episodeRoutes.ts'
import type { Services } from './services.ts'

export const MAX_AUDIO_BYTES = 20_000_000
const Rev = z.number().int()
const Bodies = {
  take: z.object({ source: z.enum(['record', 'upload']).default('upload'), text: z.string().optional() }),
  speak: z.object({ lineIds: z.array(z.string()).min(1).optional(), voice: z.string().optional() }),
  choose: z.object({ takeId: z.string(), rev: Rev }),
}

export const isAgent = (req: FastifyRequest) => req.headers['x-paper-puppet-actor'] === 'agent'

export function videoRoutes(app: FastifyInstance, services: Omit<Services, 'start'>): void {
  const { voice, speech } = services
  type Slug = { Params: { slug: string } }
  type Item = { Params: { slug: string; id: string } }
  app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer' }, (_req, body, done) => done(null, body))

  app.get<Slug>('/api/episodes/:slug/voice', (req) => voice.get(req.params.slug))
  app.get('/api/tts', () => speech.status())
  app.post('/api/tts/cancel', () => ({ cancelled: speech.cancel() }))
  app.post<Slug>('/api/episodes/:slug/voice/speak', (req) => speech.add(req.params.slug, Bodies.speak.parse(req.body ?? {})))
  const line = '/api/episodes/:slug/voice/:id'
  app.post<Item>(`${line}/takes`, { bodyLimit: MAX_AUDIO_BYTES }, (req) => {
    const { source, text } = Bodies.take.parse(req.query)
    const audio = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)
    return voice.add(req.params.slug, req.params.id, audio, isAgent(req) ? { source: 'upload', by: 'agent', text } : { source, by: 'owner', text })
  })
  app.post<Item>(`${line}/choose`, OWNER_ONLY, (req) => {
    const { takeId, rev } = Bodies.choose.parse(req.body)
    return voice.choose(req.params.slug, req.params.id, takeId, rev)
  })
}
