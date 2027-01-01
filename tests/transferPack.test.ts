import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { readZip } from '../src/server/backup.ts'
import { measure, packEpisode } from '../src/server/transfer/pack.ts'
import { startApprovedKit, type EpisodeKit } from './episodeKit.ts'
import { CHANNEL } from './kit.ts'
import { fullEpisode } from './transferKit.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })
let kit: EpisodeKit
let to: string
beforeEach(async () => {
  kit = await startApprovedKit()
  to = join(await mkdtemp(join(tmpdir(), 'pup gói ')), 'Tập một.paperpuppet')
})
afterEach(() => kit.close())
const pack = async (renders = true) => {
  const made = await packEpisode(kit, kit.slug, { renders, to })
  const files = await readZip(to)
  return { made, files, names: [...files.keys()].map((n) => n.replace(/^data\//, '')), text: [...files].filter(([n]) => n.endsWith('.json')).map(([, d]) => d.toString()).join('\n') }
}

test('gói đủ mọi thứ tập dùng, không kèm đồ của tập khác, lời riêng hay đường dẫn trên máy', async () => {
  const { sounds, turn, gesture } = await fullEpisode(kit, { draw: true })
  const other = await kit.characters.create(CHANNEL, { name: 'Người Ngoài', description: 'a stranger' })
  await kit.characters.addPaper(other.slug, {})
  const folder = await mkdtemp(join(tmpdir(), 'pup-rieng-'))
  await kit.renders.start(kit.slug, { draft: true, width: 160, folder })
  await kit.renders.idle()
  await kit.frames.assets(kit.slug, undefined, true)
  const { rev, scenes } = (await kit.timeline.get(kit.slug))!.timeline
  await kit.changes.track(kit.slug, { said: 'sửa thoải mái đi' }, { what: ['Nhịp'], sceneIds: [scenes[0]!.id] }, () => kit.timeline.edit(kit.slug, [{ sceneId: scenes[0]!.id, tail: 1 }], rev, 'agent'))
  await kit.auto.set(kit.slug, true)
  await kit.episodes.setMark(kit.slug, 'posted', 0)
  const { made, names, text } = await pack()
  expect(made.manifest).toMatchObject({ format: 1, title: 'Bạch Đằng', slug: kit.slug, timelineFresh: true })
  for (const doc of ['episode', 'research', 'script', 'storyboard', 'voice', 'timeline', 'shorts', 'publish', 'changes']) expect(names).toContain(`episodes/${kit.slug}/${doc}.json`)
  expect(names).toEqual(expect.arrayContaining(['library/characters/linh-nam-han/character.json', 'library/characters/ngo-quyen/character.json', 'library/props/coc-go/item.json', 'library/props/ghe-go/item.json', `channels/${CHANNEL}/styles/v1.json`]))
  expect(names.some((n) => /^episodes\/.*\/versions\/timeline-\d+\.json$/.test(n))).toBe(true)
  expect(names.filter((n) => n.endsWith('.mp4'))).toHaveLength(1)
  for (const id of [...sounds, turn, gesture]) expect(text).toContain(id)
  expect(names.join('\n')).not.toMatch(/nguoi-ngoai|auto\.json|mark\.json|\/(turned|puppet|sheets|gait|fire)\//)
  expect(text).not.toContain('thoải mái')
  expect(text).not.toContain('pup-rieng-')
  expect(made.manifest.files.map((f) => f.path).sort()).toEqual(names.filter((n) => n !== 'manifest.json').sort())
})

test('bỏ video đã xuất cho nhẹ; đo trước được cỡ của từng phần', async () => {
  await fullEpisode(kit)
  await kit.renders.start(kit.slug, { draft: true, width: 160 })
  await kit.renders.idle()
  const size = await measure(kit, kit.slug)
  expect(size.renders).toMatchObject({ count: 1, bytes: expect.any(Number) })
  const { names, made } = await pack(false)
  expect(names.some((n) => n.includes('/renders/'))).toBe(false)
  expect(Math.abs(made.bytes - size.bytes)).toBeLessThan(size.bytes * 0.5)
})

test('tập mới có tư liệu vẫn gói được', async () => {
  const { slug } = await kit.episodes.create(CHANNEL, { title: 'Mới', topic: 'x' })
  const { manifest } = await packEpisode(kit, slug, { renders: true, to })
  expect(manifest).toMatchObject({ timelineFresh: false, freshRenders: [] })
  expect(manifest.files.map((f) => f.path)).toEqual([`episodes/${slug}/episode.json`, `episodes/${slug}/research.json`])
})
