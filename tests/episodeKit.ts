import type { Angle, Fact, Source } from '../src/shared/episode.ts'
import { CHANNEL, startKit } from './kit.ts'

export const source = (id = 's1', extra: Partial<Source> = {}): Source => ({ id, title: 'Đại Việt sử ký toàn thư', url: 'https://example.org/dvsktt', ...extra })
export const fact = (id = 'f1', extra: Partial<Fact> = {}): Fact => ({
  id, text: 'Ngô Quyền cho đóng cọc nhọn xuống lòng sông.', citations: [{ sourceId: 's1', quote: 'bèn sai người đem cọc lớn vạt nhọn' }], disputed: false, ...extra,
})
export const angle = (id = 'g1', extra: Partial<Angle> = {}): Angle => ({
  id, title: 'Dòng sông có giờ tan ca', hook: 'Hoằng Tháo quên xem lịch thủy triều.', summary: 'Kể theo con nước.',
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
export async function startEpisodeKit() {
  const kit = await startKit()
  const { slug } = await kit.episodes.create(CHANNEL, { title: 'Bạch Đằng', topic: 'Ngô Quyền năm 938' })
  await kit.research.add(slug, research())
  return { ...kit, slug }
}
export type EpisodeKit = Awaited<ReturnType<typeof startEpisodeKit>>
