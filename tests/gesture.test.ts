import { expect, test } from 'vitest'
import { createCanvas } from '@napi-rs/canvas'
import { drawPuppet, puppetParts, type Puppet } from '../src/shared/puppet.ts'
import { GESTURES, TALK, flipElbow, framePose, handAt, keyFrom, poseArms, readGesture, reach, restPose, type Gesture, type RigBody } from '../src/shared/paper/gesture.ts'
import { POSES } from '../src/shared/paper/body.ts'
import { MANNEQUIN } from '../src/shared/paper/look.ts'
import { PERSON_PARTS, personLayers, randomPerson, readPerson, type PersonRecipe } from '../src/shared/paper/person.ts'
import { TURNS } from '../src/shared/paper/turn.ts'
import { turnedLayers } from '../src/shared/paper/turned.ts'

const bodyOf = (q: Partial<PersonRecipe> = {}, turned = false) => { const r = readPerson(q, MANNEQUIN); return (turned ? turnedLayers(r, TURNS.chech!.turn) : personLayers(r)).rig().body }
const known = (id: string) => GESTURES[id]?.gesture
const at = (body: RigBody, id: string, t: number, start = 0, duration = 0, seconds = 6) => poseArms(body, [{ id, start, duration }], known, t, seconds)
const hands = (body: RigBody, poses: ReturnType<typeof at>) => poses.map((p, i) => handAt(body.arms[i]!, p))

test('bàn tay tới đúng chỗ được chỉ, khuỷu gập phía nào cũng được; xa quá thì duỗi thẳng về phía đó', () => {
  for (const bend of ['up', 'down'] as const) for (const [x, y] of [[100, 120], [-60, 90], [30, -180]] as const) {
    const [hx, hy] = handAt({ upper: 122, fore: 118 }, reach(122, 118, x, y, bend))
    expect(hx).toBeCloseTo(x, 3)
    expect(hy).toBeCloseTo(y, 3)
  }
  const far = reach(122, 118, 900, 0)
  expect(handAt({ upper: 122, fore: 118 }, far)[0]).toBeGreaterThan(235)
})

test('tay rời lúc nghỉ đứng đúng chỗ bàn tay của hình liền, ở mọi dáng tay và dáng người', () => {
  for (const build of Object.keys(PERSON_PARTS.build.of)) for (const [id, pose] of Object.entries(POSES)) {
    const body = bodyOf({ build, armLeft: id, armRight: id })
    for (const rig of body.arms) {
      const [x, y] = handAt(rig, restPose(rig))
      expect(Number.isFinite(x + y), `${build} ${id}`).toBe(true)
      if (build === 'thuong' && pose.hand[0] > 0) expect(Math.hypot(x - pose.hand[0], y - pose.hand[1]), id).toBeLessThan(20)
    }
  }
})

test('vơ lên vơ xuống: tay đi từ dưới hông lên quá vai rồi xuống lại, lặp tới hết khối', () => {
  const body = bodyOf()
  const height = (t: number) => hands(body, at(body, 'vo', t)).map(([, y]) => y)
  expect(Math.min(...height(0.9))).toBeGreaterThan(150)
  expect(Math.max(...height(1.35))).toBeLessThan(-100)
  expect(Math.min(...height(4.5))).toBeGreaterThan(150)
})

test('cử chỉ bắt đầu và kết thúc ở dáng gốc, không giật ở khung nào', () => {
  for (const q of [{}, { holdRight: 'kiem', armRight: 'cam-ngang' }, { armLeft: 'sau-lung', armRight: 'chong-nanh' }]) for (const turned of [false, true]) {
    const body = bodyOf(q, turned)
    for (const id of Object.keys(GESTURES)) {
      const seconds = 3
      const before = at(body, id, 0.2, 0.3, 2.4, seconds)
      expect(before.map((p) => p.shoulder), id).toEqual(body.arms.map((a) => a.rest.shoulder))
      let last = hands(body, before)
      for (let t = 0.3; t < seconds; t += 1 / 30) {
        const now = hands(body, at(body, id, t, 0.3, 2.4, seconds))
        now.forEach(([x, y], i) => expect(Math.hypot(x - last[i]![0], y - last[i]![1]), `${id} ${t.toFixed(2)} ${turned}`).toBeLessThan(150))
        last = now
      }
      expect(last[1]![0], id).toBeCloseTo(hands(body, before)[1]![0], 1)
    }
  }
})

test('đang cầm đồ thì vẫy bằng tay kia, chém bằng tay cầm; vỗ tay thì cất đồ', () => {
  const body = bodyOf({ holdRight: 'kiem' })
  const moved = (id: string, t: number) => at(body, id, t).map((p, i) => Math.abs(p.shoulder - body.arms[i]!.rest.shoulder) > 5)
  expect(moved('vay', 0.8)).toEqual([true, false])
  expect(moved('chem', 0.6)).toEqual([false, true])
  expect(at(body, 'chem', 0.6)[1].holds).toBe(true)
  expect(at(body, 'vo-tay', 0.8)[1].holds).toBe(false)
  expect(moved('chem', 0.6)).not.toEqual(at(bodyOf({ holdLeft: 'kiem' }), 'chem', 0.6).map((p, i) => Math.abs(p.shoulder - bodyOf({ holdLeft: 'kiem' }).arms[i]!.rest.shoulder) > 5))
})

