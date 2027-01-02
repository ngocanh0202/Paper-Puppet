import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { Api } from './episodeTools.ts'

/** Lệnh gọi sẵn: người dùng chọn trong agent (opencode, Claude Code hiện thành lệnh gạch chéo), kèm luôn hướng dẫn của phần đó. */
const COMMANDS: Record<string, { topic: string; title: string; description: string; first: string }> = {
  'nhan-vat': { topic: 'style', title: 'Nhân vật', description: 'Chọn style, vẽ nhân vật, biểu cảm, nền, đạo cụ, tạo cử chỉ', first: 'xem list_styles và list_characters' },
  'kich-ban': { topic: 'script', title: 'Kịch bản', description: 'Tìm tư liệu, viết lời, chia cảnh, cắt short cho một tập', first: 'xem get_channel_profile và list_episodes' },
  'loi-thoai': { topic: 'dialogue', title: 'Lời thoại', description: 'Viết hoặc sửa lời cho tự nhiên, hài hơn, hết giọng AI', first: 'xem list_episodes, rồi read_episode và check_dialogue của tập' },
  'tuong-tac': { topic: 'interaction', title: 'Tương tác', description: 'Cho nhân vật cầm, đưa, né, phản ứng với đồ vật và cảnh vật, thay vì chỉ đứng nói', first: 'xem list_episodes, rồi check_scenes và view_sketch của tập' },
  'dao-dien': { topic: 'director', title: 'Đạo diễn', description: 'Xem lại cốt truyện cả tập, nhịp cắt, tiếng động, hiệu ứng', first: 'xem list_episodes rồi đọc cả tập bằng read_episode' },
  'long-tieng': { topic: 'voice', title: 'Lồng tiếng', description: 'Chọn giọng VieNeu cho từng nhân vật, đọc cả tập, đọc lại câu hỏng', first: 'xem list_episodes, check_voice và get_voice của tập' },
  'dung-video': { topic: 'video', title: 'Dựng video', description: 'Đọc giọng, dựng, chỉnh timeline và xuất MP4', first: 'xem list_episodes và get_timeline của tập' },
  'lien-mach': { topic: 'continuity', title: 'Rà liền mạch', description: 'Rà cả tập: cảnh trước nối cảnh sau, nền hợp chuyện, đạo cụ, nhân vật, lời khớp với hình', first: 'xem list_episodes, rồi read_episode và get_timeline của tập' },
  'dang-video': { topic: 'publish', title: 'Đăng video', description: 'Làm ảnh bìa, đặt tiêu đề, viết mô tả và hashtag', first: 'xem list_episodes và get_publish của tập' },
  'tu-dong': { topic: 'auto', title: 'Làm tự động', description: 'Làm nguyên một tập từ tư liệu tới video, không chờ duyệt từng bước', first: 'xem list_episodes và get_auto_mode của tập đang làm' },
}
const Work = z.string().optional().describe('Việc cần làm, đặt trong dấu ngoặc kép. Bỏ trống thì agent sẽ hỏi')

export function addPrompts(server: McpServer, get: Api['get']): void {
  for (const [name, { topic, title, description, first }] of Object.entries(COMMANDS)) server.registerPrompt(name, { title, description, argsSchema: { viec: Work } }, async ({ viec }) => {
    const typed = viec?.trim() ?? ''
    // Có app điền nguyên chỗ trống "$1" khi người dùng không gõ gì.
    const work = /^\$(\d+|ARGUMENTS)$/.test(typed) ? '' : typed
    const { guide } = await get(`/api/guides/${topic}`)
    const task = work
      ? `Việc chủ kênh giao: "${work}". Nếu câu này trông bị cụt hoặc chưa rõ tập nào thì hỏi lại một câu trước khi làm.`
      : `Chủ kênh chưa nói việc cụ thể: ${first}, tóm tắt ngắn đang có gì, rồi hỏi chủ kênh muốn làm gì.`
    return {
      description,
      messages: [{ role: 'user' as const, content: { type: 'text' as const, text: `${guide}\n\n---\nBạn đã đọc xong hướng dẫn, không cần gọi read_guide ${topic} nữa. Làm bằng công cụ của Paper Puppet, trả lời bằng tiếng Việt dễ hiểu.\n${task}\nChọn lệnh này chỉ để bắt đầu, không phải lời duyệt: đừng dùng nó làm ownerSaid.` } }],
    }
  })
}
