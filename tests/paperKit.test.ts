import sharp from 'sharp'
import { expect, test } from 'vitest'
import { ArtError, cleanArt } from '../src/shared/paper/art.ts'
import { MOODS } from '../src/shared/paper/face.ts'
import { PERSON_PARTS, personLayers, personSvg, randomPerson, readPerson, suggestPerson, tooAlike, type PersonPart, type PersonRecipe } from '../src/shared/paper/person.ts'
import { propSvg, readProp, suggestProp } from '../src/shared/paper/prop.ts'
import { ROOMS, SCENE_PARTS, readScene, sceneSvg, suggestScene, type ScenePart, type SceneRecipe } from '../src/shared/paper/scene.ts'
import { THINGS } from '../src/shared/paper/things.ts'
import { drawPerson, planItem, planPerson } from '../src/server/paper.ts'
import { EXPRESSIONS, SAMPLES } from '../src/server/prompts.ts'
import { DEFAULT_PROFILE } from '../src/server/profile.ts'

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

const ms = (work: () => unknown) => { const t = performance.now(); try { work() } catch (e) { if (!(e instanceof ArtError)) throw e } return performance.now() - t }
test('nét vẽ viết hỏng bị từ chối ngay, không làm treo app', () => {
  const steps = 'L 120.55 330.25 '.repeat(2000)
  const wide = ' '.repeat(39_000)
  for (const [name, svg] of Object.entries({
    'số dài': `<path d="M${'1'.repeat(3000)}x"/>`, 'có NaN': `<path d="M10.5 20.5 ${steps} NaN"/>`, points: `<polygon points="${'12.5,30.25 '.repeat(2000)}..."/>`,
    transform: `<g transform="translate(1)${wide}x"><path d="M0 0"/></g>`, 'số trống': `<circle r="1${wide}x"/>`, 'chú thích hở': '<!--'.repeat(9000), 'xml hở': '<?xml '.repeat(6000),
  })) {
    expect(ms(() => cleanArt(svg, FRAME)), name).toBeLessThan(200)
    expect(() => cleanArt(svg, FRAME), name).toThrow(ArtError)
  }
  expect(cleanArt('<?xml version="1.0"?><!-- a --><path d="M0,0L10.5-3.2.5.5a5 5 0 01 3 3z" transform="translate(4, 5) rotate(-3)"/><!-- b -->', FRAME)).toContain('M0,0L10.5-3.2')
})

test('mô tả tiếng Việt được hiểu theo dấu', () => {
  const WOMEN = ['xoa-dai', 'bui-doi', 'bui-sau', 'mai-ngang', 'hai-bim']
  const who = (about: string) => suggestPerson(about)
  for (const about of ['Ngô Quyền. tướng chỉ huy quân Việt', 'Lính chỉ biết ngủ', 'Lý Thường Kiệt. tướng chỉ huy']) expect(WOMEN, about).not.toContain(who(about).hair)
  for (const about of ['Mẹ Ngô Quyền', 'người mẹ hiền', 'nữ tướng cầm kiếm', 'Bà Triệu', 'chị bán cá']) expect(WOMEN, about).toContain(who(about).hair)
  expect(who('Quan. người kinh thành, vẻ cung kính').mark).not.toBe('kinh')
  expect(who('Thầy đồ đeo kính').mark).toBe('kinh')
  expect(who('Lính. hơi béo')).toMatchObject({ build: 'map' })
  expect(who('Lính. hơi béo').hair).not.toBe('hoi-dau')
  expect(who('Lái buôn mập').build).toBe('map')
  expect(who('Hầu cận vua').hat).not.toBe('mien')
  expect(who('Hầu cận vua').outfit).not.toBe('long-bao')
  expect(who('Vua Nam Hán').hat).toBe('mien')
  expect(who('vua nam han').hat).toBe('mien')
  expect(who('Lính vừa khỏe').hat).not.toBe('mien')
  expect(who('Thư ký mặc áo xanh').outfitColor).toBe('#2f7186')
  expect(who('Thư ký mặc áo đỏ').outfitColor).toBe('#c43a3c')
  expect(who('Người mặc áo giáp cầm kiếm').holdRight).toBe('kiem')
})

