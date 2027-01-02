import { readFile } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import sharp from 'sharp'
import { z } from 'zod'
import { coreExpressions, request, requestBinary, requestFile, requestImage } from '../client/request.ts'
import { ITEM_KINDS } from '../shared/schema.ts'
import { SIZE_LIMIT, sizeOfCharacter, sizeOfProp } from '../shared/size.ts'
import type { Take } from '../server/moments.ts'
import { clock } from '../shared/moment.ts'
import { approvedInUse, stillToRedo } from '../shared/takes.ts'
import { EPISODE_INSTRUCTIONS, addEpisodeTools } from './episodeTools.ts'
import { Asked, VIDEO_INSTRUCTIONS, addVideoTools } from './videoTools.ts'
import { addPrompts } from './prompts.ts'
import { paged } from './pages.ts'
import { addPaperTools } from './paperTools.ts'
import { PUBLISH_INSTRUCTIONS } from './publishTools.ts'
import { COPY_INSTRUCTIONS } from './copyTools.ts'
import { TRANSFER_INSTRUCTIONS } from './transferTools.ts'
import { OWNER_INSTRUCTIONS, OwnerSaid, addOwnerTools } from './ownerTools.ts'

const MAX_VIEW = 1024
const INSTRUCTIONS = `Paper Puppet giúp làm video YouTube cắt giấy: viết kịch bản, thiết kế style và nhân vật đồng nhất, vẽ bằng ComfyUI, đọc giọng, dựng và xuất video dài lẫn short.
- Chủ kênh xem và duyệt trên trang http://127.0.0.1:4310, hoặc bảo bạn làm thay (xem phần Làm thay chủ kênh).
- Trước khi viết kịch bản, thiết kế nhân vật hay dựng video, đọc read_guide đúng phần đó.
- Gọi check_comfyui trước khi vẽ bằng ComfyUI. Nếu có problems thì báo chủ kênh, đừng vẽ thử. Không tự tải model.
- Có hai cách vẽ. Bộ khung giấy: bạn chọn món, app lắp thành hình ngay, không cần ComfyUI (đọc list_paper_parts, rồi draw_paper_character, draw_paper_item). ComfyUI: vẽ bằng model ảnh. Trong một tập chỉ dùng một cách để hình không lệch nét; chủ kênh chưa nói dùng cách nào thì hỏi.
- Vẽ bằng bộ khung xong luôn nhìn lại hình trả về và sửa bằng from tới khi vừa ý. Mỗi nhân vật nên khác nhau ở mũ, màu áo, dáng người.
- Bộ khung thiếu món: chỉ dùng một lần thì vẽ bằng extras hoặc svg; sẽ gặp lại ở nhân vật hay tập khác thì cất vào Món của tôi (preview_my_part, add_my_part) rồi mời chủ kênh duyệt.
- Nhân vật quay mặt sang bên được mà không phải vẽ thêm: kiểu quay ở list_turns, tạo kiểu mới bằng preview_turn rồi add_turn. Nhân vật ComfyUI vốn vẽ hơi quay nên chỉ lật trái phải.
- Tay nhân vật cử động được: người đang nói tự khua tay, còn vẫy, chỉ, chém, vuốt râu... ở list_gestures. Tạo cử chỉ mới bằng preview_gesture rồi add_gesture. Nhân vật ComfyUI thì tay dính liền trong ảnh nên không làm được.
- Muốn biết xưởng có những tập nào, đang ở bước nào, dài bao nhiêu: list_episodes với details: true. Chủ kênh bảo xóa tập thì trash_episode (vào Thùng rác, lấy lại được); chỉ delete_episode khi họ nói rõ là xóa hẳn, sau khi bạn đã kể sẽ mất gì.
- Có thể nháp cả tập bằng bộ khung giấy rồi đổi sang ComfyUI: chủ kênh chốt style ComfyUI, rồi switch_episode_style. Video giữ hình nháp tới khi hình mới được duyệt.
- draw_missing vẽ hết những thứ storyboard còn thiếu. Vẽ xong vẫn phải chờ chủ kênh chọn hình gốc và duyệt.
- Vẽ ComfyUI chạy nền: công cụ vẽ trả về ngay, xem tiến độ bằng list_jobs. ComfyUI tắt thì việc tự chờ, đừng gửi lại.
- Chỉ gọi lock_style khi chủ kênh đã nói rõ chọn style nào.
- Gọi list_characters trước khi tạo, để không tạo trùng nhân vật. size là chiều cao so với người lớn, sai thì set_size.
- Mô tả và nhận xét gửi cho model vẽ nên viết bằng tiếng Anh, cụ thể. Không tả nét vẽ hay màu nền: style đã khóa lo phần đó. Tránh trang phục màu hồng cánh sen vì màu đó dùng để tách nền.
- Kết quả dài được chia trang: có paging (hoặc dòng [trang 1/3...]) thì gọi lại với page kế tiếp cho tới trang cuối rồi mới kết luận.
${EPISODE_INSTRUCTIONS}
${VIDEO_INSTRUCTIONS}
${PUBLISH_INSTRUCTIONS}
${TRANSFER_INSTRUCTIONS}
${COPY_INSTRUCTIONS}
${OWNER_INSTRUCTIONS}`

