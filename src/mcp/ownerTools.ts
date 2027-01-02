import { MAX_RULE, RULE_ABOUT, RuleAboutSchema } from '../shared/rules.ts'
import { rulesFor } from './rules.ts'
import { z } from 'zod'
import { LineSchema, ProfileSchema, SceneSchema, StoryPointSchema } from '../shared/episode.ts'
import { AutoNoteSchema, AutoStopSchema } from '../shared/auto.ts'
import { SoundAboutSchema } from '../shared/sound.ts'
import { MARKS } from '../shared/studio.ts'
import { AssetStatusSchema, ITEM_KINDS } from '../shared/schema.ts'
import type { Api, SendFile, Tool } from './episodeTools.ts'
import { addCopyTools } from './copyTools.ts'
import { addPublishTools } from './publishTools.ts'
import { addTransferTools } from './transferTools.ts'
import { addSettingsTools } from './settingsTools.ts'
import { Many, Patches } from './videoTools.ts'

export const OWNER_INSTRUCTIONS = `
Làm thay chủ kênh. Bạn có đủ công cụ để làm mọi việc trên trang, kể cả chọn, sửa và duyệt.
- Công cụ có tham số ownerSaid là việc của chủ kênh. Chỉ gọi khi chủ kênh đã bảo làm đúng việc đó, và chép nguyên văn câu họ nói vào ownerSaid. Không tự nghĩ ra câu đó, không suy từ im lặng.
- Chủ kênh nói "duyệt hết" thì được duyệt mọi phần họ đang nói tới. Phần nào họ chưa chọn thì hỏi, đừng chọn hộ.
- Trước khi gọi, đọc bản mới nhất để lấy rev. Báo dữ liệu vừa thay đổi thì đọc lại, xem khác gì rồi mới làm tiếp.
- Làm xong thì kể lại đã duyệt hay sửa những gì.
- Chế độ tự động: chủ kênh giao làm nguyên một tập không cần chờ duyệt thì đọc read_guide auto, rồi set_auto_mode. Khi tập đang bật, các công cụ của tập đó bỏ trống ownerSaid được; bạn tự kiểm thay chủ kênh, ghi lại bằng log_auto_step và kết thúc bằng finish_auto_mode. Giao một phần thì đặt until (script, scenes); quá mốc đó lại phải hỏi. Phần chủ kênh đã sửa thì giữ nguyên.`

const Id = z.string().min(1)
const Slug = Id.describe('slug của tập')
const Beat = Id.describe('id của ý')
const Rev = z.number().int().describe('rev của bản bạn vừa đọc: get_episode đúng phần đang sửa, get_character, list_styles, get_voice, get_timeline, list_sounds, list_my_parts, list_turns, list_gestures hoặc get_settings')
export const OwnerSaid = z.string().trim().min(1).describe('Chép nguyên văn câu chủ kênh đã nói để giao đúng việc này')

const AutoSaid = OwnerSaid.optional().describe('Chép nguyên văn câu chủ kênh đã nói để giao đúng việc này. Chỉ bỏ trống khi tập đang bật chế độ tự động (get_auto_mode)')
const ForEpisode = Id.optional().describe('slug của tập đang bật chế độ tự động, khi bỏ trống ownerSaid')

/** Công cụ cho đường dẫn OWNER_ONLY: `to` trả về đường dẫn và nội dung gửi đi. */
export type Owner = <S extends z.ZodRawShape>(name: string, description: string, shape: S, to: (args: any) => [string, object], auto?: 'episode' | 'image', more?: (result: any) => object) => void

