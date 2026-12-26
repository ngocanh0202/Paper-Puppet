import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import {
  AngleSchema, CastMemberSchema, CitationSchema, FactSchema, LineSchema, PointInputSchema, ProfileSchema, SceneInputSchema, SceneSchema, SourceSchema, StagingInputSchema, StoryPointSchema,
  type EpisodeDetail,
} from '../shared/episode.ts'
import { episodeMarkdown } from './episodeExport.ts'
import { DEFAULT_CHANNEL, type Services } from './services.ts'

const Rev = z.number().int()
const Bodies = {
  create: z.object({ title: z.string(), topic: z.string() }),
  profile: ProfileSchema.omit({ rev: true }).partial().extend({ rev: Rev }),
  research: z.object({ sources: z.array(SourceSchema).optional(), facts: z.array(FactSchema).optional(), angles: z.array(AngleSchema).optional() }),
  fact: z.object({ text: z.string().optional(), citations: z.array(CitationSchema).optional(), disputed: z.boolean().optional() }),
  angle: z.object({ angleId: z.string(), replace: z.boolean().optional(), rev: Rev }),
  beats: z.object({ beats: z.array(z.object({ id: z.string().optional(), idea: z.string(), factIds: z.array(z.string()) })), rev: Rev }),
  stagings: z.object({ stagings: z.array(StagingInputSchema), cast: z.array(CastMemberSchema).optional(), answeredNote: z.string().optional() }),
  sceneProposal: z.object({ scenes: z.array(SceneInputSchema), answeredNote: z.string().optional() }),
  choose: z.object({ stagingId: z.string(), discardEdits: z.boolean().optional(), rev: Rev }),
  lines: z.object({ lines: z.array(LineSchema), rev: Rev }),
  rev: z.object({ rev: Rev }),
  note: z.object({ note: z.string(), rev: Rev }),
  accept: z.object({ proposalId: z.string(), rev: Rev }),
  decline: z.object({ proposalId: z.string(), note: z.string().optional(), rev: Rev }),
  scenes: z.object({ scenes: z.array(SceneSchema), rev: Rev }),
  review: z.object({ summary: z.string(), points: z.array(PointInputSchema) }),
  decide: z.object({ decision: StoryPointSchema.shape.decision, rev: Rev }),
  finish: z.object({ reply: z.string() }),
  restyle: z.object({ keepDraft: z.boolean().optional() }),
  drawMissing: z.object({ source: z.enum(['paper', 'comfy']) }),
  short: z.object({ title: z.string(), reason: z.string().optional(), lineIds: z.array(z.string()) }),
  editShort: z.object({ title: z.string().optional(), lineIds: z.array(z.string()).optional(), rev: Rev }),
  approve: z.object({ approved: z.boolean(), rev: Rev }),
  approveBeat: z.object({ approved: z.boolean(), researchRev: Rev.optional(), rev: Rev })
    .refine((b) => !b.approved || b.researchRev !== undefined, { path: ['researchRev'] }),
}

/** Đánh dấu việc của chủ kênh; ở các đường dẫn này `app.ts` chỉ nhận agent khi có kèm lời chủ kênh đã nói. */
export const OWNER_ONLY = { config: { ownerOnly: true } }

/** Việc agent làm được, nhưng khi kèm lời chủ kênh thì tính là chủ kênh làm và được ghi nhật ký. */
export const OWNER_MAY = { config: { ownerMay: true } }

