import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { autoBlink, breathAt, lifeAt, settleAt } from '../src/shared/alive.ts'
import { facingAt, puppetKey } from '../src/shared/layout.ts'
import { checkStaging } from '../src/shared/staging.ts'
import { arrange, forShort, sceneSeconds, type Clip, type Timeline, type TimelineScene } from '../src/shared/timeline.ts'
import { stillParts } from '../src/shared/watch.ts'
import { scene, startApprovedKit, type EpisodeKit } from './episodeKit.ts'

const clip = (id: string, track: Clip['track'], more: Partial<Clip> = {}): Clip => ({ id, track, ref: id, start: 0, duration: 6, effects: [], auto: true, locked: [], kept: [], ...more })
const actor = (id: string, x: number, more: Partial<Clip> = {}) => clip(id, 'actor', { expression: 'vui', place: { x, y: 0.95, scale: 0.5, rotate: 0, flip: false }, ...more })
const say = (id: string, speaker: string, duration = 2) => [clip(id, 'voice', { speaker, duration }), clip(`c-${id}`, 'caption', { ref: id, text: id, speaker })]
const stage = (clips: Clip[], more: Partial<TimelineScene> = {}) => arrange({ id: 's', beatId: 'b', tail: 0.3, framed: true, lively: true, clips, removed: [], locked: [], kept: [], ...more }, 0.4)
const find = (s: TimelineScene, id: string) => s.clips.find((c) => c.id === id)!
const whole = (...scenes: TimelineScene[]): Timeline => ({ rev: 1, basis: '', pause: 0.4, scenes })
const ticks = (seconds: number) => Array.from({ length: seconds * 50 }, (_, i) => i / 50)

describe('chớp mắt và thở', () => {
  test('nhắm khoảng 0,15 giây, cách nhau 2,5-5 giây, mỗi người một nhịp, lần nào tính cũng vậy', () => {
    const shuts = (who: string) => ticks(120).filter((t) => autoBlink(who, t) && !autoBlink(who, t - 0.02))
    const gaps = shuts('a').slice(1).map((t, i) => t - shuts('a')[i]!)
    expect(gaps.filter((g) => g > 1).every((g) => g >= 2.4 && g <= 5.4)).toBe(true)
    // Thỉnh thoảng chớp đôi.
    expect(gaps.some((g) => g < 0.6)).toBe(true)
    expect(ticks(120).filter((t) => autoBlink('a', t)).length / 50 / shuts('a').length).toBeCloseTo(0.15, 1)
    expect(shuts('a')).not.toEqual(shuts('b'))
    expect(shuts('a')).toEqual(shuts('a'))
  })
  test('thở: cao thêm dưới 1%, không bao giờ thấp hơn cỡ thật', () => {
    const all = ticks(8).map((t) => breathAt('a', t))
    expect(Math.min(...all)).toBeGreaterThanOrEqual(1)
    expect(Math.max(...all)).toBeLessThan(1.01)
    expect(Math.max(...all) - Math.min(...all)).toBeGreaterThan(0.004)
  })
  test('tới nơi thì chúi theo hướng đi rồi đứng lại; chạy thì mạnh hơn đi', () => {
    const from = (x: number, duration: number) => actor('a', 0.5, { from: { x, start: 0, duration } })
    expect(settleAt(from(-0.25, 2), 1.99)).toBe(0)
    expect(settleAt(from(-0.25, 2), 2.08)).toBeGreaterThan(1)
    expect(settleAt(from(1.25, 2), 2.08)).toBeLessThan(-1)
    expect(settleAt(from(-0.25, 1), 1.08)).toBeGreaterThan(settleAt(from(-0.25, 2), 2.08))
    expect(settleAt(from(-0.25, 2), 2.4)).toBe(0)
  })
  test('chỉ người trong cảnh có dấu; đứng im, ngã, đã đặt chớp mắt thì thôi; quay lưng thì chỉ thở', () => {
    const moves = (s: TimelineScene, id = 'a') => ({ shuts: ticks(6).some((t) => lifeAt(find(s, id), s, t).shut), breathes: ticks(6).some((t) => lifeAt(find(s, id), s, t).breath !== 1) })
    const one = (more: Partial<Clip> = {}, lively: boolean | undefined = true) => stage([actor('a', 0.5, more), clip('m', 'prop'), ...say('1', 'x', 5)], { lively })
    expect(moves(one())).toEqual({ shuts: true, breathes: true })
    expect(moves(one({}, false))).toEqual({ shuts: false, breathes: false })
    expect(moves(one({ frozen: true }))).toEqual({ shuts: false, breathes: false })
    expect(moves(one({ posing: 'nga' }))).toEqual({ shuts: false, breathes: false })
    expect(moves(one({ kept: ['effects'], effects: [{ name: 'chop-mat', start: 1, duration: 0.3 }] }))).toEqual({ shuts: false, breathes: true })
    expect(moves(one({ turn: 'quay-lung' }))).toEqual({ shuts: false, breathes: true })
    expect(moves(one(), 'm')).toEqual({ shuts: false, breathes: false })
    expect([puppetKey(find(one(), 'a')), puppetKey(find(one({}, false), 'a')), puppetKey(find(one({ turn: 'quay-lung' }), 'a'))]).toEqual(['puppet:a:vui+mat', null, null])
  })
  test('lời nhắc hình đứng yên không coi chớp mắt, thở là chuyển động', () => {
    expect(stillParts(whole(stage([actor('a', 0.5), ...say('1', 'x', 5)])))).toHaveLength(1)
  })
})

