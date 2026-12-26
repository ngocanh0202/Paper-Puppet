import sharp from 'sharp'
import { expect, test } from 'vitest'
import { cleanArt } from '../src/shared/paper/art.ts'
import { MOODS } from '../src/shared/paper/face.ts'
import { PERSON_PARTS, personSvg, randomPerson, readPerson, suggestPerson, tooAlike, type PersonPart, type PersonRecipe } from '../src/shared/paper/person.ts'
import { propSvg, readProp, suggestProp } from '../src/shared/paper/prop.ts'
import { ROOMS, SCENE_PARTS, readScene, sceneSvg, suggestScene, type ScenePart, type SceneRecipe } from '../src/shared/paper/scene.ts'
import { THINGS } from '../src/shared/paper/things.ts'
import { planItem, planPerson } from '../src/server/paper.ts'
import { EXPRESSIONS, SAMPLES } from '../src/server/prompts.ts'

const FRAME = { w: 800, h: 800 }
const base = randomPerson(1)

test('mọi biểu cảm của tool đều có nét mặt trong bộ khung', () => {
  expect(Object.keys(MOODS).sort()).toEqual(Object.keys(EXPRESSIONS).sort())
})

test('mọi món đều vẽ được, không ra số hỏng', () => {
  const check = (name: string, svg: string) => expect(svg, name).not.toMatch(/NaN|undefined|Infinity/)
  for (const part of Object.keys(PERSON_PARTS) as PersonPart[]) {
    for (const id of Object.keys(PERSON_PARTS[part].of)) check(`${part}: ${id}`, personSvg({ ...base, [part]: id }, 200, 292))
  }
  const place = suggestScene('sông')
  for (const part of Object.keys(SCENE_PARTS) as ScenePart[]) for (const id of Object.keys(SCENE_PARTS[part].of)) check(`${part}: ${id}`, sceneSvg({ ...place, [part]: id }, 200, 114))
  for (const thing of Object.keys(THINGS)) check(thing, propSvg({ thing }, 200))
})

test('mọi món trong kho đạo cụ hiện ra được, nằm gọn trong khung', async () => {
  const empty: string[] = []
  for (const thing of Object.keys(THINGS)) {
    const { data } = await sharp(Buffer.from(propSvg({ thing }, 64))).raw().toBuffer({ resolveWithObject: true })
    let solid = 0
    for (let i = 3; i < data.length; i += 4) if (data[i]! > 180) solid++
    if (solid < 40) empty.push(thing)
  }
  expect(empty).toEqual([])
})

test('mô tả của ba nhân vật mẫu chọn đúng món dễ nhận ra', () => {
  const of = (id: string) => suggestPerson(`${SAMPLES[id]!.name}. ${SAMPLES[id]!.description}`)
  expect(of('nguoi-dan-chuyen')).toMatchObject({ hat: 'canh-chuon', holdRight: 'cuon-giay', outfitColor: '#2f7186' })
  expect(of('hoang-thao')).toMatchObject({ hat: 'mu-tru', outfitColor: '#c43a3c' })
  expect(of('linh-nam-han')).toMatchObject({ build: 'gay', hat: 'non-la', holdRight: 'giao', outfitColor: '#7f8a45' })
  expect(suggestPerson('ông lão đội nón lá, áo nâu')).toMatchObject({ build: 'gia', hat: 'non-la', outfitColor: '#7a4c2e' })
})

test('cùng mô tả cùng kết quả; 60 người ngẫu nhiên khác nhau thật', () => {
  expect(suggestPerson('a king')).toEqual(suggestPerson('a king'))
  const crowd = Array.from({ length: 60 }, (_, i) => randomPerson(i))
  const pairs = crowd.flatMap((a, i) => crowd.slice(i + 1).map((b) => tooAlike(a, b)))
  expect(pairs.filter((same) => same.length).length).toBeLessThan(pairs.length * 0.01)
  for (const part of ['build', 'head', 'hair', 'hat', 'outfit', 'eyes'] as const) expect(new Set(crowd.map((c) => c[part])).size, part).toBeGreaterThan(4)
})

test('chọn sai món hay sai màu thì báo rõ có những gì', () => {
  expect(() => readPerson({ hat: 'mu-la' }, base)).toThrow(/hat: không có "mu-la".*non-la/)
  expect(() => readPerson({ outfitColor: 'xanh lè' }, base)).toThrow(/không hiểu màu/)
  expect(() => readPerson({ outfitColor: '#ff00ff' }, base)).toThrow(/tách nền/)
  expect(() => readPerson({ mu: 'non-la' } as object, base)).toThrow(/Không có trường "mu"/)
  expect(() => readPerson({ constructor: 'x' } as object, base)).toThrow(/Không có trường/)
  expect(() => readScene({ things: [{ what: 'ufo' }] }, suggestScene('rừng'))).toThrow(/không có "ufo"/)
  expect(() => readProp({})).toThrow(/thing/)
})

