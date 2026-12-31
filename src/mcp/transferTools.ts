import { readFile } from 'node:fs/promises'
import { z } from 'zod'
import { TUNNEL_KINDS } from '../shared/transfer.ts'
import type { Api, SendFile, Tool } from './episodeTools.ts'
import { OwnerSaid, type Owner } from './ownerTools.ts'

export const TRANSFER_INSTRUCTIONS = `
Chia sẻ trọn một tập giữa hai máy.
- Gửi: hỏi chủ kênh máy kia cùng wifi (lan), ở nơi khác (cloudflare không cần tài khoản, ngrok cần tài khoản) hay muốn lưu ra file. measure_episode cho biết nặng bao nhiêu. Gọi share_episode hoặc export_episode, rồi get_transfer tới khi share.state là on (đưa link cho chủ kênh) hoặc saved. App phải mở tới khi bên kia tải xong.
- cloudflare và ngrok đọc được dữ liệu đi qua, và ai có link cũng tải được tập: nói cho chủ kênh biết trước khi mở.
- Nhận: open_shared_episode, đợi get_transfer có incoming.plan, đọc cho chủ kênh nghe món nào dùng lại, món nào thành bản (2), họ đồng ý thì receive_episode rồi đợi incoming.state là done.
- Nhận xong mà result có style thì hỏi chủ kênh có muốn use_style_version không: từ đó hình mới của mọi tập vẽ theo style ấy.`

export function addTransferTools(tool: Tool, { get, post, sendFile }: Pick<Api, 'get' | 'post'> & SendFile, owner: Owner): void {
  const Renders = z.boolean().optional().describe('Kèm video đã xuất, mặc định có. Bỏ đi thì gói nhẹ hơn nhiều')
  const Slug = z.string().min(1).describe('slug của tập')
  tool('get_transfer', 'Việc chia sẻ và nhận tập đang tới đâu: link, số lượt đã tải, gói đang xem trước, công cụ cloudflared và ngrok đã có chưa.', {}, true, () => get('/api/transfer'))
  tool('measure_episode', 'Một tập nặng bao nhiêu byte khi gửi sang máy khác, và riêng video đã xuất nặng bao nhiêu.', { slug: Slug }, true, ({ slug }) => get(`/api/episodes/${encodeURIComponent(slug)}/transfer`))
  tool('share_episode', 'Mở link để máy khác tải trọn một tập. Trả lời ngay, link có ở get_transfer sau khi gói xong. Mỗi lúc một tập.', {
    slug: Slug, way: z.enum(['lan', ...TUNNEL_KINDS]).describe('lan: máy cùng wifi. cloudflare, ngrok: máy ở nơi khác'), renders: Renders, ownerSaid: OwnerSaid,
  }, false, ({ ownerSaid, ...body }) => post('/api/transfer/share', body, ownerSaid))
  tool('stop_sharing', 'Dừng chia sẻ. Link hết dùng được ngay, ai đang tải dở thì bị ngắt.', { ownerSaid: OwnerSaid }, false, ({ ownerSaid }) => post('/api/transfer/stop', {}, ownerSaid))
  tool('export_episode', 'Lưu trọn một tập ra file .paperpuppet để tự chuyển sang máy khác. Không đè file cũ. Đường dẫn file có ở get_transfer (share.file) khi xong.', {
    slug: Slug, folder: z.string().optional().describe('Đường dẫn đầy đủ tới thư mục có sẵn; bỏ trống là chỗ mặc định'), renders: Renders, ownerSaid: OwnerSaid,
  }, false, ({ ownerSaid, ...body }) => post('/api/transfer/export', body, ownerSaid))
  tool('open_shared_episode', 'Tải và kiểm tra một tập máy khác gửi, từ link hoặc file .paperpuppet. Chưa ghi gì vào kho: đợi get_transfer có incoming.plan rồi kể cho chủ kênh nghe.', {
    link: z.string().optional(), path: z.string().optional().describe('Đường dẫn đầy đủ tới file'), ownerSaid: OwnerSaid,
  }, false, async ({ link, path, ownerSaid }) => {
    if (Boolean(link) === Boolean(path)) throw new Error('Gửi một trong hai: link hoặc path')
    return link ? post('/api/transfer/fetch', { link }, ownerSaid) : sendFile('/api/transfer/upload', path!, ownerSaid)
  })
  tool('receive_episode', 'Nhận tập đang xem trước vào kho thành một tập mới. Không đè thứ gì đang có. Đợi get_transfer có incoming.state là done.', { ownerSaid: OwnerSaid }, false, ({ ownerSaid }) => post('/api/transfer/receive', {}, ownerSaid))
  tool('discard_shared_episode', 'Bỏ gói đang tải hoặc đang xem trước. Không đụng tới kho.', { ownerSaid: OwnerSaid }, false, ({ ownerSaid }) => post('/api/transfer/discard', {}, ownerSaid))
  tool('install_tunnel', 'Tải cloudflared (55 MB, từ GitHub) hoặc ngrok (12 MB, từ ngrok.com) khi máy chưa có. Hỏi chủ kênh trước, nói rõ tên, cỡ và nơi tải. Tiến độ ở get_transfer.', { kind: z.enum(TUNNEL_KINDS), ownerSaid: OwnerSaid }, false,
    ({ kind, ownerSaid }) => post(`/api/transfer/tools/${kind}`, {}, ownerSaid))
  tool('set_ngrok_token', 'Lưu hoặc xóa authtoken của ngrok. Đừng xin chủ kênh dán token vào khung chat: tốt nhất họ dán ở bảng Chia sẻ tập, hoặc cho đường dẫn tới file chứa token.', {
    file: z.string().min(1).optional().describe('Đường dẫn đầy đủ tới file chữ chỉ chứa token'), remove: z.boolean().optional(), ownerSaid: OwnerSaid,
  }, false, async ({ file, remove, ownerSaid }) => {
    if (Boolean(file) === Boolean(remove)) throw new Error('Gửi một trong hai: file, hoặc remove: true')
    const token = file ? (await readFile(file, 'utf8').catch(() => { throw new Error(`Không đọc được file ${file}`) })).replace(/^\uFEFF/, '').trim() : null
    return post('/api/transfer/ngrok-token', { token }, ownerSaid)
  })
  owner('use_style_version', 'Đổi style của kênh sang một phiên bản đã khóa (versions trong list_styles, rev cũng ở đó), ví dụ style đi kèm tập nhận từ máy khác. Hình cũ không đổi, nhưng từ giờ hình mới của mọi tập vẽ theo style này.', {
    version: z.number().int().min(1),
  }, ({ version }) => [`/api/styles/versions/${version}/use`, {}])
}