describe('người nghe phản ứng trễ', () => {
  const two = (reacting: Clip['reacting'], more: Partial<TimelineScene> = {}, lines = [...say('1', 'a')]) => stage([actor('a', 0.3), actor('b', 0.7, { attends: {}, turn: 'chech', face: 'trai', reacting }), ...lines], { lively: undefined, ...more })
  test('bắt đầu sau khi câu dứt 0,25 giây, theo độ dài thật của giọng; part là giữa câu', () => {
    const start = (seconds: number, part?: number) => find(two([{ lineId: '1', kind: 'gat', ...(part !== undefined && { part }) }], {}, say('1', 'a', seconds)), 'b').reactions![0]!.start
    expect([start(2), start(3.5), start(2, 0.5)]).toEqual([2.25, 3.75, 1])
  })
  test('cảnh hết sớm thì nghỉ thêm cho đủ, trừ khi khoảng nghỉ đã được chỉnh', () => {
    const s = two([{ lineId: '1', kind: 'sung' }])
    expect(sceneSeconds(s)).toBeGreaterThanOrEqual(2.25 + 1.5)
    expect(arrange(s, 0.4).tail).toBe(s.tail)
    expect(two([{ lineId: '1', kind: 'sung' }], { locked: ['tail'] }).tail).toBe(0.3)
    expect(two([{ lineId: '1', kind: 'gat', part: 0.3 }]).tail).toBe(0.3)
  })
  test('gật, lắc là ở cái đầu; giật mình là cả người, lùi ra xa người vừa nói rồi về chỗ', () => {
    const at = (kind: 'gat' | 'lac' | 'giat-minh', t: number) => { const s = two([{ lineId: '1', kind }]); return lifeAt(find(s, 'b'), s, t) }
    expect(at('gat', 2.2).head).toBeUndefined()
    expect(ticks(6).some((t) => at('gat', t).head?.dy)).toBe(true)
    expect([1, -1].every((side) => ticks(6).some((t) => Math.sign(at('lac', t).head?.turn ?? 0) === side))).toBe(true)
    expect(at('giat-minh', 2.4)).toMatchObject({ dx: expect.any(Number) })
    expect(at('giat-minh', 2.4).dx).toBeGreaterThan(0.003)
    expect(at('giat-minh', 2.4).dy).toBeLessThan(-0.003)
    expect(at('giat-minh', 3)).toMatchObject({ dx: 0, dy: 0 })
    expect(puppetKey(find(two([{ lineId: '1', kind: 'gat' }]), 'b'))).toBe('puppet:b:vui@chech+mat')
  })
  test('sững: đứng im không thở không chớp một giây, rồi chớp hai cái', () => {
    const s = two([{ lineId: '1', kind: 'sung' }], { lively: true })
    const b = find(s, 'b')
    expect(ticks(6).filter((t) => t > 2.45 && t < 3.25).every((t) => { const l = lifeAt(b, s, t); return !l.shut && l.breath === 1 })).toBe(true)
    expect(ticks(6).filter((t) => t >= 3.25 && lifeAt(b, s, t).shut && !lifeAt(b, s, t - 0.02).shut)).toHaveLength(2)
  })
  test('liếc: đầu đang không nhìn người nói, quay sang họ sau khi dứt câu rồi quay lại', () => {
    const s = two([{ lineId: '1', kind: 'liec' }])
    const look = (t: number) => { const f = facingAt(find(s, 'b'), t); return f.head?.turn === 'thang' || (f.head ?? f).turn === undefined ? 'thang' : (f.head ?? f).face }
    expect([look(1), look(2.7), look(3.5)]).toEqual(['thang', 'trai', 'thang'])
  })
  test('cắt short: giữ phản ứng của câu còn lại, bỏ của câu đã cắt, và chờ nó xong', () => {
    const s = two([{ lineId: '1', kind: 'gat' }, { lineId: '2', kind: 'sung' }], {}, [...say('1', 'a'), ...say('2', 'a'), ...say('3', 'a')])
    const cut = forShort(whole(s), ['2']).scenes[0]!
    const { start, kind } = find(cut, 'b').reactions![0]!
    expect(find(cut, 'b').reactions).toHaveLength(1)
    expect([kind, start]).toEqual(['sung', expect.closeTo(2.25)])
    expect(sceneSeconds(cut)).toBeGreaterThanOrEqual(start + 1.5)
  })
  test('nhắc khi bốn cảnh đối thoại liền nhau không người nghe nào phản ứng', () => {
    const lines = ['l0', 'l1', 'l2', 'l3'].map((id) => ({ id, speaker: 'a', kind: 'dialogue' as const, text: id, invented: true }))
    const check = (reacts?: { lineId: string; kind: 'gat' }[]) => checkStaging({ cast: [{ slug: 'a', name: 'A' }, { slug: 'b', name: 'B' }], pauseSeconds: 0.4, beats: [{ id: 'b1', lines, lineSeconds: {} }] },
      [{ beatId: 'b1', scenes: lines.map(({ id }, i) => ({ id, background: 'Sân', props: [], lineIds: [id], shot: { size: i % 2 ? 'can' as const : 'trung' as const }, actors: [{ character: 'a', expression: 'vui', position: 'left' as const, go: 'center' as const }, { character: 'b', expression: 'vui', position: 'right' as const, ...(i === 2 && reacts && { reacts }) }] })) }]).some((x) => x.kind === 'deaf')
    expect([check(), check([{ lineId: 'l2', kind: 'gat' }])]).toEqual([true, false])
  })
})