test('SVG tự vẽ: chỉ nhận hình cơ bản, không nhận mã lạ', () => {
  expect(cleanArt('<svg viewBox="0 0 400 400"><path d="M0 0 L100 0 L50 80 Z" fill="red"/></svg>', FRAME)).toContain('scale(2)')
  for (const bad of [
    '<script>alert(1)</script>', '<image href="file:///c:/x.png"/>', '<path d="M0 0" fill="url(#a)"/>', '<rect width="10" height="10" onload="x()"/>', '<rect width="10" height="10" style="fill:red"/>',
    '<path d="M0 0 L1 1" fill="#ff00ff"/>', '<g><path d="M0 0 L1 1"/>', '<foreignObject/>', '<use href="#a"/>', '', '<rect width="1e9" height="1"/>', '<!DOCTYPE a [<!ENTITY b "c">]><rect width="1" height="1"/>',
  ]) expect(() => cleanArt(bad, FRAME), bad).toThrow()
})

test('nền theo tên cảnh: đúng nơi chốn và giờ trong ngày', () => {
  expect(suggestScene('Cửa sông Bạch Đằng lúc bình minh')).toMatchObject({ room: 'khong', ground: 'song', sky: 'binh-minh' })
  expect(suggestScene('Trại quân Nam Hán ban đêm')).toMatchObject({ far: 'doanh-trai', sky: 'dem' })
  expect(suggestScene('Trong cung điện').room).toBe('cung-dien')
  expect(readScene({ sky: 'dem' }, suggestScene('đồng cỏ ban ngày')).light).toMatch(/trang/)
})

test('đạo cụ tìm theo tên tiếng Việt; không có thì nói là không có', () => {
  expect(suggestProp('Cọc gỗ bịt sắt')).toEqual({ thing: 'coc-bit-sat' })
  expect(suggestProp('Trống trận')).toEqual({ thing: 'trong-tran' })
  expect(suggestProp('Tàu vũ trụ')).toBeUndefined()
})

test('tên cảnh và đạo cụ của tập Bạch Đằng ra đúng chỗ, đúng món', () => {
  const place = (name: string) => { const { room, ground } = suggestScene(name); return room === 'khong' ? ground : room }
  expect(['Bản đồ giấy', 'Boong thuyền Hoằng Tháo', 'Lều chỉ huy', 'Nền giấy tối có vệt đèn', 'Phủ Tiết độ sứ', 'Xưởng gỗ của Thợ Cọc', 'Giữa sông Bạch Đằng, nước cao', 'Giữa sông Bạch Đằng, nước rút lộ cọc', 'Triều đình Loa Thành'].map(place))
    .toEqual(['ban-do-lon', 'boong-thuyen', 'leu-tuong', 'giay-toi', 'cung-dien', 'nha-go', 'song', 'bai-coc', 'cung-dien'])
  expect(['Búa gỗ', 'Rương của đút', 'Bụi cây', 'Cuốn sổ của Thư Ký', 'Dây neo', 'Danh thiếp Giao Vương', 'Heo quay'].map((n) => suggestProp(n)?.thing)).toEqual(['bua', 'ruong', 'bui-co', 'sach', 'mo-neo', 'danh-thiep', 'mam-com'])
  // Nhà cửa không đứng trong phòng.
  expect(suggestScene('Triều đình Loa Thành').things.map((t) => THINGS[t.what]!.group)).not.toContain('Nhà cửa')
})

test('phương án sau khác hẳn phương án trước, kể cả khi mô tả đã nói rõ nhiều món', () => {
  const about = `${SAMPLES['nguoi-dan-chuyen']!.name}. ${SAMPLES['nguoi-dan-chuyen']!.description}`
  const made: PersonRecipe[] = []
  for (let i = 0; i < 4; i++) made.push(planPerson(about, {}, [], made))
  const same = (a: PersonRecipe, b: PersonRecipe) => (Object.keys(PERSON_PARTS) as PersonPart[]).filter((k) => a[k] === b[k]).length
  for (let i = 0; i < 4; i++) for (let j = 0; j < i; j++) expect(same(made[i]!, made[j]!)).toBeLessThan(15)
  expect(made.every((m) => m.hat === 'canh-chuon' && m.outfitColor === '#2f7186')).toBe(true)
  const names = ['Bờ sông', 'Đồng cỏ', 'Ven đường', 'Trước cổng'].map((name) => planItem('background', { name, description: name }, { seed: 1 }))
  expect(new Set(names.map((s) => JSON.stringify((s as SceneRecipe).things))).size).toBe(4)
})

test('một căn phòng có nhiều dáng vẻ: đổi seed thì đổi hình, giữ seed thì giữ hình', () => {
  for (const room of Object.keys(ROOMS).filter((id) => id !== 'khong')) {
    const draw = (seed: number) => sceneSvg({ ...suggestScene('nền giấy', 1), room, things: [], seed }, 672, 384)
    expect(new Set([1, 2, 3, 4, 5, 6, 7, 8].map(draw)).size, room).toBeGreaterThanOrEqual(4)
    expect(draw(5)).toBe(draw(5))
  }
})

test('các phương án của cùng một nền không bao giờ trùng hình', () => {
  for (const name of ['Nền giấy tối có vệt đèn', 'Phòng họp', 'Bản đồ giấy', 'Sân đình', 'Nền tối', 'Sân khấu', 'Nền giấy trơn']) {
    const mine: SceneRecipe[] = []
    for (let i = 0; i < 4; i++) mine.push(planItem('background', { name, description: name }, {}, undefined, mine) as SceneRecipe)
    expect(new Set(mine.map((q) => sceneSvg(q, 672, 384))).size, name).toBe(4)
  }
})
