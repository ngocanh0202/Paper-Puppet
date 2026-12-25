import { readFile } from 'node:fs/promises'
import { extname, isAbsolute } from 'node:path'
import { z } from 'zod'
import type { VoiceLineView, VoiceView } from '../shared/voice.ts'
import type { Api, Tool } from './episodeTools.ts'

export const VIDEO_INSTRUCTIONS = `
Giọng và dựng video. Một người dẫn chuyện đọc hết mọi câu, kể cả lời thoại.
- Chỉ dùng giọng của chính chủ kênh hoặc giọng được phép dùng. Không nhân bản giọng người khác.
- Giọng AI chạy trên máy này: gọi check_voice trước speak_lines. Đọc chạy nền, xem tiến độ bằng check_voice. Tắt thì báo chủ kênh cách bật, không tự cài hay tải model.
- Bản thu của chủ kênh luôn được ưu tiên: file hay giọng AI bạn thêm sau không thay nó.`

const Id = z.string().min(1)
const Slug = Id.describe('slug của tập')
const AUDIO = ['.wav', '.mp3', '.m4a', '.webm', '.ogg']

const lineView = ({ lineId, beatId, speaker, text, takes, chosen, stale, seconds }: VoiceLineView) => ({
  lineId, beatId, speaker, text, seconds: Math.round(seconds * 10) / 10, stale, chosen,
  takes: takes.map(({ id, file, source, voice, nonCommercial }) => ({ id, file, source, voice, nonCommercial })),
})

export function addVideoTools(tool: Tool, { get, post, upload }: Api): void {
  const at = (slug: string, rest: string) => `/api/episodes/${encodeURIComponent(slug)}/${rest}`

  tool('get_voice', 'Giọng của từng câu: bản thu, bản đang dùng, câu nào chưa có giọng hoặc giọng đã cũ. missingOnly để chỉ xem câu cần đọc.', {
    slug: Slug, missingOnly: z.boolean().optional(),
  }, true, async ({ slug, missingOnly }) => {
    const { rev, seconds, recorded, lines }: VoiceView = await get(at(slug, 'voice'))
    return { rev, seconds: Math.round(seconds), recorded, total: lines.length, lines: lines.filter((l) => !missingOnly || !l.chosen || l.stale).map(lineView) }
  })
  tool('check_voice', 'Dịch vụ giọng AI có đang chạy không, các giọng có sẵn, còn bao nhiêu câu đang chờ đọc, câu nào bị lỗi.', {}, true, () => get('/api/tts'))
  tool('speak_lines', 'Đọc bằng giọng AI. Bỏ lineIds là mọi câu chưa có giọng hoặc giọng đã cũ. Bỏ voice là giọng trong hồ sơ kênh (narratorVoice).', {
    slug: Slug, lineIds: z.array(Id).min(1).optional(), voice: z.string().optional().describe('Tên giọng trong check_voice'),
  }, false, ({ slug, ...body }) => post(at(slug, 'voice/speak'), body))
  tool('cancel_speaking', 'Dừng đọc, bỏ mọi câu đang chờ. Câu đã đọc xong vẫn còn.', {}, false, () => post('/api/tts/cancel'))
  tool('add_voice_file', `Thêm một file tiếng có sẵn trên máy này làm bản thu của một câu (${AUDIO.join(', ')}). Tối đa 60 giây và 20 MB.`, {
    slug: Slug, lineId: Id, path: Id.describe('Đường dẫn tuyệt đối tới file'),
  }, false, async ({ slug, lineId, path }) => {
    if (!isAbsolute(path) || !AUDIO.includes(extname(path).toLowerCase())) throw new Error(`Cần đường dẫn tuyệt đối tới file ${AUDIO.join(', ')}`)
    const audio = await readFile(path).catch(() => { throw new Error(`Không đọc được file ${path}`) })
    const { lines }: VoiceView = await upload(at(slug, `voice/${encodeURIComponent(lineId)}/takes?source=upload`), audio)
    return lineView(lines.find((l) => l.lineId === lineId)!)
  })
}
