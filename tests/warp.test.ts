import { expect, test } from 'vitest'
import { cleanArt } from '../src/shared/paper/art.ts'
import { BUILDS } from '../src/shared/paper/body.ts'
import { fitBody, warpArt } from '../src/shared/paper/warp.ts'

const same = (x: number, y: number): [number, number] => [x, y]
const points = (svg: string) => [...svg.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])] as [number, number])
const box = (svg: string) => { const p = points(warpArt(cleanArt(svg, { w: 840, h: 1200 }), same)); const xs = p.map((v) => v[0]); const ys = p.map((v) => v[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map((v) => Math.round(v)) }

test('mọi loại hình và lệnh vẽ đều thành đúng đường đó', () => {
  expect(box('<rect x="10" y="20" width="100" height="50" fill="red"/>')).toEqual([10, 20, 110, 70])
  expect(box('<rect x="10" y="20" width="100" height="50" rx="10" fill="red"/>')).toEqual([10, 20, 110, 70])
  expect(box('<circle cx="100" cy="100" r="40" fill="red"/>')).toEqual([60, 60, 140, 140])
  expect(box('<ellipse cx="100" cy="100" rx="40" ry="20" fill="red"/>')).toEqual([60, 80, 140, 120])
  expect(box('<polygon points="0,0 50,0 50 80" fill="red"/>')).toEqual([0, 0, 50, 80])
  expect(box('<line x1="5" y1="6" x2="70" y2="80" stroke="red"/>')).toEqual([5, 6, 70, 80])
  expect(box('<path d="M10 10 h40 v30 H20 V60 l-5-5z" fill="red"/>')).toEqual([10, 10, 50, 60])
  expect(box('<path d="m10 10 10 0 0 20 z m100 0 l5 5" fill="red"/>')).toEqual([10, 10, 115, 30])
  expect(box('<path d="M0 100 A50 50 0 0 1 100 100" fill="red"/>')).toEqual([0, 50, 100, 100])
  expect(box('<path d="M0 100a50 50 0 01100 0" fill="red"/>')).toEqual([0, 50, 100, 100])
  expect(box('<path d="M0 0 C0 40 100 40 100 0 S200 -40 200 0 Q250 40 300 0 T400 0" fill="red"/>')).toEqual([0, -30, 400, 30].map((v, i) => (i === 1 ? -30 : v)))
})

test('phép dời, xoay, phóng lồng nhau được tính vào điểm, bề dày nét đi theo', () => {
  expect(box('<g transform="translate(100 0)"><rect transform="scale(2)" x="10" y="10" width="10" height="10" fill="red"/></g>')).toEqual([120, 20, 140, 40])
  expect(box('<rect transform="rotate(90 50 50)" x="0" y="0" width="100" height="20" fill="red"/>')).toEqual([80, 0, 100, 100])
  const out = warpArt(cleanArt('<g transform="scale(2)"><path d="M0 0 L10 0" fill="none" stroke="red" stroke-width="3"/></g>', { w: 840, h: 1200 }), same)
  expect(out).toContain('stroke-width="6"')
  expect(out).not.toContain('transform')
  expect(out.split('url(#own)')).toHaveLength(2)
})

test('áo nới theo từng dáng: vai chạm vai, eo chạm eo, gấu chạm gấu; người thường thì giữ nguyên', () => {
  const near = (a: [number, number], b: [number, number]) => { expect(a[0]).toBeCloseTo(b[0], 3); expect(a[1]).toBeCloseTo(b[1], 3) }
  near(fitBody(BUILDS.thuong!)(300, 700), [300, 700])
  for (const [id, m] of Object.entries(BUILDS)) {
    const fit = fitBody(m)
    near(fit(420 + 142, 590), [420 + m.sh, m.top])
    near(fit(420 - 146, 800), [420 - m.w, m.belt])
    near(fit(420 + 190, 1070), [420 + m.hem, fit(420, 1070)[1]])
    expect(fit(420, 1150)[1], id).toBeCloseTo(1150)
    // Không gấp nếp: điểm bên phải luôn vẫn ở bên phải.
    for (const y of [560, 590, 700, 800, 900, 1070]) for (let x = 420; x < 700; x += 10) expect(fit(x + 10, y)[0], `${id} ${x} ${y}`).toBeGreaterThan(fit(x, y)[0])
  }
})

test('bề dày nét thừa hưởng từ thẻ ngoài, hoặc không ghi, cũng phóng theo hình', () => {
  const widths = (svg: string) => [...warpArt(cleanArt(svg, { w: 840, h: 1200 }), same).matchAll(/<path[^>]* stroke-width="([\d.]+)"/g)].map((m) => Number(m[1]))
  expect(widths('<svg viewBox="0 0 84 120"><path d="M10 10 L50 50" fill="none" stroke="red"/></svg>')).toEqual([10])
  expect(widths('<g stroke="red" stroke-width="4"><path transform="scale(5)" d="M1 1 L50 50"/><path d="M1 1 L50 50"/></g>')).toEqual([20, 4])
  expect(widths('<path d="M1 1 L50 50 L9 9 Z" fill="red"/>')).toEqual([])
})
