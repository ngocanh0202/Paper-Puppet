import { SOUND_KINDS, SoundKindSchema, findSounds, type SoundsView } from '../shared/sound.ts'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { extname, isAbsolute, join } from 'node:path'
import { z } from 'zod'
import { CAMERA_MOVES, SHOT_SIZES } from '../shared/shot.ts'
import { SAMPLE_TEXT, type VoiceLineView, type VoiceView } from '../shared/voice.ts'
import { OwnerSaid } from './ownerTools.ts'
import { FX, FX_GROUPS, type FxGroup, type FxName } from '../shared/fx.ts'
import { EFFECTS } from '../shared/motion.ts'
import { ClipPatchSchema, layoutTimes, type TimelineView } from '../shared/timeline.ts'
import type { Api, Tool } from './episodeTools.ts'

const fxGuide = (Object.keys(FX_GROUPS) as FxGroup[]).map((g) => `${FX_GROUPS[g]}: ${(Object.keys(FX) as FxName[]).filter((n) => FX[n].group === g).map((n) => `${n} (${FX[n].name}; ${FX[n].when}; tiếng ${FX[n].sound})`).join(', ')}`).join('. ')

const list = (names: Record<string, string>) => Object.entries(names).map(([k, v]) => `${k} (${v.toLowerCase()})`).join(', ')
export const VIDEO_INSTRUCTIONS = `
Giọng và dựng video. Một người dẫn chuyện đọc hết mọi câu, kể cả lời thoại.
- Trước khi đọc bằng giọng AI, gọi check_voice; đang tắt thì start_voice, hoặc speak_lines với start: true để bật rồi đọc luôn. Chủ kênh chưa chọn giọng thì cho nghe vài giọng bằng preview_voice rồi hỏi.
- Chỉ dùng giọng của chính chủ kênh hoặc giọng được phép dùng. Không nhân bản giọng người khác.
- Giọng AI chạy trên máy này: gọi check_voice trước speak_lines. Đọc chạy nền, xem tiến độ bằng check_voice. Tắt thì báo chủ kênh cách bật, không tự cài hay tải model.
- build_timeline dựng nháp từ cảnh và giọng, gọi lại được bất cứ lúc nào: mọi chỗ đã chỉnh vẫn giữ. Chưa có giọng thì dùng độ dài ước tính.
- Chủ kênh nhắc tới một phút giây ("khúc 1:48") thì gọi get_moment trước, đừng tự dò timeline. Họ đang xem file nào thì đưa renderId của file đó; không rõ thì lấy bản xong mới nhất trong list_renders, rồi nói lại câu đang đọc ở đó để chắc là đúng đoạn.
- Chỉnh xong thì xem lại bằng view_frame ở đầu, giữa và cuối cảnh; có người đi, cử chỉ hay camera chạy thì dùng view_motion để thấy chuyển động.
- Đọc chỉ dẫn action, motion trong storyboard rồi chỉnh bằng edit_timeline. Trường trong locked là chủ kênh đã tự chỉnh, đừng đụng tới.
- Camera là khối ở track camera: shot là {size, move}; size: ${list(SHOT_SIZES)}; move: ${list(CAMERA_MOVES)}. who là slug người được nhìn. Đặt trong shot của cảnh lúc propose_scenes là tốt nhất. Đổi cỡ giữa cảnh thì thêm một khối camera nữa, khối bắt đầu sau thắng. place (x, y là tâm, scale là độ phóng từ 1) và to đặt khung đầu, khung cuối bằng tay; unlock place, to để về theo cỡ cảnh.
- place của hình tính theo toàn cảnh: người lớn cao 0.5, chân ở y 0.95. Muốn cận cảnh thì đổi camera, đừng phóng to hình. Cỡ người và đạo cụ sai thì set_size rồi build_timeline.
- Người đi ngang: go và goAt của người đó trong cảnh, hoặc path {x, start, duration} của khối actor. Vào từ ngoài khung: enter của người đó trong cảnh, hoặc from {x, start: 0, duration}, x -0.25 là ngoài bên trái, 1.25 là ngoài bên phải. Chạy đường dài thì camera theo.
- Chuyển động của từng khối, đặt trong effects: ${Object.entries(EFFECTS).map(([k, v]) => `${k} (${v})`).join(', ')}. duration 0 là tới hết khối.
- Quay mặt: khối actor có turn là id ở list_turns, hoặc thang để nhìn thẳng ra khán giả. face là trai hoặc phai, tính theo người xem; khi đã quay thì place.flip không có tác dụng. turn quay-lung là quay lưng về phía khán giả, không cần face. Đổi hướng nhiều lần trong một khối: faces là danh sách {start, turn, face} theo giờ tính từ đầu khối, mỗi lần đổi là một cú lật giấy; gửi lên là thay cả danh sách. Quay sang người khác giữa cảnh: hiệu ứng spin, duration 0.2-0.4, từ đó giữ phía ngược lại tới hết khối.
- Cử chỉ của tay: khối actor có gestures, mỗi cái là {id, start, duration}; id ở list_gestures, start tính từ đầu khối, duration 0 là theo độ dài vốn có hoặc tới hết khối nếu lặp. Gửi lên là thay cả danh sách, nên giữ lại những dòng noi (khua tay khi nói) nếu vẫn muốn.
- Hiệu ứng cắt giấy là khối riêng ở track fx, ref là tên. Đặt trong fx của cảnh lúc propose_scenes, hoặc thêm bằng edit_timeline. Các tên: ${fxGuide}. who là slug người được nhấn. text là chữ trên bang-gio, hoặc hai năm của lat-nam như "938-934". Hồi tưởng nhiều cảnh thì đặt cùng một kiểu hình quá khứ ở từng cảnh; cảnh hiện tại đầu tiên sau đó đặt lại chuyển cảnh lúc vào, nó tự chạy ngược. Chuyển cảnh luôn ở đầu cảnh, mỗi cảnh một cái. Tiếng đi kèm không tự có: thêm vào sounds nếu cần.
- Xuất bản nháp cho chủ kênh xem trước; bản thật (draft: false) chỉ khi chủ kênh đã đồng ý với bản nháp.
- Nhạc và tiếng động: chỉ dùng file được phép dùng cho video kiếm tiền, ghi đúng nguồn và giấy phép (add_sound). Nhạc nền dưới giọng để volume khoảng 0.2.
- Bản thu của chủ kênh luôn được ưu tiên: file hay giọng AI bạn thêm sau không thay nó.`

