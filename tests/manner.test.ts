import { afterEach, beforeEach, expect, test } from 'vitest'
import { episodeMarkdown } from '../src/server/episodeExport.ts'
import { soldier, staging, startEpisodeKit, type EpisodeKit } from './episodeKit.ts'

let kit: EpisodeKit
beforeEach(async () => { kit = await startEpisodeKit() })
afterEach(() => kit.close())

test('cách nói của nhân vật: gửi kèm cách diễn, đổi được sau, và hiện trong bản đọc', async () => {
  const s = await kit.script.start(kit.slug, 'g1', {}, (await kit.research.get(kit.slug)).rev)
  const manner = { address: 'xưng em, gọi sếp', habit: 'nói dài khi sợ', hides: 'không biết bơi' }
  await kit.script.propose(kit.slug, s.beats[0]!.id, { stagings: [staging()], cast: [{ ...soldier, manner }] })
  const find = async () => (await kit.script.get(kit.slug))!.cast.find((c) => c.slug === soldier.slug)
  expect(await find()).toEqual({ ...soldier, manner })
  const text = await episodeMarkdown(kit, kit.slug)
  expect(text).toContain('nói dài khi sợ')
  // Gửi lại mà không có cách nói thì giữ cách nói cũ.
  await kit.script.addCast(kit.slug, [soldier])
  expect((await find())!.manner).toEqual(manner)
  await kit.script.addCast(kit.slug, [{ ...soldier, manner: { address: 'xưng tôi', habit: 'cụt lủn' } }])
  expect((await find())!.manner).toEqual({ address: 'xưng tôi', habit: 'cụt lủn' })
})
