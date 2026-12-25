import { z } from 'zod'
import { AGENTS, type AgentName } from '../shared/agents.ts'
import { ThemeSchema } from '../shared/settings.ts'
import type { Api, Tool } from './episodeTools.ts'
import { OwnerSaid, type Owner } from './ownerTools.ts'

const Folder = z.string().min(1).describe('Đường dẫn đầy đủ tới thư mục')

export function addSettingsTools(tool: Tool, owner: Owner, { get, post }: Pick<Api, 'get' | 'post'>): void {
  tool('get_status', 'Paper Puppet đang làm gì: số hình đang vẽ, số câu đang đọc, bản video đang xuất và bản vừa xong.', {}, true, () => get('/api/status'))
  tool('get_settings', 'Cài đặt: giao diện, địa chỉ ComfyUI và giọng AI, thư mục dữ liệu và kết quả, lần sao lưu gần nhất.', {}, true, () => get('/api/settings'))
  owner('change_settings', 'Đổi cài đặt. Chỉ gửi trường cần đổi. rev lấy ở get_settings. Địa chỉ mới có tác dụng ngay.', {
    theme: ThemeSchema.optional().describe('system là theo Windows'), comfyUrl: z.string().optional(), voiceUrl: z.string().optional().describe('Chỉ nhận máy này hoặc máy trong mạng nhà'),
    resultsDir: Folder.optional().describe('Nơi share_results ghi kết quả'),
  }, ({ rev, ...patch }) => ['/api/settings', patch])
  owner('use_data_folder', 'Dùng thư mục dữ liệu khác rồi tự bật lại server. Không chép hay dời dữ liệu cũ. Chỉ có trong app desktop, và khi không vẽ, đọc hay xuất.', { dataDir: Folder },
    ({ dataDir }) => ['/api/settings/data-dir', { dataDir }])
  tool('back_up', 'Sao lưu toàn bộ dữ liệu vào một file zip mới, trừ video đã xuất. Bỏ folder thì dùng nơi đã chọn lần trước.', { folder: Folder.optional(), ownerSaid: OwnerSaid }, false,
    ({ folder, ownerSaid }) => post('/api/backup', { folder }, ownerSaid))
  tool('list_agents', 'Agent nào trên máy này đã nối MCP với Paper Puppet.', {}, true, () => get('/api/agents'))
  tool('connect_agent', 'Nối hoặc ngắt Paper Puppet với một agent khác trên máy này. Agent đó phải mở lại mới thấy công cụ.', {
    agent: z.enum(Object.keys(AGENTS) as [AgentName]), connected: z.boolean(), ownerSaid: OwnerSaid,
  }, false, ({ agent, connected, ownerSaid }) => post(`/api/agents/${agent}`, { connected }, ownerSaid))
  tool('read_guide', 'Hướng dẫn làm việc chi tiết. Đọc trước khi bắt đầu: style (chọn style, vẽ nhân vật), script (tư liệu, lời, chia cảnh, short), video (giọng, dựng, xuất).', {
    topic: z.enum(['style', 'script', 'video']),
  }, true, async ({ topic }) => (await get(`/api/guides/${topic}`)).guide)
}
