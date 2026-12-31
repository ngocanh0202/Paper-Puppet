import { createHash } from 'node:crypto'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import { packEpisode } from '../src/server/transfer/pack.ts'
import { planReceive, receive } from '../src/server/transfer/receive.ts'
import { openPackage } from '../src/server/transfer/unpack.ts'
import { startApprovedKit, type EpisodeKit } from './episodeKit.ts'
import { CHANNEL, startKit, type Kit } from './kit.ts'
import { sound } from './sounds.ts'
import { KING, everything, fullEpisode } from './transferKit.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })
let from: EpisodeKit
let made: Awaited<ReturnType<typeof fullEpisode>>
let file: string
let to: Kit
const temp = (name = 'pup nhận ') => mkdtemp(join(tmpdir(), name))
beforeAll(async () => {
  from = await startApprovedKit()
  made = await fullEpisode(from, { draw: true })
  await from.renders.start(from.slug, { draft: true, width: 160 })
  await from.renders.idle()
  file = join(await temp(), 'Bạch Đằng.paperpuppet')
  await packEpisode(from, from.slug, { renders: true, to: file })
})
afterAll(() => from.close())
beforeEach(async () => { to = await startKit() })
afterEach(() => to.close())

const open = async (path = file) => openPackage(path, await temp())
const take = async (path = file) => receive(to, await open(path))
const shot = async (kit: Kit, slug: string, at: number) => createHash('sha256').update(await kit.frames.snapshot(slug, { at, width: 480 })).digest('hex')

describe('khi trùng', () => {
  test('nhận hai lần: tập thứ hai có số, mọi hình tiếng dùng lại', async () => {
    const first = await take()
    const plan = await planReceive(to, await open())
    expect(plan.title).toBe('Bạch Đằng (2)')
    expect(plan.renamed).toEqual([])
    const before = await everything(to)
    const second = await take()
    expect(second).toMatchObject({ slug: `${first.slug}-2`, title: 'Bạch Đằng (2)' })
    const after = await everything(to)
    for (const [path, sha] of Object.entries(before)) expect(after[path], path).toBe(sha)
    expect(Object.keys(after).filter((p) => !before[p] && !p.includes('episodes') && !/turned|puppet|sheets|gait|fire/.test(p))).toEqual([])
    expect(await shot(to, second.slug, 0.5)).toBe(await shot(from, from.slug, 0.5))
  })

  test('món cùng tên nhưng khác thì thêm bản mới, đổi tên ở mọi chỗ mà hình và dấu duyệt không đổi', async () => {
    await take()
    const king = await to.characters.get(KING)
    await to.characters.setSize(KING, 0.8, 'owner', king.rev)
    const stool = (await to.library.list('prop')).find((x) => x.name === 'Ghế gỗ')!
    await to.library.setSize('prop', stool.slug, 0.9, 'owner', stool.rev)
    const before = await everything(to)
    const plan = await planReceive(to, await open())
    expect(plan.renamed).toEqual(expect.arrayContaining([{ from: 'Ngô Quyền', name: 'Ngô Quyền (2)' }, { from: 'Ghế gỗ', name: 'Ghế gỗ (2)' }]))
    expect(plan.renamed).toHaveLength(2)
    const { slug } = await take()
    const after = await everything(to)
    for (const [path, sha] of Object.entries(before)) expect(after[path], path).toBe(sha)
    for (const at of [0.1, 0.9, 2.2]) expect(await shot(to, slug, at)).toBe(await shot(from, from.slug, at))
    const [script, board, shorts, view] = await Promise.all([to.script.get(slug), to.board.get(slug), to.shorts.get(slug), to.timeline.get(slug)])
    expect(script!.cast.find((c) => c.slug === `${KING}-2`)?.name).toBe('Ngô Quyền')
    expect(script!.beats.every((b) => b.approved)).toBe(true)
    expect(board.beats[0]!.approved).toBe(true)
    expect(shorts.shorts[0]!.approved).toBe(true)
    expect(view!.stale).toBe(false)
    expect((await to.renders.list(slug))[0]!.outdated).toBe(false)
    // Lần nhận sau nhận ra bản (2) đã có, không đẻ ra (3).
    expect((await planReceive(to, await open())).renamed).toEqual([])
  })

  test('máy nhận thừa biểu cảm vẫn là giống; thiếu biểu cảm tập cần thì thêm bản mới', async () => {
    await take()
    const c = await to.characters.get(KING)
    await to.characters.generateExpression(KING, 'tuc', {})
    expect((await planReceive(to, await open())).renamed).toEqual([])
    await to.characters.review(KING, { expression: 'tinh-bo', index: 0 }, 'rejected', 'xấu', (await to.characters.get(KING)).rev)
    expect((await planReceive(to, await open())).renamed).toEqual([{ from: c.name, name: 'Ngô Quyền (2)' }])
  })

  test('kiểu quay, cử chỉ cùng mã mà khác nội dung thì thành mã mới', async () => {
    const { turn } = await to.turns.add({ name: 'Nghiêng nhẹ', angle: 40 })
    expect(turn.id).toBe(made.turn)
    const { slug } = await take()
    const view = await to.timeline.get(slug)
    const turned = view!.timeline.scenes.flatMap((s) => s.clips).find((c) => c.turn?.startsWith('turn-'))
    expect(turned?.turn).toBe(`${made.turn}-2`)
    expect((await to.turns.view()).turns.find((t) => t.id === made.turn)?.angle).toBe(40)
    expect(await shot(to, slug, 0.5)).toBe(await shot(from, from.slug, 0.5))
  })

  test('style khác thì thêm phiên bản kế tiếp, style đang chốt giữ nguyên', async () => {
    await to.lockedStyle()
    const got = await take()
    expect(got.style?.version).toBe(2)
    expect((await to.styles.channel(CHANNEL)).activeStyle).toBe(1)
    expect((await to.characters.get(KING)).styleVersion).toBe(2)
  })

  test('tiếng giống hệt đã có thì dùng lại', async () => {
    const [mine] = await to.sounds.add(sound([0.4, 0.4]), { source: 'x', license: 'CC0', name: 'Cốc cốc' })
    const { slug } = await take()
    const used = (await to.timeline.get(slug))!.timeline.scenes.flatMap((s) => s.clips).find((c) => c.track === 'sound')
    expect(used?.ref).toBe(mine!.id)
    expect(await to.sounds.all()).toHaveLength(2)
  })
})
