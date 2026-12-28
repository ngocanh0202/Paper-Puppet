import { describe, expect, test } from 'vitest'
import { duplicateClip, fighters, latestView, moveClip, placeClip, previewEdit, removeClip, saveEdit, snap, splitClip, trimClip } from '../src/web/video/edits.ts'
import { effectAt } from '../src/shared/draw.ts'
import { soundKey } from '../src/shared/mix.ts'
import { ClipPatchSchema, FRAME, clipEnd, type Clip, type ClipPatch, type Timeline, type Track } from '../src/shared/timeline.ts'

const clip = (id: string, track: Track, start: number, duration: number, extra: Partial<Clip> = {}): Clip =>
  ({ id, track, start, duration, effects: [], auto: true, locked: [], kept: [], ...extra })
const scene = (id: string, clips: Clip[]) => ({ id, beatId: 'b', tail: 0, clips, removed: [], locked: [], kept: [] })
const cut = (): Timeline => ({ rev: 3, basis: '', pause: 0.4, scenes: [
  scene('s1', [
    clip('v', 'voice', 0, 5, { ref: 'l1', offset: 0.5 }), clip('c', 'caption', 0, 5, { ref: 'l1', text: 'Chào' }),
    clip('a', 'actor', 0, 5, { ref: 'vua', place: { x: 0.5, y: 0.9, scale: 0.7, rotate: 0, flip: false }, effects: [
      { name: 'slide-left', start: 0, duration: 0.4 }, { name: 'shake', start: 1, duration: 3 }, { name: 'tilt', start: 3, duration: 1 }, { name: 'zoom-in', start: 0, duration: 0 }, { name: 'fade-out', start: 4, duration: 1 }] }),
  ]),
  scene('s2', [clip('v2', 'voice', 0, 4, { ref: 'l2' }), clip('m', 'sound', 1, 2, { ref: 'trong', auto: false, volume: 0.3 })]),
] })
const after = (patches: ClipPatch[], t = cut()) => previewEdit(t, patches).scenes.flatMap((s) => s.clips)
const only = (patches: ClipPatch[], id: string) => after(patches).find((c) => c.id === id)!

describe('cắt đôi', () => {
  test('cắt đôi khối ở giây 2: hai khối liền nhau, tổng độ dài không đổi, hiệu ứng nằm đúng nửa của nó', () => {
    const [first, second] = after(splitClip(cut(), 'a', 2)).filter((c) => c.track === 'actor') as [Clip, Clip]
    expect([first.start, first.duration, second.start, second.duration]).toEqual([0, 2, 2, 3])
    expect(second).toMatchObject({ ref: 'vua', place: { x: 0.5 }, auto: false })
    expect(first.effects).toEqual([{ name: 'slide-left', start: 0, duration: 0.4 }, { name: 'shake', start: 1, duration: 1 }, { name: 'zoom-in', start: 0, duration: 0 }])
    expect(second.effects).toEqual([{ name: 'shake', start: 0, duration: 2 }, { name: 'tilt', start: 1, duration: 1 }, { name: 'zoom-in', start: 0, duration: 0 }, { name: 'fade-out', start: 2, duration: 1 }])
  })
  test('cắt giọng: nửa sau đọc tiếp đúng chỗ, đứng ngay sau nửa đầu', () => {
    const patches = splitClip(cut(), 'v', 2)
    expect(patches[1]).toMatchObject({ after: 'v', set: { offset: 2.5, start: 2, duration: 3, ref: 'l1' } })
    expect(after(patches).map((c) => c.track).slice(0, 2)).toEqual(['voice', 'voice'])
  })
  test('cắt ngay mép hoặc ngoài khối thì báo, không tạo khối rỗng', () => {
    for (const at of [0, 5, 7]) expect(() => splitClip(cut(), 'a', at)).toThrow('đầu phát')
  })
})

