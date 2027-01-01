import { afterEach, beforeEach, expect, test } from 'vitest'
import { mapScript } from '../src/server/transfer/names.ts'
import { lostPeople } from '../src/shared/watch.ts'
import { personOf } from '../src/shared/cast.ts'
import { scene, startApprovedKit, type EpisodeKit } from './episodeKit.ts'
import { CHANNEL } from './kit.ts'

let kit: EpisodeKit
let ids: string[]
beforeEach(async () => {
  kit = await startApprovedKit()
  ids = (await script()).beats.map((b) => b.id)
})
afterEach(() => kit.close())
const script = async () => (await kit.script.get(kit.slug))!
const lineIds = async (beat = 0) => (await script()).beats[beat]!.lines.map((l) => l.id)
const armed = { name: 'Lính Nam Hán Cầm Giáo', of: 'linh-nam-han' }
const ARMED = 'linh-nam-han-cam-giao'
const addVersion = () => kit.script.addCast(kit.slug, [armed])
const as = (character: string) => ({ actors: [{ character, expression: 'so', position: 'left' as const }] })

test('khai một bản khác của nhân vật; gỡ ra được', async () => {
  expect((await addVersion()).cast.find((c) => c.slug === ARMED)).toMatchObject({ of: 'linh-nam-han' })
  expect((await kit.script.addCast(kit.slug, [{ name: armed.name, of: null }])).cast.find((c) => c.slug === ARMED)!.of).toBeUndefined()
})

test('bản khai sai thì bị từ chối và không ghi gì', async () => {
  const before = (await script()).cast
  const add = (c: { name: string; of: string }) => kit.script.addCast(kit.slug, [c])
  await expect(add({ name: 'Ai Đó', of: 'khong-co' })).rejects.toThrow('khong-co')
  await expect(add({ name: 'Ai Đó', of: 'ai-do' })).rejects.toThrow('chính họ')
  await expect(add({ name: 'Ai Đó', of: 'nguoi-dan-chuyen' })).rejects.toThrow('người dẫn chuyện')
  // Đang có lời ghi tên mình thì không thể chỉ là một bản hình.
  await expect(add({ name: 'Lính Nam Hán', of: (await kit.script.addCast(kit.slug, [{ name: 'Vua' }])).cast.at(-1)!.slug })).rejects.toThrow('đang có lời')
  await addVersion()
  await expect(add({ name: 'Bản Của Bản', of: ARMED })).rejects.toThrow('linh-nam-han')
  expect((await script()).cast.map((c) => c.slug)).toEqual([...before.map((c) => c.slug), 'vua', ARMED])
})

test('lời phải ghi người gốc; gửi cách diễn ghi tên bản thì app tự đổi về người gốc', async () => {
  await addVersion()
  const s = await script()
  const [first, second] = s.beats[0]!.lines
  await expect(kit.script.editLines(kit.slug, ids[0]!, [first!, { ...second!, speaker: ARMED }], s.rev)).rejects.toThrow('linh-nam-han')
  const sent = await kit.script.propose(kit.slug, ids[0]!, { stagings: [{ situation: 'a', conflict: 'b', punchline: 'c', lines: [{ kind: 'dialogue', speaker: ARMED, text: 'Ơ.', invented: true }] }] })
  expect(sent.beats[0]!.stagings.at(-1)!.lines[0]!.speaker).toBe('linh-nam-han')
})

test('cảnh dùng bản khác: bản đó nói, phụ đề vẫn tên người gốc, camera và hiệu ứng tìm ra người nói', async () => {
  await addVersion()
  const [a, b] = (await lineIds()) as [string, string]
  await kit.board.propose(kit.slug, ids[0]!, [scene([a, b], { ...as(ARMED), cuts: [{ lineId: b, size: 'can' }], fx: [{ name: 'cham-hoi', lineId: b }] })])
  const { clips } = (await kit.timeline.build(kit.slug)).timeline.scenes[0]!
  expect(clips.find((c) => c.track === 'voice' && c.ref === b)!.speaker).toBe(ARMED)
  expect(clips.find((c) => c.track === 'caption' && c.ref === b)!.speaker).toBe('linh-nam-han')
  expect(clips.find((c) => c.track === 'camera' && c.anchor?.lineId === b)!.who).toBe(ARMED)
  expect(clips.find((c) => c.track === 'fx')!.who).toBe(ARMED)
})

test('đổi bản giữa hai cảnh: không trượt vào lại, không báo bỗng biến mất; cao bằng người gốc', async () => {
  await addVersion()
  const version = await kit.characters.create(CHANNEL, { name: armed.name, description: 'a soldier' }).catch(() => null)
  const [a, b] = (await lineIds()) as [string, string]
  await kit.board.propose(kit.slug, ids[0]!, [scene([a], as('linh-nam-han')), scene([b], as(ARMED))])
  const { timeline } = await kit.timeline.build(kit.slug)
  const actor = (i: number) => timeline.scenes[i]!.clips.find((c) => c.track === 'actor')!
  expect(actor(0).effects.some((e) => e.name.startsWith('slide'))).toBe(true)
  expect(actor(1).effects.some((e) => e.name.startsWith('slide'))).toBe(false)
  expect(actor(1).place!.scale).toBeCloseTo(actor(0).place!.scale)
  expect(lostPeople(timeline, personOf((await script()).cast))).toEqual([])
  expect(version).toBeNull() // kênh chưa chốt style nên chưa tạo hình được; cỡ vẫn phải đúng
})

test('nhân vật của kênh mặc bản khác thì vẫn là người kể', async () => {
  const host = (await kit.profiles.get(CHANNEL)).host!
  const cast = (await kit.script.addCast(kit.slug, [{ name: 'Lính Quèn Đội Mũ', of: host.slug! }])).cast
  expect(cast.at(-1)!.of).toBe(host.slug)
  const lines = await lineIds()
  await kit.board.propose(kit.slug, ids[0]!, [scene(lines, as('linh-quen-doi-mu'))])
  const { clips } = (await kit.timeline.build(kit.slug)).timeline.scenes[0]!
  expect(clips.find((c) => c.track === 'voice' && c.ref === lines[0])!.speaker).toBe('linh-quen-doi-mu')
})

test('gói chia sẻ đổi tên người gốc thì bản cũng trỏ theo', async () => {
  await addVersion()
  const same = (x: string) => x
  const mapped = mapScript({ ...(await script()) }, { character: (s) => (s === 'linh-nam-han' ? 'linh-nam-han-2' : s), background: same, prop: same, sound: same, turn: same, gesture: same })
  expect(mapped.cast.find((c) => c.slug === ARMED)!.of).toBe('linh-nam-han-2')
})

test('nhân vật của kênh phải là người gốc, không làm bản khác của ai', async () => {
  const host = (await script()).host
  expect(host).toBeTruthy()
  const member = (await script()).cast.find((c) => c.slug === host)!
  await expect(kit.script.addCast(kit.slug, [{ slug: member.slug, name: member.name, of: 'linh-nam-han' }])).rejects.toThrow('nhân vật của kênh')
})

test('tập chỉ dùng bản khác vẫn tính là tập có người gốc, để hỏi trước khi đổi cỡ', async () => {
  await addVersion()
  await kit.board.propose(kit.slug, ids[0]!, [scene(await lineIds(), as(ARMED))])
  await kit.timeline.build(kit.slug)
  expect(await kit.timeline.using('actor', 'linh-nam-han')).toEqual([kit.slug])
})
