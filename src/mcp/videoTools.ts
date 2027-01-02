import { rulesFor } from './rules.ts'
import { SOUND_KINDS, SoundKindSchema, findSounds, type SoundsView } from '../shared/sound.ts'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { extname, isAbsolute, join } from 'node:path'
import { z } from 'zod'
import { CAMERA_MOVES, SHOT_SIZES } from '../shared/shot.ts'
import { MUSIC_VOLUME, MusicInputSchema } from '../shared/music.ts'
import { addOmniTools } from './omniTools.ts'
import { SAMPLE_TEXT, TtsEngineSchema, type VoiceLineView, type VoiceView } from '../shared/voice.ts'
import { OwnerSaid } from './ownerTools.ts'
import { FX, FX_GROUPS, type FxGroup, type FxName } from '../shared/fx.ts'
import { STANCES, STANCE_NAMES } from '../shared/paper/stance.ts'
import { EFFECTS } from '../shared/motion.ts'
import { ClipPatchSchema, ManyPatchSchema, layoutTimes, type TimelineView } from '../shared/timeline.ts'
import { clock } from '../shared/moment.ts'
import type { ReadView } from '../server/moments.ts'
import type { Api, Tool } from './episodeTools.ts'

const fxGuide = (Object.keys(FX_GROUPS) as FxGroup[]).map((g) => `${FX_GROUPS[g]}: ${(Object.keys(FX) as FxName[]).filter((n) => FX[n].group === g).map((n) => `${n} (${FX[n].name}; ${FX[n].when}; tiếng ${FX[n].sound})`).join(', ')}`).join('. ')

