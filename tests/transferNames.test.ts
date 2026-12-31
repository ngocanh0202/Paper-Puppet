import { afterEach, beforeEach, expect, test } from 'vitest'
import { ScriptSchema, StoryboardSchema } from '../src/shared/episode.ts'
import { nameKey } from '../src/shared/names.ts'
import { mapBoard, mapClipId, mapScript, mapTimeline, mapPublish, type Names } from '../src/server/transfer/names.ts'
import { TimelineDocSchema } from '../src/server/timeline.ts'
import { PublishSchema } from '../src/shared/publish.ts'
import { fullEpisode } from './transferKit.ts'
import { startApprovedKit, type EpisodeKit } from './episodeKit.ts'

let kit: EpisodeKit
beforeEach(async () => { kit = await startApprovedKit() })
afterEach(() => kit.close())

const same = (x: string) => x
const nothing: Names = { character: same, background: same, prop: same, sound: same, turn: same, gesture: same }
const docs = async () => {
  const at = (name: string) => `episodes/${kit.slug}/${name}.json`
  return {
    script: (await kit.store.read(at('script'), ScriptSchema))!, board: (await kit.store.read(at('storyboard'), StoryboardSchema))!,
    timeline: (await kit.store.read(at('timeline'), TimelineDocSchema))!, publish: (await kit.store.read(at('publish'), PublishSchema))!,
  }
}

test('không đổi tên gì thì ra đúng bản gốc', async () => {
  await fullEpisode(kit)
  const { script, board, timeline, publish } = await docs()
  expect(mapScript(script, nothing)).toEqual(script)
  expect(mapBoard(board, nothing)).toEqual(board)
  expect(mapTimeline(timeline, nothing)).toEqual(timeline)
  expect(mapPublish(publish, nothing)).toEqual(publish)
})

test('đổi tên mọi loại: không còn chỗ nào nhắc tên cũ, kể cả id khối, hoàn tác và ảnh bìa', async () => {
  const { sounds, turn, gesture } = await fullEpisode(kit)
  const renames: Record<keyof Names, Record<string, string>> = {
    character: { 'linh-nam-han': 'LINH_MOI', 'ngo-quyen': 'VUA_MOI' }, background: { 'cửa sông bạch đằng': 'NEN_MOI' }, prop: { 'cọc gỗ': 'COC_MOI', 'ghế gỗ': 'GHE_MOI' },
    sound: Object.fromEntries(sounds.map((id, i) => [id, `TIENG_${i}`])), turn: { [turn]: 'QUAY_MOI' }, gesture: { [gesture]: 'TAY_MOI' },
  }
  const pick = (kind: keyof Names) => (x: string) => renames[kind][x] ?? renames[kind][nameKey(x)] ?? x
  const names = Object.fromEntries((Object.keys(renames) as (keyof Names)[]).map((k) => [k, pick(k)])) as unknown as Names
  const { script, board, timeline, publish } = await docs()
  const text = JSON.stringify([mapScript(script, names), mapBoard(board, names), mapTimeline(timeline, names), mapPublish(publish, names)])
  const before = JSON.stringify([script, board, timeline, publish])
  for (const [old, next] of Object.values(renames).flatMap((r) => Object.entries(r))) {
    expect(before.toLowerCase(), old).toContain(old.toLowerCase())
    expect(text.toLowerCase(), old).not.toContain(old.toLowerCase())
    expect(text, next).toContain(next)
  }
})

test('id khối: giữ phần đuôi, id tự đặt thì để yên', () => {
  const names = { ...nothing, prop: () => 'Cọc (2)', sound: () => 'moi' }
  expect(mapClipId('c1.prop.Cọc gỗ++', 'c1', names)).toBe('c1.prop.Cọc (2)++')
  expect(mapClipId('c1.sound.pack-a.l1.end', 'c1', names)).toBe('c1.sound.moi.l1.end')
  expect(mapClipId('c1.sound.pack-a..start', 'c1', names)).toBe('c1.sound.moi..start')
  expect(mapClipId('ab12cd34', 'c1', names)).toBe('ab12cd34')
  expect(mapClipId('c1.fx.no-bung..start', 'c1', names)).toBe('c1.fx.no-bung..start')
})