const Id = z.string().min(1)
const Slug = Id.describe('slug của tập')
const ShortId = z.string().optional().describe('id của bản short, xem get_episode phần shorts')
const AUDIO = ['.wav', '.mp3', '.m4a', '.webm', '.ogg']

export const Patches = z.array(ClipPatchSchema).min(1).describe('Mỗi mục sửa một khối: { sceneId, id, set }. Xóa: { sceneId, id, remove: true }. Thêm: { sceneId, track, set: { start, duration, ref, ... }, after? }. Khoảng nghỉ cuối cảnh: { sceneId, tail }. Giờ tính bằng giây từ đầu cảnh')

/** Tóm tắt để agent không phải đọc hết hàng trăm khối. */
function timelineView({ timeline, ...rest }: TimelineView, sceneId?: string) {
  const times = layoutTimes(timeline)
  const round = (n: number) => Math.round(n * 100) / 100
  const scenes = timeline.scenes.map((s, i) => ({ s, start: round(times[i]!.start), seconds: round(times[i]!.seconds) })).filter(({ s }) => !sceneId || s.id === sceneId)
  return {
    rev: timeline.rev, ...rest, seconds: round(rest.seconds),
    scenes: scenes.map(({ s, ...time }) => (sceneId ? { ...s, ...time } : {
      id: s.id, beatId: s.beatId, ...time, background: s.clips.find((c) => c.track === 'background')?.ref,
      actors: s.clips.filter((c) => c.track === 'actor').map((c) => `${c.ref} (${c.expression})`), lines: s.clips.filter((c) => c.track === 'voice').length,
      edited: s.clips.some((c) => !c.auto || c.locked.length + c.kept.length > 0),
    })),
  }
}

const lineView = ({ lineId, beatId, speaker, text, takes, chosen, stale, seconds }: VoiceLineView) => ({
  lineId, beatId, speaker, text, seconds: Math.round(seconds * 10) / 10, stale, chosen,
  takes: takes.map(({ id, file, source, voice, nonCommercial }) => ({ id, file, source, voice, nonCommercial })),
})

