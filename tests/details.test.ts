import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import type { PostView } from '../src/shared/publish.ts'
import type { RenderView } from '../src/shared/render.ts'
import { exportedOf, folderOf, Video } from '../src/web/studio/Details.tsx'

const made = (id: string, extra: Partial<RenderView> = {}): RenderView => ({ id, title: 'Video dài', draft: false, state: 'done', progress: 1, width: 1920, height: 1080, seconds: 65, file: `${id}.mp4`, createdAt: '2027-01-02T03:00:00.000Z', outdated: false, ...extra })

test('mỗi video nói đúng đã xuất hay chưa, và mở đúng file', () => {
  expect(exportedOf([])).toEqual({ tone: 'dim', text: 'Chưa xuất' })
  expect(exportedOf([made('a')])).toMatchObject({ text: 'Đã xuất', file: { id: 'a' } })
  // Bản nháp làm sau không che mất bản thật.
  expect(exportedOf([made('nhap', { draft: true }), made('that')])).toMatchObject({ text: 'Đã xuất', file: { id: 'that' } })
  expect(exportedOf([made('nhap', { draft: true })])).toMatchObject({ tone: 'warning', text: 'Mới xuất bản nháp', file: { id: 'nhap' } })
  expect(exportedOf([made('a', { outdated: true })])).toMatchObject({ tone: 'warning', text: 'Đã xuất, nhưng tập đã sửa sau đó' })
  expect(exportedOf([made('b', { state: 'running', progress: 0.429, file: undefined }), made('a')])).toMatchObject({ text: 'Đang xuất 42%', file: { id: 'a' } })
  expect(exportedOf([made('b', { state: 'waiting', draft: true, file: undefined })])).toEqual({ tone: 'busy', text: 'Đang chờ xuất nháp' })
  expect(exportedOf([made('b', { state: 'failed', error: 'Ổ đĩa đầy', file: undefined }), made('a')])).toMatchObject({ text: 'Đã xuất', error: 'Lần xuất gần nhất bị lỗi. Ổ đĩa đầy' })
  expect(exportedOf([made('b', { state: 'cancelled', file: undefined })])).toEqual({ tone: 'dim', text: 'Chưa xuất' })
})

test('thư mục chứa bản chép, kể cả khi chép thẳng vào gốc ổ đĩa', () => {
  expect(folderOf('D:\\Video của tôi\\a.mp4')).toBe('D:\\Video của tôi')
  expect(folderOf('D:\\a.mp4')).toBe('D:\\')
})

test('video dài và short không lẫn nhau', () => {
  const all = [made('s', { shortId: 's1' })]
  expect(exportedOf(all).text).toBe('Chưa xuất')
  expect(exportedOf(all, 's1').file?.id).toBe('s')
})

test('có tiêu đề, mô tả, hashtag; chưa viết thì nói rõ', () => {
  const post: PostView = { titles: [], title: 'Bạch Đằng: cọc ngầm', description: 'Ngô Quyền đóng cọc.', hashtags: [], owner: [], name: 'Cọc', shortId: 's1', allHashtags: ['LịchSử'], text: 'Ngô Quyền đóng cọc.\n\n#LịchSử', issues: [] }
  const show = (p: PostView) => renderToStaticMarkup(createElement(Video, { post: p, exported: exportedOf([]) }))
  const full = show(post)
  for (const x of ['Short: Cọc', 'Bạch Đằng: cọc ngầm', 'Ngô Quyền đóng cọc.', '#LịchSử', 'Chép tiêu đề', 'Chép mô tả', 'Chưa xuất']) expect(full).toContain(x)
  const bare = show({ ...post, title: '', description: '', allHashtags: [], text: '' })
  expect(bare).toContain('Chưa có tiêu đề')
  expect(bare).toContain('Chưa có mô tả')
  expect(bare).not.toContain('Chép')
})
