import { readFile } from 'node:fs/promises'
import { z } from 'zod'
import { AGENTS, type AgentName } from '../shared/agents.ts'
import { ThemeSchema } from '../shared/settings.ts'
import type { Api, Tool } from './episodeTools.ts'
import { OwnerSaid, type Owner } from './ownerTools.ts'

const Folder = z.string().min(1).describe('Đường dẫn đầy đủ tới thư mục')

export function addSettingsTools(tool: Tool, owner: Owner, { get, post }: Pick<Api, 'get' | 'post'>): void {
  tool('get_status', 'Paper Puppet đang làm gì: số hình đang vẽ, số câu đang đọc, bản video đang xuất và bản vừa xong.', {}, true, () => get('/api/status'))
  tool('get_settings', 'Cài đặt: giao diện, icon dưới khay, mở cùng Windows, địa chỉ ComfyUI và giọng AI, thư mục dữ liệu và kết quả, lần sao lưu gần nhất.', {}, true, () => get('/api/settings'))
  owner('change_settings', 'Đổi cài đặt. Chỉ gửi trường cần đổi. rev lấy ở get_settings. Địa chỉ mới có tác dụng ngay.', {
    theme: ThemeSchema.optional().describe('system là theo Windows'),
    tray: z.boolean().optional().describe('App Windows: true thì bấm X chỉ ẩn xuống khay, app và MCP vẫn chạy, muốn tắt hẳn thì chủ kênh bấm chuột phải vào icon rồi chọn Thoát; false thì bấm X là tắt'),
    startup: z.boolean().optional().describe('App Windows: tự mở khi đăng nhập Windows, ẩn dưới khay nếu tray đang bật'),
    comfyUrl: z.string().optional(), voiceUrl: z.string().optional().describe('Chỉ nhận máy này hoặc máy trong mạng nhà'),
    voiceDir: Folder.optional().describe('Thư mục VieNeu-TTS tải từ GitHub và đã chạy uv sync, để start_voice bật được'),
    omniUrl: z.string().optional().describe('Địa chỉ giọng OmniVoice, chỉ nhận máy này hoặc máy trong mạng nhà'),
    omniDir: Folder.optional().describe('Thư mục đã cài OmniVoice, có .venv bên trong'),
    resultsDir: Folder.optional().describe('Nơi share_results ghi kết quả'),
  }, ({ rev, ...patch }) => ['/api/settings', patch])
  owner('use_data_folder', 'Dùng thư mục dữ liệu khác rồi tự bật lại server. Không chép hay dời dữ liệu cũ. Chỉ có trong app desktop, và khi không vẽ, đọc hay xuất.', { dataDir: Folder },
    ({ dataDir }) => ['/api/settings/data-dir', { dataDir }])
  tool('back_up', 'Sao lưu toàn bộ dữ liệu vào một file zip mới, trừ video đã xuất. Bỏ folder thì dùng nơi đã chọn lần trước.', { folder: Folder.optional(), ownerSaid: OwnerSaid }, false,
    ({ folder, ownerSaid }) => post('/api/backup', { folder }, ownerSaid))
  tool('get_update', 'Bản đang dùng, bản mới nếu có, tiến độ tải và lỗi gần nhất. Không hỏi lại GitHub.', {}, true, () => get('/api/update'))
  tool('check_update', 'Hỏi GitHub xem có bản Paper Puppet mới không. Chỉ có trong app desktop.', {}, false, () => post('/api/update/check', {}))
  tool('install_update', 'Tải bản mới, so mã rồi cài: app tự đóng và mở lại, kết nối MCP này sẽ ngắt. Trả lời ngay khi bắt đầu tải; xem tiến độ bằng get_update.', { ownerSaid: OwnerSaid }, false,
    ({ ownerSaid }) => post('/api/update/install', {}, ownerSaid))
  tool('set_update_token', 'Lưu hoặc xóa token GitHub dùng để xem bản mới khi repo còn riêng tư. Đừng xin chủ kênh dán token vào khung chat: tốt nhất họ dán ở Cài đặt, hoặc cho đường dẫn tới file chứa token. Đừng tự mở file đó.', {
    file: z.string().min(1).optional().describe('Đường dẫn đầy đủ tới file chữ chỉ chứa token'), remove: z.boolean().optional(), ownerSaid: OwnerSaid,
  }, false, async ({ file, remove, ownerSaid }) => {
    if (Boolean(file) === Boolean(remove)) throw new Error('Gửi một trong hai: file, hoặc remove: true')
    const token = file ? (await readFile(file, 'utf8').catch(() => { throw new Error(`Không đọc được file ${file}`) })).replace(/^\uFEFF/, '').trim() : null
    return post('/api/update/token', { token }, ownerSaid)
  })
  tool('list_agents', 'Agent nào trên máy này đã nối MCP với Paper Puppet.', {}, true, () => get('/api/agents'))
  tool('connect_agent', 'Nối hoặc ngắt Paper Puppet với một agent khác trên máy này. Agent đó phải mở lại mới thấy công cụ.', {
    agent: z.enum(Object.keys(AGENTS) as [AgentName]), connected: z.boolean(), ownerSaid: OwnerSaid,
  }, false, ({ agent, connected, ownerSaid }) => post(`/api/agents/${agent}`, { connected }, ownerSaid))
  tool('read_guide', 'Hướng dẫn làm việc chi tiết. Đọc trước khi bắt đầu: style (chọn style, vẽ nhân vật), script (tư liệu, lời, chia cảnh, short), dialogue (viết và sửa lời thoại cho tự nhiên, hết giọng AI), interaction (chia cảnh sao cho nhân vật cầm, đưa, né, phản ứng với đồ vật và cảnh vật), director (góp ý cả tập, nhịp, cỡ cảnh, tiếng động), voice (lồng tiếng bằng VieNeu hoặc OmniVoice, chọn giọng từng vai), video (dựng, xuất), continuity (rà cả tập xem lời, nền, đạo cụ, nhân vật có khớp nhau không), publish (ảnh bìa, tiêu đề, mô tả, hashtag), auto (làm nguyên một tập không chờ duyệt).', {
    topic: z.enum(['style', 'script', 'dialogue', 'interaction', 'director', 'voice', 'video', 'continuity', 'publish', 'auto']),
  }, true, async ({ topic }) => (await get(`/api/guides/${topic}`)).guide)
}
