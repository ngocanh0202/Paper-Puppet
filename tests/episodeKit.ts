import { NARRATOR, type Angle, type Fact, type SceneInput, type Source, type StagingInput } from '../src/shared/episode.ts'
import type { OpenPage } from '../src/server/quotes.ts'
import { PAPER_STYLE } from '../src/server/styles.ts'
import { CHANNEL, startKit } from './kit.ts'

export const source = (id = 's1', extra: Partial<Source> = {}): Source => ({ id, title: 'Đại Việt sử ký toàn thư', url: 'https://example.org/dvsktt', ...extra })
export const fact = (id = 'f1', extra: Partial<Fact> = {}): Fact => ({
  id, text: 'Ngô Quyền cho đóng cọc nhọn xuống lòng sông.', citations: [{ sourceId: 's1', quote: 'bèn sai người đem cọc lớn vạt nhọn' }], disputed: false, ...extra,
})
export const angle = (id = 'g1', extra: Partial<Angle> = {}): Angle => ({
  id, title: 'Dòng sông có giờ tan ca', hook: 'Hoằng Tháo quên xem lịch thủy triều.', summary: 'Kể theo con nước.', role: 'Người canh cọc, chỉ muốn hết ca, mà nước mãi chưa rút.',
  outline: [
    { id: 'o1', idea: 'Vua Nam Hán giao quân cho con trai', factIds: ['f2'] },
    { id: 'o2', idea: 'Ngô Quyền cho đóng cọc', factIds: ['f1'] },
    { id: 'o3', idea: 'Nước rút, bãi cọc lộ ra', factIds: ['f1'] },
  ], ...extra,
})
export const research = () => ({
  sources: [source()],
  facts: [fact(), fact('f2', { text: 'Hoằng Tháo là con vua Nam Hán.' })],
  angles: [angle(), angle('g2', { title: 'Nhật ký anh lính' }), angle('g3', { title: 'Công ty đóng cọc' })],
})

/** Hệ thống thật có sẵn một tập đã có tư liệu. */
export async function startEpisodeKit(opts: { voiceUrl?: string; omniUrl?: string; openPage?: OpenPage } = {}) {
  const kit = await startKit(opts)
  const { slug } = await kit.episodes.create(CHANNEL, { title: 'Bạch Đằng', topic: 'Ngô Quyền năm 938' })
  await kit.research.add(slug, research())
  return { ...kit, slug }
}
export type EpisodeKit = Awaited<ReturnType<typeof startEpisodeKit>>

export const soldier = { slug: 'linh-nam-han', name: 'Lính Nam Hán', description: 'a scrawny soldier' }
export const staging = (text = 'Nước bắt đầu rút.', extra: Partial<StagingInput> = {}): StagingInput => ({
  situation: 'Lính báo tin xấu', conflict: 'Sếp không tin', punchline: 'Cọc chào sếp',
  acts: [{ who: 'linh-nam-han', does: 'chạy vào, chỉ xuống sông', changes: 'bãi cọc nhô lên khỏi mặt nước' }],
  lines: [
    { kind: 'narration', speaker: NARRATOR, text, invented: false },
    { kind: 'dialogue', speaker: 'linh-nam-han', text: 'Sếp ơi, nước rút rồi ạ.', invented: true },
  ], ...extra,
})
/** Vẽ bằng bộ khung giấy và duyệt mọi hình tập đang thiếu, để xuất được video. */
export async function drawAll(kit: EpisodeKit) {
  await kit.styles.seedPaper(CHANNEL)
  await kit.styles.lock(CHANNEL, PAPER_STYLE, {})
  await kit.fill.all(kit.slug, 'paper')
  for (const { slug, rev, options } of await kit.characters.list()) {
    await kit.characters.chooseBase(slug, options[0]!.id, rev)
    for (const e of ['so', 'vui']) {
      await kit.characters.generateExpression(slug, e, {})
      const c = await kit.characters.get(slug)
      await kit.characters.review(slug, { expression: e, index: c.expressions[e]!.length - 1 }, 'approved', undefined, c.rev)
    }
  }
  for (const kind of ['background', 'prop'] as const) for (const i of await kit.library.list(kind)) await kit.library.review(kind, i.slug, i.options[0]!.id, 'approved', i.rev)
}
/** Một cảnh chứa hết các câu đưa vào. */
export const scene = (lineIds: string[], extra: Partial<SceneInput> = {}): SceneInput => ({
  background: 'Cửa sông Bạch Đằng', props: ['Cọc gỗ'],
  actors: [{ character: 'linh-nam-han', expression: 'so', position: 'left' }], lineIds, ...extra,
})

/** Tập đã có kịch bản và mọi ý đều có lời được duyệt. */
export async function startApprovedKit({ acts, ...opts }: { voiceUrl?: string; omniUrl?: string; acts?: StagingInput['acts'] | null } = {}) {
  const kit = await startEpisodeKit(opts)
  const { slug } = kit
  let s = await kit.script.start(slug, 'g1', {}, (await kit.research.get(slug)).rev)
  for (const { id } of s.beats) {
    s = await kit.script.propose(slug, id, { stagings: [staging(undefined, acts === undefined ? {} : { acts: acts ?? undefined })], cast: [soldier] })
    s = await kit.script.choose(slug, id, s.beats.find((b) => b.id === id)!.stagings[0]!.id, {}, s.rev)
    s = await kit.script.approve(slug, id, true, s.rev)
  }
  return kit
}
