import { readFile } from 'node:fs/promises'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { ConflictError } from '../src/server/store.ts'
import { H, W, pixels, puppet } from './drawing.ts'
import { CHANNEL, startKit, type Kit } from './kit.ts'

let kit: Kit
beforeEach(async () => void (kit = await startKit()))
afterEach(() => kit.close())

const drawExpression = async (slug: string, name = 'so') => {
  await kit.characters.generateExpression(slug, name, {})
  await kit.queue.idle()
  return kit.characters.get(slug)
}

test('không tạo được nhân vật khi kênh chưa khóa style', async () => {
  await expect(kit.characters.create(CHANNEL, { name: 'Lính', description: 'a soldier' })).rejects.toThrow('chưa chốt style')
})

test('nhân vật trùng tên nhân vật mẫu lấy hình mẫu làm phương án đầu', async () => {
  const style = await kit.lockedStyle()
  const c = await kit.characters.create(CHANNEL, { name: 'Hoằng Tháo' })
  expect(c.slug).toBe('hoang-thao')
  expect(c.options.map((o) => o.file)).toEqual([style.samples['hoang-thao']!.file])
  expect(c.description).toContain('naval commander')
})

test('nhân vật mới cần có mô tả, trùng tên thì thêm số', async () => {
  await kit.lockedStyle()
  await expect(kit.characters.create(CHANNEL, { name: 'Ngô Quyền' })).rejects.toThrow('mô tả')
  await kit.characters.create(CHANNEL, { name: 'Ngô Quyền', description: 'a king' })
  expect((await kit.characters.create(CHANNEL, { name: 'Ngo Quyen', description: 'a king' })).slug).toBe('ngo-quyen-2')
})

test('4 phương án có 4 seed khác nhau, cùng styleVersion, bám hình mẫu của style', async () => {
  const style = await kit.lockedStyle()
  const { slug } = await kit.characters.create(CHANNEL, { name: 'Ngô Quyền', description: 'a calm king' })
  const jobs = await kit.characters.generateOptions(slug, { note: 'bigger hat' })
  await kit.queue.idle()
  const { options } = await kit.characters.get(slug)
  expect(new Set(options.map((o) => o.seed)).size).toBe(4)
  expect(new Set(options.map((o) => o.styleVersion))).toEqual(new Set([1]))
  expect(jobs[0]!.refFiles).toEqual(style.refs)
  expect(jobs[0]!.params.prompt).toContain('a calm king')
  expect(jobs[0]!.params.prompt).toContain('bigger hat')
})

test('vẽ lại theo nhận xét giữ nguyên các phương án cũ', async () => {
  await kit.lockedStyle()
  const { slug } = await kit.characters.create(CHANNEL, { name: 'A', description: 'a king' })
  await kit.characters.generateOptions(slug, {})
  await kit.queue.idle()
  const before = (await kit.characters.get(slug)).options
  await kit.characters.generateOptions(slug, { note: 'smaller', count: 2 })
  await kit.queue.idle()
  const after = (await kit.characters.get(slug)).options
  expect(after).toHaveLength(6)
  expect(after.slice(0, 4)).toEqual(before)
})

test('thiếu hình gốc, thiếu khung mặt hoặc biểu cảm lạ: từ chối trước khi gửi ComfyUI', async () => {
  await kit.lockedStyle()
  let c = await kit.characters.create(CHANNEL, { name: 'Hoằng Tháo' })
  const sent = kit.comfy.submitted.length
  await expect(kit.characters.generateExpression(c.slug, 'so', {})).rejects.toThrow('hình gốc')
  c = await kit.characters.chooseBase(c.slug, c.options[0]!.id, c.rev)
  await expect(kit.characters.generateExpression(c.slug, 'so', {})).rejects.toThrow('khung mặt')
  await expect(kit.characters.generateExpression(c.slug, 'buon-ngu', {})).rejects.toThrow('Không có biểu cảm')
  await expect(kit.characters.setFaceBox(c.slug, { x: 180, y: 0, w: 90, h: 90 }, c.rev)).rejects.toThrow('vượt ra ngoài')
  expect(kit.comfy.submitted).toHaveLength(sent)
  expect(kit.queue.list().every((j) => j.state === 'done')).toBe(true)
})

test('biểu cảm có cặp miệng đóng/mở, giống hình gốc từng byte ngoài khung mặt', async () => {
  const c = await kit.readyCharacter()
  kit.comfy.setImage(() => puppet({ background: '#00ff00', body: '#00ffff', face: '#ff0000' }))
  const [drawn] = (await drawExpression(c.slug)).expressions.so!
  const base = await pixels(await readFile(kit.store.mediaPath(c.options[0]!.file)))
  for (const asset of [drawn!.closed!, drawn!.open!]) {
    const p = await pixels(await readFile(kit.store.mediaPath(asset.file)))
    let changed = 0
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const inside = x >= 50 && x < 140 && y >= 40 && y < 120
      if (!inside && String(p.at(x, y)) !== String(base.at(x, y))) changed++
    }
    expect(changed).toBe(0)
    expect(p.at(95, 80)).toEqual([255, 0, 0, 255])
    expect(asset.warning).toContain('lệch')
  }
})