test('vỗ tay: hai khuỷu cùng rũ xuống ở mọi dáng người, kể cả lưng còng', () => {
  for (const build of Object.keys(PERSON_PARTS.build.of)) for (let t = 0.4; t < 1.2; t += 0.05) for (const p of at(bodyOf({ build }), 'vo-tay', t)) {
    expect(p.elbow, build).toBeLessThan(0)
    expect(Math.abs(p.shoulder), `${build} ${t.toFixed(2)}`).toBeLessThan(110)
  }
})

test('khua tay khi nói: quanh dáng gốc, tay sau lưng để yên, tay cầm đồ chỉ nhúc nhích; cử chỉ khác thì nhường', () => {
  const most = (q: Partial<PersonRecipe>) => { const b = bodyOf(q); return [0, 1].map((i) => Math.max(...Array.from({ length: 60 }, (_, k) => Math.abs(at(b, TALK, k / 20)[i]!.elbow - b.arms[i]!.rest.elbow)))) }
  expect(Math.min(...most({}))).toBeGreaterThan(40)
  expect(most({ armLeft: 'sau-lung' })[0]).toBe(0)
  expect(most({ holdRight: 'kiem', armRight: 'cam-ngang' })[1]).toBeLessThan(25)
  const body = bodyOf()
  const uses = [{ id: 'chi-tay', start: 0, duration: 0 }, { id: TALK, start: 0, duration: 5 }]
  const only = at(body, 'chi-tay', 1)[1]
  expect(poseArms(body, uses, known, 1, 5)[1]).toMatchObject({ shoulder: only.shoulder, elbow: only.elbow, hand: 'chi' })
})

test('tay cao hơn vai thì nằm trước mặt; tay sau lưng nằm sau thân; quay mặt thì tay bên kia luôn khuất sau', () => {
  const body = bodyOf({ armLeft: 'sau-lung' })
  expect(at(body, 'vo', 5.9, 0, 0, 5).map((p) => p.depth)).toEqual(['behind', 'body'])
  expect(at(bodyOf(), 'vo', 1.35).map((p) => p.depth)).toEqual(['top', 'top'])
  expect(at(bodyOf({}, true), 'vo', 1.35).map((p) => p.depth)).toEqual(['top', 'behind'])
  expect(at(bodyOf({ holdRight: 'kiem' }, true), 'chem', 0.6)[1].depth).toBe('top')
  // Chạm mặt thì dùng tay phía người xem.
  expect(at(bodyOf({}, true), 'vuot-rau', 1).map((p) => p.depth)).toEqual(['top', 'behind'])
})

test('kéo khớp trên trang: ghi lại rồi mở ra đúng chỗ đã kéo; chạm vào người thì nhớ chỗ, vươn ra ngoài thì nhớ góc', () => {
  const body = bodyOf()
  const [, rig] = body.arms
  for (const [x, y] of [[-90, 60], [-70, -190], [200, 20], [90, -160]] as const) {
    const key = keyFrom(body, 1, reach(rig.upper, rig.fore, x, y), { hand: 'xoe' })
    expect(Boolean(key.to), `${x}`).toBe(x < 0)
    const [hx, hy] = handAt(rig, framePose(body, { right: key })[1])
    expect(Math.hypot(hx - x, hy - y), `${x} ${y}`).toBeLessThan(4)
    expect(() => readGesture({ frames: [{ at: 0 }, { at: 1, right: key }] })).not.toThrow()
  }
})

test('kéo bàn tay tới sát vai, hay ra ngoài khung, thì vẫn lưu được', () => {
  const body = bodyOf()
  const [, rig] = body.arms
  for (const [x, y] of [[0, 0], [3, 2], [-900, 900], [900, -900], [-60, -900]] as const) for (const bend of ['up', 'down'] as const) {
    const key = keyFrom(body, 1, reach(rig.upper, rig.fore, x, y, bend), { hand: 'xoe' })
    expect(() => readGesture({ frames: [{ at: 0 }, { at: 1, right: key }] }), `${x} ${y} ${JSON.stringify(key)}`).not.toThrow()
  }
})

test('lật khuỷu: bàn tay ở nguyên chỗ, khuỷu sang phía kia, lật hai lần thì về như cũ', () => {
  const [, rig] = bodyOf().arms
  const pose = { ...restPose(rig), ...reach(rig.upper, rig.fore, 90, 120, 'up') }
  const flipped = { ...pose, ...flipElbow(rig, pose) }
  expect(Math.sign(flipped.elbow)).toBe(-1)
  handAt(rig, flipped).forEach((v, i) => expect(v).toBeCloseTo(handAt(rig, pose)[i]!, 3))
  expect(flipElbow(rig, flipped).elbow).toBeCloseTo(pose.elbow, 3)
})