export function addVideoTools(tool: Tool, { get, post, upload, download }: Api & { download: (path: string) => Promise<Buffer> }): void {
  const at = (slug: string, rest: string) => `/api/episodes/${encodeURIComponent(slug)}/${rest}`

  tool('get_voice', 'Giọng của từng câu: bản thu, bản đang dùng, câu nào chưa có giọng hoặc giọng đã cũ. missingOnly để chỉ xem câu cần đọc.', {
    slug: Slug, missingOnly: z.boolean().optional(),
  }, true, async ({ slug, missingOnly }) => {
    const { rev, seconds, recorded, lines }: VoiceView = await get(at(slug, 'voice'))
    return { rev, seconds: Math.round(seconds), recorded, total: lines.length, lines: lines.filter((l) => !missingOnly || !l.chosen || l.stale).map(lineView) }
  })
  tool('check_voice', 'Dịch vụ giọng AI có đang chạy không, các giọng có sẵn, còn bao nhiêu câu đang chờ đọc, câu nào bị lỗi. service.state: off (gọi start_voice), starting (chờ chừng 15 giây), on, wrong (địa chỉ trỏ nhầm chương trình khác, đổi voiceUrl), failed (xem error).', {}, true, () => get('/api/tts'))
  tool('start_voice', 'Bật VieNeu đã cài trên máy này. Trả lời ngay, xem check_voice tới khi state là on. Chưa có thư mục thì hỏi chủ kênh rồi đặt voiceDir bằng change_settings. needsModel nghĩa là phải tải khoảng 0,5 GB: hỏi chủ kênh trước, đồng ý thì gọi lại với download: true và ownerSaid.', {
    download: z.boolean().optional(), ownerSaid: OwnerSaid.optional(),
  }, false, ({ download, ownerSaid }) => post('/api/tts/start', { download }, ownerSaid))
  tool('stop_voice', 'Tắt giọng AI do app bật, và bỏ mọi câu đang chờ đọc. Dịch vụ bật từ ngoài app thì vẫn chạy.', {}, false, () => post('/api/tts/stop'))
  tool('preview_voice', 'Đọc thử một câu cố định bằng một giọng, lưu ra file tạm để chủ kênh mở nghe. Dùng khi chọn giọng. Bạn không nghe được, đừng tự nhận xét giọng hay dở.', {
    voice: Id.describe('Tên giọng trong check_voice'),
  }, false, async ({ voice }) => {
    const audio = await download(`/api/tts/sample?voice=${encodeURIComponent(voice)}`)
    const file = join(await mkdtemp(join(tmpdir(), 'paper-puppet-')), 'nghe-thu.wav')
    await writeFile(file, audio)
    return { voice, text: SAMPLE_TEXT, file }
  })
  tool('speak_lines', 'Đọc bằng giọng AI. Bỏ lineIds là mọi câu chưa có giọng hoặc giọng đã cũ. Bỏ voice là giọng trong hồ sơ kênh (narratorVoice). start: true thì tự bật giọng AI nếu đang tắt rồi đọc luôn; needsVoice trong kết quả nghĩa là đã bật nhưng chưa có giọng nào được chọn. Xem tiến độ bằng check_voice: waiting về 0 mà service.state là failed thì chưa đọc được câu nào.', {
    slug: Slug, lineIds: z.array(Id).min(1).optional(), voice: z.string().optional().describe('Tên giọng trong check_voice'), start: z.boolean().optional(),
  }, false, ({ slug, ...body }) => post(at(slug, 'voice/speak'), body))
  tool('cancel_speaking', 'Dừng đọc, bỏ mọi câu đang chờ. Câu đã đọc xong vẫn còn.', {}, false, () => post('/api/tts/cancel'))
  tool('get_timeline', 'Timeline của tập. Mặc định là tóm tắt từng cảnh; có sceneId thì trả đủ mọi khối của cảnh đó.', { slug: Slug, sceneId: Id.optional() }, true, async ({ slug, sceneId }) => {
    const view = await get(at(slug, 'timeline'))
    return view.timeline ? timelineView(view, sceneId) : { message: 'Chưa dựng timeline. Gọi build_timeline.' }
  })
  tool('get_moment', 'Ở phút giây này đang có gì: cảnh nào, câu nào của ai và đọc nhanh chậm ra sao, ai đang có mặt, nét mặt, cử chỉ, hướng nhìn, đạo cụ, tiếng, hiệu ứng, camera, kèm clipId để sửa. Dùng ngay khi chủ kênh nói "khúc 1:48...". Họ xem file đã xuất thì đưa renderId (list_renders): giờ trong file cũ được đổi sang đúng chỗ của timeline bây giờ, xem found và note.', {
    slug: Slug, at: z.number().min(0).describe('Giây tính từ đầu video: 1:48 là 108'), shortId: ShortId, renderId: z.string().optional().describe('id hoặc tên file của bản đã xuất mà chủ kênh đang xem'),
  }, true, ({ slug, at: second, shortId, renderId }) =>
    get(at(slug, `moment?${new URLSearchParams({ at: String(second), ...(shortId && { short: shortId }), ...(renderId && { render: renderId }) })}`)))
  tool('get_video_assets', 'Hình đã duyệt và giọng đang dùng của tập, và danh sách hình video còn thiếu.', { slug: Slug }, true, async ({ slug }) => {
    const { missing, images, voices } = await get(at(slug, 'assets'))
    return { missing, images, voices }
  })
  tool('build_timeline', 'Dựng timeline nháp, hoặc cập nhật theo giọng, lời và cảnh mới. Không đè chỗ đã chỉnh.', { slug: Slug }, false, async ({ slug }) => timelineView(await post(at(slug, 'timeline/build'))))
  tool('edit_timeline', 'Chỉnh khối trên timeline: thời điểm, vị trí, biểu cảm, hiệu ứng (track fx), chữ, âm lượng. Trường chủ kênh đã khóa thì cả lô bị từ chối.', {
    slug: Slug, patches: Patches, rev: z.number().int().describe('rev trong get_timeline'),
  }, false, async ({ slug, ...body }) => {
    const { timeline, overlaps }: TimelineView = await post(at(slug, 'timeline/edit'), body)
    return { saved: true, rev: timeline.rev, overlaps }
  })
  tool('check_render', 'Xem trước khi xuất: blockers chặn bản thật, warnings chỉ để biết, trong đó có những lỗi chỉ thấy khi xem: hình đứng yên lâu, người ở cảnh trước bỗng biến mất, con vật trong nền quá to. Có shortId thì kiểm tra bản short đó.', { slug: Slug, shortId: ShortId }, true, ({ slug, shortId }) =>
    get(at(slug, `render-check${shortId ? `?short=${encodeURIComponent(shortId)}` : ''}`)))
  tool('start_render', 'Xuất MP4: video dài 1920x1080, hoặc bản short dọc 1080x1920 nếu có shortId. draft: true cho phép thiếu hình và có chữ NHÁP. Chạy nền, mỗi lần một video; xem tiến độ bằng list_renders.', {
    slug: Slug, shortId: ShortId, draft: z.boolean(), width: z.number().int().min(160).max(1920).optional().describe('Bề ngang nhỏ hơn thì xuất nháp nhanh hơn'),
  }, false, ({ slug, ...body }) => post(at(slug, 'renders'), body))
  tool('list_renders', 'Các bản đã và đang xuất: trạng thái, tiến độ 0-1, đường dẫn file trong data/, đã cũ hay chưa.', { slug: Slug }, true, ({ slug }) => get(at(slug, 'renders')))
  tool('cancel_render', 'Hủy một bản đang xuất hoặc đang chờ. File đã xuất xong không bị xóa.', { slug: Slug, id: Id }, false, ({ slug, id }) => post(at(slug, `renders/${encodeURIComponent(id)}/cancel`)))
  const readAudio = async (path: string) => {
    if (!isAbsolute(path) || !AUDIO.includes(extname(path).toLowerCase())) throw new Error(`Cần đường dẫn tuyệt đối tới file ${AUDIO.join(', ')}`)
    return readFile(path).catch(() => { throw new Error(`Không đọc được file ${path}`) })
  }
  tool('list_sounds', 'Kho nhạc và tiếng động: id, tên, nhóm, mô tả, độ dài, giấy phép. Bạn không nghe được nên chọn theo mô tả. Tìm theo tên và mô tả, không cần gõ dấu.', {
    text: z.string().optional(), kind: SoundKindSchema.optional().describe(Object.entries(SOUND_KINDS).map(([k, v]) => `${k}: ${v}`).join(', ')),
  }, true, async ({ text = '', kind }) => {
    const { rev, sounds }: SoundsView = await get('/api/sounds')
    return { rev, sounds: findSounds(sounds, text, kind).map(({ file, createdAt, ...s }) => s) }
  })
  tool('add_sound', `Thêm nhạc hoặc tiếng động có sẵn trên máy này vào kho (${AUDIO.join(', ')}). Tối đa 10 phút và 20 MB. Đưa vào video bằng sounds của cảnh (propose_scenes), hoặc edit_timeline: track sound, ref là id.`, {
    path: Id.describe('Đường dẫn tuyệt đối tới file'), name: Id,
    description: z.string().describe('Nghe thấy gì, hợp lúc nào. Bạn không nghe được: chép từ trang nguồn hoặc hỏi chủ kênh, đừng đoán'), kind: SoundKindSchema,
    source: Id.describe('Lấy từ đâu: đường dẫn hoặc tên người làm'), license: Id.describe('Giấy phép đúng như trang nguồn ghi, ví dụ CC0'),
  }, false, async ({ path, ...about }) => (await upload(`/api/sounds?${new URLSearchParams(about)}`, await readAudio(path))).sounds.at(-1))
  tool('add_voice_file', `Thêm một file tiếng có sẵn trên máy này làm bản thu của một câu (${AUDIO.join(', ')}). Tối đa 60 giây và 20 MB.`, {
    slug: Slug, lineId: Id, path: Id.describe('Đường dẫn tuyệt đối tới file'),
  }, false, async ({ slug, lineId, path }) => {
    const audio = await readAudio(path)
    const { lines }: VoiceView = await upload(at(slug, `voice/${encodeURIComponent(lineId)}/takes?source=upload`), audio)
    return lineView(lines.find((l) => l.lineId === lineId)!)
  })
}
