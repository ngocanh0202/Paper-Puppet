import { expect, test } from 'vitest'
import { GESTURES, poseArms, type GestureUse } from '../src/shared/paper/gesture.ts'
import { MANNEQUIN } from '../src/shared/paper/look.ts'
import { personLayers } from '../src/shared/paper/person.ts'
import { gestureOf } from '../src/shared/puppet.ts'
import { ClipPatchSchema, TimelineSchema, arrange, forShort, type Clip } from '../src/shared/timeline.ts'
import { saveOver } from '../src/web/paper/keep.ts'
import { duplicateClip, previewEdit, splitClip, trimClip } from '../src/web/video/edits.ts'

const piece = (track: Clip['track'], extra: Partial<Clip>): Clip => ({ id: `${track}${extra.ref}`, track, start: 0, duration: 2, effects: [], auto: true, locked: [], kept: [], ...extra })
const cutOf = (clips: Clip[]) => ({ rev: 1, basis: '', pause: 0, scenes: [{ id: 's', beatId: 'b', tail: 0, removed: [], locked: [], kept: [], clips }] })

test('người có cử chỉ do cảnh chọn vẫn cắt đôi, nhân bản được; người đứng yên tay thì cả hai nửa đứng yên', () => {
  for (const id of ['vay', 'khong']) {
    const t = cutOf([piece('voice', { ref: 'a', speaker: 'x', duration: 4 }), piece('actor', { ref: 'x', duration: 4, acting: { id, loop: false } })])
    const ready = { ...t, scenes: t.scenes.map((s) => arrange(s, 0)) }
    for (const patches of [splitClip(ready, 'actorx', 2), duplicateClip(ready, 'actorx')]) {
      for (const p of patches) expect(ClipPatchSchema.safeParse(p).error).toBeUndefined()
      const actors = previewEdit(ready, patches).scenes[0]!.clips.filter((c) => c.track === 'actor')
      expect(actors).toHaveLength(2)
      if (id === 'khong') expect(actors.flatMap((c) => c.gestures ?? [])).toEqual([])
    }
  }
})

test('một người nói cả trăm câu trong một cảnh thì timeline vẫn đọc lại được, và sửa cử chỉ vẫn gửi được', () => {
  const lines = Array.from({ length: 100 }, (_, i) => piece('voice', { id: `v${i}`, ref: `l${i}`, speaker: 'x', duration: 1 }))
  const scene = arrange(cutOf([...lines, piece('actor', { ref: 'x' })]).scenes[0]!, 0)
  const gestures = scene.clips.at(-1)!.gestures!
  expect(gestures).toHaveLength(100)
  expect(TimelineSchema.safeParse({ rev: 1, basis: '', pause: 0, scenes: [scene] }).error).toBeUndefined()
  expect(ClipPatchSchema.safeParse({ sceneId: 's', id: 'actorx', set: { gestures: [...gestures, { id: 'vay', start: 0, duration: 0 }] } }).error).toBeUndefined()
  expect(ClipPatchSchema.safeParse({ sceneId: 's', id: 'actorx', set: { gestures: Array(1000).fill(gestures[0]) } }).success).toBe(false)
})

test('short: cử chỉ làm một lần thì giữ nguyên nhịp, hoặc mất theo câu bị bỏ', () => {
  const t = cutOf([piece('voice', { ref: 'a' }), piece('voice', { ref: 'b', start: 2 }), piece('voice', { ref: 'c', start: 4 }), piece('actor', { ref: 'x', duration: 6, gestures: [
    { id: 'vay', start: 1.8, duration: 3.5 }, { id: 'chi-tay', start: 2.5, duration: 0 }, { id: 'vo', start: 2.2, duration: 0 }, { id: 'vo', start: 1, duration: 2 }] })])
  const left = forShort(t, ['a', 'c']).scenes[0]!.clips.find((c) => c.track === 'actor')!.gestures!
  expect(left.map((g) => [g.id, Math.round(g.start * 10) / 10, g.duration])).toEqual([['vay', 1.8, 3.5], ['vo', 2, 0], ['vo', 1, 1]])
})

test('cắt đôi cử chỉ lặp tới hết khối: tay không khựng ở chỗ cắt', () => {
  const own = { 'gesture-lac': { ...GESTURES.vo!.gesture } }
  const body = personLayers(MANNEQUIN).rig().body
  for (const id of ['vo', 'gesture-lac']) {
    const t = cutOf([piece('actor', { ref: 'x', duration: 6, gestures: [{ id, start: 0, duration: 0 }] })])
    const [first, second] = splitClip(t, 'actorx', 2, own)
    const pose = (gestures: GestureUse[], at: number, seconds: number) => poseArms(body, gestures, gestureOf(own), at, seconds)[1].shoulder
    for (const at of [1.95, 2.05]) {
      const whole = pose([{ id, start: 0, duration: 0 }], at, 6)
      expect(at < 2 ? pose(first!.set!.gestures!, at, 2) : pose(second!.set!.gestures!, at - 2, 4)).toBeCloseTo(whole, 3)
    }
  }
})

test('kéo mép đầu của khối đã chỉnh cử chỉ thì cử chỉ vẫn đúng chỗ trong lời; khối tự động thì không bị khóa', () => {
  const t = cutOf([piece('actor', { ref: 'x', duration: 6, auto: false, locked: ['gestures'], gestures: [{ id: 'vay', start: 3, duration: 0 }] })])
  expect(trimClip(t, 'actorx', 'start', 1)[0]!.set).toMatchObject({ start: 1, gestures: [{ id: 'vay', start: 2, duration: 0 }] })
  const auto = cutOf([piece('actor', { ref: 'x', duration: 6, gestures: [{ id: 'noi', start: 3, duration: 1 }] })])
  expect(trimClip(auto, 'actorx', 'start', 1)[0]!.set).not.toHaveProperty('gestures')
})

test('đang sửa mà danh sách đổi chỗ khác thì vẫn lưu được; chính nó bị sửa thì báo trước khi ghi đè', async () => {
  const mine = { name: 'A', frames: 1 }
  let now = { rev: 7, all: [{ id: 'a', name: 'A', frames: 1, status: 'approved' }] }
  const sent: number[] = []
  const io = { view: async () => now, find: (v: typeof now) => v.all.find((g) => g.id === 'a'), send: async (rev: number) => { sent.push(rev); return now } }
  await saveOver(mine, io)
  expect(sent).toEqual([7])
  now = { rev: 9, all: [{ id: 'a', name: 'A', frames: 2, status: 'approved' }] }
  await expect(saveOver(mine, io)).rejects.toThrow('vừa được sửa ở chỗ khác')
  expect(sent).toEqual([7])
  // Bấm lưu lần nữa là đã biết và muốn ghi đè.
  await saveOver(mine, io)
  expect(sent).toEqual([7, 9])
})