const stanceGuide = STANCE_NAMES.map((id) => `${id} (${STANCES[id].name}; ${STANCES[id].when})`).join(', ')
const list = (names: Record<string, string>) => Object.entries(names).map(([k, v]) => `${k} (${v.toLowerCase()})`).join(', ')
export const VIDEO_INSTRUCTIONS = `
Giọng và dựng video. Mỗi nhân vật một giọng, người dẫn chuyện đọc lời kể.
- Trước khi đọc bằng giọng AI, gọi check_voice; đang tắt thì start_voice, hoặc speak_lines với start: true để bật rồi đọc luôn. Chọn giọng cho từng vai: read_guide voice, rồi set_cast_voices. Chủ kênh chưa chọn giọng thì cho nghe vài giọng bằng preview_voice rồi hỏi.
- Chỉ dùng giọng của chính chủ kênh hoặc giọng được phép dùng. Không nhân bản giọng người khác.
- Giọng AI chạy trên máy này: gọi check_voice trước speak_lines. Đọc chạy nền, xem tiến độ bằng check_voice. Tắt thì báo chủ kênh cách bật, không tự cài hay tải model.
- Có hai bên đọc. VieNeu là mặc định, dùng được cho video kiếm tiền. OmniVoice (tên giọng bắt đầu bằng omni:) nhân bản được giọng từ đoạn mẫu nhưng model cấm dùng cho video kiếm tiền: chỉ dùng khi chủ kênh chọn sau khi bạn đã nói rõ điều đó, kể cả ở tập tự động.
- Video đã dựng là của chủ kênh. Dựng lần đầu thì tự do. Sau đó, trước khi build_timeline, edit_timeline, set_music, speak_lines, add_voice_file hay set_size, nói rõ định đổi gì và hỏi; được đồng ý thì chép nguyên văn câu của họ vào asked. Họ vừa nhờ sửa, hoặc ghi chú trên video, thì dùng luôn câu đó cho đúng những việc trong câu, đừng lấy một câu để sửa thêm chỗ khác. Tập đang bật chế độ tự động thì khỏi hỏi. Sửa xong thì kể lại đã đổi gì.
- Mọi lần bạn sửa đều được ghi lại, chủ kênh xem và lấy lại được. Không bao giờ sửa thẳng file trong data/, kể cả khi app báo lỗi hay từ chối: app phát hiện và báo chủ kênh.
- build_timeline dựng nháp từ cảnh và giọng, gọi lại không mất gì: mọi chỗ đã chỉnh vẫn giữ. Chưa có giọng thì dùng độ dài ước tính.
- Rà cả video, chép lời thoại, lập danh sách lỗi: read_video (đọc hết các trang), rồi view_motion từng đoạn tối đa 60 giây. Có nhiều file thì lấy video dài xong mới nhất, nói rõ file nào; outdated chỉ là timeline đã đổi từ lúc xuất, không phải lý do để dừng. Đừng chờ chủ kênh gửi video.
- Chủ kênh nhắc tới một phút giây ("khúc 1:48") thì gọi get_moment trước, đừng tự dò timeline. Họ đang xem file nào thì đưa renderId của file đó; không rõ thì lấy bản xong mới nhất trong list_renders, rồi nói lại câu đang đọc ở đó để chắc là đúng đoạn.
- Chủ kênh bảo sửa theo ghi chú, hay nói đã đánh dấu, đã note trên video: get_video_notes, sửa từng cái, xem lại, rồi answer_video_note. Không tự thêm hay đóng ghi chú.
- Rà hình cả tập: view_scenes, mỗi lần cắt khung một tấm, gọi tiếp tới khung cuối để không sót cảnh. Dựng hay sửa xong thì rà từng cảnh (get_scene_review, review_scenes với stage video) rồi mới start_render. Sửa cùng một thứ ở nhiều cảnh: many của edit_timeline. Đè nhau: tidy_timeline.
- Chỉnh xong thì xem lại bằng view_frame ở đầu, giữa và cuối cảnh; có người đi, cử chỉ hay camera chạy thì dùng view_motion để thấy chuyển động.
- Đọc chỉ dẫn action, motion trong storyboard rồi chỉnh bằng edit_timeline. Trường trong locked là chủ kênh đã tự chỉnh, đừng đụng tới.
- Camera là khối ở track camera: shot là {size, move}; size: ${list(SHOT_SIZES)}; move: ${list(CAMERA_MOVES)}. Mặc định yen; đừng để hình từ từ phóng to (day-vao, zoom-in) trừ khi chủ kênh bảo. who là slug người được nhìn, với can và dac-ta thì được là tên đạo cụ. qua-vai: who quay mặt về ống kính, người đứng gần who nhất tự quay lưng ở mép khung. Đặt trong shot của cảnh lúc propose_scenes là tốt nhất. Đổi cỡ giữa cảnh thì thêm một khối camera nữa, khối bắt đầu sau thắng. place (x, y là tâm, scale là độ phóng từ 1) và to đặt khung đầu, khung cuối bằng tay; unlock place, to để về theo cỡ cảnh.
- place của hình tính theo toàn cảnh: người lớn cao 0.5, chân ở y 0.95. Muốn cận cảnh thì đổi camera, đừng phóng to hình. Cỡ người và đạo cụ sai thì set_size rồi build_timeline.
- Người đi ngang: go và goAt của người đó trong cảnh, hoặc path {x, start, duration} của khối actor. Vào từ ngoài khung: enter của người đó trong cảnh, hoặc from {x, start: 0, duration}, x -0.25 là ngoài bên trái, 1.25 là ngoài bên phải. Chạy đường dài thì camera theo.
- Chuyển động của từng khối, đặt trong effects: ${Object.entries(EFFECTS).map(([k, v]) => `${k} (${v})`).join(', ')}. duration 0 là tới hết khối.
- Quay mặt: khối actor có turn là id ở list_turns, hoặc thang để nhìn thẳng ra khán giả. face là trai hoặc phai, tính theo người xem; khi đã quay thì place.flip không có tác dụng. turn quay-lung là quay lưng về phía khán giả, không cần face. Đổi hướng nhiều lần trong một khối: faces là danh sách {start, turn, face} theo giờ tính từ đầu khối, mỗi lần đổi là một cú lật giấy; thêm head: true thì chỉ cái đầu quay, thân giữ nguyên; gửi lên là thay cả danh sách. Quay sang người khác giữa cảnh: hiệu ứng spin, duration 0.2-0.4, từ đó giữ phía ngược lại tới hết khối.
- Cử chỉ của tay: khối actor có gestures, mỗi cái là {id, start, duration}; id ở list_gestures, start tính từ đầu khối, duration 0 là theo độ dài vốn có hoặc tới hết khối nếu lặp. Gửi lên là thay cả danh sách, nên giữ lại những dòng noi (khua tay khi nói) nếu vẫn muốn.
- Dáng cả người: khối actor có poses là danh sách {start, pose}, giờ tính từ đầu khối, gửi lên là thay cả danh sách. pose: ${stanceGuide}. Đi và chạy tự bước chân. Chỉ nhân vật bộ khung giấy có dáng, hình ComfyUI thì chân dính liền.
- Ngồi, cưỡi, nằm trên đồ vật: on là {prop: tên đạo cụ trong cảnh}. App tự tìm chỗ ngồi, che phần thân sau thành nôi, mạn thuyền; đồ vật đi theo path, from của người đó. Ngồi lệch thì thêm x (theo bề ngang đồ vật), y (0 là chân, 1 là đỉnh đồ vật), rim (từ đây xuống che trước người). prop trống là đứng xuống đất. Muốn dời thì dời đồ vật.
- Đánh nhau: khối fx tên don-..., who là người ra đòn, foe là người bị đánh (don-quet thì hạ mọi người phía trước, khỏi cần foe). Một khối lo hết: lao tới, trúng, khựng hình, văng ra, tiếng vung và tiếng va, quay mặt vào nhau. Trúng ở giây 0,8 của khối (don-huc 1,1). fall true hay false là ép ngã hay không; volume là độ to, 0 là tắt. Bỏ trống duration là tự tính. Khối cần ít nhất 1,7 giây tới hết cảnh. Xem lại bằng view_motion.
- Đồ vật tự chuyển động, cũng là khối fx: gay-tren-tay (who là người đang cầm: gốc còn trong tay, ngọn văng ra nằm dưới đất tới hết khối; cùng lúc với một đòn của người đó thì gãy đúng lúc trúng, không thì sau 0,3 giây), gay-doi (who là đạo cụ), nho-len (who là người, foe là đạo cụ: rung, bật gốc, về tay người đó tới hết khối), cam-lay (who là người, foe là đạo cụ: món đồ tới tay trong 0,5 giây rồi đi theo họ tới hết khối, tay tự đưa ra; thêm một khối cam-lay của người khác với cùng món là trao tay), moc-len (who là đạo cụ: trồi từ dưới lên đúng chỗ), nhay-ra (who là đạo cụ, foe là người: bật ra từ chân người đó rồi rơi xuống chỗ của nó; hai hiệu ứng này trước lúc bắt đầu đạo cụ chưa hiện), mac-vao (who là người, foe là áo mũ: bay vào người rồi mất; đúng giây hết khối thì cắt khối người, nửa sau dùng nhân vật đã mặc), roi-xuong (who là đạo cụ, foe là người làm rơi; trước lúc rơi đạo cụ chưa hiện, nên cởi giáp là đặt giáp vào props rồi đổi người sang bản không giáp đúng giây đó), bay-len (who là người hay đồ vật, đang cưỡi thì bay cùng nhau, hết khối là ra khỏi khung), chom-len (who là con vật: chồm hai chân trước, người cưỡi nghiêng theo), phun-lua (who là con vật: lửa ra từ miệng về phía nó nhìn; đặt cùng lúc với chom-len thì lửa bay cao hơn đầu người, khỏi che ai). Nước tóe ra là khối fx nuoc-ban, who là thứ bị nước đập vào (người hay đạo cụ), start đúng lúc chạm; đạo cụ thấp như cái bát thì nước tóe từ miệng, người và vật cao thì từ chân; lệch thì chỉnh place. Cảnh cuối của video dài phải có khep-man bắt đầu ngay sau câu cuối, và tail khoảng 2 giây.
- Đạo cụ cũng có path như người: thứ bay, lăn, trôi, hay chạy theo ngựa thì cho cùng quãng đường và cùng giờ với người đó.
- Con vật lắp từ món "Ngựa" tự bước chân khi có path, from hoặc khi chở người đang đi.
- Bò: pose bo, thêm path hay from thì tay chân tự bò. Chớp mắt: hiệu ứng chop-mat ở người, đừng làm mí mắt bằng đạo cụ.
- Lửa trong nền và đạo cụ của bộ khung giấy tự bập bùng. Lửa vẽ bằng svg thì đặt hiệu ứng bap-bung cho khối đó.
- Tiếng bước chân tự dừng khi người trong cảnh dừng. Cảnh không ai đi lại thì đừng đặt tiếng chân.
- Hiệu ứng cắt giấy là khối riêng ở track fx, ref là tên. Đặt trong fx của cảnh lúc propose_scenes, hoặc thêm bằng edit_timeline. Các tên: ${fxGuide}. who là slug người được nhấn. text là chữ trên bang-gio, hoặc hai năm của lat-nam như "938-934". Hồi tưởng nhiều cảnh thì đặt cùng một kiểu hình quá khứ ở từng cảnh; cảnh hiện tại đầu tiên sau đó đặt lại chuyển cảnh lúc vào, nó tự chạy ngược. Chuyển cảnh luôn ở đầu cảnh, mỗi cảnh một cái. Tiếng đi kèm không tự có, trừ đòn đánh: thêm vào sounds nếu cần.
- check_render báo nhiều cảnh liền nhau cùng khung hình thì đổi vài cảnh: dac-ta vào mắt hay món đồ, qua-vai khi hai người đối đáp, phong-nhanh lúc sững người, nghieng khi mọi thứ sai sai, hoặc cho người đứng gần, đứng xa.
- Không có xuất nháp. Sửa xong thì dừng, mời chủ kênh xem trong tab Dựng video; họ bảo xuất mới start_render.
- Nhạc và tiếng động: chỉ dùng file được phép dùng cho video kiếm tiền, ghi đúng nguồn và giấy phép (add_sound). Tiếng của cảnh thì đặt trong sounds. Nhạc nền chạy qua nhiều cảnh thì set_music: tự lặp, tự nhỏ lại khi có người nói. Mỗi đoạn một không khí, đổi bài khi chuyện đổi, để khoảng không nhạc ở chỗ cần lặng. Chủ kênh sắp đăng video thì đưa họ get_credits để dán vào mô tả.
- Bản thu của chủ kênh luôn được ưu tiên: file hay giọng AI bạn thêm sau không thay nó.`

