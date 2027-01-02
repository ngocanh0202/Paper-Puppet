import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { RuleAboutSchema } from '../shared/rules.ts'
import {
  AngleSchema, CastInputSchema, CitationInputSchema, FactInputSchema, LineSchema, PointInputSchema, ProfileSchema, SceneInputSchema, SceneSchema, SourceSchema, StagingInputSchema, StoryPointSchema,
  type EpisodeDetail,
} from '../shared/episode.ts'
import { REVIEW_STAGES, SceneNoteSchema } from '../shared/sceneReview.ts'
import { MARKS } from '../shared/studio.ts'
import { AutoNoteSchema, AutoStopSchema } from '../shared/auto.ts'
import type { AutoKind } from './auto.ts'
import { InvalidError } from './errors.ts'
import { isAgent, ownerSaid } from './actor.ts'
import { storyPrompt } from './storyPrompt.ts'
import { episodeMarkdown } from './episodeExport.ts'
import { DEFAULT_CHANNEL, type Services } from './services.ts'

const Rev = z.number().int()
const Bodies = {
  sceneStage: z.object({ stage: z.enum(REVIEW_STAGES) }),
  sceneNotes: z.object({ stage: z.enum(REVIEW_STAGES), scenes: z.array(SceneNoteSchema) }),
  storyPrompt: z.object({ topic: z.string().optional(), wish: z.string().optional(), episode: z.string().optional(), rewrite: z.literal('1').optional() }),
  create: z.object({ title: z.string(), topic: z.string() }),
  rename: z.object({ title: z.string(), rev: Rev }),
  mark: z.object({ mark: z.enum(MARKS), rev: Rev }),
  profile: ProfileSchema.omit({ rev: true, rules: true }).partial().extend({ rev: Rev }),
  addRule: z.object({ text: z.string(), about: RuleAboutSchema, from: z.object({ slug: z.string(), at: z.number().min(0) }).optional(), rev: Rev }),
  editRule: z.object({ text: z.string().optional(), about: RuleAboutSchema.optional(), rev: Rev }),
  research: z.object({ sources: z.array(SourceSchema).optional(), facts: z.array(FactInputSchema).optional(), angles: z.array(AngleSchema).optional() }),
  quotes: z.object({ fresh: z.boolean().optional(), facts: z.array(z.string()).optional() }),
  fact: z.object({ text: z.string().optional(), citations: z.array(CitationInputSchema).optional(), disputed: z.boolean().optional() }),
  angle: z.object({ angleId: z.string(), replace: z.boolean().optional(), rev: Rev }),
  beats: z.object({ beats: z.array(z.object({ id: z.string().optional(), idea: z.string(), factIds: z.array(z.string()) })), rev: Rev }),
  cast: z.object({ cast: z.array(CastInputSchema).min(1).max(20) }),
  stagings: z.object({ stagings: z.array(StagingInputSchema), cast: z.array(CastInputSchema).optional(), answeredNote: z.string().optional() }),
  sceneProposal: z.object({ scenes: z.array(SceneInputSchema), answeredNote: z.string().optional() }),
  checkScenes: z.object({ beats: z.array(z.object({ beat: z.string(), scenes: z.array(SceneInputSchema) })).optional() }),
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
  auto: z.object({ on: z.boolean(), until: AutoStopSchema.optional() }),
  autoView: z.object({ brief: z.literal('1').optional() }),
  autoLog: AutoNoteSchema.pick({ kind: true, text: true }),
  autoFinish: z.object({ summary: z.string(), unfinished: z.string().optional() }),
  approve: z.object({ approved: z.boolean(), rev: Rev }),
  approveBeat: z.object({ approved: z.boolean(), researchRev: Rev.optional(), rev: Rev })
    .refine((b) => !b.approved || b.researchRev !== undefined, { path: ['researchRev'] }),
}

/** Đánh dấu việc của chủ kênh; ở các đường dẫn này `app.ts` chỉ nhận agent khi có kèm lời chủ kênh đã nói. */
export const OWNER_ONLY = { config: { ownerOnly: true } }

