import { createHash } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import type { SceneInput } from '../src/shared/episode.ts'
import { PAPER_STYLE } from '../src/server/styles.ts'
import { CHANNEL, type Kit } from './kit.ts'
import { scene, type EpisodeKit } from './episodeKit.ts'
import { sound } from './sounds.ts'

const SOLDIER = 'linh-nam-han'
export const KING = 'ngo-quyen'

/** Chọn, vẽ và duyệt mọi hình tập cần, bằng bộ khung giấy. */
export async function drawAll(kit: EpisodeKit): Promise<void> {
  if (!(await kit.styles.active(CHANNEL))) {
    await kit.styles.seedPaper(CHANNEL)
    await kit.styles.lock(CHANNEL, PAPER_STYLE, {})
  }
  await kit.fill.all(kit.slug, 'paper')
  for (const { slug } of await kit.characters.list()) {
    const now = await kit.characters.get(slug)
    if (!now.baseId) await kit.characters.chooseBase(slug, now.options[0]!.id, now.rev)
  }
  await kit.fill.all(kit.slug, 'paper')
  for (const c of await kit.characters.list()) for (const expression of Object.keys(c.expressions)) {
    await kit.characters.review(c.slug, { expression, index: 0 }, 'approved', undefined, (await kit.characters.get(c.slug)).rev)
  }
  for (const kind of ['background', 'prop'] as const) for (const x of await kit.library.list(kind)) {
    if (!x.options.some((o) => o.status === 'approved')) await kit.library.review(kind, x.slug, x.options[0]!.id, 'approved', x.rev)
  }
}

/** Biến tập của kit thành tập có đủ mọi loại món: người, nền, đạo cụ, tiếng, nhạc, kiểu quay, cử chỉ, ảnh bìa, hoàn tác. */
export async function fullEpisode(kit: EpisodeKit, { draw = false } = {}) {
  const { slug } = kit
  await kit.script.addCast(slug, [{ name: 'Ngô Quyền', description: 'a general in a red robe' }])
  const beat = (await kit.script.get(slug))!.beats[0]!
  const [a, b] = beat.lines.map((l) => l.id) as [string, string]
  const { turn } = await kit.turns.add({ name: 'Nghiêng nhẹ', angle: 25 })
  await kit.turns.review(turn.id, 'approved', (await kit.turns.view()).rev)
  const { gesture } = await kit.gestures.add({ name: 'Vẫy to', frames: [{ at: 0 }, { at: 0.4, right: { shoulder: 150, elbow: 0, hand: 'xoe' } }, { at: 0.8 }] })
  await kit.gestures.review(gesture.id, 'approved', (await kit.gestures.view()).rev)
  const about = { source: 'tự thu', license: 'CC0' }
  await kit.sounds.add(sound([0.4, 0.4]), { ...about, name: 'Cốc' })
  const sounds = (await kit.sounds.add(sound([2, 0.3]), { ...about, name: 'Lén lút', kind: 'music' })).map((s) => s.id)
  const actors: SceneInput['actors'] = [
    { character: SOLDIER, expression: 'so', position: 'left', look: 'phai', turn: turn.id, gesture: gesture.id },
    { character: KING, expression: 'tinh-bo', position: 'right', on: 'Ghế gỗ', frozen: true, reacts: [{ lineId: a, kind: 'sung' }] },
  ]
  await kit.board.propose(slug, beat.id, [
    scene([a], {
      props: ['Cọc gỗ', 'Ghế gỗ'], actors, shot: { size: 'trung', move: 'yen', who: KING }, cuts: [{ lineId: a, size: 'can', who: SOLDIER }],
      sounds: [{ sound: sounds[0]!, lineId: a, at: 'end' }], fx: [{ name: 'don-dam', who: KING, foe: SOLDIER }], light: 'chieu',
    }),
    scene([b], { fx: [{ name: 'gay-doi', who: 'Cọc gỗ' }, { name: 'cham-hoi', who: SOLDIER }] }),
  ])
  await kit.board.approve(slug, beat.id, true, (await kit.board.get(slug)).rev)
  await kit.voice.add(slug, a, sound([1, 0.5]), { source: 'record', by: 'owner' })
  await kit.voice.add(slug, b, sound([0.8, 0.5]), { source: 'record', by: 'owner' })
  if (draw) await drawAll(kit)
  let view = await kit.timeline.build(slug)
  const [first, second] = view.timeline.scenes
  const king = first!.clips.find((c) => c.ref === KING)!
  const stake = second!.clips.find((c) => c.track === 'prop')!
  view = await kit.timeline.edit(slug, [{ sceneId: first!.id, id: king.id, set: { place: { ...king.place!, x: 0.7 } } }, { sceneId: second!.id, id: stake.id, remove: true }], view.timeline.rev, 'owner')
  view = await kit.timeline.setMusic(slug, [{ sound: sounds[1]!, from: first!.id, to: second!.id }], view.timeline.rev, 'owner')
  await kit.publish.addCover(slug, { at: 0.5, texts: [{ text: 'CỌC' }], parts: { [KING]: { expression: 'tinh-bo', x: 0.6 }, 'Cọc gỗ': { hidden: true } } }, 'owner')
  const { shorts, rev } = await kit.shorts.propose(slug, { title: 'Ngắn', lineIds: [a] })
  await kit.shorts.approve(slug, shorts[0]!.id, true, rev)
  return { beat: beat.id, lines: [a, b] as const, sounds, turn: turn.id, gesture: gesture.id, scenes: [first!.id, second!.id] as const }
}

/** Mọi file trong kho kèm mã băm. */
export async function everything(kit: Kit): Promise<Record<string, string>> {
  const root = kit.settings.dataDir
  const files = (await readdir(root, { recursive: true, withFileTypes: true })).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name))
  return Object.fromEntries(await Promise.all(files.map(async (f) => [f.slice(root.length), createHash('sha256').update(await readFile(f)).digest('hex')])))
}
