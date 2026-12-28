import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ConflictError } from '../src/server/store.ts'
import { PackSchema, findSounds } from '../src/shared/sound.ts'
import { createApp } from '../src/server/app.ts'
import { ffmpeg, mixAudio } from '../src/server/audio.ts'
import { scene, startApprovedKit, type EpisodeKit } from './episodeKit.ts'
import { sound } from './sounds.ts'

// Phần nén hình nhường CPU cho việc khác, nên lúc cả bộ test cùng chạy thì lâu hơn bình thường.
vi.setConfig({ testTimeout: 60_000 })
let kit: EpisodeKit
beforeEach(async () => { kit = await startApprovedKit() })
afterEach(() => kit.close())
const from = { name: 'Trống trận', source: 'https://example.com/trong', license: 'CC0' }

test('thêm âm thanh: giữ nguyên độ dài kể cả đoạn lặng, bắt buộc có nguồn và giấy phép', async () => {
  const [made] = await kit.sounds.add(sound([0.5, 0], [1, 0.5]), from)
  expect(made).toMatchObject({ ...from, nonCommercial: false, seconds: expect.closeTo(1.5, 1) })
  expect(await kit.sounds.list()).toEqual([made])
  for (const field of ['name', 'source', 'license']) await expect(kit.sounds.add(sound([1, 0.5]), { ...from, [field]: ' ' })).rejects.toThrow('giấy phép')
  await expect(kit.sounds.add(Buffer.from('không phải tiếng'), from)).rejects.toThrow('Không đọc được')
  for (const license of ['CC BY-NC 4.0', 'Non-commercial', 'phi thương mại']) expect((await kit.sounds.add(sound([0.2, 0.5]), { ...from, license })).at(-1)!.nonCommercial).toBe(true)
  expect(await kit.sounds.list()).toHaveLength(4)
})

test('thêm cùng lúc không mất cái nào; API nhận file thô', async () => {
  await Promise.all([1, 2, 3].map((i) => kit.sounds.add(sound([0.2, 0.5]), { ...from, name: `Tiếng ${i}` })))
  const app = createApp(kit)
  const res = await app.inject({ method: 'POST', url: `/api/sounds?${new URLSearchParams(from)}`, headers: { 'content-type': 'application/octet-stream' }, payload: sound([0.2, 0.5]) })
  expect(res.json().sounds).toHaveLength(4)
  expect((await app.inject({ method: 'POST', url: '/api/sounds?name=x', headers: { 'content-type': 'application/octet-stream' }, payload: sound([0.2, 0.5]) })).statusCode).toBe(400)
  await app.close()
})

test('khối âm thanh có trong file xuất ra; đổi file thì bản cũ thành cũ; giấy phép cấm kiếm tiền thì cảnh báo', async () => {
  const { id: beat, lines } = (await kit.script.get(kit.slug))!.beats[0]!
  await kit.board.propose(kit.slug, beat, [scene(lines.map((l) => l.id))])
  const { timeline } = await kit.timeline.build(kit.slug)
  const [drum] = await kit.sounds.add(sound([1, 0.8]), { ...from, license: 'CC BY-NC' })
  await kit.timeline.edit(kit.slug, [{ sceneId: timeline.scenes[0]!.id, track: 'sound', set: { start: 0, duration: 0.5, ref: drum!.id, volume: 1 } }], timeline.rev, 'owner')
  expect((await kit.frames.assets(kit.slug)).sounds).toEqual({ [drum!.id]: drum!.file })
  expect((await kit.renders.check(kit.slug)).warnings.map((w) => w.message).join()).toContain('Trống trận')
  await kit.renders.start(kit.slug, { draft: true, width: 160 })
  await kit.renders.idle()
  const [render] = await kit.renders.list(kit.slug)
  const raw = await ffmpeg(['-i', kit.store.mediaPath(render!.file!), '-ac', '1', '-ar', '48000', '-f', 's16le', '-'])
  const pcm = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
  const loud = (a: number, b: number) => pcm.slice(a * 48_000, b * 48_000).reduce((m, v) => Math.max(m, Math.abs(v)), 0)
  expect(loud(0.1, 0.4)).toBeGreaterThan(3000)
  expect(loud(0.6, 0.9)).toBeLessThan(300)
})