test('nền và đạo cụ tiếng Việt được hiểu theo dấu', () => {
  const place = (about: string) => suggestScene(about)
  expect(place('Biên giới phía bắc').ground).not.toBe('bien')
  expect(place('Ngô Quyền đem quân đi').sky).not.toBe('dem')
  expect(place('sống trong làng').ground).not.toBe('song')
  expect(place('sống trong làng').far).toBe('lang-que')
  expect(place('quân chạy tán loạn').sky).not.toBe('do')
  expect(place('Thành Thăng Long').things.map((t) => t.what)).not.toContain('rong')
  expect(place('Bờ sông ban đêm')).toMatchObject({ ground: 'song', sky: 'dem' })
  expect(place('bo song ban dem')).toMatchObject({ ground: 'song', sky: 'dem' })
  for (const [name, thing] of [['Cờ trắng', 'co'], ['Kiếm', 'kiem'], ['kiếm', 'kiem'], ['Cò trắng', 'chim'], ['Con cá', 'ca'], ['Đèn dầu', 'gia-nen']]) expect(suggestProp(name!)?.thing, name).toBe(thing)
  for (const name of ['Phòng thủ', 'Con cả', 'Được mất', 'Đi đến đâu']) expect(suggestProp(name), name).toBeUndefined()
})

test('đổi trời thì mặt trời, mặt trăng đi theo', () => {
  for (let seed = 1; seed < 12; seed++) {
    const from = { ...suggestScene('đồng cỏ ban ngày', seed), light: 'mat-troi' }
    expect(readScene({ sky: 'bao' }, from).light).toBe('khong')
    expect(readScene({ sky: 'dem' }, from).light).toMatch(/^trang/)
    expect(readScene({ sky: 'ban-ngay' }, { ...from, sky: 'dem', light: 'trang-tron' }).light).toMatch(/^mat-troi/)
  }
})

test('công thức cũ có món không còn trong bộ khung vẫn vẽ và sửa được', () => {
  const old = { ...base, hat: 'mu-cu', outfit: 'constructor' } as PersonRecipe
  expect(personSvg(old, 200, 292)).toContain('<svg')
  expect(readPerson({ beard: 'khong' }, old)).toMatchObject({ beard: 'khong', hat: expect.stringMatching(/./) })
  expect(tooAlike(old, base)).toBeInstanceOf(Array)
  const place = { ...suggestScene('sông'), far: 'nui-cu', things: [{ what: 'mon-cu', x: 1, y: 50, size: 1, flip: false }] } as SceneRecipe
  expect(sceneSvg(place, 200, 114)).toContain('<svg')
  expect(readScene({ sky: 'dem' }, place).things).toEqual([])
  expect(propSvg({ thing: 'mon-cu' }, 200)).toContain('<svg')
})

test('hình tự vẽ có giới hạn tổng số tờ giấy, kể cả khi chia ra nhiều chỗ', () => {
  const sheets = (k: number) => '<g><path d="M0 0 L300 0 L300 300 Z" fill="#c43a3c"/></g>'.repeat(k)
  expect(() => cleanArt(sheets(25), FRAME)).toThrow('tờ giấy')
  expect(() => readPerson({ extras: Array.from({ length: 4 }, () => ({ at: 'than', svg: sheets(8) })) }, base)).toThrow('tờ giấy')
})

