import { afterEach, beforeEach, expect, test } from 'vitest'
import { ConflictError } from '../src/server/store.ts'
import { startApprovedKit, type EpisodeKit } from './episodeKit.ts'

let kit: EpisodeKit
let beats: { id: string; lines: { id: string }[] }[]
beforeEach(async () => {
  kit = await startApprovedKit()
  beats = (await kit.script.get(kit.slug))!.beats
})
afterEach(() => kit.close())
const point = (extra = {}) => ({ kind: 'hook' as const, beatId: beats[0]!.id, problem: 'Mở đầu kể tiểu sử', suggestion: 'Mở bằng lúc thuyền mắc cọc', ...extra })
const send = (points = [point()]) => kit.review.propose(kit.slug, { summary: 'Giữa tập hơi chùng', points })

test('góp ý cả tập: agent gửi, chủ kênh chọn, agent chỉ báo xong với góp ý được chọn', async () => {
  let r = await send([point(), point({ kind: 'pace', beatId: undefined })])
  const [first, second] = r.reviews[0]!.points
  expect(first).toMatchObject({ kind: 'hook', decision: 'open' })
  await expect(kit.review.finish(kit.slug, first!.id, 'Đã sửa')).rejects.toThrow('chưa chọn')
  r = await kit.review.decide(kit.slug, first!.id, 'fix', r.rev)
  r = await kit.review.decide(kit.slug, second!.id, 'skip', r.rev)
  await expect(kit.review.finish(kit.slug, second!.id, 'Đã sửa')).rejects.toThrow('chưa chọn')
  await expect(kit.review.finish(kit.slug, first!.id, ' ')).rejects.toThrow('đã sửa')
  r = await kit.review.finish(kit.slug, first!.id, 'Đã gửi cách diễn mới')
  expect(r.reviews[0]!.points).toMatchObject([{ decision: 'fix', reply: 'Đã gửi cách diễn mới' }, { decision: 'skip' }])
  // Chủ kênh chưa ưng thì chọn lại, lời báo cũ được bỏ để agent làm tiếp.
  r = await kit.review.decide(kit.slug, first!.id, 'fix', r.rev)
  expect(r.reviews[0]!.points[0]).not.toHaveProperty('reply')
  await expect(kit.review.decide(kit.slug, first!.id, 'skip', r.rev - 1)).rejects.toThrow(ConflictError)
})

test('lời đổi sau khi góp ý thì lượt đó đã cũ; lượt mới đứng đầu, lượt cũ còn nguyên', async () => {
  const old = await send()
  expect(old.reviews[0]!.stale).toBe(false)
  const s = (await kit.script.get(kit.slug))!
  await kit.script.editLines(kit.slug, beats[0]!.id, s.beats[0]!.lines.map((l) => ({ ...l, text: `${l.text} Thật đấy.` })), s.rev)
  expect((await kit.review.get(kit.slug)).reviews[0]!.stale).toBe(true)
  const { reviews } = await send([point({ problem: 'Lượt hai' })])
  expect(reviews.map((r) => [r.points[0]!.problem, r.stale])).toEqual([['Lượt hai', false], ['Mở đầu kể tiểu sử', true]])
})

test('từ chối góp ý trống, trỏ vào ý hoặc câu không có, hay tập chưa có lời', async () => {
  await expect(send([])).rejects.toThrow('ít nhất một góp ý')
  await expect(send([point({ suggestion: ' ' })])).rejects.toThrow('cách sửa')
  await expect(send([point({ beatId: 'lạ' })])).rejects.toThrow('Không có ý')
  await expect(send([point({ lineIds: ['lạ'] })])).rejects.toThrow('Không có câu')
  const { slug } = await kit.episodes.create('lich-su-hai', { title: 'Trống', topic: 'x' })
  await expect(kit.review.propose(slug, { summary: 'a', points: [{ ...point(), beatId: undefined }] })).rejects.toThrow('chưa có lời')
  expect(await kit.review.get(slug)).toEqual({ rev: 0, reviews: [] })
})