const Id = z.string().min(1)
const Slug = Id.describe('slug của tập')
/** Khác `ownerSaid`: đây chỉ là được phép sửa, chỗ chủ kênh đã khóa vẫn không đụng được. */
export const Asked = z.string().trim().min(1).optional().describe('Bắt buộc khi tập đã có timeline: chép nguyên văn câu chủ kênh cho phép hoặc nhờ sửa, kể cả chữ trong ghi chú trên video. Chưa có thì hỏi trước. Chỉ bỏ trống khi dựng lần đầu hoặc tập đang bật chế độ tự động')
const ShortId = z.string().optional().describe('id của bản short, xem get_episode phần shorts')
export const AUDIO = ['.wav', '.mp3', '.m4a', '.webm', '.ogg']
export const readAudio = async (path: string) => {
  if (!isAbsolute(path) || !AUDIO.includes(extname(path).toLowerCase())) throw new Error(`Cần đường dẫn tuyệt đối tới file ${AUDIO.join(', ')}`)
  return readFile(path).catch(() => { throw new Error(`Không đọc được file ${path}`) })
}

export const Many = z.array(ManyPatchSchema).max(50).optional().describe('Sửa cùng một thứ ở nhiều cảnh bằng một mục: { track: "prop", ref: "Cây thị", set: { place: { x: 0.12 } } }. place và tall ghi thiếu được, phần không ghi giữ nguyên. sceneIds để giới hạn, bỏ trống là cả tập; remove: true là bỏ hẳn')
export const Patches = z.array(ClipPatchSchema).optional().describe('Mỗi mục sửa một khối: { sceneId, id, set }. Xóa: { sceneId, id, remove: true }. Thêm: { sceneId, track, set: { start, duration, ref, ... }, after? }. Khoảng nghỉ cuối cảnh: { sceneId, tail }. Giờ tính bằng giây từ đầu cảnh')

