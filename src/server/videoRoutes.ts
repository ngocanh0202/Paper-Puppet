import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { SoundAboutSchema } from '../shared/sound.ts'
import { MusicInputSchema } from '../shared/music.ts'
import { NO_MONEY, TtsEngineSchema, VoiceDesignSchema, isOmni } from '../shared/voice.ts'
import { ClipPatchSchema, ManyPatchSchema } from '../shared/timeline.ts'
import { touchedBy } from './changes.ts'
import { isAgent, ownerSaid } from './actor.ts'
import { AUTO, OWNER_MAY, OWNER_ONLY } from './episodeRoutes.ts'
import { InvalidError } from './errors.ts'
import { stripTimes } from './moments.ts'
import { expandMany } from './many.ts'
import type { Services } from './services.ts'

export const MAX_AUDIO_BYTES = 20_000_000
const Rev = z.number().int()
const Bodies = {
  startVoice: z.object({ download: z.boolean().optional(), engine: TtsEngineSchema.default('vieneu') }),
  stopVoice: z.object({ engine: TtsEngineSchema.optional() }),
  omniVoice: z.object({ name: z.string(), text: z.string().default(''), source: z.enum(['file', 'design']).default('file'), allowed: z.enum(['1']).optional() }),
  removeOmni: z.object({ name: z.string(), rev: Rev }),
  sample: z.object({ voice: z.string().min(1) }),
  take: z.object({ source: z.enum(['record', 'upload']).default('upload'), text: z.string().optional() }),
  speak: z.object({ lineIds: z.array(z.string()).min(1).optional(), speakers: z.array(z.string()).min(1).optional(), voice: z.string().optional(), start: z.boolean().optional() }),
  castVoices: z.object({ voices: z.record(z.string(), z.string().min(1).nullable()), rev: Rev }),
  edit: z.object({ patches: z.array(ClipPatchSchema).default([]), many: z.array(ManyPatchSchema).max(50).default([]), rev: Rev }),
  lively: z.object({ on: z.boolean(), rev: Rev }),
  music: z.object({ music: z.array(MusicInputSchema).max(100), rev: Rev }),
  rev: z.object({ rev: Rev }),
  notes: z.object({ brief: z.enum(['1']).optional(), all: z.enum(['1']).optional() }),
  addNote: z.object({ shortId: z.string().optional(), from: z.number().min(0), to: z.number().min(0), text: z.string().max(2000) }),
  editNote: z.object({ from: z.number().min(0).optional(), to: z.number().min(0).optional(), text: z.string().max(2000).optional(), rev: Rev }),
  settleNote: z.object({ ok: z.boolean(), rev: Rev }),
  drafts: z.object({ slug: z.string().optional() }),
  answerNote: z.object({ reply: z.string().max(2000) }),
  watch: z.object({ short: z.string().optional(), render: z.string().optional() }),
  moment: z.object({ at: z.coerce.number().min(0), short: z.string().optional(), render: z.string().optional() }),
  strip: z.object({ from: z.coerce.number().min(0), to: z.coerce.number().min(0), count: z.coerce.number().int().min(2).max(12).default(8), short: z.string().optional(), render: z.string().optional(), width: z.coerce.number().int().min(100).max(640).optional() }),
  takes: z.object({ short: z.string().optional() }),
  takeSheet: z.object({ from: z.coerce.number().int().min(1).default(1), count: z.coerce.number().int().min(1).max(16).default(12), short: z.string().optional(), width: z.coerce.number().int().min(100).max(640).optional() }),
  frame: z.object({ at: z.coerce.number().min(0).default(0), short: z.string().optional(), render: z.string().optional(), width: z.coerce.number().int().min(160).max(1920).optional(), v: z.string().optional() }),
  short: z.object({ short: z.string().optional() }),
  render: z.object({ shortId: z.string().optional(), draft: z.boolean().optional(), width: z.number().int().min(160).max(1920).optional(), folder: z.string().optional() }),
  sound: SoundAboutSchema,
  editSound: SoundAboutSchema.partial().extend({ rev: Rev }),
  choose: z.object({ takeId: z.string(), rev: Rev }),
}


const CUT = { config: { video: 'cut' as const } }
const CUT_OWNER_MAY = { config: { ...OWNER_MAY.config, video: 'cut' as const } }
const BUILD = { config: { video: 'build' as const } }

