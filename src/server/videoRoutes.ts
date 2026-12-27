import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { SoundAboutSchema } from '../shared/sound.ts'
import { ClipPatchSchema } from '../shared/timeline.ts'
import { OWNER_MAY, OWNER_ONLY } from './episodeRoutes.ts'
import { InvalidError } from './errors.ts'
import type { Services } from './services.ts'

export const MAX_AUDIO_BYTES = 20_000_000
const Rev = z.number().int()
const Bodies = {
  startVoice: z.object({ download: z.boolean().optional() }),
  sample: z.object({ voice: z.string().min(1) }),
  take: z.object({ source: z.enum(['record', 'upload']).default('upload'), text: z.string().optional() }),
  speak: z.object({ lineIds: z.array(z.string()).min(1).optional(), voice: z.string().optional() }),
  edit: z.object({ patches: z.array(ClipPatchSchema).min(1), rev: Rev }),
  rev: z.object({ rev: Rev }),
  frame: z.object({ at: z.coerce.number().min(0).default(0), short: z.string().optional(), width: z.coerce.number().int().min(160).max(1920).optional() }),
  short: z.object({ short: z.string().optional() }),
  render: z.object({ shortId: z.string().optional(), draft: z.boolean(), width: z.number().int().min(160).max(1920).optional() }),
  sound: SoundAboutSchema,
  editSound: SoundAboutSchema.partial().extend({ rev: Rev }),
  choose: z.object({ takeId: z.string(), rev: Rev }),
}

/** Lời chủ kênh đã nói, do agent chép lại khi làm thay. */
export function ownerSaid(headers: Record<string, unknown>): string {
  try {
    return decodeURIComponent(String(headers['x-paper-puppet-owner-said'] ?? '')).trim()
  } catch {
    return ''
  }
}

export const isAgent = (req: FastifyRequest) => req.headers['x-paper-puppet-actor'] === 'agent'

export function videoRoutes(app: FastifyInstance, services: Omit<Services, 'start'>): void {
  const { voice, tts, speech, voiceHost, timeline, frames, renders, sounds } = services
  type Slug = { Params: { slug: string } }
  type Item = { Params: { slug: string; id: string } }
  app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer' }, (_req, body, done) => done(null, body))

  app.get<Slug>('/api/episodes/:slug/voice', (req) => voice.get(req.params.slug))
  app.get('/api/tts', async () => {
    const [status, service] = await Promise.all([speech.status(), voiceHost.view()])
    return { ...status, service }
  })
  app.post('/api/tts/start', OWNER_MAY, (req) => {
    const { download } = Bodies.startVoice.parse(req.body ?? {})
    if (download && isAgent(req) && !ownerSaid(req.headers)) throw new InvalidError('Tải model giọng khoảng 0,5 GB: hỏi chủ kênh trước, rồi gửi kèm ownerSaid')
    return voiceHost.start({ download })
  })
  app.post('/api/tts/stop', async () => {
    // Đang đọc dở mà tắt thì câu còn chờ chỉ báo lỗi hàng loạt.
    speech.cancel()
    await voiceHost.stop()
    return voiceHost.view()
  })
  app.get('/api/tts/sample', async (req, reply) => reply.type('audio/wav').send(await tts.sample(Bodies.sample.parse(req.query).voice)))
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

  app.get('/api/sounds', () => sounds.view())
  app.post('/api/sounds', { bodyLimit: MAX_AUDIO_BYTES }, async (req) => {
    await sounds.add(Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0), Bodies.sound.parse(req.query))
    return sounds.view()
  })
  app.post<{ Params: { id: string } }>('/api/sounds/:id/edit', OWNER_ONLY, (req) => {
    const { rev, ...change } = Bodies.editSound.parse(req.body)
    return sounds.edit(req.params.id, change, rev)
  })
  app.post<{ Params: { id: string } }>('/api/sounds/:id/remove', OWNER_ONLY, (req) => sounds.remove(req.params.id, Bodies.rev.parse(req.body).rev))

  const cut = '/api/episodes/:slug/timeline'
  app.get<Slug>(cut, (req) => timeline.get(req.params.slug).then((v) => v ?? { timeline: null }))
  app.get<Slug>('/api/episodes/:slug/assets', (req) => frames.assets(req.params.slug))
  app.get<Slug>('/api/episodes/:slug/frame', async (req, reply) => {
    const { at, short, width } = Bodies.frame.parse(req.query)
    return reply.type('image/png').send(await frames.snapshot(req.params.slug, { at, shortId: short, width }))
  })
  app.get<Slug>('/api/episodes/:slug/renders', (req) => renders.list(req.params.slug))
  app.get<Slug>('/api/episodes/:slug/render-check', (req) => renders.check(req.params.slug, Bodies.short.parse(req.query).short))
  app.post<Slug>('/api/episodes/:slug/renders', async (req) => {
    const { basis, rev, ...render } = await renders.start(req.params.slug, Bodies.render.parse(req.body))
    return render
  })
  app.post<Item>('/api/episodes/:slug/renders/:id/cancel', async (req) => {
    await renders.cancel(req.params.slug, req.params.id)
    return { cancelled: true }
  })
  app.post<Slug>(`${cut}/build`, (req) => timeline.build(req.params.slug))
  app.post<Slug>(`${cut}/edit`, OWNER_MAY, (req) => {
    const { patches, rev } = Bodies.edit.parse(req.body)
    return timeline.edit(req.params.slug, patches, rev, isAgent(req) && !ownerSaid(req.headers) ? 'agent' : 'owner')
  })
  app.post<Slug>(`${cut}/undo`, OWNER_ONLY, (req) => timeline.undo(req.params.slug, Bodies.rev.parse(req.body).rev))
  app.post<Slug>(`${cut}/redo`, OWNER_ONLY, (req) => timeline.redo(req.params.slug, Bodies.rev.parse(req.body).rev))
}
