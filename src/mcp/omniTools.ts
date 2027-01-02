import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { z } from 'zod'
import { DESIGN_TEXT, NO_MONEY, SAMPLE_SECONDS, VoiceDesignSchema, omniName, type OmniVoicesView } from '../shared/voice.ts'
import type { Api, Tool } from './episodeTools.ts'
import { OwnerSaid } from './ownerTools.ts'
import { AUDIO, readAudio } from './videoTools.ts'

const Name = z.string().trim().min(1)

/** Giọng OmniVoice: mỗi giọng là một đoạn mẫu do app giữ. */
export function addOmniTools(tool: Tool, { get, post, download }: Pick<Api, 'get' | 'post'> & { download: (path: string) => Promise<Buffer> }): void {
  tool('list_omni_voices', `Các giọng OmniVoice của kênh: tên, lời của đoạn mẫu, lấy từ file hay tả bằng chữ. voice là tên dùng trong set_cast_voices, preview_voice. Giọng OmniVoice ${NO_MONEY}: nói rõ với chủ kênh trước khi dùng, và chỉ dùng khi họ chọn.`, {}, true, async () => {
    const { rev, voices }: OmniVoicesView = await get('/api/omni/voices')
    return { rev, voices: voices.map(({ name, text, seconds, source }) => ({ name, voice: omniName(name), text, seconds, source })) }
  })
  tool('design_omni_voice', 'Tạo một giọng OmniVoice theo mô tả và đọc một câu mẫu, lưu ra file tạm để chủ kênh nghe. Chưa thêm vào kho. Mỗi lần gọi ra một giọng hơi khác. Chủ kênh ưng thì add_omni_voice với đúng file đó và source: design. OmniVoice phải đang chạy (start_voice với engine: omnivoice). Phần tả giọng chỉ được huấn luyện bằng tiếng Trung và tiếng Anh nên tiếng Việt có thể không ổn định.', VoiceDesignSchema.shape, false, async (design) => {
    const audio = await download(`/api/omni/design?${new URLSearchParams(Object.entries(design).filter(([, v]) => v !== undefined) as [string, string][])}`)
    const file = join(await mkdtemp(join(tmpdir(), 'paper-puppet-')), 'giong-moi.wav')
    await writeFile(file, audio)
    return { text: DESIGN_TEXT, file }
  })
  tool('add_omni_voice', `Thêm một giọng OmniVoice vào kho từ đoạn mẫu có sẵn trên máy này (${AUDIO.join(', ')}), dài ${SAMPLE_SECONDS.min}-${SAMPLE_SECONDS.max} giây, một người nói, không nhạc. Chỉ nhận giọng của chính chủ kênh hoặc của người đã cho phép: hỏi rõ điều này, rồi chép câu họ xác nhận vào ownerSaid. Không dùng giọng người nổi tiếng hay giọng cắt từ video của người khác.`, {
    name: Name, path: Name.describe('Đường dẫn tuyệt đối tới file'), source: z.enum(['file', 'design']).describe('design: file do design_omni_voice tạo ra. Còn lại là file'),
    text: z.string().optional().describe('Bắt buộc khi source là file: chép đúng từng chữ lời trong đoạn mẫu. Bạn không nghe được nên hỏi chủ kênh, đừng đoán'), ownerSaid: OwnerSaid,
  }, false, async ({ name, path, source, text = '', ownerSaid }) => {
    const { rev }: OmniVoicesView = await post(`/api/omni/voices?${new URLSearchParams({ name, text, source, ...(source === 'file' && { allowed: '1' }) })}`, await readAudio(path), ownerSaid)
    return { saved: true, rev, voice: omniName(name) }
  })
  tool('remove_omni_voice', 'Xóa hẳn một giọng OmniVoice cùng đoạn mẫu của nó, KHÔNG lấy lại được. Câu đã đọc bằng giọng đó vẫn còn. name và rev lấy ở list_omni_voices.', {
    name: Name, rev: z.number().int(), ownerSaid: OwnerSaid,
  }, false, async ({ name, rev, ownerSaid }) => ({ saved: true, rev: (await post('/api/omni/voices/remove', { name, rev }, ownerSaid)).rev }))
}