test('mô tả và nhóm: thêm kèm, sửa được, kho cũ chưa có hai mục này vẫn đọc được', async () => {
  await kit.store.write('library/sounds.json', { rev: 0, sounds: [{ id: 'cu', name: 'Cũ', file: 'library/sounds/cu.wav', seconds: 1, source: 'a', license: 'CC0', nonCommercial: false, createdAt: '' }] } as never, 0)
  expect(await kit.sounds.list()).toMatchObject([{ id: 'cu', description: '', kind: 'other' }])
  await kit.sounds.add(sound([0.2, 0.5]), { ...from, description: ' Một hồi trống dồn ', kind: 'battle' })
  expect((await kit.sounds.list())[1]).toMatchObject({ description: 'Một hồi trống dồn', kind: 'battle' })
  const { rev } = await kit.sounds.view()
  const next = await kit.sounds.edit('cu', { name: 'Mới', description: 'Tiếng vỗ tay', kind: 'people', license: 'CC BY-NC' }, rev)
  expect(next.sounds[0]).toMatchObject({ name: 'Mới', description: 'Tiếng vỗ tay', kind: 'people', source: 'a', nonCommercial: true })
  await expect(kit.sounds.edit('cu', { name: 'Đè' }, rev)).rejects.toThrow(ConflictError)
  await expect(kit.sounds.edit('cu', { name: ' ' }, next.rev)).rejects.toThrow('tên')
  await expect(kit.sounds.edit('không có', { name: 'A' }, next.rev)).rejects.toThrow('Không có âm thanh')
})

test('bỏ khỏi kho: không còn trong danh sách nhưng video đang dùng vẫn có tiếng', async () => {
  const [drum] = await kit.sounds.add(sound([0.2, 0.5]), from)
  await kit.sounds.remove(drum!.id, (await kit.sounds.view()).rev)
  expect(await kit.sounds.list()).toEqual([])
  expect((await kit.sounds.all()).map((s) => s.id)).toEqual([drum!.id])
})

test('findSounds: tìm theo tên lẫn mô tả, không cần gõ dấu; lọc theo nhóm', async () => {
  const s = (name: string, description: string, kind: 'battle' | 'nature') => ({ id: name, name, description, kind, file: '', seconds: 1, source: '', license: '', nonCommercial: false, createdAt: '' })
  const all = [s('Kiếm va', 'hai lưỡi thép chạm nhau', 'battle'), s('Sấm', 'trời giông xa', 'nature')]
  const names = (text: string, kind?: 'battle') => findSounds(all, text, kind).map((x) => x.name)
  expect([names('kiem'), names('giong troi'), names('ĐÁ'), names(''), names('', 'battle')]).toEqual([['Kiếm va'], ['Sấm'], [], ['Kiếm va', 'Sấm'], ['Kiếm va']])
})

test('bộ tiếng có sẵn: chép vào kho một lần, không dựng lại thứ đã bỏ, không đè chỗ đã sửa', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'pup-pack-'))
  await mkdir(folder, { recursive: true })
  await writeFile(join(folder, 'a.wav'), sound([0.2, 0.5]))
  await writeFile(join(folder, 'b.wav'), sound([0.2, 0.5]))
  const entry = (slug: string) => ({ slug, file: `${slug}.wav`, name: slug, description: 'mô tả', kind: 'battle', source: 'https://example.org', license: 'CC0' })
  const pack = (...slugs: string[]) => writeFile(join(folder, 'pack.json'), JSON.stringify(slugs.map(entry)))
  await pack('a')
  await kit.sounds.installPack(folder)
  expect(await kit.sounds.list()).toMatchObject([{ id: 'pack-a', name: 'a', kind: 'battle', license: 'CC0' }])
  let { rev } = await kit.sounds.view()
  ;({ rev } = await kit.sounds.edit('pack-a', { name: 'Tên tôi đặt' }, rev))
  await pack('a', 'b')
  await kit.sounds.installPack(folder)
  expect((await kit.sounds.list()).map((s) => s.name)).toEqual(['Tên tôi đặt', 'b'])
  await kit.sounds.remove('pack-b', (await kit.sounds.view()).rev)
  await kit.sounds.installPack(folder)
  expect((await kit.sounds.list()).map((s) => s.name)).toEqual(['Tên tôi đặt'])
})