export function addOwnerTools(tool: Tool, api: Pick<Api, 'get' | 'post'> & SendFile): void {
  const { get, post } = api
  const id = encodeURIComponent
  const at = (slug: string, rest: string) => `/api/episodes/${id(slug)}/${rest}`
  const owner: Owner = (name, description, shape, to, auto, more) =>
    tool(name, description, { ...shape, rev: Rev, ownerSaid: auto ? AutoSaid : OwnerSaid, ...(auto === 'image' && { episode: ForEpisode }) }, false, async ({ ownerSaid, episode, ...args }: any) => {
      const [path, body] = to(args)
      const result = await post(path, { ...body, rev: args.rev }, ownerSaid, episode)
      return { saved: true, rev: result.rev ?? result.timeline?.rev, ...more?.(result) }
    })

  addPublishTools(tool, api, owner)
  addTransferTools(tool, api, owner)
  addCopyTools(tool, api)
  tool('switch_episode_style', 'Đổi cả tập sang style kênh đang chốt, ví dụ từ bản nháp bằng bộ khung giấy sang ComfyUI: vẽ lại mọi nhân vật, nền, đạo cụ của tập. Video dùng hình cũ tới khi chủ kênh duyệt hình mới; nhân vật thay trọn bộ khi đủ biểu cảm. Phải khóa style mới bằng lock_style trước. Sau đó chủ kênh chọn hình gốc, đặt khung mặt, rồi gọi draw_missing để vẽ biểu cảm. keepDraft: true thì thôi đổi, dùng tiếp hình cũ cho thứ chưa thay xong.', {
    slug: Slug, keepDraft: z.boolean().optional(), ownerSaid: OwnerSaid,
  }, false, ({ slug, keepDraft, ownerSaid }) => post(at(slug, 'restyle'), { keepDraft }, ownerSaid))
  owner('update_profile', 'Sửa hồ sơ kênh: giọng kể, kiểu hài, điều cần tránh, tốc độ đọc, host (nhân vật cố định của kênh: name, description ngoại hình để vẽ, personality; null là không dùng), hashtags (dùng cho mọi video). Chỉ gửi trường cần đổi; host thì gửi đủ cả ba. Đổi name là thành người mới, phải vẽ lại.', ProfileSchema.omit({ rev: true, rules: true }).partial().shape,
    ({ rev, ...patch }) => ['/api/profile', patch])
  owner('add_channel_rule', `Ghi một luật của kênh, rút ra từ lời chủ kênh chê, để mọi tập sau không mắc lại. Chỉ ghi khi họ đồng ý đúng câu luật đó. text là một câu nói rõ phải làm gì, tối đa ${MAX_RULE} ký tự. about: ${Object.entries(RULE_ABOUT).map(([k, v]) => `${k} (${v.toLowerCase()})`).join(', ')}. from là tập và giây bị chê. rev lấy ở get_channel_profile.`, {
    text: Id, about: RuleAboutSchema, from: z.object({ slug: Slug, at: z.number().min(0) }).optional(),
  }, ({ rev, ...rule }) => ['/api/profile/rules', rule])
  owner('edit_channel_rule', 'Sửa câu chữ hoặc chỗ dùng của một luật của kênh. id và rev lấy ở get_channel_profile.', { id: Id, text: z.string().optional(), about: RuleAboutSchema.optional() }, ({ id, rev, ...change }) => [`/api/profile/rules/${encodeURIComponent(id)}/edit`, change])
  owner('remove_channel_rule', 'Bỏ một luật của kênh. id và rev lấy ở get_channel_profile.', { id: Id }, ({ id }) => [`/api/profile/rules/${encodeURIComponent(id)}/remove`, {}])
  owner('rename_episode', 'Đổi tên hiển thị của một tập. rev lấy ở episode.rev của get_episode. Tiêu đề video lúc đăng thì sửa bằng choose_publish.', { slug: Slug, title: Id }, ({ slug, title }) => [at(slug, 'rename'), { title }])
  owner('mark_episode', 'Đánh dấu một tập ở tab Tập phim: doing đang làm, paused tạm dừng, done hoàn thành, posted đã đăng lên YouTube. Chỉ là nhãn, không khóa hay đổi gì trong tập. Chỉ đổi khi chủ kênh bảo, đừng tự đổi vì thấy tập đã xuất xong. rev lấy ở markRev của list_episodes với details: true.', { slug: Slug, mark: z.enum(MARKS) }, ({ slug, mark }) => [at(slug, 'mark'), { mark }])
  tool('trash_episode', 'Xóa một tập: đưa vào Thùng rác, lấy lại được bằng restore_episode. Nhân vật, nền, tiếng dùng chung không bị ảnh hưởng. Tập đang xuất video, đọc giọng hay chia sẻ thì bị từ chối. Chế độ tự động không thay được lời chủ kênh.', { slug: Slug, ownerSaid: OwnerSaid }, false, ({ slug, ownerSaid }) => post(at(slug, 'trash'), {}, ownerSaid))
  tool('restore_episode', 'Lấy một tập từ Thùng rác về, còn nguyên như lúc xóa. Slug ở phần trash của list_episodes với details: true.', { slug: Slug, ownerSaid: OwnerSaid }, false, ({ slug, ownerSaid }) => post(`/api/trash/${id(slug)}/restore`, {}, ownerSaid))
  tool('remove_draft_renders', 'Xóa các bản nháp đã xuất từ bản app cũ, cả file MP4, KHÔNG lấy lại được. Bản thật, và bản chép ra thư mục khác, không bị đụng tới. Có slug thì chỉ tập đó, bỏ trống là mọi tập. kept là số bản chưa xóa được vì đang mở xem.', { slug: Slug.optional(), ownerSaid: OwnerSaid }, false, ({ slug, ownerSaid }) => post('/api/renders/drafts/remove', { slug }, ownerSaid))
  tool('delete_episode', 'Xóa hẳn một tập đang ở Thùng rác, KHÔNG lấy lại được. Trước khi gọi, nói cho chủ kênh biết sẽ mất gì (phần trash của list_episodes với details: true: recorded là số câu họ tự thu, renders là số video đã xuất) và chờ họ đồng ý xóa hẳn. Câu "xóa tập đó" chỉ là trash_episode.', { slug: Slug, ownerSaid: OwnerSaid }, false, ({ slug, ownerSaid }) => post(`/api/trash/${id(slug)}/delete`, {}, ownerSaid))
  const beatIds = ({ beats }: { beats: { id: string; idea: string }[] }) => ({ beats: beats.map(({ id, idea }) => ({ id, idea })) })
  owner('choose_angle', 'Chọn góc kể, mở kịch bản với các ý của góc đó. Trả về id của từng ý: lần đầu đúng như id trong outline, đổi góc kể thì có thêm số ở cuối. rev lấy ở phần research. Đã có kịch bản thì cần replace: true; bản cũ được cất lại.', {
    slug: Slug, angleId: Id, replace: z.boolean().optional(),
  }, ({ slug, angleId, replace }) => [at(slug, 'angle'), { angleId, replace }], 'episode', beatIds)
  owner('set_beats', 'Đặt lại danh sách ý: thêm, bỏ, đổi thứ tự, sửa nội dung, gắn sự kiện. Gửi đủ mọi ý muốn giữ, kèm id; ý mới thì bỏ id. Trả về id của mọi ý.', {
    slug: Slug, beats: z.array(z.object({ id: Id.optional(), idea: z.string(), factIds: z.array(z.string()) })),
  }, ({ slug, beats }) => [at(slug, 'beats'), { beats }], 'episode', beatIds)
  owner('choose_staging', 'Chọn cách diễn cho một ý. Lời của ý đã bị sửa tay thì cần discardEdits: true; bản sửa lấy lại được bằng undo_lines.', {
    slug: Slug, beat: Beat, stagingId: Id, discardEdits: z.boolean().optional(),
  }, ({ slug, beat, stagingId, discardEdits }) => [at(slug, `beats/${id(beat)}/choose`), { stagingId, discardEdits }], 'episode')
  owner('edit_lines', 'Sửa lời đang dùng của một ý. Gửi đủ mọi câu theo thứ tự, giữ nguyên id câu cũ; câu mới tự đặt id chưa trùng.', {
    slug: Slug, beat: Beat, lines: z.array(LineSchema),
  }, ({ slug, beat, lines }) => [at(slug, `beats/${id(beat)}/lines`), { lines }], 'episode')
  owner('undo_lines', 'Lấy lại bản lời đã sửa trước đó của một ý.', { slug: Slug, beat: Beat }, ({ slug, beat }) => [at(slug, `beats/${id(beat)}/undo`), {}])
  owner('write_note', 'Ghi nhận xét của chủ kênh vào lời hoặc cảnh của một ý. Để trống là xóa nhận xét.', {
    slug: Slug, part: z.enum(['script', 'storyboard']), beat: Beat, note: z.string(),
  }, ({ slug, part, beat, note }) => [at(slug, `${part === 'script' ? 'beats' : 'board'}/${id(beat)}/note`), { note }])
  owner('approve', 'Duyệt hoặc bỏ duyệt lời của một ý (script), cảnh của một ý (storyboard), hay một bản short (shorts).', {
    slug: Slug, part: z.enum(['script', 'storyboard', 'shorts']), id: Id.describe('id của ý, hoặc id của bản short'), approved: z.boolean(),
    researchRev: z.number().int().optional().describe('Bắt buộc khi duyệt lời: researchRev trong phần script'),
  }, ({ slug, part, id: item, approved, researchRev }) =>
    [at(slug, `${{ script: 'beats', storyboard: 'board', shorts: 'shorts' }[part as 'script']}/${id(item)}/approve`), { approved, researchRev }], 'episode')
  owner('answer_scene_proposal', 'Nhận hoặc từ chối đề xuất cảnh mới của một ý. Nhận thì thay cảnh đang dùng. Từ chối có thể kèm nhận xét.', {
    slug: Slug, beat: Beat, proposalId: Id, accept: z.boolean(), note: z.string().optional(),
  }, ({ slug, beat, proposalId, accept, note }) => [at(slug, `board/${id(beat)}/${accept ? 'accept' : 'decline'}`), accept ? { proposalId } : { proposalId, note }], 'episode')
  owner('edit_scenes', 'Sửa cảnh đang dùng của một ý. Gửi đủ mọi cảnh, giữ nguyên id cảnh cũ.', {
    slug: Slug, beat: Beat, scenes: z.array(SceneSchema),
  }, ({ slug, beat, scenes }) => [at(slug, `board/${id(beat)}/scenes`), { scenes }], 'episode')
  owner('edit_short', 'Đổi tên hoặc đổi danh sách câu của một bản short.', {
    slug: Slug, id: Id, title: z.string().optional(), lineIds: z.array(Id).optional(),
  }, ({ slug, id: short, title, lineIds }) => [at(slug, `shorts/${id(short)}/edit`), { title, lineIds }], 'episode')
  owner('remove_short', 'Xóa một bản short. Không lấy lại được; video dài không bị ảnh hưởng.', { slug: Slug, id: Id },
    ({ slug, id: short }) => [at(slug, `shorts/${id(short)}/remove`), {}])

  owner('decide_story_point', 'Chọn sửa (fix), bỏ qua (skip) hoặc để lại sau (open) một góp ý cho cả tập. rev lấy ở phần review.', {
    slug: Slug, id: Id.describe('id của góp ý'), decision: StoryPointSchema.shape.decision,
  }, ({ slug, id: point, decision }) => [at(slug, `review/${id(point)}/decide`), { decision }], 'episode')
  tool('add_video_note', 'Ghi hộ chủ kênh một ghi chú vào một khoảng trong video, khi họ bảo ghi lại để sửa sau. Giờ tính theo timeline bây giờ (đổi từ file đã xuất bằng get_moment).', {
    slug: Slug, shortId: z.string().optional(), from: z.number().min(0), to: z.number().min(0), text: Id.describe('Chép đúng ý chủ kênh'), ownerSaid: OwnerSaid,
  }, false, async ({ slug, ownerSaid, ...note }) => ({ saved: true, rev: (await post(at(slug, 'video-notes'), note, ownerSaid)).rev }))
  owner('edit_video_note', 'Sửa chữ hoặc khoảng giờ của một ghi chú trên video. Ghi chú quay về trạng thái chưa làm.', {
    slug: Slug, id: Id, text: z.string().optional(), from: z.number().min(0).optional(), to: z.number().min(0).optional(),
  }, ({ slug, id: note, rev, ...change }) => [at(slug, `video-notes/${id(note)}/edit`), change])
  owner('settle_video_note', 'Chủ kênh đã xem phần sửa theo ghi chú: ok true là được rồi, false là chưa được, làm lại.', { slug: Slug, id: Id, ok: z.boolean() },
    ({ slug, id: note, ok }) => [at(slug, `video-notes/${id(note)}/settle`), { ok }])
  owner('restore_video', 'Trả những cảnh AI đã sửa trong một đợt về như trước đợt đó (id ở list_video_changes). Cảnh khác giữ nguyên. Chủ kênh có sửa thêm ở chính những cảnh đó thì phần sửa ấy cũng mất, nên báo trước; undo_timeline lấy lại được. rev lấy ở get_timeline.', { slug: Slug, id: Id },
    ({ slug, id: change }) => [at(slug, `changes/${id(change)}/restore`), {}])
  owner('remove_video_note', 'Xóa một ghi chú trên video.', { slug: Slug, id: Id }, ({ slug, id: note }) => [at(slug, `video-notes/${id(note)}/remove`), {}])
  owner('edit_sound', 'Sửa tên, mô tả, nhóm, nguồn hoặc giấy phép của một âm thanh trong kho. Chỉ gửi trường cần đổi.', {
    id: Id, ...SoundAboutSchema.partial().shape,
  }, ({ id: sound, rev, ...change }) => [`/api/sounds/${id(sound)}/edit`, change])
  owner('remove_sound', 'Bỏ một âm thanh khỏi kho. Video đang dùng nó vẫn còn tiếng.', { id: Id }, ({ id: sound }) => [`/api/sounds/${id(sound)}/remove`, {}])

  owner('review_my_part', 'Duyệt hoặc loại một món trong Món của tôi. Duyệt thì món vào danh sách của bộ khung giấy; loại thì không chọn được nữa, hình đã vẽ vẫn giữ nguyên.', {
    id: Id, status: AssetStatusSchema,
  }, ({ id: part, status }) => [`/api/parts/${id(part)}/review`, { status }])
  owner('edit_my_part', 'Đổi tên, từ khóa, hoặc thêm hình nhìn từ bên (side) cho một món trong Món của tôi. Muốn đổi hình nhìn thẳng thì add_my_part một món mới.', {
    id: Id, name: z.string().optional(), words: z.array(z.string()).optional(), side: z.string().optional().describe('SVG của món khi người quay chếch sang phải, cùng hệ tọa độ với svg. Chuỗi rỗng là bỏ, app tự uốn lại từ svg. Xem trước bằng preview_my_part'),
  }, ({ id: part, name, words, side }) => [`/api/parts/${id(part)}/edit`, { name, words, side }])
  owner('remove_my_part', 'Bỏ một món khỏi Món của tôi. Hình đã vẽ bằng món đó vẫn mở và sửa được.', { id: Id }, ({ id: part }) => [`/api/parts/${id(part)}/remove`, {}])

  owner('review_turn', 'Duyệt hoặc loại một kiểu quay mặt tự tạo. Duyệt thì chọn được cho cảnh và timeline; cảnh đang dùng kiểu bị loại vẫn giữ nguyên hình.', {
    id: Id, status: AssetStatusSchema,
  }, ({ id: turn, status }) => [`/api/turns/${id(turn)}/review`, { status }])
  owner('edit_turn', 'Sửa tên, góc hoặc chỗ dời của một kiểu quay tự tạo. Mọi cảnh đang dùng nó đổi theo. move gửi lên thay cả move cũ. Kiểu có sẵn thì không sửa được: add_turn một kiểu mới.', {
    id: Id, name: z.string().optional(), angle: z.number().optional(), move: z.record(z.string(), z.array(z.number())).optional(),
  }, ({ id: turn, name, angle, move }) => [`/api/turns/${id(turn)}/edit`, { name, angle, move }])
  owner('remove_turn', 'Bỏ một kiểu quay tự tạo khỏi danh sách. Cảnh đang dùng nó vẫn giữ nguyên hình.', { id: Id }, ({ id: turn }) => [`/api/turns/${id(turn)}/remove`, {}])

  owner('review_gesture', 'Duyệt hoặc loại một cử chỉ tự tạo. Duyệt thì chọn được cho cảnh và timeline; cảnh đang dùng cử chỉ bị loại vẫn giữ nguyên.', {
    id: Id, status: AssetStatusSchema,
  }, ({ id: gesture, status }) => [`/api/gestures/${id(gesture)}/review`, { status }])
  owner('edit_gesture', 'Sửa tên, các mốc hoặc cách làm của một cử chỉ tự tạo. Mọi cảnh đang dùng nó đổi theo. frames gửi lên thay cả frames cũ, cách ghi như add_gesture. Cử chỉ có sẵn thì không sửa được: add_gesture một cử chỉ mới.', {
    id: Id, name: z.string().optional(), frames: z.array(z.record(z.string(), z.unknown())).optional(), loop: z.boolean().optional(), item: z.boolean().optional(), empty: z.boolean().optional(),
  }, ({ id: gesture, name, frames, loop, item, empty }) => [`/api/gestures/${id(gesture)}/edit`, { name, frames, loop, item, empty }])
  owner('remove_gesture', 'Bỏ một cử chỉ tự tạo khỏi danh sách. Cảnh đang dùng nó vẫn giữ nguyên.', { id: Id }, ({ id: gesture }) => [`/api/gestures/${id(gesture)}/remove`, {}])

  owner('pick_style_image', 'Chọn hình đại diện cho một nhân vật mẫu của style, trước khi khóa style.', {
    id: Id.describe('id của style'), sample: Id, assetId: Id,
  }, ({ id: style, sample, assetId }) => [`/api/styles/${id(style)}/pick`, { sample, assetId }])
  owner('choose_base', 'Chọn hình gốc của nhân vật trong các phương án đã vẽ. Xem hình bằng view_image trước.', { slug: Id, assetId: Id },
    ({ slug, assetId }) => [`/api/characters/${id(slug)}/base`, { assetId }], 'image')
  owner('review_image', 'Duyệt, loại, hoặc đưa về chờ duyệt một phương án (assetId) hay một lượt vẽ biểu cảm (expression và index). Có thể kèm nhận xét.', {
    slug: Id, target: z.union([z.object({ assetId: Id }), z.object({ expression: Id, index: z.number().int() })]), status: AssetStatusSchema, note: z.string().optional(),
  }, ({ slug, target, status, note }) => [`/api/characters/${id(slug)}/review`, { target, status, note }], 'image')

  owner('review_library_item', 'Duyệt, loại, hoặc đưa về chờ duyệt một hình nền hay đạo cụ. Mỗi thứ chỉ có một hình được duyệt; duyệt hình khác thì hình cũ về chờ duyệt.', {
    kind: z.enum(ITEM_KINDS), slug: Id, assetId: Id, status: AssetStatusSchema,
  }, ({ kind, slug, assetId, status }) => [`/api/library/${kind}/${id(slug)}/review`, { assetId, status }], 'image')

  owner('set_cast_voices', 'Đặt giọng AI cho từng nhân vật của tập. App nhớ, từ đó speak_lines tự đọc đúng giọng của người nói. Chỉ gửi vai cần đổi; null là bỏ giọng riêng. Vai chưa đặt thì theo người dẫn chuyện (nguoi-dan-chuyen) của tập, rồi tới narratorVoice của kênh. Chưa đọc lại câu nào: đọc lại vai vừa đổi bằng speak_lines với speakers. rev lấy ở get_voice.', {
    slug: Slug, voices: z.record(z.string(), Id.nullable()).describe('Khóa là slug người nói (speakers trong get_voice), giá trị là tên giọng trong check_voice; giọng OmniVoice là omni:<tên> trong list_omni_voices, không dùng cho video kiếm tiền. Ví dụ {"nguoi-dan-chuyen":"Adam bựa","me-giong":"Ngọc Huyền"}'),
  }, ({ slug, voices }) => [at(slug, 'voice/cast'), { voices }], 'episode', ({ voices }) => ({ voices }))
  owner('choose_take', 'Chọn bản thu dùng cho một câu. rev lấy ở get_voice.', { slug: Slug, lineId: Id, takeId: Id },
    ({ slug, lineId, takeId }) => [at(slug, `voice/${id(lineId)}/choose`), { takeId }])

  owner('edit_timeline_as_owner', 'Chỉnh timeline thay chủ kênh: như edit_timeline nhưng đổi được cả trường chủ kênh đã khóa, và khóa lại những trường vừa đổi. unlock để trả trường về tự động.', {
    slug: Slug, patches: Patches, many: Many,
  }, ({ slug, patches, many }) => [at(slug, 'timeline/edit'), { patches, many }])
  owner('undo_timeline', 'Hoàn tác lần chỉnh timeline gần nhất, của chủ kênh hay của agent.', { slug: Slug }, ({ slug }) => [at(slug, 'timeline/undo'), {}])
  owner('redo_timeline', 'Làm lại lần chỉnh timeline vừa hoàn tác.', { slug: Slug }, ({ slug }) => [at(slug, 'timeline/redo'), {}])

  tool('set_auto_mode', 'Bật hoặc tắt chế độ tự động cho một tập: đang bật thì bạn tự chọn, tự duyệt các bước của tập đó. Bật cần ownerSaid là câu chủ kênh giao làm tự động; tắt thì không cần. Đọc read_guide auto trước.', {
    slug: Slug, on: z.boolean(), until: AutoStopSchema.optional().describe('Chủ kênh giao tới đâu: script (lời đã duyệt), scenes (cảnh đã duyệt), video (xuất xong). Bỏ trống là video, hoặc giữ mốc đang có. Chưa nói rõ mà chỉ nhắc tới kịch bản thì hỏi'), ownerSaid: OwnerSaid.optional(),
  }, false, ({ slug, on, until, ownerSaid }) => post(at(slug, 'auto'), { on, until }, ownerSaid))
  tool('get_auto_mode', 'Chế độ tự động của tập: đang bật không, until (giao tới đâu), setup (thứ chủ kênh phải chọn trước), todo (còn thiếu gì thì tới được mốc đó), nhật ký và báo cáo.', { slug: Slug }, true, ({ slug }) => get(at(slug, 'auto')))
  tool('log_auto_step', 'Ghi một dòng nhật ký khi chạy tự động để chủ kênh đọc trên trang. kind: did (xong một bước), decided (tự quyết, kèm lý do), unsure (chưa chắc), ask (cần chủ kênh).', {
    slug: Slug, kind: AutoNoteSchema.shape.kind, text: Id,
  }, false, async ({ slug, kind, text }) => { const { todo } = await post(at(slug, 'auto/log'), { kind, text }); return { saved: true, todo } })
  tool('finish_auto_mode', 'Báo tập chạy tự động đã xong và tắt chế độ này. Còn thiếu gì thì bị từ chối kèm danh sách; không làm tiếp được thì ghi lý do vào unfinished.', {
    slug: Slug, summary: Id.describe('Video ở đâu, đã tự quyết gì, chưa chắc gì'), unfinished: z.string().optional(),
  }, false, ({ slug, summary, unfinished }) => post(at(slug, 'auto/finish'), { summary, unfinished }))

  addSettingsTools(tool, owner, api)

  tool('read_episode', 'Cả tập ở dạng Markdown để đọc một mạch.', { slug: Slug }, true, async ({ slug }) => {
    const [episode, rules] = await Promise.all([get(at(slug, 'markdown')), rulesFor(get, 'loi')])
    return { ...(rules.length && { rules }), ...episode }
  })
  tool('list_owner_actions', 'Nhật ký các việc của chủ kênh mà agent đã làm thay, kèm câu chủ kênh đã nói.', {}, true, () => get('/api/owner-actions'))
}
