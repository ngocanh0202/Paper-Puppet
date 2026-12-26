import { expect, test } from 'vitest'
import { HEADS } from '../src/shared/paper/head.ts'
import { PERSON_PARTS, personLayers, personSvg, randomPerson, readPerson, type PersonPart } from '../src/shared/paper/person.ts'
import { MANNEQUIN } from '../src/shared/paper/look.ts'
import { TURNS, readTurn, slideOf } from '../src/shared/paper/turn.ts'
import { turnedLayers } from '../src/shared/paper/turned.ts'
import type { Owns } from '../src/shared/paper/own.ts'

const { turn } = TURNS.chech!
const whole = (q = MANNEQUIN, t = turn, mood = 'tinh-bo') => { const v = turnedLayers(q, t); return { ...v, all: v.under + v.face(mood, 'open') + v.over + v.brows(mood) } }
const xs = (s: string) => [...s.matchAll(/[ML](-?[\d.]+) -?[\d.]+/g)].map((m) => Number(m[1]))
const middle = (s: string) => { const v = xs(s); return v.reduce((a, b) => a + b, 0) / v.length }

test('không có góc nào làm mặt bị gấp nếp, kể cả đầu hẹp', () => {
  for (const { w } of Object.values(HEADS)) for (const angle of [10, 30, 45]) {
    const slide = slideOf(angle, w + 12, 56)
    for (let dx = -w; dx < w; dx += 4) expect(slide(dx + 4), `${w} ${angle} ${dx}`).toBeGreaterThan(slide(dx))
  }
})

test('quay phải thì mắt mũi miệng dồn sang phải; quay nhiều dồn nhiều hơn', () => {
  const at = (angle: number) => middle(turnedLayers(MANNEQUIN, { angle }).face('ngac-nhien', 'open'))
  expect(at(20)).toBeGreaterThan(420)
  expect(at(42)).toBeGreaterThan(at(20) + 15)
})

test('mọi món có sẵn đều quay được, không sinh số hỏng, vẫn đủ nét mặt', () => {
  const base = randomPerson(5)
  for (const part of Object.keys(PERSON_PARTS) as PersonPart[]) {
    for (const id of Object.keys(PERSON_PARTS[part].of)) expect(whole({ ...base, [part]: id }).all, `${part} ${id}`).not.toMatch(/NaN|undefined|Infinity/)
  }
  const { face, under } = whole()
  expect(face('vui', 'open')).not.toBe(face('tuc', 'open'))
  expect(face('vui', 'open')).not.toBe(face('vui', 'closed'))
  expect(turnedLayers(MANNEQUIN, turn).under).toBe(under)
})

test('xê dịch một phần thì chỉ phần đó đổi', () => {
  const moved = turnedLayers(MANNEQUIN, { ...turn, move: { mieng: [0, 30] } })
  const plain = turnedLayers(MANNEQUIN, turn)
  expect(moved.under).toBe(plain.under)
  expect(moved.over).toBe(plain.over)
  expect(moved.brows('vui')).toBe(plain.brows('vui'))
  expect(moved.face('vui', 'open')).not.toBe(plain.face('vui', 'open'))
  expect(turnedLayers(MANNEQUIN, { ...turn, move: { mat: [20, 0] } }).brows('vui')).not.toBe(plain.brows('vui'))
})

test('khung mặt trùm hết phần mặt thay đổi, dù kéo xa', () => {
  const v = turnedLayers(MANNEQUIN, { angle: 45, move: { mat: [60, -60], mieng: [-60, 60] } })
  const { x, y, w, h } = v.faceArea
  for (const [, px, py] of (v.face('so', 'open') + v.brows('so')).matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)) {
    expect(Number(px)).toBeGreaterThan(x); expect(Number(px)).toBeLessThan(x + w)
    expect(Number(py)).toBeGreaterThan(y); expect(Number(py)).toBeLessThan(y + h)
  }
})

test('kiểu quay sai thì báo rõ', () => {
  expect(readTurn({ angle: 30, move: { mui: [5, 0], tai: [0, 0] } })).toEqual({ angle: 30, move: { mui: [5, 0] } })
  expect(() => readTurn({ angle: 80 })).toThrow(/từ 10 đến 45/)
  expect(() => readTurn({ angle: 30, move: { chan: [1, 1] } })).toThrow(/chan.*mat, mui/)
  expect(() => readTurn({ angle: 30, move: { mat: [300, 0] } })).toThrow(/60/)
})

test('món của tôi có hình nhìn từ bên thì lấy hình đó, không thì uốn từ hình thẳng; nhìn thẳng không đổi', () => {
  const art = { kind: 'hat', name: 'Mũ', svg: '<circle cx="420" cy="250" r="90" fill="#123456"/>', colors: ['#4b4f5c', '#c43a3c'], box: [330, 160, 180, 180] }
  const wear = (more: object) => readPerson({ hat: 'my-mu', own: { 'my-mu': { ...art, ...more } } as unknown as Owns }, MANNEQUIN)
  const side = '<rect x="400" y="200" width="99" height="80" fill="#654321"/>'
  expect(whole(wear({})).all).toContain('#123456')
  const sided = whole(wear({ side })).all
  expect(sided).toContain('width="99"')
  expect(sided).not.toContain('#123456')
  expect(personSvg(wear({ side }), 200, 292)).toBe(personSvg(wear({}), 200, 292))
  expect(personLayers(wear({ side })).under).toBe(personLayers(wear({})).under)
})