test('đặt độ dài thì cử chỉ làm chậm lại cho vừa; cử chỉ lạ thì bỏ qua', () => {
  const body = bodyOf()
  expect(at(body, 'chi-tay', 2, 0, 4)[1].hand).toBe('chi')
  expect(at(body, 'chi-tay', 2)[1]).toEqual(restPose(body.arms[1]))
  expect(at(body, 'la', 1)).toEqual(body.arms.map(restPose))
})

test('cử chỉ tự tạo: báo rõ chỗ sai, vòng lặp tự nối về mốc đầu', () => {
  const ok = [{ at: 0, right: { shoulder: 20, elbow: 0 } }, { at: 0.5, right: { shoulder: 150, elbow: 10 } }]
  expect(readGesture({ frames: ok, loop: true })).toEqual({ frames: ok, loop: true })
  const bad = (frames: unknown, text: RegExp) => expect(() => readGesture({ frames }), String(text)).toThrow(text)
  bad([ok[0]], /2 đến 24 mốc/)
  bad([{ at: 0 }, { at: 1 }], /chưa có mốc nào cử động/)
  bad([{ at: 0.2, right: { shoulder: 1, elbow: 1 } }, ok[1]], /at là 0/)
  bad([ok[0], { at: 0 }], /theo thứ tự/)
  bad([ok[0], { at: 1, right: { shoulder: 999, elbow: 0 } }], /frames\.1\.right\.shoulder.*-180 đến 270/)
  bad([ok[0], { at: 1, right: { shoulder: 9 } }], /cả shoulder và elbow/)
  bad([ok[0], { at: 1, right: { to: [0, 0], elbow: 3 } }], /chỉ ghi to/)
  bad('la', /frames/)
  const loop: Gesture = readGesture({ frames: ok, loop: true })
  const body = bodyOf()
  const y = (t: number) => poseArms(body, [{ id: 'x', start: 0, duration: 0 }], () => loop, t, 9)[1].shoulder
  for (let t = 1; t < 4; t += 1 / 30) expect(Math.abs(y(t + 1 / 30) - y(t)), t.toFixed(2)).toBeLessThan(40)
})

test('mọi món đều tách được tay, không sinh số hỏng; ráp các lớp lại thì đủ như hình liền', () => {
  const base = randomPerson(5)
  for (const part of ['build', 'outfit', 'over', 'armLeft', 'holdRight'] as const) for (const id of Object.keys(PERSON_PARTS[part].of)) {
    for (const layers of [personLayers({ ...base, [part]: id }), turnedLayers({ ...base, [part]: id }, TURNS.chech!.turn)]) {
      const rig = layers.rig()
      expect(JSON.stringify(rig), `${part} ${id}`).not.toMatch(/NaN|undefined|Infinity|null/)
      for (const layer of [rig.back, rig.middle, rig.front]) expect(layers.under).toContain(layer)
      expect(Object.keys(rig.pieces)).toEqual(expect.arrayContaining(['upper', 'fore', 'nam', 'xoe', 'chi']))
    }
  }
})

test('bóng của mảnh tay vẽ sẵn trên tờ, luôn đổ xuống dưới bên phải dù tay xoay kiểu nào; canvas không phải tính bóng', () => {
  const layers = personLayers(readPerson({ holdRight: 'kiem', armRight: 'cam-ngang' }, MANNEQUIN))
  const { body, parts } = puppetParts(layers, 'vui')
  const names = parts.map((p) => p.name)
  for (const name of ['upper', 'fore', 'nam', 'xoe', 'chi', 'right']) expect(names).toContain(`${name}~`)
  // Mỗi mảnh một chỗ riêng trên tờ, để biết lần dán nào là của mảnh nào.
  const puppet: Puppet = { rev: 0, view: layers.view, width: 1, scale: 1, body, pieces: Object.fromEntries(names.map((n, i) => [n, [i, 0, 1, 1, 0, 0]])) }
  const ctx = createCanvas(10, 10).getContext('2d')
  const spots: { name: string; x: number; y: number }[] = []
  const spy = new Proxy(ctx, {
    get: (on, key) => key === 'drawImage' ? (_: unknown, sx: number, _sy: number, _w: number, _h: number, dx: number, dy: number) => {
      const { a, b, c, d, e, f } = on.getTransform()
      spots.push({ name: names[sx]!, x: a * dx + c * dy + e, y: b * dx + d * dy + f })
    } : typeof on[key as 'save'] === 'function' ? on[key as 'save'].bind(on) : on[key as 'save'],
    set: (_on, key) => { throw new Error(`Không được đặt ${String(key)}`) },
  })
  for (const t of [0.2, 0.45, 0.6, 0.9]) drawPuppet(spy as never, { source: ctx.canvas as never }, puppet, at(body, 'chem', t), false)
  const shades = spots.flatMap((s, i) => (s.name.endsWith('~') ? [[s, spots[i + 1]!] as const] : []))
  expect(shades.length).toBe(4 * 7)
  for (const [shadow, piece] of shades) {
    expect(shadow.name).toBe(`${piece.name}~`)
    expect(shadow.x - piece.x, piece.name).toBeCloseTo(4, 3)
    expect(shadow.y - piece.y, piece.name).toBeCloseTo(8, 3)
  }
})
