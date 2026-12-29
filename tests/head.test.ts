import { describe, expect, test } from 'vitest'
import { facingAt, posesOf, puppetKey } from '../src/shared/layout.ts'
import { arrange, type Clip, type TimelineScene } from '../src/shared/timeline.ts'

const clip = (id: string, track: Clip['track'], extra: Partial<Clip> = {}): Clip => ({ id, track, start: 0, duration: 4, effects: [], auto: true, locked: [], kept: [], ref: id, ...extra })
const at = (x: number) => ({ x, y: 0.95, scale: 0.5, rotate: 0, flip: false })
const actor = (id: string, x: number, face?: 'trai' | 'phai', extra: Partial<Clip> = {}) => clip(id, 'actor', { expression: 'so', place: at(x), attends: {}, ...(face && { turn: 'chech', face }), ...extra })
const say = (id: string, speaker: string) => [clip(id, 'voice', { speaker, duration: 1 }), clip(`c-${id}`, 'caption', { ref: id, text: id, ...(speaker !== 'ke' && { speaker }) })]
const scene = (...clips: Clip[]): TimelineScene => ({ id: 's', beatId: 'b', tail: 0, framed: true, clips, removed: [], locked: [], kept: [] })
const heads = (s: TimelineScene, id: string, pause = 0.4) => arrange(s, pause).clips.find((c) => c.id === id)!.faces

describe('quay riêng cái đầu', () => {
  test('đầu lật sang bên kia, thân giữ nguyên hướng và không bị bóp mỏng', () => {
    const c = actor('a', 0.5, 'phai', { faces: [{ start: 1, turn: 'chech', face: 'trai', head: true }] })
    expect(facingAt(c, 0.5)).toEqual({ turn: 'chech', face: 'phai', spin: 1 })
    expect(facingAt(c, 1)).toMatchObject({ turn: 'chech', face: 'phai', spin: 1, head: { turn: 'chech', face: 'trai' } })
    expect(facingAt(c, 1).head!.spin).toBeLessThan(0.1)
    expect(facingAt(c, 3)).toMatchObject({ face: 'phai', head: { face: 'trai', spin: 1 } })
  })
  test('sau đó cả người quay thì đầu theo thân', () => {
    const c = actor('a', 0.5, 'phai', { faces: [{ start: 1, turn: 'chech', face: 'trai', head: true }, { start: 2, turn: 'chech', face: 'trai' }] })
    expect(facingAt(c, 3)).toEqual({ turn: 'chech', face: 'trai', spin: 1 })
  })
  test('cần bộ rối của cả hai hướng', () => {
    const c = actor('a', 0.5, undefined, { faces: [{ start: 1, turn: 'chech', face: 'trai', head: true }] })
    expect(posesOf(c).map(puppetKey)).toEqual(['puppet:a:so', 'puppet:a:so@chech'])
  })
  test('đang quay lưng thì không quay riêng đầu', () => {
    expect(facingAt(actor('a', 0.5, undefined, { turn: 'quay-lung', faces: [{ start: 1, turn: 'chech', face: 'trai', head: true }] }), 3).head).toBeUndefined()
  })
})

describe('đầu tự quay theo người đang nói', () => {
  test('người đứng giữa quay sang người vừa cất lời, người đã nhìn đúng phía thì yên', () => {
    const s = scene(actor('a', 0.2, 'phai'), actor('b', 0.5, 'phai'), actor('c', 0.8, 'trai'), ...say('1', 'c'), ...say('2', 'a'))
    expect(heads(s, 'b')).toEqual([{ start: expect.closeTo(1.4 + 0.19), turn: 'chech', face: 'trai', head: true }])
    expect(heads(s, 'c')).toBeUndefined()
  })
  test('câu đầu cảnh vẫn là người nói của cảnh trước thì đầu đã quay sẵn, không lật lại', () => {
    const s = scene(actor('a', 0.2, 'phai'), actor('b', 0.5, 'phai', { attends: { last: 'a' } }), actor('c', 0.8, 'trai'), ...say('1', 'a'))
    expect(heads(s, 'b')).toEqual([{ start: 0, turn: 'chech', face: 'trai', head: true }])
  })
  test('nhân vật của kênh nhìn người đang nói, tới lời kể thì quay ra khán giả', () => {
    const teller = [...say('2', 'ke')]
    teller[0]!.speaker = 'host'
    const s = scene(actor('host', 0.2), actor('b', 0.8, 'trai'), ...say('1', 'b'), ...teller)
    expect(heads(s, 'host')!.map((f) => [f.turn, f.face, f.head])).toEqual([['chech', 'phai', true], ['thang', undefined, true]])
  })
  test('cảnh đặt sẵn thì theo cảnh; danh sách trống là đầu đứng yên', () => {
    const cast = (attends: Clip['attends']) => scene(actor('a', 0.2, 'phai'), actor('b', 0.5, 'phai', { attends }), actor('c', 0.8, 'trai'), ...say('1', 'a'))
    expect(heads(cast({ heads: [] }), 'b')).toBeUndefined()
    expect(heads(cast({ heads: [{ lineId: '1', look: 'thang' }] }), 'b')).toEqual([{ start: expect.closeTo(0.12), turn: 'thang', head: true }])
  })
  test('nằm, ngã, hoặc khối của bản dựng cũ thì không tự quay', () => {
    const s = (extra: Partial<Clip>) => scene(actor('a', 0.2, 'phai'), actor('b', 0.5, 'phai', extra), actor('c', 0.8, 'trai'), ...say('1', 'a'))
    expect(heads(s({ posing: 'nga' }), 'b')).toBeUndefined()
    expect(heads(s({ attends: undefined }), 'b')).toBeUndefined()
  })
})