describe('đổi độ dài và dời', () => {
  test('kéo mép trái không làm độ dài dưới 1 khung và không đổi điểm kết thúc', () => {
    for (const to of [-3, 1, 4.99, 9]) {
      const c = only(trimClip(cut(), 'a', 'start', to), 'a')
      expect(clipEnd(c)).toBeCloseTo(5)
      expect(c.duration).toBeGreaterThanOrEqual(FRAME - 1e-9)
      expect(c.start).toBeGreaterThanOrEqual(0)
    }
  })
  test('kéo mép trái của giọng: bỏ phần đầu của tiếng, không kéo quá đầu file', () => {
    expect(only(trimClip(cut(), 'v', 'start', 1), 'v')).toMatchObject({ start: 1, duration: 4, offset: 1.5 })
    const t = cut()
    t.scenes[0]!.clips[0]!.start = 2
    expect(after(trimClip(t, 'v', 'start', 0), t).find((c) => c.id === 'v')).toMatchObject({ start: 1.5, offset: 0 })
  })
  test('kéo mép phải của tiếng không dài quá file', () => {
    expect(only(trimClip(cut(), 'v', 'end', 9, 6), 'v').duration).toBeCloseTo(5.5)
    expect(only(trimClip(cut(), 'c', 'end', -1), 'c').duration).toBeCloseTo(FRAME)
  })
  test('dời: hình không tràn ra khỏi cảnh, không bắt đầu trước cảnh', () => {
    expect(only(moveClip(cut(), 'c', 2), 'c')).toMatchObject({ start: 2, duration: 3 })
    expect(only(moveClip(cut(), 'a', -4), 'a').start).toBe(0)
  })
  test('khối tự thêm kéo được sang cảnh khác, khối do máy dựng thì không', () => {
    const moved = after(moveClip(cut(), 'm', -2)).filter((c) => c.track === 'sound')
    expect(moved).toHaveLength(1)
    expect(previewEdit(cut(), moveClip(cut(), 'm', -2)).scenes[0]!.clips.at(-1)).toMatchObject({ start: 3, ref: 'trong', volume: 0.3 })
    expect(moveClip(cut(), 'v2', -1)[0]).toMatchObject({ sceneId: 's2', set: { start: 0 } })
  })
})

test('cắt đôi hình phủ hết cảnh rồi cảnh dài ra: nửa sau vẫn tới cuối cảnh; tự đặt độ dài thì thôi', () => {
  const t = previewEdit(cut(), splitClip(cut(), 'a', 2))
  const tail = t.scenes[0]!.clips.find((c) => c.track === 'actor' && !c.auto)!
  t.scenes[0]!.clips.find((c) => c.id === 'v')!.duration = 9
  const longer = previewEdit(t, [{ sceneId: 's1', tail: 0 }]).scenes[0]!.clips.find((c) => c.id === tail.id)!
  expect(clipEnd(longer)).toBeCloseTo(9)
  const set = previewEdit(t, [{ sceneId: 's1', id: tail.id, set: { duration: 1 } }]).scenes[0]!.clips.find((c) => c.id === tail.id)!
  expect(set.duration).toBe(1)
})

test('thêm mờ dần hoặc đổi âm lượng thì phần xem thử biết là tiếng đã đổi', () => {
  const files = { voices: {}, sounds: { trong: 'trong.wav' } }
  const key = (set: Partial<Clip>) => soundKey(previewEdit(cut(), [{ sceneId: 's2', id: 'm', set }]), files)
  expect(key({})).toBe(soundKey(cut(), files))
  expect(key({ effects: [{ name: 'fade-in', start: 0, duration: 0.2 }] })).not.toBe(key({}))
  expect(key({ volume: 0.5 })).not.toBe(key({}))
})

test('hít vào mép gần nhất trong 8 px, xa hơn thì không', () => {
  expect(snap(2.07, [0, 2, 2.1], 100)).toBe(2.1)
  expect(snap(2.09, [2], 100)).toBe(2.09)
  expect(snap(2.5, [2], 10)).toBe(2)
})

test('nhân bản: tiếng nối phía sau, hình thì nằm cạnh; xóa thì mất', () => {
  expect(duplicateClip(cut(), 'm')[0]).toMatchObject({ after: 'm', track: 'sound', set: { start: 3, duration: 2, ref: 'trong' } })
  expect(duplicateClip(cut(), 'a')[0]).toMatchObject({ set: { start: 0, place: { x: 0.58 } } })
  expect(after(removeClip(cut(), 'a')).some((c) => c.id === 'a')).toBe(false)
})

test('chỉnh ở khung dọc chỉ đổi khung dọc', () => {
  const c = only(placeClip(cut(), 'a', { x: 0.3 }, true), 'a')
  expect(c).toMatchObject({ tall: { x: 0.3 }, place: { x: 0.5 } })
  expect(only(placeClip(cut(), 'a', { x: 0.3 }, false), 'a')).toMatchObject({ place: { x: 0.3, scale: 0.7 } })
})