const Id = z.string().min(1)
const Page = z.number().int().min(1).optional().describe('Trang cần xem khi kết quả dài, bỏ trống là 1')
const Note = z.string().optional().describe('Nhận xét bằng tiếng Anh, ví dụ "bigger hat, goofier face"')
interface JobView { id: string; state: string; error?: string; target: object }

/** Kể các khung của một tờ hình. */
function takesText(takes: Take[], first: number, count: number, lead = ''): string {
  const shown = takes.slice(first - 1, first - 1 + count)
  const next = first + count <= takes.length ? `Còn nữa: gọi lại với from ${first + count}.` : 'Đây là khung cuối.'
  return [`${lead}Khung ${first}-${first + shown.length - 1} trên ${takes.length}, xếp từ trái sang phải, trên xuống. ${next}`,
    ...shown.map((t) => `${t.number}. Cảnh ${t.scene}, ${clock(t.at)}, ${t.shot.toLowerCase()}${t.who ? ` nhìn ${t.who}` : ''}, ${t.seconds.toFixed(1)} giây (${t.sceneId})`)].join('\n')
}

export function createMcpServer(baseUrl: string): McpServer {
  const server = new McpServer({ name: 'paper-puppet', version: '0.1.0' }, { instructions: INSTRUCTIONS })
  const get = (path: string) => request(baseUrl, path)
  const post = (path: string, body: object = {}, ownerSaid?: string, auto?: string, asked?: string) => request(baseUrl, path, body, ownerSaid, auto, asked)
  const at = (kind: 'styles' | 'characters', id: string, rest = '') => `/api/${kind}/${encodeURIComponent(id)}${rest}`
  const text = (value: unknown) => ({ content: [{ type: 'text' as const, text: typeof value === 'string' ? value : JSON.stringify(value) }] })

  function tool<S extends z.ZodRawShape>(name: string, description: string, inputSchema: S, readOnlyHint: boolean, run: (args: z.infer<z.ZodObject<S>>) => Promise<unknown>) {
    // SDK biến lỗi ném ra thành kết quả isError, nên agent đọc được lời báo và kết nối vẫn sống.
    // Công cụ đọc tự chia trang, nên không kết quả nào dài tới mức bị agent cắt mất.
    const shape = readOnlyHint ? { ...inputSchema, page: Page } : inputSchema
    server.registerTool(name, { description, inputSchema: shape, annotations: { readOnlyHint } }, (async ({ page, ...args }: any) => text(readOnlyHint ? paged(await run(args), page) : await run(args))) as any)
  }
  const drawAll = async (paths: string[], body: object = {}) => {
    const jobs: JobView[] = []
    for (const path of paths) jobs.push(...(await post(path, body)))
    return jobs.length ? { queued: jobs.length, jobIds: jobs.map((j) => j.id) } : { queued: 0, message: 'Hình lắp từ bộ khung nên đã có ngay, đang chờ duyệt.' }
  }

  tool('check_comfyui', 'Kiểm tra kết nối ComfyUI, card đồ họa, model và node còn thiếu.', {}, true, () => get('/api/doctor'))
  tool('list_jobs', 'Tóm tắt tiến độ vẽ: số lượt theo trạng thái, lượt đang chờ và lượt bị lỗi.', {}, true, async () => {
    const jobs: JobView[] = await get('/api/jobs')
    const counts: Record<string, number> = {}
    for (const { state } of jobs) counts[state] = (counts[state] ?? 0) + 1
    const view = ({ id, state, error, target }: JobView) => ({ id, state, error, target })
    return {
      counts,
      active: jobs.filter((j) => !['done', 'failed', 'cancelled'].includes(j.state)).map(view),
      failed: jobs.filter((j) => j.state === 'failed').map(view),
    }
  })
  tool('retry_job', 'Vẽ lại một lượt vẽ đã bị lỗi.', { id: Id }, false, ({ id }) => post(`/api/jobs/${encodeURIComponent(id)}/retry`))

  tool('cancel_jobs', 'Hủy một lượt vẽ theo id, hoặc mọi lượt đang chờ và đang vẽ nếu id là "all".', { id: Id }, false, ({ id }) =>
    post(id === 'all' ? '/api/jobs/cancel-all' : `/api/jobs/${encodeURIComponent(id)}/cancel`))

  tool('list_styles', 'Các style vẽ thử kèm đường dẫn hình, style kênh đang dùng (active), và mọi phiên bản đã khóa (versions).', {}, true, () => get('/api/styles'))
  tool('seed_styles', 'Tạo 5 style mẫu để vẽ thử. Gọi lại không tạo trùng.', {}, false, () => post('/api/styles/seed'))
  tool('seed_paper_style', 'Tạo style giấy xếp lớp kèm 3 nhân vật mẫu lắp từ bộ khung, có hình ngay, không cần ComfyUI. Chủ kênh vẫn chọn và khóa style như các style khác.', {}, false, () => post('/api/styles/paper'))
  tool('add_style', 'Thêm một style thử, có thể trộn từ tối đa 2 hình có sẵn.', {
    name: z.string(), prompt: z.string().describe('Mô tả nét vẽ bằng tiếng Anh'),
    refs: z.array(z.string()).max(2).optional().describe('Trường "file" của hình trong list_styles'),
  }, false, ({ refs = [], ...style }) => post('/api/styles', { ...style, refs }))
  tool('generate_style', 'Vẽ 3 nhân vật mẫu theo một style, hoặc mọi style nếu id là "all". Có sample thì chỉ vẽ lại nhân vật mẫu đó.', {
    id: Id, sample: z.enum(['nguoi-dan-chuyen', 'hoang-thao', 'linh-nam-han']).optional(),
  }, false, async ({ id, sample }) => {
    const ids: string[] = id === 'all' ? (await get('/api/styles')).candidates.map((s: { id: string }) => s.id) : [id]
    return drawAll(ids.map((s) => at('styles', s, '/generate')), { sample })
  })
  tool('lock_style', 'Khóa style cho cả kênh. Không sửa lại được. CHỈ gọi khi chủ kênh đã nói rõ chọn style này. Xem hình bằng view_image để đọc màu và tỉ lệ.', {
    id: Id, palette: z.array(z.string()).min(1).optional().describe('Mã màu, bỏ trống thì tự đọc từ hình'),
    line_weight: z.string().min(1).optional(), head_body_ratio: z.string().min(1).optional().describe('Ví dụ "1:2"'),
  }, false, ({ id, palette, line_weight, head_body_ratio }) =>
    post(at('styles', id, '/lock'), { palette, lineWeight: line_weight, headBodyRatio: head_body_ratio }))

  tool('list_characters', 'Danh sách nhân vật và số biểu cảm đã duyệt.', {}, true, async () => {
    const all: any[] = await get('/api/characters')
    return all.map((c) => {
      const { slug, name, description, baseId, faceBox, previous } = c
      return {
        slug, name, description, hasBase: Boolean(baseId), hasFaceBox: Boolean(faceBox),
        approved: Object.keys(approvedInUse(c)), size: sizeOfCharacter(c), ...(c.sizeBy && { sizeBy: c.sizeBy }),
        ...(previous && { changingStyle: true, stillToRedo: stillToRedo(c) }),
      }
    })
  })
  tool('get_character', 'Chi tiết một nhân vật: phương án, hình gốc, khung mặt, biểu cảm, nhận xét của chủ kênh.', { slug: Id }, true, ({ slug }) => get(at('characters', slug)))
  tool('create_character', 'Tạo nhân vật mới theo style đã khóa. Bỏ trống description nếu là nhân vật mẫu.', {
    name: z.string(), description: z.string().optional().describe('Ngoại hình và trang phục, tiếng Anh'),
  }, false, (args) => post('/api/characters', args))
  tool('draw_options', 'Vẽ thêm phương án cho nhân vật để chủ kênh chọn.', {
    slug: Id, note: Note, count: z.number().int().min(1).max(8).optional(),
  }, false, ({ slug, note, count }) => drawAll([at('characters', slug, '/options')], { note, count }))
  tool('set_face_box', 'Đặt khung mặt theo pixel của hình gốc (xem original trong view_image). Khung chứa lông mày, mắt, miệng; không chạm mũ hay cổ.', {
    slug: Id, x: z.number(), y: z.number(), w: z.number(), h: z.number(),
  }, false, async ({ slug, ...box }) => {
    const { rev } = await get(at('characters', slug))
    const { faceBox } = await post(at('characters', slug, '/face-box'), { box, rev })
    return { slug, faceBox }
  })
  tool('draw_expressions', 'Vẽ một biểu cảm, hoặc 4 biểu cảm chính nếu là "all". Cần có hình gốc và khung mặt.', {
    slug: Id, expression: Id.describe('Chính: tinh-bo, venh-vao, so, tuc. Thêm: vui, buon, ngac-nhien, nghi-ngo. Hoặc all'), note: Note,
  }, false, async ({ slug, expression, note }) => {
    const names = expression === 'all' ? await coreExpressions(baseUrl) : [expression]
    return drawAll(names.map((n) => at('characters', slug, `/expressions/${encodeURIComponent(n)}`)), { note })
  })

  const Kind = z.enum(ITEM_KINDS)
  tool('list_library', 'Kho nền (background) hoặc đạo cụ (prop), kèm mọi hình đã vẽ và trạng thái duyệt.', { kind: Kind }, true, async ({ kind }) => {
    const all: any[] = await get(`/api/library/${kind}`)
    return kind === 'prop' ? all.map((x) => ({ ...x, size: sizeOfProp(x.name, x) })) : all
  })
  tool('create_library_item', 'Thêm một nền hoặc đạo cụ vào kho, theo style đã khóa. name phải đúng chữ trong storyboard (xem get_drawing_needs).', {
    kind: Kind, name: Id, description: Id.describe('Tả cảnh hoặc đồ vật bằng tiếng Anh, không tả người'),
  }, false, ({ kind, ...item }) => post(`/api/library/${kind}`, item))
  tool('set_size', 'Đặt chiều cao của nhân vật hoặc đạo cụ so với một người lớn (người lớn là 1, người lùn 0.7, trẻ 3 tuổi 0.55, gà 0.25, ngựa 1.1). null là để app tự đoán. Đặt xong thì build_timeline để video đổi theo. Chủ kênh đã tự đặt thì chỉ đổi khi họ bảo, kèm ownerSaid.', {
    kind: z.enum(['character', 'prop']), slug: Id, size: z.number().min(SIZE_LIMIT.min).max(SIZE_LIMIT.max).nullable(), asked: Asked, ownerSaid: OwnerSaid.optional(),
  }, false, async ({ kind, slug, size, asked, ownerSaid }) => {
    const path = kind === 'character' ? at('characters', slug) : `/api/library/prop/${encodeURIComponent(slug)}`
    const now = kind === 'character' ? await get(path) : (await get('/api/library/prop')).find((x: any) => x.slug === slug)
    if (!now) throw new Error(`Trong kho không có đạo cụ "${slug}". Xem slug ở list_library`)
    const saved = await post(`${path}/size`, { size, rev: now.rev }, ownerSaid, undefined, asked)
    return { slug, size: kind === 'character' ? sizeOfCharacter(saved) : sizeOfProp(saved.name, saved), sizeBy: saved.sizeBy ?? 'app đoán' }
  })
  tool('add_library_image', 'Thêm một hình có sẵn trên máy này làm phương án cho nền hoặc đạo cụ (PNG, JPEG, WebP, tối đa 30 MB). Đạo cụ cần nền trong suốt hoặc nền hồng #FF00FF. Chủ kênh vẫn phải duyệt.', {
    kind: Kind, slug: Id, path: Id.describe('Đường dẫn tuyệt đối tới file'),
  }, false, async ({ kind, slug, path }) => {
    if (!isAbsolute(path)) throw new Error('Cần đường dẫn tuyệt đối tới file hình')
    return post(`/api/library/${kind}/${encodeURIComponent(slug)}/image`, await readFile(path).catch(() => { throw new Error(`Không đọc được file ${path}`) }))
  })
  tool('draw_library_item', 'Vẽ thêm phương án cho một nền hoặc đạo cụ.', { kind: Kind, slug: Id, note: Note, count: z.number().int().min(1).max(8).optional() }, false, ({ kind, slug, note, count }) =>
    drawAll([`/api/library/${kind}/${encodeURIComponent(slug)}/draw`], { note, count }))

  addPaperTools(server, tool, { get, post }, (file) => requestImage(baseUrl, file))
  addEpisodeTools(tool, { get, post })
  addVideoTools(tool, { get, post, upload: (path, data, asked) => post(path, data, undefined, undefined, asked), download: (path) => requestBinary(baseUrl + path) })
  addOwnerTools(tool, { get, post, sendFile: (path, file, ownerSaid) => requestFile(baseUrl, path, file, ownerSaid) })

  server.registerTool('view_frame', {
    description: 'Xem một khung hình nháp của video, đúng như lúc xuất: vị trí, chữ, biểu cảm, hiệu ứng. Hình chưa vẽ thì có khung thế chỗ. at là giây tính từ đầu video hoặc đầu bản short. Có renderId thì lấy hình trong file đã xuất.',
    inputSchema: { slug: Id, at: z.number().min(0), shortId: z.string().optional().describe('Có thì xem bản dọc của short này'), renderId: z.string().optional().describe('id hoặc tên file của bản đã xuất (list_renders): lấy hình ngay trong file đó, đúng thứ chủ kênh đang xem'), width: z.number().int().min(160).max(1920).optional() },
    annotations: { readOnlyHint: true },
  }, async ({ slug, at: second, shortId, renderId, width }) => {
    const query = new URLSearchParams({ at: String(second), ...(shortId && { short: shortId }), ...(renderId && { render: renderId }), ...(width && { width: String(width) }) })
    const image = await requestBinary(`${baseUrl}/api/episodes/${encodeURIComponent(slug)}/frame?${query}`)
    return { content: [{ type: 'image' as const, data: image.toString('base64'), mimeType: 'image/png' }] }
  })
  server.registerTool('view_motion', {
    description: 'Xem nhiều khung cách đều trong một khoảng, ghép thành một hình có ghi giờ: thấy được người đi, cử chỉ, camera, chớp mắt, và chỗ hình đứng yên. Mỗi lần tối đa 60 giây; muốn soi cử chỉ thì lấy 1-3 giây.',
    inputSchema: { slug: Id, from: z.number().min(0), to: z.number().min(0), count: z.number().int().min(2).max(12).optional().describe('Bỏ trống là 8'), shortId: z.string().optional().describe('Có thì xem bản dọc của short này'), renderId: z.string().optional().describe('id hoặc tên file của bản đã xuất (list_renders): lấy hình ngay trong file đó, đúng thứ chủ kênh đang xem'), width: z.number().int().min(100).max(640).optional().describe('Bề ngang mỗi khung') },
    annotations: { readOnlyHint: true },
  }, async ({ slug, shortId, renderId, ...span }) => {
    const query = new URLSearchParams(Object.entries({ ...span, short: shortId, render: renderId }).flatMap(([k, v]) => (v === undefined ? [] : [[k, String(v)]])))
    const image = await requestBinary(`${baseUrl}/api/episodes/${encodeURIComponent(slug)}/strip?${query}`)
    return { content: [{ type: 'image' as const, data: image.toString('base64'), mimeType: 'image/png' }] }
  })
  server.registerTool('view_sketch', {
    description: 'Xem phác thảo các cảnh của một ý ngay khi vừa chia cảnh, chưa cần hình, giọng hay timeline: mỗi lần cắt khung một tấm, người và đồ chưa có hình là hình trơn có tên, thứ đã có hình thì dùng hình thật. Đang có đề xuất chờ nhận thì vẽ đề xuất. Xem trước khi vẽ để bắt người đứng đè nhau, khung cắt nhầm người, cảnh trống.',
    inputSchema: { slug: Id, beat: Id.describe('id của ý'), from: z.number().int().min(1).optional().describe('Bắt đầu từ khung số mấy, bỏ trống là 1'), count: z.number().int().min(1).max(16).optional().describe('Bỏ trống là 12') },
    annotations: { readOnlyHint: true },
  }, async ({ slug, beat, from = 1, count = 12 }) => {
    const path = `/api/episodes/${encodeURIComponent(slug)}/board/${encodeURIComponent(beat)}/sketch`
    const { proposal, takes }: { proposal: boolean; takes: Take[] } = await get(path)
    const image = await requestBinary(`${baseUrl}${path}/sheet?${new URLSearchParams({ from: String(from), count: String(count) })}`)
    return { content: [{ type: 'text' as const, text: takesText(takes, from, count, proposal ? 'Đây là đề xuất đang chờ nhận. ' : '') }, { type: 'image' as const, data: image.toString('base64'), mimeType: 'image/png' }] }
  })
  server.registerTool('view_scenes', {
    description: 'Xem mỗi khung hình của video một tấm: đầu mỗi cảnh và mỗi lần cắt khung, chụp ở giữa khung đó, nhãn là số cảnh và giờ. Dùng để rà cả tập mà không sót cảnh nào: gọi lại với from là số next cho tới hết. Cảnh có người đi hay đánh nhau thì xem thêm bằng view_motion.',
    inputSchema: { slug: Id, from: z.number().int().min(1).optional().describe('Bắt đầu từ khung số mấy, bỏ trống là 1'), sceneId: z.string().optional().describe('Bắt đầu từ cảnh này thay cho from'), count: z.number().int().min(1).max(16).optional().describe('Bỏ trống là 12'), shortId: z.string().optional().describe('Có thì xem bản dọc của short này') },
    annotations: { readOnlyHint: true },
  }, async ({ slug, from = 1, sceneId, count = 12, shortId }) => {
    const path = `/api/episodes/${encodeURIComponent(slug)}/takes`
    const takes: Take[] = await get(`${path}${shortId ? `?${new URLSearchParams({ short: shortId })}` : ''}`)
    const first = sceneId ? takes.find((t) => t.sceneId === sceneId)?.number : from
    if (!first) throw new Error('Cảnh này không có trong video. Xem id ở get_timeline')
    const image = await requestBinary(`${baseUrl}${path}/sheet?${new URLSearchParams({ from: String(first), count: String(count), ...(shortId && { short: shortId }) })}`)
    return { content: [{ type: 'text' as const, text: takesText(takes, first, count) }, { type: 'image' as const, data: image.toString('base64'), mimeType: 'image/png' }] }
  })
  server.registerTool('view_cover', {
    description: 'Xem một mẫu ảnh bìa đúng như lúc xuất. small: true là xem ở cỡ trên điện thoại, để biết chữ còn đọc được không. beside: true là đặt cạnh ảnh bìa đang dùng của các tập gần nhất, mẫu này đứng đầu hàng.',
    inputSchema: { slug: Id, id: Id.describe('id của mẫu, ở get_publish'), small: z.boolean().optional(), beside: z.boolean().optional() }, annotations: { readOnlyHint: true },
  }, async ({ slug, id, small, beside }) => {
    const image = await requestBinary(`${baseUrl}/api/episodes/${encodeURIComponent(slug)}/publish/covers/${encodeURIComponent(id)}/${beside ? 'beside' : 'image'}`)
    const shown = beside ? image : small ? await sharp(image).resize(168).jpeg({ quality: 90 }).toBuffer() : image
    return { content: [{ type: 'image' as const, data: shown.toString('base64'), mimeType: 'image/jpeg' }] }
  })
  server.registerTool('view_image', {
    description: 'Xem một hình theo đường dẫn "file" hoặc "cutoutFile". Hình có thể được thu nhỏ; kích thước thật nằm ở original.',
    inputSchema: { file: z.string().min(1) }, annotations: { readOnlyHint: true },
  }, async ({ file }) => {
    const source = sharp(await requestImage(baseUrl, file))
    const { width, height } = await source.metadata()
    const { data, info } = await source.resize(MAX_VIEW, MAX_VIEW, { fit: 'inside', withoutEnlargement: true }).png().toBuffer({ resolveWithObject: true })
    return {
      content: [
        ...text({ original: { width, height }, shown: { width: info.width, height: info.height } }).content,
        { type: 'image' as const, data: data.toString('base64'), mimeType: 'image/png' },
      ],
    }
  })
  tool('share_results', 'Xuất hình thu nhỏ và số đo vào thư mục results/ để đưa lên GitHub. Không tự commit hay push.', {}, false, () => post('/api/share'))
  addPrompts(server, get)
  return server
}