test('hình tự vẽ: viền giấy dày như nhau dù khung to hay nhỏ, nét thẳng đứng không biến mất', async () => {
  const rows = async (svg: string) => {
    const { data, info } = await sharp(Buffer.from(propSvg({ svg }, 832, null))).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    const alpha = Array.from({ length: info.width }, (_, x) => data[(416 * info.width + x) * 4 + 3]!)
    return alpha.filter((a) => a > 200).length
  }
  // Ô vuông rộng 400 ở giữa khung 800, viết bằng hai cỡ khung.
  const big = await rows('<svg viewBox="0 0 800 800"><rect x="200" y="200" width="400" height="400" fill="#c43a3c"/></svg>')
  const small = await rows('<svg viewBox="0 0 100 100"><rect x="25" y="25" width="50" height="50" fill="#c43a3c"/></svg>')
  expect(big).toBeGreaterThan(404)
  expect(big).toBeLessThan(425)
  expect(Math.abs(big - small)).toBeLessThanOrEqual(1)
  expect(await rows('<svg viewBox="0 0 800 800"><line x1="400" y1="100" x2="400" y2="700" stroke="#2f7186" stroke-width="10"/></svg>')).toBeGreaterThan(9)
})

test('khuôn mặt icon: đủ biểu cảm khác nhau, miệng cắt nằm trong khung mặt, thân giống từng điểm ảnh, quay được', async () => {
  const q = suggestPerson(DEFAULT_PROFILE.host!.description)
  expect(q).toMatchObject({ build: 'lun', head: 'cat-ngang', nose: 'bo-trong', ears: 'bo-trong', beard: 'khong', hair: 'troc', hat: 'non-dau', outfit: 'ao-rach', over: 'khan-quang', back: 'gui', holdRight: 'giao', mark: 'bang-ma', shoes: 'dep' })
  const faces = Object.keys(MOODS).flatMap((mood) => (['closed', 'open'] as const).map((mouth) => personLayers(q).face(mood, mouth)))
  expect(new Set(faces).size).toBe(faces.length)
  for (const turn of [undefined, { angle: 30 }]) {
    const [a, b] = await Promise.all([drawPerson(q, 'tinh-bo', 'closed', turn), drawPerson(q, 'ngac-nhien', 'open', turn)])
    const pixels = async (d: typeof a) => {
      const { faceBox: f } = d
      const { data, info } = await sharp(d.picture.cutout).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
      for (let y = f.y; y < f.y + f.h; y++) data.fill(0, (y * info.width + f.x) * 4, (y * info.width + f.x + f.w) * 4)
      return data
    }
    expect((await pixels(a)).equals(await pixels(b))).toBe(true)
  }
})

test('đổi sang khuôn mặt icon thì mũi, tai, râu nhường chỗ; đổi về thì có lại; người ngẫu nhiên không ra mặt này', () => {
  const man = { ...base, beard: 'dai', nose: 'cu-toi' }
  const icon = readPerson({ head: 'cat-ngang' }, man)
  expect(icon).toMatchObject({ beard: 'khong', nose: 'bo-trong', ears: 'bo-trong', eyes: 'cham-to', skin: '#f5ecd6', outfit: man.outfit })
  expect(readPerson({ head: 'cat-ngang', eyes: 'to' }, man).eyes).toBe('to')
  expect(readPerson({ hat: 'non-la' }, icon)).toMatchObject({ head: 'cat-ngang', nose: 'bo-trong' })
  expect(readPerson({ head: 'tron' }, icon)).toMatchObject({ nose: 'cong', ears: 'thuong', eyes: 'to' })
  for (let i = 0; i < 60; i++) {
    const { head, nose, ears, eyes, brows } = randomPerson(i)
    expect([head, nose, ears, eyes, brows].filter((id) => ['cat-ngang', 'bo-trong', 'cham-to'].includes(id))).toEqual([])
  }
})

test('khăn đỏ không làm nón đỏ theo', () => {
  expect(suggestPerson('soldier, small conical hat, red scarf')).toMatchObject({ hat: 'non-dau', hatColor: '#c9a35a', over: 'khan-quang', overColor: '#c43a3c' })
})