export function episodeRoutes(app: FastifyInstance, services: Omit<Services, 'start'>): void {
  const { episodes, profiles, research, script, review, board, fill, shorts } = services
  const channel = DEFAULT_CHANNEL.slug
  type Slug = { Params: { slug: string } }
  type Item = { Params: { slug: string; id: string } }

  app.get('/api/profile', () => profiles.get(channel))
  app.post('/api/profile', OWNER_ONLY, (req) => {
    const { rev, ...patch } = Bodies.profile.parse(req.body)
    return profiles.save(channel, patch, rev)
  })

  app.get('/api/episodes', () => episodes.list())
  app.post('/api/episodes', (req) => episodes.create(channel, Bodies.create.parse(req.body)))
  app.get<Slug>('/api/episodes/:slug', async ({ params: { slug } }): Promise<EpisodeDetail> => {
    const [e, r, s, b, needs, cuts, notes, look] = await Promise.all([episodes.get(slug), research.get(slug), script.get(slug), board.get(slug), board.needs(slug), shorts.get(slug), review.get(slug), fill.look(slug)])
    return { episode: e, research: r, script: s, board: b, needs, look, shorts: cuts, review: notes }
  })
  app.get<Slug>('/api/episodes/:slug/markdown', async (req) => ({ markdown: await episodeMarkdown(services, req.params.slug) }))
  app.post<Slug>('/api/episodes/:slug/research', (req) => research.add(req.params.slug, Bodies.research.parse(req.body)))
  app.post<Item>('/api/episodes/:slug/facts/:id', (req) => research.correctFact(req.params.slug, req.params.id, Bodies.fact.parse(req.body)))
  app.post<Slug>('/api/episodes/:slug/angle', OWNER_ONLY, (req) => {
    const { angleId, replace, rev } = Bodies.angle.parse(req.body)
    return script.start(req.params.slug, angleId, { replace }, rev)
  })
  app.post<Slug>('/api/episodes/:slug/beats', OWNER_ONLY, (req) => {
    const { beats, rev } = Bodies.beats.parse(req.body)
    return script.setBeats(req.params.slug, beats, rev)
  })

  app.post<Slug>('/api/episodes/:slug/review', (req) => review.propose(req.params.slug, Bodies.review.parse(req.body)))
  app.post<Item>('/api/episodes/:slug/review/:id/decide', OWNER_ONLY, (req) => {
    const { decision, rev } = Bodies.decide.parse(req.body)
    return review.decide(req.params.slug, req.params.id, decision, rev)
  })
  app.post<Item>('/api/episodes/:slug/review/:id/finish', (req) => review.finish(req.params.slug, req.params.id, Bodies.finish.parse(req.body).reply))

  app.post<Slug>('/api/episodes/:slug/draw-missing', (req) => fill.all(req.params.slug, Bodies.drawMissing.parse(req.body).source))
  app.post<Slug>('/api/episodes/:slug/restyle', OWNER_ONLY, (req) =>
    Bodies.restyle.parse(req.body ?? {}).keepDraft ? fill.keepDraft(req.params.slug) : fill.restyle(req.params.slug))
  app.post<Slug>('/api/episodes/:slug/shorts', (req) => shorts.propose(req.params.slug, Bodies.short.parse(req.body)))
  const short = '/api/episodes/:slug/shorts/:id'
  app.post<Item>(`${short}/edit`, OWNER_ONLY, (req) => {
    const { rev, ...change } = Bodies.editShort.parse(req.body)
    return shorts.edit(req.params.slug, req.params.id, change, rev)
  })
  app.post<Item>(`${short}/approve`, OWNER_ONLY, (req) => {
    const { approved, rev } = Bodies.approve.parse(req.body)
    return shorts.approve(req.params.slug, req.params.id, approved, rev)
  })
  app.post<Item>(`${short}/remove`, OWNER_ONLY, (req) => shorts.remove(req.params.slug, req.params.id, Bodies.rev.parse(req.body).rev))

  const beat = '/api/episodes/:slug/beats/:id'
  app.post<Item>(`${beat}/stagings`, (req) => script.propose(req.params.slug, req.params.id, Bodies.stagings.parse(req.body)))
  app.post<Item>(`${beat}/scenes`, (req) => {
    const { scenes, answeredNote } = Bodies.sceneProposal.parse(req.body)
    return board.propose(req.params.slug, req.params.id, scenes, answeredNote)
  })
  app.post<Item>(`${beat}/choose`, OWNER_ONLY, (req) => {
    const { stagingId, discardEdits, rev } = Bodies.choose.parse(req.body)
    return script.choose(req.params.slug, req.params.id, stagingId, { discardEdits }, rev)
  })
  app.post<Item>(`${beat}/lines`, OWNER_ONLY, (req) => {
    const { lines, rev } = Bodies.lines.parse(req.body)
    return script.editLines(req.params.slug, req.params.id, lines, rev)
  })
  app.post<Item>(`${beat}/undo`, OWNER_ONLY, (req) => script.undoLines(req.params.slug, req.params.id, Bodies.rev.parse(req.body).rev))
  app.post<Item>(`${beat}/note`, OWNER_ONLY, (req) => {
    const { note, rev } = Bodies.note.parse(req.body)
    return script.setNote(req.params.slug, req.params.id, note, rev)
  })
  app.post<Item>(`${beat}/approve`, OWNER_ONLY, (req) => {
    const { approved, researchRev, rev } = Bodies.approveBeat.parse(req.body)
    return script.approve(req.params.slug, req.params.id, approved, rev, researchRev)
  })

  const scenesOf = '/api/episodes/:slug/board/:id'
  app.post<Item>(`${scenesOf}/accept`, OWNER_ONLY, (req) => {
    const { proposalId, rev } = Bodies.accept.parse(req.body)
    return board.acceptProposal(req.params.slug, req.params.id, rev, proposalId)
  })
  app.post<Item>(`${scenesOf}/decline`, OWNER_ONLY, (req) => {
    const { proposalId, note, rev } = Bodies.decline.parse(req.body)
    return board.declineProposal(req.params.slug, req.params.id, note, rev, proposalId)
  })
  app.post<Item>(`${scenesOf}/scenes`, OWNER_ONLY, (req) => {
    const { scenes, rev } = Bodies.scenes.parse(req.body)
    return board.editScenes(req.params.slug, req.params.id, scenes, rev)
  })
  app.post<Item>(`${scenesOf}/note`, OWNER_ONLY, (req) => {
    const { note, rev } = Bodies.note.parse(req.body)
    return board.setNote(req.params.slug, req.params.id, note, rev)
  })
  app.post<Item>(`${scenesOf}/approve`, OWNER_ONLY, (req) => {
    const { approved, rev } = Bodies.approve.parse(req.body)
    return board.approve(req.params.slug, req.params.id, approved, rev)
  })
}