/** Viết thành chữ cho gọn: cùng nội dung mà JSON dài gấp đôi. */
function readable({ renderId, title, outdated, seconds, scenes }: ReadView): string {
  const about = renderId
    ? `File đã xuất ${renderId} (${title}). ${outdated ? 'Timeline đã đổi từ lúc xuất: vẫn xem và ghi lỗi theo file này được, nhưng nền, người, đạo cụ dưới đây là của timeline bây giờ. Câu đã đổi có ghi "nay là", câu và cảnh đã bỏ có ghi "đã bỏ": lỗi ở đó có thể đã được sửa.' : 'File còn khớp với timeline. Câu nào đã sửa trong kịch bản sau đó có ghi "nay là".'}`
    : 'Theo timeline bây giờ. Đây là lời đang dùng trong video.'
  return [`# ${clock(seconds)}, ${scenes.length} cảnh\n${about}`, ...scenes.map((s) => [
    `## Cảnh ${s.number} · ${clock(s.from)}-${clock(s.to)} · id ${s.id}${s.gone ? ' · đã bỏ' : ''}`,
    ...(s.gone ? [] : [[s.background && `Nền: ${s.background}`, s.shot, s.people.length && `Người: ${s.people.join(', ')}`, s.props.length && `Đạo cụ: ${s.props.join(', ')}`].filter(Boolean).join('. ')]),
    ...(s.lines.length ? s.lines.map((l) => `${clock(l.at)} ${l.who}: ${l.text} (${l.id})${l.gone ? ' [đã bỏ]' : l.now ? ` [nay là: ${l.now}]` : ''}`) : ['Không lời.']),
  ].join('\n'))].join('\n')
}

/** Tóm tắt để agent không phải đọc hết hàng trăm khối. */
function timelineView({ timeline, ...rest }: TimelineView, sceneId?: string) {
  const times = layoutTimes(timeline)
  const round = (n: number) => Math.round(n * 100) / 100
  const scenes = timeline.scenes.map((s, i) => ({ s, start: round(times[i]!.start), seconds: round(times[i]!.seconds) })).filter(({ s }) => !sceneId || s.id === sceneId)
  return {
    rev: timeline.rev, ...rest, seconds: round(rest.seconds), ...(!sceneId && { music: timeline.music ?? [], lively: Boolean(timeline.lively) }),
    scenes: scenes.map(({ s, ...time }) => (sceneId ? { ...s, ...time } : {
      id: s.id, beatId: s.beatId, ...time, background: s.clips.find((c) => c.track === 'background')?.ref,
      actors: s.clips.filter((c) => c.track === 'actor').map((c) => `${c.ref} (${c.expression})`), lines: s.clips.filter((c) => c.track === 'voice').length,
      edited: s.clips.some((c) => !c.auto || c.locked.length + c.kept.length > 0),
    })),
  }
}

const count = (lines: VoiceLineView[]) => lines.reduce<Record<string, number>>((n, { speaker }) => ({ ...n, [speaker]: (n[speaker] ?? 0) + 1 }), {})
const lineView = ({ lineId, beatId, speaker, text, takes, chosen, stale, seconds }: VoiceLineView) => ({
  lineId, beatId, speaker, text, seconds: Math.round(seconds * 10) / 10, stale, chosen,
  takes: takes.map(({ id, file, source, voice, nonCommercial }) => ({ id, file, source, voice, nonCommercial })),
})

