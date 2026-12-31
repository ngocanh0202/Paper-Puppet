import { createHash } from 'node:crypto'
import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import { readZip } from '../src/server/backup.ts'
import { FORMAT, type Manifest } from '../src/server/transfer/format.ts'
import { packEpisode } from '../src/server/transfer/pack.ts'
import { planReceive, receive } from '../src/server/transfer/receive.ts'
import { openPackage } from '../src/server/transfer/unpack.ts'
import { writeZip } from '../src/server/zip.ts'
import { startApprovedKit, type EpisodeKit } from './episodeKit.ts'
import { startKit } from './kit.ts'
import { sound } from './sounds.ts'
import { KING, everything, fullEpisode } from './transferKit.ts'

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 })
let from: EpisodeKit
let file: string
let parts: Map<string, Buffer>
const temp = () => mkdtemp(join(tmpdir(), 'pup hỏng '))
const open = async (path = file) => openPackage(path, await temp())
beforeAll(async () => {
  from = await startApprovedKit()
  await fullEpisode(from, { draw: true })
  file = join(await temp(), 'Bạch Đằng.paperpuppet')
  await packEpisode(from, from.slug, { renders: true, to: file })
  parts = await readZip(file)
})
afterAll(() => from.close())

describe('gói hỏng', () => {
  /** Gói lại sau khi sửa. `seal`: tính lại mã băm, như người cố ý làm giả. */
  const forge = async (change: (files: Map<string, Buffer>, manifest: any) => void, seal = true) => {
    const files = new Map(parts)
    const manifest = JSON.parse(files.get('manifest.json')!.toString()) as Manifest
    change(files, manifest)
    if (seal) manifest.files = [...files].filter(([n]) => n !== 'manifest.json').map(([n, d]) => ({ path: n.replace(/^data\//, ''), size: d.length, sha256: createHash('sha256').update(d).digest('hex') }))
    files.set('manifest.json', Buffer.from(JSON.stringify(manifest)))
    const path = join(await temp(), 'x.paperpuppet')
    await writeZip(path, files, [])
    return path
  }
  const editJson = (name: string, edit: (doc: any) => void) => (files: Map<string, Buffer>) => {
    const doc = JSON.parse(files.get(name)!.toString())
    edit(doc)
    files.set(name, Buffer.from(JSON.stringify(doc)))
  }
  const png = () => [...parts.keys()].find((n) => n.endsWith('.png'))!
  const kingDoc = `data/library/characters/${KING}/character.json`
  const cases: [string, () => Promise<string>, RegExp][] = [
    ['không phải zip', async () => { const p = join(await temp(), 'a.paperpuppet'); await cp(import.meta.filename, p); return p }, /không phải gói/],
    ['sửa một byte', () => forge((f) => { const d = Buffer.from(f.get(png())!); d[d.length - 20]! ^= 1; f.set(png(), d) }, false), /hỏng/],
    ['thiếu file', () => forge((f) => void f.delete(png()), false), /không khớp|thiếu/],
    ['nhắc tới file không có', () => forge((f) => void f.delete(png())), /thiếu file/],
    ['đuôi lạ', () => forge((f) => void f.set('data/library/characters/x/a.exe', Buffer.from('MZ'))), /file lạ/],
    ['chỗ lạ', () => forge((f) => void f.set('data/channels/lich-su-hai/profile.json', Buffer.from('{}'))), /file lạ/],
    ['hình giả', () => forge((f) => void f.set(png(), Buffer.from('<svg/>'))), /không mở được/],
    ['định dạng mới hơn', () => forge((_, m) => { m.format = FORMAT + 1 }), /Cập nhật app/],
    ['tên không đúng chỗ', () => forge(editJson(kingDoc, (d) => { d.slug = '../../x' })), /sai chỗ/],
    ['mã lạ', () => forge(editJson(kingDoc, (d) => { d.options[0].id = '../x' })), /mã không hợp lệ/],
    ['bản vẽ có thẻ lạ', () => forge(editJson(kingDoc, (d) => { d.options[0].recipe.extras = [{ at: 'truoc', svg: '<image href="file:///c:/a.png"/>' }] })), /không dùng được/],
    ['màu chen thẻ', () => forge(editJson(kingDoc, (d) => { d.options[0].recipe.color = '"/><image href="x"/>' })), /công thức hình lạ/],
  ]
  test.each(cases)('%s', async (_, build, message) => {
    const path = await build()
    await expect(open(path)).rejects.toThrow(message)
  })

  test('đường dẫn đi ra ngoài', async () => {
    const path = await forge((f) => void f.set('data/xx/evil.png', Buffer.from('x')))
    const raw = (await readFile(path)).toString('latin1').replaceAll('data/xx/evil.png', 'data/../evil.png').replaceAll('xx/evil.png', '../evil.png')
    const bad = join(await temp(), 'b.paperpuppet')
    await writeFile(bad, Buffer.from(raw, 'latin1'))
    await expect(open(bad)).rejects.toThrow(/không phải gói/)
  })

  test('quá trần cỡ', async () => {
    await expect(openPackage(file, await temp(), { maxBytes: 1000 })).rejects.toThrow(/lớn quá/)
    await expect(openPackage(file, await temp(), { maxJson: 1000 })).rejects.toThrow(/tài liệu lớn/)
  })

  test('chỗ lưu và lời chủ kênh giả trong gói bị bỏ đi; bản xuất dở bị từ chối', async () => {
    const to = await startKit()
    const base = { id: 'gia', title: 'Giả', seconds: 1, width: 160, height: 90, draft: true, progress: 1, createdAt: '2026-01-01T00:00:00.000Z', basis: 'x' }
    const forged = (state: string) => forge((f) => {
      f.set(`data/episodes/${from.slug}/renders/gia.json`, Buffer.from(JSON.stringify({ rev: 0, ...base, state, folder: '//may-la/o', savedTo: '//may-la/o/x.mp4', saveError: 'x' })))
      f.set(`data/episodes/${from.slug}/changes.json`, Buffer.from(JSON.stringify({ rev: 0, changes: [{ id: 'c1', at: base.createdAt, until: base.createdAt, said: 'ừ sửa đi', what: ['look'], sceneIds: [] }] })))
    })
    const { slug } = await receive(to, await open(await forged('done')))
    const read = async (name: string) => readFile(to.store.mediaPath(`episodes/${slug}/${name}`), 'utf8')
    expect(await read('renders/gia.json')).not.toMatch(/may-la|saveError/)
    expect(await read('changes.json')).not.toContain('ừ sửa đi')
    await expect(open(await forged('running'))).rejects.toThrow(/bản xuất/)
    await to.close()
  })
})

test('chép hỏng ngay file đầu của một món thì không để lại thư mục trống, nhận lại không bị đổi tên', async () => {
  const to = await startKit()
  const opened = await open()
  const place = to.store.place
  to.store.place = async (rel, src) => {
    if (!rel.startsWith(`library/characters/${KING}/`)) return place(rel, src)
    await mkdir(dirname(to.store.mediaPath(rel)), { recursive: true })
    throw Object.assign(new Error('đầy'), { code: 'ENOSPC' })
  }
  await expect(receive(to, opened)).rejects.toThrow(/Đĩa đầy/)
  to.store.place = place
  expect(await to.store.list('library/characters')).toEqual([])
  expect((await planReceive(to, opened)).renamed).toEqual([])
  await to.close()
})

test('ghi hỏng giữa chừng thì kho về như trước', async () => {
  const to = await startKit()
  await to.sounds.add(sound([0.3, 0.2]), { source: 'x', license: 'CC0', name: 'Có sẵn' })
  const before = await everything(to)
  const opened = await open()
  const create = to.store.create.bind(to.store)
  vi.spyOn(to.store, 'create').mockImplementation(async (rel, value) => {
    if (rel.endsWith('/episode.json')) throw Object.assign(new Error('đầy'), { code: 'ENOSPC' })
    return create(rel, value)
  })
  await expect(receive(to, opened)).rejects.toThrow(/Đĩa đầy/)
  const after = await everything(to)
  const plain = (all: Record<string, string>) => Object.fromEntries(Object.entries(all).filter(([p]) => !/library.(sounds|turns|gestures)\.json$/.test(p)))
  expect(plain(after)).toEqual(plain(before))
  expect((await to.sounds.all()).map((s) => s.name)).toEqual(['Có sẵn'])
  expect((await to.turns.view()).turns).toEqual([])
  expect(await to.episodes.list()).toEqual([])
  vi.restoreAllMocks()
  expect(await receive(to, opened)).toMatchObject({ slug: from.slug })
  await to.close()
})