describe('dấu hình sống động của tập', () => {
  let kit: EpisodeKit
  beforeEach(async () => { kit = await startApprovedKit() })
  afterEach(() => kit.close())
  const put = async () => { const beat = (await kit.script.get(kit.slug))!.beats[0]!; await kit.board.propose(kit.slug, beat.id, [scene(beat.lines.map((l) => l.id))]); return beat }
  const people = (t: Timeline) => t.scenes.flatMap((s) => s.clips.filter((c) => c.track === 'actor'))

  test('dựng lần đầu thì có; tập đã dựng từ trước thì không tự có, kể cả khi thêm cảnh', async () => {
    await put()
    const { timeline } = await kit.timeline.build(kit.slug)
    expect(timeline.lively).toBe(true)
    expect(people(timeline).every((c) => c.alive)).toBe(true)
    const off = await kit.timeline.setLively(kit.slug, false, timeline.rev)
    expect(off.timeline.lively).toBeUndefined()
    expect(people(off.timeline).some((c) => c.alive)).toBe(false)
    await put()
    expect((await kit.timeline.build(kit.slug)).timeline.lively).toBeUndefined()
    // Hoàn tác thì có lại, ở mọi cảnh.
    const back = await kit.timeline.undo(kit.slug, (await kit.timeline.get(kit.slug))!.timeline.rev)
    expect(back.timeline.lively).toBe(true)
    expect(people(back.timeline).every((c) => c.alive)).toBe(true)
  })
})