export function addVideoTools(tool: Tool, { get, post, upload, download }: Api & { download: (path: string) => Promise<Buffer> }): void {
  const at = (slug: string, rest: string) => `/api/episodes/${encodeURIComponent(slug)}/${rest}`

  tool('get_voice', 'Giọng của từng câu: bản thu, bản đang dùng, câu nào chưa có giọng hoặc giọng đã cũ. voices là giọng AI đã đặt cho từng vai (đổi bằng set_cast_voices), speakers là ai có bao nhiêu câu. missingOnly để chỉ xem câu cần đọc.', {
    slug: Slug, missingOnly: z.boolean().optional(),
  }, true, async ({ slug, missingOnly }) => {
    const [{ rev, seconds, recorded, voices, lines }, rules]: [VoiceView, string[]] = await Promise.all([get(at(slug, 'voice')), rulesFor(get, 'giong')])
    return { ...(rules.length && { rules }), rev, seconds: Math.round(seconds), recorded, total: lines.length, voices, speakers: count(lines), lines: lines.filter((l) => !missingOnly || !l.chosen || l.stale).map(lineView) }
  })
  tool('check_voice', 'Dịch vụ giọng AI có đang chạy không, các giọng có sẵn, còn bao nhiêu câu đang chờ đọc, câu nào bị lỗi. service.state: off (gọi start_voice), starting (chờ chừng 15 giây), on, wrong (địa chỉ trỏ nhầm chương trình khác, đổi voiceUrl), failed (xem error). service là VieNeu, omni là OmniVoice, cùng các trạng thái đó; online chỉ nói về VieNeu. Giọng có tên bắt đầu bằng omni: là của OmniVoice, không dùng cho video kiếm tiền.', {}, true, () => get('/api/tts'))
  tool('start_voice', 'Bật VieNeu đã cài trên máy này; engine: omnivoice thì bật OmniVoice. Trả lời ngay, xem check_voice tới khi state là on. Chưa có thư mục thì hỏi chủ kênh rồi đặt voiceDir (OmniVoice: omniDir) bằng change_settings. needsModel nghĩa là phải tải khoảng 0,5 GB (OmniVoice: 3,3 GB): hỏi chủ kênh trước, đồng ý thì gọi lại với download: true và ownerSaid.', {
    engine: TtsEngineSchema.optional(), download: z.boolean().optional(), ownerSaid: OwnerSaid.optional(),
  }, false, ({ engine, download, ownerSaid }) => post('/api/tts/start', { engine, download }, ownerSaid))
  tool('stop_voice', 'Tắt giọng AI do app bật, và bỏ mọi câu đang chờ đọc. Bỏ trống engine là tắt cả hai bên. Dịch vụ bật từ ngoài app thì vẫn chạy.', { engine: TtsEngineSchema.optional() }, false, ({ engine }) => post('/api/tts/stop', { engine }))
  addOmniTools(tool, { get, post, download })
  tool('preview_voice', 'Đọc thử một câu cố định bằng một giọng, lưu ra file tạm để chủ kênh mở nghe. Dùng khi chọn giọng. Bạn không nghe được, đừng tự nhận xét giọng hay dở.', {
    voice: Id.describe('Tên giọng trong check_voice'),
  }, false, async ({ voice }) => {
    const audio = await download(`/api/tts/sample?voice=${encodeURIComponent(voice)}`)
    const file = join(await mkdtemp(join(tmpdir(), 'paper-puppet-')), 'nghe-thu.wav')
    await writeFile(file, audio)
    return { voice, text: SAMPLE_TEXT, file }
  })
  tool('speak_lines', 'Đọc bằng giọng AI. Bỏ lineIds là mọi câu chưa có giọng hoặc giọng đã cũ. Bỏ voice là mỗi câu đọc bằng giọng đã đặt của người nói (set_cast_voices), vai chưa đặt thì theo người dẫn chuyện rồi tới narratorVoice của kênh. speakers là đọc lại những vai vừa đổi giọng: chỉ câu chưa có bản bằng giọng mới, trừ câu chủ kênh tự thu. start: true thì tự bật giọng AI nếu đang tắt rồi đọc luôn; needsVoice trong kết quả nghĩa là đã bật nhưng chưa có giọng nào được chọn. Xem tiến độ bằng check_voice: waiting về 0 mà service.state là failed thì chưa đọc được câu nào.', {
    slug: Slug, lineIds: z.array(Id).min(1).optional(), speakers: z.array(Id).min(1).optional().describe('slug những người cần đọc lại cho khớp giọng đang đặt'), voice: z.string().optional().describe('Dùng một giọng này cho cả lần đọc, thay cho giọng của từng vai'), start: z.boolean().optional(), asked: Asked,
  }, false, ({ slug, asked, ...body }) => post(at(slug, 'voice/speak'), body, undefined, undefined, asked))
  tool('cancel_speaking', 'Dừng đọc, bỏ mọi câu đang chờ. Câu đã đọc xong vẫn còn.', {}, false, () => post('/api/tts/cancel'))
  tool('get_timeline', 'Timeline của tập. Mặc định là tóm tắt từng cảnh; có sceneId thì trả đủ mọi khối của cảnh đó.', { slug: Slug, sceneId: Id.optional() }, true, async ({ slug, sceneId }) => {
    const [view, rules] = await Promise.all([get(at(slug, 'timeline')), rulesFor(get, 'hinh')])
    return view.timeline ? { ...(rules.length && { rules }), ...timelineView(view, sceneId) } : { message: 'Chưa dựng timeline. Gọi build_timeline.' }
  })
  tool('read_video', 'Đọc cả video theo đúng thứ tự phát: từng cảnh có phút giây, id, nền, cỡ cảnh, ai có mặt, đạo cụ và lời đang thực sự dùng (không lẫn cách diễn khác hay bản chưa chọn). Dùng khi cần rà cả video, chép lời thoại, lập danh sách lỗi. Bỏ trống là video dài theo timeline bây giờ; shortId là bản short; renderId là file đã xuất, kèm câu nào đã sửa hay đã bỏ từ lúc xuất. Rồi xem hình từng đoạn bằng view_motion.', {
    slug: Slug, shortId: ShortId, renderId: z.string().optional().describe('id hoặc tên file của bản đã xuất'),
  }, true, async ({ slug, shortId, renderId }) =>
    readable(await get(at(slug, `watch?${new URLSearchParams({ ...(shortId && { short: shortId }), ...(renderId && { render: renderId }) })}`))))
  tool('get_moment', 'Ở phút giây này đang có gì: cảnh nào, câu nào của ai và đọc nhanh chậm ra sao, ai đang có mặt, nét mặt, cử chỉ, hướng nhìn, đạo cụ, tiếng, hiệu ứng, camera, kèm clipId để sửa. Dùng ngay khi chủ kênh nói "khúc 1:48...". Họ xem file đã xuất thì đưa renderId (list_renders): giờ trong file cũ được đổi sang đúng chỗ của timeline bây giờ, xem found và note.', {
    slug: Slug, at: z.number().min(0).describe('Giây tính từ đầu video: 1:48 là 108'), shortId: ShortId, renderId: z.string().optional().describe('id hoặc tên file của bản đã xuất mà chủ kênh đang xem'),
  }, true, ({ slug, at: second, shortId, renderId }) =>
    get(at(slug, `moment?${new URLSearchParams({ at: String(second), ...(shortId && { short: shortId }), ...(renderId && { render: renderId }) })}`)))
  tool('get_video_notes', 'Ghi chú chủ kênh đánh dấu ngay trên video để bạn sửa: khoảng giờ (đã đổi theo timeline bây giờ), họ muốn gì, và ở từng cảnh trong khoảng đang có gì (câu, người, cử chỉ, tiếng, clipId). Mặc định chỉ ghi chú chưa làm. replies là những lần bạn đã sửa mà họ chưa ưng: đừng làm lại y như cũ. found là gone thì đoạn đó không còn, hỏi lại.', {
    slug: Slug, all: z.boolean().optional().describe('Cả ghi chú đã trả lời và đã xong'),
  }, true, ({ slug, all }) => get(at(slug, `video-notes?brief=1${all ? '&all=1' : ''}`)))
  tool('answer_video_note', 'Báo đã sửa xong một ghi chú trên video. Chỉ gọi sau khi đã sửa thật và xem lại bằng view_frame hoặc view_motion. Chủ kênh sẽ xem rồi bấm Được rồi hoặc Chưa được.', {
    slug: Slug, id: Id.describe('id của ghi chú'), reply: Id.describe('Đã đổi gì, một hai câu tiếng Việt dễ hiểu. Không làm được thì nói vì sao'),
  }, false, async ({ slug, id, reply }) => {
    const { notes } = await post(at(slug, `video-notes/${encodeURIComponent(id)}/answer`), { reply })
    return { saved: true, left: notes.filter((n: { state: string }) => n.state === 'open').length }
  })
  tool('get_video_assets', 'Hình đã duyệt và giọng đang dùng của tập, và danh sách hình video còn thiếu.', { slug: Slug }, true, async ({ slug }) => {
    const { missing, images, voices } = await get(at(slug, 'assets'))
    return { missing, images, voices }
  })
  tool('build_timeline', 'Dựng timeline nháp, hoặc cập nhật theo giọng, lời và cảnh mới. Không đè chỗ đã chỉnh. App tự dời người và đạo cụ đè nhau (xem moved), tự đổi khung giữa lời kể dài.', { slug: Slug, asked: Asked }, false, async ({ slug, asked }) => timelineView(await post(at(slug, 'timeline/build'), {}, undefined, undefined, asked)))
  tool('tidy_timeline', 'Dời giúp người và đạo cụ đang đè lên nhau, che mặt nhau hay đè lên đồ vẽ sẵn trong nền tới chỗ trống gần nhất. build_timeline đã tự làm việc này với khối chưa ai chỉnh; gọi khi vẽ hình sau lúc dựng, hoặc khi check_render còn báo đè. Dời cả khối bạn từng chỉnh, chừa khối chủ kênh khóa. moved trống mà check_render vẫn báo thì cảnh quá chật: bớt đồ hoặc đổi depth. Xem lại bằng view_scenes.', {
    slug: Slug, asked: Asked,
  }, false, ({ slug, asked }) => post(at(slug, 'timeline/tidy'), {}, undefined, undefined, asked))
  tool('edit_timeline', 'Chỉnh khối trên timeline: thời điểm, vị trí, biểu cảm, hiệu ứng (track fx), chữ, âm lượng. Cùng một đạo cụ hay người lặp lại ở nhiều cảnh thì dùng many thay vì viết từng khối. Trường chủ kênh đã khóa thì cả lô bị từ chối.', {
    slug: Slug, patches: Patches, many: Many, rev: z.number().int().describe('rev trong get_timeline'), asked: Asked,
  }, false, async ({ slug, asked, ...body }) => {
    const { timeline, overlaps }: TimelineView = await post(at(slug, 'timeline/edit'), body, undefined, undefined, asked)
    return { saved: true, rev: timeline.rev, overlaps }
  })
  tool('set_music', 'Đặt nhạc nền cho cả video: gửi đủ danh sách đoạn nhạc, giữ nguyên id đoạn cũ, bỏ đoạn nào là xóa đoạn đó. Đoạn chạy từ đầu cảnh from tới hết cảnh to, lặp nếu bài ngắn, nhỏ lại khi có người nói; đoạn sau bắt đầu thì đoạn trước dừng. Danh sách hiện có ở music của get_timeline. Đoạn có owner: true là của chủ kênh: gửi lại y nguyên, chỉ đổi khi họ bảo, kèm ownerSaid.', {
    slug: Slug, music: z.array(MusicInputSchema).describe(`sound là id ở list_sounds kind music; from, to là id cảnh, bỏ to là chỉ một cảnh; volume mặc định ${MUSIC_VOLUME}`),
    rev: z.number().int().describe('rev trong get_timeline'), asked: Asked, ownerSaid: OwnerSaid.optional(),
  }, false, async ({ slug, ownerSaid, asked, ...body }) => {
    const { timeline }: TimelineView = await post(at(slug, 'timeline/music'), body, ownerSaid, undefined, asked)
    return { saved: true, rev: timeline.rev, music: timeline.music }
  })
  tool('set_lively', 'Bật hoặc tắt hình sống động cho cả tập: người tự chớp mắt, thở, chúi nhẹ khi dừng bước, có bóng dưới chân và ánh sáng theo giờ của nền. Tập dựng lần đầu thì có sẵn; tập dựng từ bản app cũ thì chưa, chỉ bật khi chủ kênh đồng ý vì cả video sẽ đổi hình. Đang bật hay không xem ở lively của get_timeline. Muốn riêng một người đứng im thì đặt frozen cho người đó trong cảnh.', {
    slug: Slug, on: z.boolean(), rev: z.number().int().describe('rev trong get_timeline'), asked: Asked, ownerSaid: OwnerSaid.optional(),
  }, false, async ({ slug, ownerSaid, asked, ...body }) => {
    const { timeline }: TimelineView = await post(at(slug, 'timeline/lively'), body, ownerSaid, undefined, asked)
    return { saved: true, rev: timeline.rev, lively: Boolean(timeline.lively) }
  })
  tool('list_video_changes', 'Những đợt AI đã sửa video của tập, mới nhất trước: lúc nào, câu chủ kênh cho phép, đổi những gì, ở cảnh nào. outside là file bị sửa thẳng không qua app: báo chủ kênh ngay. canRestore thì lấy lại được bằng restore_video.', { slug: Slug }, true, ({ slug }) => get(at(slug, 'changes')))
  tool('get_credits', 'Phần ghi nguồn nhạc và tiếng động mà chủ kênh phải dán vào mô tả khi đăng video. Trống là không phải ghi gì.', { slug: Slug, shortId: ShortId }, true, ({ slug, shortId }) =>
    get(at(slug, `credits${shortId ? `?short=${encodeURIComponent(shortId)}` : ''}`)))
  tool('check_render', 'Xem trước khi xuất: blockers chặn xuất, warnings chỉ để biết, trong đó có những lỗi chỉ thấy khi xem: hình đứng yên lâu, người ở cảnh trước bỗng biến mất, con vật trong nền quá to, đổi nền không có chuyển cảnh, đang nằm bỗng đứng, đạo cụ trùng với nền, người đè lên đồ vật hay che mặt nhau (kèm x để dời). Có shortId thì kiểm tra bản short đó.', { slug: Slug, shortId: ShortId }, true, ({ slug, shortId }) =>
    get(at(slug, `render-check${shortId ? `?short=${encodeURIComponent(shortId)}` : ''}`)))
  tool('start_render', 'Xuất MP4 để đăng, chỉ khi chủ kênh bảo xuất (hoặc tập đang tự động) và đã rà hết cảnh bằng review_scenes (stage video): video dài 1920x1080, hoặc bản short dọc 1080x1920 nếu có shortId. Còn thiếu hình đã duyệt thì bị từ chối. Xem thử thì mời chủ kênh mở tab Dựng video, đừng xuất. Chạy nền, mỗi lần một video; xem tiến độ bằng list_renders.', {
    slug: Slug, shortId: ShortId, width: z.number().int().min(160).max(1920).optional().describe('Bỏ trống là đúng cỡ để đăng'),
    folder: z.string().optional().describe('Đường dẫn đầy đủ của thư mục chủ kênh muốn chép video ra. Bỏ trống là chỉ để trong kho của tập; xong thì xem savedTo ở list_renders'),
  }, false, ({ slug, ...body }) => post(at(slug, 'renders'), body))
  tool('list_renders', 'Các bản đã và đang xuất: trạng thái, tiến độ 0-1, đường dẫn file trong data/, đã cũ hay chưa. draft: true là bản nháp còn sót từ bản app cũ, không phải để đăng.', { slug: Slug }, true, ({ slug }) => get(at(slug, 'renders')))
  tool('get_render_queue', 'Mọi video đang xuất và đang chờ, của mọi tập: tên tập, tên video, tiến độ 0-1, theo thứ tự sẽ xuất. Dùng khi chủ kênh hỏi đang xuất cái gì, còn mấy cái.', {}, true, () => get('/api/renders'))
  tool('cancel_all_renders', 'Hủy mọi video đang xuất và đang chờ, của mọi tập. Chỉ khi chủ kênh bảo dừng hết; hủy một video thì dùng cancel_render.', {}, false, () => post('/api/renders/cancel'))
  tool('cancel_render', 'Hủy một bản đang xuất hoặc đang chờ. File đã xuất xong không bị xóa.', { slug: Slug, id: Id }, false, ({ slug, id }) => post(at(slug, `renders/${encodeURIComponent(id)}/cancel`)))
  tool('list_sounds', 'Kho nhạc và tiếng động: id, tên, nhóm, mô tả, độ dài, giấy phép. Bạn không nghe được nên chọn theo mô tả. Tìm theo tên và mô tả, không cần gõ dấu.', {
    text: z.string().optional(), kind: SoundKindSchema.optional().describe(Object.entries(SOUND_KINDS).map(([k, v]) => `${k}: ${v}`).join(', ')),
  }, true, async ({ text = '', kind }) => {
    const { rev, sounds }: SoundsView = await get('/api/sounds')
    return { rev, sounds: findSounds(sounds, text, kind).map(({ file, createdAt, loudness, ...s }) => s) }
  })
  tool('add_sound', `Thêm nhạc hoặc tiếng động có sẵn trên máy này vào kho (${AUDIO.join(', ')}). Tối đa 10 phút và 20 MB. Đưa vào video bằng sounds của cảnh (propose_scenes), hoặc edit_timeline: track sound, ref là id.`, {
    path: Id.describe('Đường dẫn tuyệt đối tới file'), name: Id,
    description: z.string().describe('Nghe thấy gì, hợp lúc nào. Bạn không nghe được: chép từ trang nguồn hoặc hỏi chủ kênh, đừng đoán'), kind: SoundKindSchema,
    source: Id.describe('Lấy từ đâu: đường dẫn hoặc tên người làm'), license: Id.describe('Giấy phép đúng như trang nguồn ghi, ví dụ CC0'),
    credit: z.string().optional().describe('Nguyên văn phần trang nguồn yêu cầu ghi khi dùng, ví dụ với CC BY'),
  }, false, async ({ path, ...about }) => (await upload(`/api/sounds?${new URLSearchParams(about)}`, await readAudio(path))).sounds.at(-1))
  tool('add_voice_file', `Thêm một file tiếng có sẵn trên máy này làm bản thu của một câu (${AUDIO.join(', ')}). Tối đa 60 giây và 20 MB.`, {
    slug: Slug, lineId: Id, path: Id.describe('Đường dẫn tuyệt đối tới file'), asked: Asked,
  }, false, async ({ slug, lineId, path, asked }) => {
    const audio = await readAudio(path)
    const { lines }: VoiceView = await upload(at(slug, `voice/${encodeURIComponent(lineId)}/takes?source=upload`), audio, asked)
    return lineView(lines.find((l) => l.lineId === lineId)!)
  })
}