export function videoRoutes(app: FastifyInstance, services: Omit<Services, 'start'>): void {
  const { changes, voice, tts, speech, voiceHost, omniVoices, omniHost, timeline, frames, renders, moments, sceneReview, notes, sounds } = services
  type Slug = { Params: { slug: string } }
  type Item = { Params: { slug: string; id: string } }
  app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer' }, (_req, body, done) => done(null, body))

  app.get<Slug>('/api/episodes/:slug/voice', (req) => voice.get(req.params.slug))
  app.get('/api/tts', async () => {
    const [status, service, omni] = await Promise.all([speech.status(), voiceHost.view(), omniHost.view()])
    return { ...status, service, omni }
  })
  app.post('/api/tts/start', OWNER_MAY, (req) => {
    const { download, engine } = Bodies.startVoice.parse(req.body ?? {})
    const host = engine === 'omnivoice' ? omniHost : voiceHost
    if (download && isAgent(req) && !ownerSaid(req.headers)) throw new InvalidError(`Tải model giọng khoảng ${host.model}: hỏi chủ kênh trước, rồi gửi kèm ownerSaid`)
    return host.start({ download })
  })
  app.post('/api/tts/stop', async (req) => {
    const { engine } = Bodies.stopVoice.parse(req.body ?? {})
    // Đang đọc dở mà tắt thì câu còn chờ chỉ báo lỗi hàng loạt.
    speech.cancel()
    if (engine !== 'omnivoice') await voiceHost.stop()
    if (engine !== 'vieneu') await omniHost.stop()
    return (engine === 'omnivoice' ? omniHost : voiceHost).view()
  })
  app.get('/api/tts/sample', async (req, reply) => {
    const { voice } = Bodies.sample.parse(req.query)
    return reply.type('audio/wav').send(await (isOmni(voice) ? omniVoices : tts).sample(voice))
  })
  app.get('/api/omni/voices', () => omniVoices.view())
  app.get('/api/omni/design', async (req, reply) => reply.type('audio/wav').send(await omniVoices.design(VoiceDesignSchema.parse(req.query))))
  app.post('/api/omni/voices', { ...OWNER_ONLY, bodyLimit: MAX_AUDIO_BYTES }, (req) => {
    const { allowed, ...about } = Bodies.omniVoice.parse(req.query)
    return omniVoices.add(Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0), { ...about, allowed: Boolean(allowed) })
  })
  app.post('/api/omni/voices/remove', OWNER_ONLY, (req) => {
    const { name, rev } = Bodies.removeOmni.parse(req.body)
    return omniVoices.remove(name, rev)
  })
  const askFirst = () => new InvalidError(`Giọng OmniVoice ${NO_MONEY}, nên phải để chủ kênh chọn. Hỏi họ rồi gọi set_cast_voices kèm ownerSaid, hoặc dùng giọng VieNeu`)
  app.post('/api/tts/cancel', () => ({ cancelled: speech.cancel() }))
  app.post<Slug>('/api/episodes/:slug/voice/speak', CUT, async (req) => {
    const how = Bodies.speak.parse(req.body ?? {})
    if (isAgent(req) && how.voice && isOmni(how.voice) && !Object.values((await voice.get(req.params.slug)).voices).includes(how.voice)) throw askFirst()
    return changes.track(req.params.slug, req.permit, ({ queued }) => (queued ? { what: [`Đọc lại giọng ${queued} câu`], always: true } : undefined), () => speech.add(req.params.slug, how))
  })
  app.post<Slug>('/api/episodes/:slug/voice/cast', AUTO('voices'), (req) => {
    const { voices, rev } = Bodies.castVoices.parse(req.body)
    if (isAgent(req) && !ownerSaid(req.headers) && Object.values(voices).some((v) => v && isOmni(v))) throw askFirst()
    return speech.assign(req.params.slug, voices, rev)
  })
  const line = '/api/episodes/:slug/voice/:id'
  app.post<Item>(`${line}/takes`, { ...CUT, bodyLimit: MAX_AUDIO_BYTES }, (req) => {
    const { source, text } = Bodies.take.parse(req.query)
    const audio = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)
    return changes.track(req.params.slug, req.permit, { what: ['Thêm bản thu giọng'], always: true }, () => voice.add(req.params.slug, req.params.id, audio, isAgent(req) ? { source: 'upload', by: 'agent', text } : { source, by: 'owner', text }))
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
    const { at, short, render, width, v } = Bodies.frame.parse(req.query)
    // Có `v` là địa chỉ đổi theo timeline, nên trình duyệt giữ lại được.
    if (v) reply.header('cache-control', 'private, max-age=86400')
    const picture = await moments.frame(req.params.slug, { at, shortId: short, renderId: render, width })
    if (isAgent(req) && !short && !render) await sceneReview.sawVideo(req.params.slug, [at])
    return reply.type('image/png').send(picture)
  })
  app.get<Slug>('/api/episodes/:slug/strip', async (req, reply) => {
    const { short, render, ...span } = Bodies.strip.parse(req.query)
    const picture = await moments.strip(req.params.slug, { ...span, shortId: short, renderId: render })
    if (isAgent(req) && !short && !render) await sceneReview.sawVideo(req.params.slug, stripTimes(span))
    return reply.type('image/png').send(picture)
  })
  app.get<Slug>('/api/episodes/:slug/takes', (req) => moments.takes(req.params.slug, Bodies.takes.parse(req.query).short))
  const sketch = '/api/episodes/:slug/board/:id/sketch'
  app.get<Item>(sketch, (req) => moments.sketch(req.params.slug, req.params.id))
  app.get<Item>(`${sketch}/sheet`, async (req, reply) => {
    const what = Bodies.takeSheet.omit({ short: true }).parse(req.query)
    const picture = await moments.sketchSheet(req.params.slug, req.params.id, what)
    if (isAgent(req)) await sceneReview.sawSketch(req.params.slug, req.params.id, what.from, what.count)
    return reply.type('image/png').send(picture)
  })
  app.get<Slug>('/api/episodes/:slug/takes/sheet', async (req, reply) => {
    const { short, ...what } = Bodies.takeSheet.parse(req.query)
    const picture = await moments.takeSheet(req.params.slug, { ...what, shortId: short })
    if (isAgent(req) && !short) await sceneReview.sawTakes(req.params.slug, what.from, what.count)
    return reply.type('image/png').send(picture)
  })
  app.get<Slug>('/api/episodes/:slug/watch', (req) => {
    const { short, render } = Bodies.watch.parse(req.query)
    return moments.read(req.params.slug, { shortId: short, renderId: render })
  })
  app.get<Slug>('/api/episodes/:slug/moment', (req) => {
    const { at, short, render } = Bodies.moment.parse(req.query)
    return moments.get(req.params.slug, { at, shortId: short, renderId: render })
  })
  const noted = '/api/episodes/:slug/video-notes'
  app.get<Slug>(noted, (req) => {
    const { brief, all } = Bodies.notes.parse(req.query)
    return brief ? notes.brief(req.params.slug, Boolean(all)) : notes.get(req.params.slug)
  })
  app.post<Slug>(noted, OWNER_ONLY, (req) => notes.add(req.params.slug, Bodies.addNote.parse(req.body)))
  app.post<Item>(`${noted}/:id/edit`, OWNER_ONLY, (req) => {
    const { rev, ...change } = Bodies.editNote.parse(req.body)
    return notes.edit(req.params.slug, req.params.id, change, rev)
  })
  app.post<Item>(`${noted}/:id/settle`, OWNER_ONLY, (req) => {
    const { ok, rev } = Bodies.settleNote.parse(req.body)
    return notes.settle(req.params.slug, req.params.id, ok, rev)
  })
  app.post<Item>(`${noted}/:id/remove`, OWNER_ONLY, (req) => notes.remove(req.params.slug, req.params.id, Bodies.rev.parse(req.body).rev))
  app.post<Item>(`${noted}/:id/answer`, (req) => notes.answer(req.params.slug, req.params.id, Bodies.answerNote.parse(req.body).reply))
  app.get<Slug>('/api/episodes/:slug/renders', (req) => renders.list(req.params.slug))
  app.get<Slug>('/api/episodes/:slug/render-check', async (req) => {
    const check = await renders.check(req.params.slug, Bodies.short.parse(req.query).short)
    const message = await sceneReview.warning(req.params.slug, isAgent(req))
    return message ? { ...check, warnings: [{ message, go: 'timeline' }, ...check.warnings] } : check
  })
  app.get<Slug>('/api/episodes/:slug/credits', (req) => renders.credits(req.params.slug, Bodies.short.parse(req.query).short))
  app.post<Slug>('/api/episodes/:slug/renders', async (req) => {
    const { draft, ...body } = Bodies.render.parse(req.body)
    if (draft) throw new InvalidError('App không còn xuất bản nháp. Muốn xem thử thì xem ngay trong tab Dựng video; ưng rồi mới xuất')
    if (isAgent(req) && (await timeline.rev(req.params.slug)) !== undefined) {
      const used = new Set((await frames.timeline(req.params.slug, body.shortId)).scenes.map((s) => s.id))
      await sceneReview.mustBeDone(req.params.slug, 'video', (s) => used.has(s.id))
    }
    const { basis, rev, marks, ...render } = await renders.start(req.params.slug, body)
    return render
  })
  app.get('/api/renders', () => renders.queue())
  app.post('/api/renders/cancel', async () => ({ cancelled: await renders.cancelAll() }))
  app.post('/api/renders/drafts/remove', OWNER_ONLY, (req) => renders.removeDrafts(Bodies.drafts.parse(req.body ?? {}).slug))
  app.post<Item>('/api/episodes/:slug/renders/:id/cancel', async (req) => {
    await renders.cancel(req.params.slug, req.params.id)
    return { cancelled: true }
  })
  app.post<Slug>(`${cut}/build`, BUILD, (req) => changes.track(req.params.slug, req.permit, { what: ['Dựng lại theo lời, cảnh, giọng mới'] }, async () => {
    const { slug } = req.params
    const before = await timeline.rev(slug)
    const view = await timeline.build(slug)
    // Không có gì mới thì để nguyên, kể cả chỗ chủ kênh vừa hoàn tác.
    // Timeline đã ghi xong rồi, nên dời không được (hình hỏng, có người vừa sửa) thì vẫn trả bản vừa dựng.
    const moved = view.timeline.rev === before ? [] : await frames.tidy(slug, { all: false }).catch((e) => { console.error('Không tự dời được chỗ đè nhau:', e); return [] })
    return moved.length ? { ...(await timeline.get(slug))!, moved } : view
  }))
  app.post<Slug>(`${cut}/tidy`, CUT, (req) => changes.track(req.params.slug, req.permit, ({ moved }) => (moved.length ? { what: ['Dời chỗ đè nhau'], sceneIds: [...new Set(moved.map((m) => m.sceneId))] } : undefined), async () => {
    const moved = await frames.tidy(req.params.slug, { all: true })
    return { moved, rev: (await timeline.rev(req.params.slug))! }
  }))
  app.post<Slug>(`${cut}/edit`, CUT_OWNER_MAY, async (req) => {
    const { patches: single, many, rev } = Bodies.edit.parse(req.body)
    if (!single.length && !many.length) throw new InvalidError('Chưa có gì để sửa: gửi patches (từng khối) hoặc many (một lần cho nhiều cảnh)')
    const current = many.length ? await timeline.snapshot(req.params.slug) : null
    if (many.length && !current) throw new InvalidError('Tập này chưa dựng timeline')
    // Sửa chung trước, sửa riêng từng khối sau, nên chỗ sửa riêng thắng.
    const patches = [...(current ? expandMany(current, many) : []), ...single]
    const touched = touchedBy(patches, req.permit ? await timeline.tracks(req.params.slug) : new Map())
    return changes.track(req.params.slug, req.permit, touched, () => timeline.edit(req.params.slug, patches, rev, isAgent(req) && !ownerSaid(req.headers) ? 'agent' : 'owner'))
  })
  app.post<Slug>(`${cut}/music`, CUT_OWNER_MAY, (req) => {
    const { music, rev } = Bodies.music.parse(req.body)
    return changes.track(req.params.slug, req.permit, { what: ['Nhạc nền'], music: true }, () => timeline.setMusic(req.params.slug, music, rev, isAgent(req) && !ownerSaid(req.headers) ? 'agent' : 'owner'))
  })
  app.post<Slug>(`${cut}/lively`, CUT_OWNER_MAY, (req) => {
    const { on, rev } = Bodies.lively.parse(req.body)
    return changes.track(req.params.slug, req.permit, { what: [on ? 'Bật hình sống động' : 'Tắt hình sống động'], lively: true }, () => timeline.setLively(req.params.slug, on, rev))
  })
  app.get<Slug>('/api/episodes/:slug/changes', (req) => changes.view(req.params.slug))
  app.post<Item>('/api/episodes/:slug/changes/:id/restore', OWNER_ONLY, (req) => changes.restore(req.params.slug, req.params.id, Bodies.rev.parse(req.body).rev))
  app.post<Slug>(`${cut}/undo`, OWNER_ONLY, (req) => timeline.undo(req.params.slug, Bodies.rev.parse(req.body).rev))
  app.post<Slug>(`${cut}/redo`, OWNER_ONLY, (req) => timeline.redo(req.params.slug, Bodies.rev.parse(req.body).rev))
}
