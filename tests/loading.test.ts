import { createElement, type FunctionComponent } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeAll, expect, test, vi } from 'vitest'

// Vẽ tĩnh thì không có effect nào chạy, nên đây đúng là lúc trang vừa mở và chưa có câu trả lời nào.
beforeAll(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} }))

const act = async () => true
const nothing = () => {}
const live = { value: null, put: nothing }
const episode = { slug: 'bach-dang', title: 'Bạch Đằng', topic: '' }
const data = { meta: { expressions: {}, samples: {} }, jobs: [], candidates: [], active: null, versions: [], channelRev: 0, characters: [], library: { background: [], prop: [] } }
const item = { name: 'Cọc gỗ', description: '' }
const settings = { theme: 'dark', dataDir: 'C:/x', resultsDir: 'C:/y', comfyUrl: '', voiceUrl: '', omniUrl: '' }

const SCREENS: [string, () => Promise<unknown>, object][] = [
  ['cả trang', async () => (await import('../src/web/App.tsx')).App, {}],
  ['Tập phim', async () => (await import('../src/web/studio/StudioTab.tsx')).StudioTab, { data, act, go: nothing }],
  ['Thông tin chi tiết của tập', async () => (await import('../src/web/studio/Details.tsx')).Details, { card: { ...episode, stage: 'Đã xuất', changedAt: '2027-01-02T03:00:00.000Z', built: true }, close: nothing, open: nothing }],
  ['Bản sao lưu của tập', async () => (await import('../src/web/studio/Copies.tsx')).Copies, { card: episode, act, close: nothing }],
  ['Kịch bản', async () => (await import('../src/web/script/ScriptTab.tsx')).ScriptTab, { data, act }],
  ['Chia sẻ tập', async () => (await import('../src/web/script/Share.tsx')).Share, { episode, live, act }],
  ['Nhận tập', async () => (await import('../src/web/script/Receive.tsx')).Receive, { live, act, data, onOpen: nothing }],
  ['Nhờ AI khác viết', async () => (await import('../src/web/script/StoryPrompt.tsx')).StoryPrompt, { episode }],
  ['Phác thảo', async () => (await import('../src/web/script/Sketch.tsx')).Sketch, { slug: 'a', beatId: 'b', version: '1' }],
  ['Giọng', async () => (await import('../src/web/voice/VoiceStep.tsx')).VoiceStep, { detail: { episode, script: { beats: [], cast: [] } }, act }],
  ['Giọng OmniVoice', async () => (await import('../src/web/voice/OmniVoices.tsx')).Shelf, { act, running: true, reload: act }],
  ['Dựng video', async () => (await import('../src/web/video/VideoTab.tsx')).VideoTab, { data, act, go: nothing }],
  ['Đăng video', async () => (await import('../src/web/video/Publish.tsx')).PublishPanel, { slug: 'a', title: 'A', shortId: null, at: 0, seconds: 9, meta: data.meta, act }],
  ['Ảnh bìa', async () => (await import('../src/web/video/Cover.tsx')).CoverEditor, { slug: 'a', card: { id: 'c', version: '1' }, seconds: 9, meta: data.meta, act, onSaved: act }],
  ['Xuất video', async () => (await import('../src/web/video/RenderPanel.tsx')).RenderPanel, { slug: 'a', rev: 1, shorts: [], shortId: null, act, go: nothing, jump: nothing }],
  ['Kho, Món của tôi', async () => (await import('../src/web/paper/Parts.tsx')).OwnPartsLibrary, { act }],
  ['Kho, Kiểu quay', async () => (await import('../src/web/paper/Turns.tsx')).TurnLibrary, { act, characters: [], moods: {} }],
  ['Kho, Cử chỉ', async () => (await import('../src/web/paper/Gestures.tsx')).GestureLibrary, { act, characters: [] }],
  ['Kho, Âm thanh', async () => (await import('../src/web/sounds.tsx')).SoundLibrary, { act }],
  ['lắp nhân vật', async () => (await import('../src/web/paper/Kit.tsx')).PersonKit, { ...item, moods: {}, act, save: act, onClose: nothing }],
  ['lắp đạo cụ', async () => (await import('../src/web/paper/Kit.tsx')).ItemKit, { kind: 'prop', item, act, save: act, onClose: nothing }],
  ['Cài đặt', async () => (await import('../src/web/SettingsTab.tsx')).SettingsTab, { settings, put: nothing, doctor: null, act }],
]

test.each(SCREENS)('chưa có dữ liệu thì báo đang tải, không để trống: %s', async (_, load, props) => {
  const html = renderToStaticMarkup(createElement((await load()) as FunctionComponent<object>, props))
  expect(html).toMatch(/class="loading[^"]*" role="status"/)
}, 60_000)
