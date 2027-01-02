import { afterEach, beforeEach, expect, test } from 'vitest'
import { createApp } from '../src/server/app.ts'
import { storyPrompt } from '../src/server/storyPrompt.ts'
import { MAX_RULES } from '../src/shared/rules.ts'
import { CHANNEL } from './kit.ts'
import { startEpisodeKit, type EpisodeKit } from './episodeKit.ts'

let kit: EpisodeKit
beforeEach(async () => { kit = await startEpisodeKit() })
afterEach(() => kit.close())
const add = (rule: object = {}, rev = 0) => kit.profiles.addRule(CHANNEL, { text: 'Đừng cắt sát mặt quá', about: 'canh', ...rule }, rev)

test('thêm, sửa, xóa luật; luật nhớ nó rút ra từ tập nào', async () => {
  let p = await add({ text: '  Đừng   cắt sát mặt quá ', from: { slug: kit.slug, at: 75 } })
  expect(p.rules).toEqual([{ id: expect.any(String), text: 'Đừng cắt sát mặt quá', about: 'canh', from: { slug: kit.slug, title: 'Bạch Đằng', at: 75 } }])
  const id = p.rules![0]!.id
  p = await kit.profiles.editRule(CHANNEL, id, { text: 'Cận cảnh thì thấy cả vai', about: 'hinh' }, p.rev)
  expect(p.rules![0]).toMatchObject({ id, text: 'Cận cảnh thì thấy cả vai', about: 'hinh', from: { at: 75 } })
  await expect(kit.profiles.removeRule(CHANNEL, 'khong-co', p.rev)).rejects.toThrow('Không có luật')
  expect((await kit.profiles.removeRule(CHANNEL, id, p.rev)).rules).toEqual([])
})

test('luật trống, dài quá, trùng, quá nhiều hay rev cũ thì báo', async () => {
  await expect(add({ text: ' ' })).rejects.toThrow('Hãy viết')
  await expect(add({ text: 'a'.repeat(201) })).rejects.toThrow('200')
  let p = await add()
  await expect(add({ text: 'đừng cắt sát mặt quá' }, p.rev)).rejects.toThrow('đã có')
  await expect(add({ text: 'Khác' }, 0)).rejects.toThrow('thay đổi')
  for (let i = 1; i < MAX_RULES; i++) p = await add({ text: `Luật ${i}` }, p.rev)
  await expect(add({ text: 'Thừa' }, p.rev)).rejects.toThrow(String(MAX_RULES))
})

test('lưu hồ sơ từ trang cũ không làm mất luật; luật về lời vào cả lời nhờ AI khác viết', async () => {
  const app = createApp(kit)
  const p = await add({ about: 'loi', text: 'Mở đầu phải hiểu ngay' })
  const { rules: _, ...old } = p
  const res = await app.inject({ method: 'POST', url: '/api/profile', payload: { ...old, voice: 'Mới', rules: [] } })
  expect(res.json()).toMatchObject({ voice: 'Mới', rules: [{ text: 'Mở đầu phải hiểu ngay' }] })
  expect(storyPrompt({ topic: 'x', profile: res.json() })).toContain('- Mở đầu phải hiểu ngay')
  await app.close()
})

test('agent không tự ghi luật: phải kèm lời chủ kênh, kể cả khi tập đang tự động', async () => {
  const app = createApp(kit)
  await kit.auto.set(kit.slug, true)
  const res = await app.inject({ method: 'POST', url: '/api/profile/rules', headers: { 'x-paper-puppet-actor': 'agent' }, payload: { text: 'Tự ghi', about: 'loi', rev: 0 } })
  expect(res.statusCode).toBe(403)
  expect((await kit.profiles.get(CHANNEL)).rules).toBeUndefined()
  await app.close()
})