test('phương án nền hỏng: giữ hình, có cảnh báo, không chọn làm gốc được', async () => {
  await kit.lockedStyle()
  const { slug } = await kit.characters.create(CHANNEL, { name: 'A', description: 'a king' })
  kit.comfy.setImage(() => puppet({ background: '#ffffff' }))
  await kit.characters.generateOptions(slug, { count: 1 })
  await kit.queue.idle()
  const c = await kit.characters.get(slug)
  expect(c.options[0]).toMatchObject({ warning: expect.stringContaining('Không tách được nền') })
  expect(c.options[0]!.cutoutFile).toBeUndefined()
  await expect(kit.characters.chooseBase(slug, c.options[0]!.id, c.rev)).rejects.toThrow('chưa tách được nền')
})

test('chưa vẽ xong cả cặp thì không duyệt được', async () => {
  const c = await kit.readyCharacter()
  kit.comfy.hold(true)
  await kit.characters.generateExpression(c.slug, 'so', {})
  const { rev } = await kit.characters.get(c.slug)
  await expect(kit.characters.review(c.slug, { expression: 'so', index: 0 }, 'approved', undefined, rev)).rejects.toThrow('chưa đủ')
  kit.comfy.hold(false)
})

test('vẽ lại biểu cảm đã duyệt: bản cũ vẫn dùng cho tới khi bản mới được duyệt', async () => {
  const { slug } = await kit.readyCharacter()
  let c = await drawExpression(slug)
  c = await kit.characters.review(slug, { expression: 'so', index: 0 }, 'approved', undefined, c.rev)
  const first = await kit.characters.approvedFiles(slug)
  expect(first.so).toEqual({ closed: c.expressions.so![0]!.closed!.cutoutFile, open: c.expressions.so![0]!.open!.cutoutFile })
  c = await drawExpression(slug)
  expect(await kit.characters.approvedFiles(slug)).toEqual(first)
  await kit.characters.review(slug, { expression: 'so', index: 1 }, 'approved', undefined, c.rev)
  expect((await kit.characters.approvedFiles(slug)).so).not.toEqual(first.so)
})

test('trả lại thì lưu nhận xét và không vào danh sách đã duyệt', async () => {
  const { slug } = await kit.readyCharacter()
  const c = await drawExpression(slug)
  const after = await kit.characters.review(slug, { expression: 'so', index: 0 }, 'rejected', 'mắt to hơn', c.rev)
  expect(after.expressions.so![0]).toMatchObject({ status: 'rejected', note: 'mắt to hơn' })
  expect(await kit.characters.approvedFiles(slug)).toEqual({})
})

test('đổi hình gốc: bị chặn khi đã duyệt biểu cảm, nếu chưa thì biểu cảm cũ bị loại', async () => {
  const { slug, options } = await kit.readyCharacter()
  await kit.characters.generateOptions(slug, { count: 1 })
  await kit.queue.idle()
  let c = await drawExpression(slug)
  const other = c.options.find((o) => o.id !== options[0]!.id)!
  c = await kit.characters.chooseBase(slug, other.id, c.rev)
  expect(c.expressions.so![0]!.status).toBe('rejected')
  expect(c.faceBox).toBeUndefined()
  await expect(kit.characters.review(slug, { expression: 'so', index: 0 }, 'approved', undefined, c.rev)).rejects.toThrow('hình gốc cũ')
  await kit.characters.setFaceBox(slug, { x: 50, y: 40, w: 90, h: 80 }, c.rev)
  c = await drawExpression(slug)
  c = await kit.characters.review(slug, { expression: 'so', index: 1 }, 'approved', undefined, c.rev)
  await expect(kit.characters.chooseBase(slug, options[0]!.id, c.rev)).rejects.toThrow('đã duyệt biểu cảm')
})

test('duyệt với rev cũ bị từ chối', async () => {
  const { slug, rev } = await kit.readyCharacter()
  await drawExpression(slug)
  await expect(kit.characters.review(slug, { expression: 'so', index: 0 }, 'approved', undefined, rev)).rejects.toBeInstanceOf(ConflictError)
})

test('hình về cùng lúc với thao tác của chủ kênh: không mất bên nào', async () => {
  const { slug } = await kit.readyCharacter()
  await kit.characters.generateOptions(slug, { count: 4 })
  for (let i = 0; i < 20; i++) {
    const c = await kit.characters.get(slug)
    await kit.characters.setFaceBox(slug, { x: 50, y: 40, w: 60 + i, h: 80 }, c.rev).catch((e) => {
      if (!(e instanceof ConflictError)) throw e
    })
  }
  await kit.queue.idle()
  const c = await kit.characters.get(slug)
  expect(c.options).toHaveLength(5)
  expect(c.faceBox!.w).toBeGreaterThan(60)
})

test('file lạ trong thư mục nhân vật không làm hỏng danh sách', async () => {
  const { slug } = await kit.readyCharacter()
  await kit.store.saveMedia('library/characters/desktop.ini', Buffer.from('x'))
  expect((await kit.characters.list()).map((c) => c.slug)).toEqual([slug])
})