test('chép bộ tiếng bị ngắt giữa chừng: lần sau chép tiếp; một file hỏng không chặn các file sau', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'pup-pack-'))
  const entry = (slug: string) => ({ slug, file: `${slug}.wav`, name: slug, description: 'mô tả', kind: 'battle', source: 'https://example.org', license: 'CC0' })
  for (const slug of ['a', 'c']) await writeFile(join(folder, `${slug}.wav`), sound([0.2, 0.5]))
  await writeFile(join(folder, 'pack.json'), JSON.stringify(['a', 'b', 'c'].map(entry)))
  await kit.store.saveMedia('library/sounds/pack-a.wav', sound([0.2, 0.5])) // app tắt trước khi kịp ghi sounds.json
  await expect(kit.sounds.installPack(folder)).rejects.toThrow('b')
  expect((await kit.sounds.list()).map((s) => s.name)).toEqual(['a', 'c'])
})

test('nhạc đi kèm app giữ nguyên dạng nén trong kho, nghe được và trộn được', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'pup-pack-'))
  const ogg = await ffmpeg(['-f', 'lavfi', '-i', 'sine=440:duration=3', '-ac', '2', '-c:a', 'libopus', '-f', 'ogg', '-'])
  await writeFile(join(folder, 'nhac.ogg'), ogg)
  await writeFile(join(folder, 'pack.json'), JSON.stringify([{ slug: 'nhac', file: 'nhac.ogg', name: 'Nhạc', description: 'mô tả', kind: 'music', source: 'https://example.org', license: 'CC BY 4.0', credit: 'Ghi tên tôi' }]))
  await kit.sounds.installPack(folder)
  const [music] = await kit.sounds.list()
  expect(music).toMatchObject({ id: 'pack-nhac', file: 'library/sounds/pack-nhac.ogg', credit: 'Ghi tên tôi' })
  expect(music!.seconds).toBeCloseTo(3, 1)
  expect(await readFile(kit.store.mediaPath(music!.file))).toEqual(ogg)
  const out = join(folder, 'ra.m4a')
  await mixAudio([{ file: kit.store.mediaPath(music!.file), at: 0, offset: 0, duration: 3, gain: () => 1 }], 3, out)
  const pcm = await ffmpeg(['-i', out, '-ac', '1', '-f', 's16le', '-'])
  expect(Math.max(...new Int16Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + 96_000)))).toBeGreaterThan(1000)
})

test('bộ tiếng đi kèm app: file nào cũng có, chỉ CC0 hoặc nhạc CC BY kèm phần ghi nguồn, đủ mô tả', async () => {
  const folder = new URL('../assets/sounds/', import.meta.url)
  const pack = PackSchema.parse(JSON.parse(await readFile(new URL('pack.json', folder), 'utf8')))
  expect(pack.length).toBeGreaterThanOrEqual(59)
  expect(new Set(pack.map((p) => p.slug)).size).toBe(pack.length)
  for (const p of pack) {
    expect(p.license, p.slug).toBe(p.credit ? 'CC BY 4.0' : 'CC0')
    if (p.credit) expect([p.kind, p.credit.includes(p.name), p.credit.includes('creativecommons.org')], p.slug).toEqual(['music', true, true])
    expect(p.source, p.slug).toMatch(/^https:\/\//)
    expect(p.description.length, p.slug).toBeGreaterThan(15)
    expect((await readFile(new URL(p.file, folder))).length, p.slug).toBeGreaterThan(500)
  }
})