/** Việc của chủ kênh mà agent tự làm được khi tập đang bật chế độ tự động. */
export const AUTO = (auto: AutoKind) => ({ config: { ownerOnly: true, auto } })
/** Việc của agent; tập đang bật chế độ tự động thì ghi nhận phần vừa viết là của agent. */
const WROTE = (auto: AutoKind) => ({ config: { auto } })

/** Việc agent làm được, nhưng khi kèm lời chủ kênh thì tính là chủ kênh làm và được ghi nhật ký. */
export const OWNER_MAY = { config: { ownerMay: true } }

export function episodeRoutes(app: FastifyInstance, services: Omit<Services, 'start'>): void {
  const { episodes, trash, studio, profiles, research, script, review, board, sceneReview, fill, shorts, auto } = services
  const channel = DEFAULT_CHANNEL.slug
  type Slug = { Params: { slug: string } }
  type Item = { Params: { slug: string; id: string } }

  app.get('/api/profile', () => profiles.get(channel))
  app.post('/api/profile', OWNER_ONLY, (req) => {
    const { rev, ...patch } = Bodies.profile.parse(req.body)
    return profiles.save(channel, patch, rev)
  })
  app.post('/api/profile/rules', OWNER_ONLY, (req) => {
    const { rev, ...rule } = Bodies.addRule.parse(req.body)
    return profiles.addRule(channel, rule, rev)
  })
  app.post<{ Params: { id: string } }>('/api/profile/rules/:id/edit', OWNER_ONLY, (req) => {
    const { rev, ...change } = Bodies.editRule.parse(req.body)
    return profiles.editRule(channel, req.params.id, change, rev)
  })
  app.post<{ Params: { id: string } }>('/api/profile/rules/:id/remove', OWNER_ONLY, (req) => profiles.removeRule(channel, req.params.id, z.object({ rev: Rev }).parse(req.body).rev))

  app.get('/api/story-prompt', async (req) => {
    const { topic, wish, episode: slug, rewrite } = Bodies.storyPrompt.parse(req.query)
    const [found, saved, lines] = slug ? await Promise.all([episodes.get(slug), research.get(slug), script.get(slug)]) : []
    const profile = await (found ? profiles.of(found) : profiles.get(channel))
    const about = topic?.trim() || (found && `${found.title}: ${found.topic}`)
    if (!about) throw new InvalidError('Hãy ghi truyện muốn làm, ví dụ "Sự tích Hồ Gươm"')
    return { prompt: storyPrompt({ topic: about, wish, profile, research: saved, script: rewrite ? lines : null }), hasLines: Boolean(lines?.beats.some((b) => b.lines.length)) }
  })
  app.get('/api/episodes', () => episodes.list())
  app.post('/api/episodes', (req) => episodes.create(channel, Bodies.create.parse(req.body)))
  app.get<Slug>('/api/episodes/:slug', async ({ params: { slug } }): Promise<EpisodeDetail> => {
    const [e, r, s, b, needs, cuts, notes, look, running] = await Promise.all([episodes.get(slug), research.get(slug), script.get(slug), board.get(slug), board.needs(slug), shorts.get(slug), review.get(slug), fill.look(slug), auto.view(slug)])
    return { episode: e, research: r, script: s, board: b, needs, look, shorts: cuts, review: notes, auto: running }
  })
  app.get('/api/studio', () => studio.view())
  // Xóa, đổi tên và đánh dấu không gắn AUTO: chế độ tự động không được làm những việc này.
  app.post<Slug>('/api/episodes/:slug/rename', OWNER_ONLY, (req) => {
    const { title, rev } = Bodies.rename.parse(req.body)
    return episodes.rename(req.params.slug, title, rev)
  })
  app.post<Slug>('/api/episodes/:slug/mark', OWNER_ONLY, (req) => {
    const { mark, rev } = Bodies.mark.parse(req.body)
    return episodes.setMark(req.params.slug, mark, rev)
  })
  app.post<Slug>('/api/episodes/:slug/trash', OWNER_ONLY, async ({ params: { slug } }) => { await trash.trash(slug); return { slug, trashed: true } })
  app.post<Slug>('/api/trash/:slug/restore', OWNER_ONLY, async ({ params: { slug } }) => { await trash.restore(slug); return { slug, restored: true } })
  app.post<Slug>('/api/trash/:slug/delete', OWNER_ONLY, async ({ params: { slug } }) => { await trash.remove(slug); return { slug, deleted: true } })
  app.get<Slug>('/api/episodes/:slug/markdown', async (req) => ({ markdown: await episodeMarkdown(services, req.params.slug) }))
  app.get<Slug>('/api/episodes/:slug/auto', (req) => (Bodies.autoView.parse(req.query).brief ? auto.view(req.params.slug) : auto.status(req.params.slug)))
  app.post<Slug>('/api/episodes/:slug/auto', OWNER_MAY, (req) => {
    const { on, until } = Bodies.auto.parse(req.body)
    if (on && isAgent(req) && !ownerSaid(req.headers)) throw new InvalidError('Bật chế độ tự động cần chủ kênh đồng ý: chủ kênh bật trên trang, hoặc bảo bạn làm rồi gửi kèm ownerSaid')
    return auto.set(req.params.slug, on, until)
  })
  app.post<Slug>('/api/episodes/:slug/auto/log', (req) => {
    const { kind, text } = Bodies.autoLog.parse(req.body)
    return auto.log(req.params.slug, kind, text)
  })
  app.post<Slug>('/api/episodes/:slug/auto/finish', (req) => {
    const { summary, unfinished } = Bodies.autoFinish.parse(req.body)
    return auto.finish(req.params.slug, summary, unfinished)
  })
  app.post<Slug>('/api/episodes/:slug/research', (req) => research.add(req.params.slug, Bodies.research.parse(req.body)))
  app.post<Slug>('/api/episodes/:slug/check-quotes', (req) => research.checkQuotes(req.params.slug, Bodies.quotes.parse(req.body ?? {})))
  app.post<Item>('/api/episodes/:slug/facts/:id', (req) => research.correctFact(req.params.slug, req.params.id, Bodies.fact.parse(req.body)))
  app.post<Slug>('/api/episodes/:slug/angle', AUTO('angle'), (req) => {
    const { angleId, replace, rev } = Bodies.angle.parse(req.body)
    return script.start(req.params.slug, angleId, { replace }, rev)
  })
  app.post<Slug>('/api/episodes/:slug/cast', (req) => script.addCast(req.params.slug, Bodies.cast.parse(req.body).cast))
  app.post<Slug>('/api/episodes/:slug/beats', AUTO('beats'), (req) => {
    const { beats, rev } = Bodies.beats.parse(req.body)
    return script.setBeats(req.params.slug, beats, rev)
  })

  app.post<Slug>('/api/episodes/:slug/review', (req) => review.propose(req.params.slug, Bodies.review.parse(req.body)))
  app.post<Item>('/api/episodes/:slug/review/:id/decide', AUTO('point'), (req) => {
    const { decision, rev } = Bodies.decide.parse(req.body)
    return review.decide(req.params.slug, req.params.id, decision, rev)
  })
  app.post<Item>('/api/episodes/:slug/review/:id/finish', (req) => review.finish(req.params.slug, req.params.id, Bodies.finish.parse(req.body).reply))

  app.post<Slug>('/api/episodes/:slug/draw-missing', (req) => fill.all(req.params.slug, Bodies.drawMissing.parse(req.body).source))
  app.post<Slug>('/api/episodes/:slug/restyle', OWNER_ONLY, (req) =>
    Bodies.restyle.parse(req.body ?? {}).keepDraft ? fill.keepDraft(req.params.slug) : fill.restyle(req.params.slug))
  app.post<Slug>('/api/episodes/:slug/shorts', WROTE('shortNew'), (req) => shorts.propose(req.params.slug, Bodies.short.parse(req.body)))
  const short = '/api/episodes/:slug/shorts/:id'
  app.post<Item>(`${short}/edit`, AUTO('short'), (req) => {
    const { rev, ...change } = Bodies.editShort.parse(req.body)
    return shorts.edit(req.params.slug, req.params.id, change, rev)
  })
  app.post<Item>(`${short}/approve`, AUTO('shortOk'), (req) => {
    const { approved, rev } = Bodies.approve.parse(req.body)
    return shorts.approve(req.params.slug, req.params.id, approved, rev)
  })
  app.post<Item>(`${short}/remove`, OWNER_ONLY, (req) => shorts.remove(req.params.slug, req.params.id, Bodies.rev.parse(req.body).rev))

  const beat = '/api/episodes/:slug/beats/:id'
  app.post<Item>(`${beat}/stagings`, WROTE('stagings'), (req) => script.propose(req.params.slug, req.params.id, Bodies.stagings.parse(req.body)))
  app.post<Item>(`${beat}/scenes`, WROTE('scenesNew'), (req) => {
    const { scenes, answeredNote } = Bodies.sceneProposal.parse(req.body)
    return board.propose(req.params.slug, req.params.id, scenes, answeredNote)
  })
  app.post<Item>(`${beat}/choose`, AUTO('lines'), (req) => {
    const { stagingId, discardEdits, rev } = Bodies.choose.parse(req.body)
    return script.choose(req.params.slug, req.params.id, stagingId, { discardEdits }, rev)
  })
  app.post<Item>(`${beat}/lines`, AUTO('lines'), (req) => {
    const { lines, rev } = Bodies.lines.parse(req.body)
    return script.editLines(req.params.slug, req.params.id, lines, rev)
  })
  app.post<Item>(`${beat}/undo`, OWNER_ONLY, (req) => script.undoLines(req.params.slug, req.params.id, Bodies.rev.parse(req.body).rev))
  app.post<Item>(`${beat}/note`, OWNER_ONLY, (req) => {
    const { note, rev } = Bodies.note.parse(req.body)
    return script.setNote(req.params.slug, req.params.id, note, rev)
  })
  app.post<Item>(`${beat}/approve`, AUTO('linesOk'), (req) => {
    const { approved, researchRev, rev } = Bodies.approveBeat.parse(req.body)
    return script.approve(req.params.slug, req.params.id, approved, rev, researchRev)
  })

  app.post<Slug>('/api/episodes/:slug/check-scenes', (req) => board.check(req.params.slug, Bodies.checkScenes.parse(req.body ?? {}).beats))
  const reviewed = '/api/episodes/:slug/scene-review'
  app.get<Slug>(reviewed, (req) => sceneReview.get(req.params.slug, Bodies.sceneStage.parse(req.query).stage))
  app.post<Slug>(reviewed, (req) => {
    const { stage, scenes } = Bodies.sceneNotes.parse(req.body)
    return sceneReview.submit(req.params.slug, stage, scenes)
  })
  const scenesOf = '/api/episodes/:slug/board/:id'
  app.post<Item>(`${scenesOf}/accept`, AUTO('scenes'), (req) => {
    const { proposalId, rev } = Bodies.accept.parse(req.body)
    return board.acceptProposal(req.params.slug, req.params.id, rev, proposalId)
  })
  app.post<Item>(`${scenesOf}/decline`, OWNER_ONLY, (req) => {
    const { proposalId, note, rev } = Bodies.decline.parse(req.body)
    return board.declineProposal(req.params.slug, req.params.id, note, rev, proposalId)
  })
  app.post<Item>(`${scenesOf}/scenes`, AUTO('scenes'), (req) => {
    const { scenes, rev } = Bodies.scenes.parse(req.body)
    return board.editScenes(req.params.slug, req.params.id, scenes, rev)
  })
  app.post<Item>(`${scenesOf}/note`, OWNER_ONLY, (req) => {
    const { note, rev } = Bodies.note.parse(req.body)
    return board.setNote(req.params.slug, req.params.id, note, rev)
  })
  app.post<Item>(`${scenesOf}/approve`, AUTO('scenesOk'), async (req) => {
    const { approved, rev } = Bodies.approve.parse(req.body)
    // Agent duyệt thay thì phải tự xem và rà từng cảnh trước; chủ kênh bấm trên trang thì không.
    if (approved && isAgent(req)) await sceneReview.mustBeDone(req.params.slug, 'board', (s) => s.beatId === req.params.id)
    return board.approve(req.params.slug, req.params.id, approved, rev)
  })
}