describe('lưu', () => {
  const conflict = Object.assign(new Error('cũ'), { status: 409 })
  test('xung đột 409: áp lại lên bản mới khi khối còn', async () => {
    const fresh = { ...cut(), rev: 4 }
    fresh.scenes[0]!.clips[2]!.place!.y = 0.4
    const sent: [ClipPatch[], number][] = []
    const send = async (patches: ClipPatch[], rev: number) => { sent.push([patches, rev]); if (rev === 3) throw conflict; return 'xong' }
    expect(await saveEdit((t) => placeClip(t, 'a', { x: 0.3 }, false), cut(), { send, reload: async () => fresh })).toBe('xong')
    expect(sent.map(([, rev]) => rev)).toEqual([3, 4])
    // Chỗ agent vừa đổi vẫn còn.
    expect(sent[1]![0][0]!.set!.place).toMatchObject({ x: 0.3, y: 0.4 })
  })
  test('báo khi khối đã mất; lỗi khác thì ném nguyên', async () => {
    const gone = { ...cut(), rev: 4, scenes: [cut().scenes[1]!] }
    const send = async () => { throw conflict }
    await expect(saveEdit((t) => removeClip(t, 'a'), cut(), { send, reload: async () => gone })).rejects.toThrow('không còn')
    await expect(saveEdit((t) => removeClip(t, 'a'), cut(), { send: async () => { throw new Error('mạng') }, reload: async () => gone })).rejects.toThrow('mạng')
  })
})

test('câu trả lời cũ về muộn không đè bản mới; không có gì mới thì giữ nguyên đối tượng', () => {
  const view = (rev: number, stale = false) => ({ timeline: { ...cut(), rev }, stale, overlaps: [], unplaced: 0, seconds: 9, canUndo: true, canRedo: false })
  const now = view(5)
  expect(latestView(now, view(4))).toBe(now)
  expect(latestView(now, view(5))).toBe(now)
  expect(latestView(now, view(5, true)).stale).toBe(true)
  expect(latestView(now, view(6)).timeline.rev).toBe(6)
  expect(latestView(null, now)).toBe(now)
})

test('cắt đôi lúc đang nghiêng người: hai nửa nối liền, không bật thẳng dậy ở chỗ cắt', () => {
  for (const duration of [2, 0]) {
    const lean = [{ name: 'lean-right' as const, start: 1, duration }]
    const t: Timeline = { rev: 1, basis: '', pause: 0.4, scenes: [{ id: 's', beatId: 'b', tail: 0.3, removed: [], locked: [], kept: [], clips: [
      { id: 'a', track: 'actor', ref: 'vua', start: 0, duration: 5, effects: lean, auto: true, locked: [], kept: [] },
      { id: 'v', track: 'voice', ref: 'x', start: 0, duration: 4.7, effects: [], auto: true, locked: [], kept: [] },
    ] }] }
    const [first, second] = splitClip(t, 'a', 1.8)
    expect(effectAt(first!.set!.effects!, 1.79, 1.8).rotate).toBeCloseTo(effectAt(lean, 1.79, 5).rotate)
    for (const at of [0.01, 0.9, 1.1, 2]) expect(effectAt(second!.set!.effects!, at, 3.2).rotate).toBeCloseTo(effectAt(lean, 1.8 + at, 5).rotate)
    expect(ClipPatchSchema.safeParse(second).success).toBe(true)
  }
})

describe('người ở trên đồ vật và đánh nhau', () => {
  const place = (x: number) => ({ x, y: 0.95, scale: 0.5, rotate: 0, flip: false })
  const stage = (): Timeline => ({ ...cut(), scenes: [scene('s1', [
    clip('ngua', 'prop', 0, 5, { ref: 'ngựa sắt', place: place(0.3) }), clip('g', 'actor', 0, 5, { ref: 'giong', place: place(0.3), on: { prop: 'ngựa sắt' } }), clip('t', 'actor', 0, 5, { ref: 'giac', place: place(0.7) }),
  ])] })
  test('kéo người cưỡi thì đồ vật đi theo', () => {
    const [patch, ...rest] = placeClip(stage(), 'g', { x: 0.45 }, false, place(0.3))
    expect(rest).toEqual([])
    expect(patch).toMatchObject({ id: 'ngua' })
    expect((patch as { set: Partial<Clip> }).set.place!.x).toBeCloseTo(0.45)
  })
  test('thêm đòn đánh thì chọn sẵn hai người khác nhau', () => {
    const { who, foe } = fighters(stage().scenes[0]!)
    expect(new Set([who, foe])).toEqual(new Set(['giong', 'giac']))
  })
})
