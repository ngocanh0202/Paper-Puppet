import { rulesFor } from './rules.ts'
import { z } from 'zod'
import { reaches, type AutoStop, type AutoView } from '../shared/auto.ts'
import { checkDialogue } from '../shared/dialogue.ts'
import { REVIEW_STAGES, SceneNoteSchema, type SceneReviewView } from '../shared/sceneReview.ts'
import { ActPlanSchema, hostScenes, AngleSchema, CastInputSchema, CitationInputSchema, FactInputSchema, POINT_KINDS, PointInputSchema, SceneInputSchema, SourceSchema, StagingInputSchema, type EpisodeDetail, type Research } from '../shared/episode.ts'

export const EPISODE_INSTRUCTIONS = `
Làm kịch bản (không cần ComfyUI). Bạn đề xuất; chủ kênh chọn, sửa và duyệt ở tab Kịch bản, hoặc bảo bạn làm thay.
- Đọc get_channel_profile trước: giọng kể, kiểu hài, điều cần tránh, rules, và host.
- rules trong kết quả của công cụ là luật của kênh, rút ra từ những lần chủ kênh chê. Luật chọi với skill thì theo luật. Chủ kênh chê lại một điều đã chê ở tập khác, hay nói "đừng bao giờ", thì đề nghị một câu luật rồi hỏi; họ đồng ý mới gọi add_channel_rule.
- host là nhân vật cố định của kênh, đại diện chủ kênh: một vai phụ thêm vào truyện cho vui, dù truyện gốc không có. Đứng phe nào, làm vai gì là chủ kênh trả lời: HỎI trước khi viết góc kể hoặc trước khi chen họ vào tập đã có lời, đừng tự chọn. Phần của host được chế thoải mái, nhưng giữ tinh thần truyện gốc: ai thắng, vì sao, công của ai thì không đổi. Không cần có mặt ở mọi ý. Diễn chứ đừng thuật: narrated trong phần script khoảng 0,15-0,35.
- Chen host vào tập đã viết: làm theo mục "Đưa host vào tập đã viết xong" ở read_guide script. Câu cũ chép y nguyên thì giữ được giọng và id.
- Mở nguồn ra đọc rồi mới ghi sự kiện; quote chép nguyên văn từ nguồn. Không mở được thì không dùng, không tìm ra thì nói là không tìm ra. App tự so quote với trang: câu no thì đọc lại và sửa (check_quotes).
- Đưa 3 góc kể khác nhau thật sự (khác người kể, câu hỏi hoặc mâu thuẫn), rồi mời chủ kênh chọn.
- Đọc read_guide dialogue trước khi viết hay sửa lời. Mỗi nhân vật có manner (xưng hô, thói quen nói, điều đang giấu) trước khi viết lời; hai người không nói giống nhau.
- Mỗi ý 2-3 cách diễn khác nhau về tình huống. Một ý là một rắc rối cụ thể, mọi người coi là nghiêm túc và cãi nhau từ 8 lượt: hỏi lại, lảng, hiểu nhầm, nói dối, sắp bị lộ. Câu dài câu ngắn. Đừng viết cứ hai câu một câu chốt, đừng để người dẫn chuyện bình luận hộ, đừng chép câu đùa của kênh khác.
- Mỗi cách diễn nghĩ acts trước, viết lời sau: ai làm gì bằng tay chân, đồ vật hay cảnh vật vì thế đổi khác ra sao. Cảnh phải diễn đúng acts đã chọn.
- Lời được chọn rồi thì check_dialogue, sửa những chỗ không cố ý, rồi mới mời duyệt.
- Mọi chi tiết thêm vào để gây cười phải có invented: true. Câu đùa không được làm người xem hiểu sai kết quả thật.
- Có note của chủ kênh thì sửa đúng theo đó, ghi reply và gửi answeredNote chép nguyên văn note.
- Cả tập đã có lời thì đọc read_guide director, đọc một mạch rồi góp ý bằng propose_story_review. Chỉ sửa góp ý chủ kênh đã chọn (decision: fix), xong thì finish_story_point.
- Chia cảnh xong cả tập, và trước khi xuất, thì đọc read_guide continuity và rà từng cặp cảnh liền nhau: nền, đạo cụ, dáng người, lời với hình.
- Chia cảnh thì đặt luôn tiếng động trong sounds, chọn theo mô tả ở list_sounds. Ít mà đúng chỗ.
- Mỗi cảnh ghi shot: size toan, trung, can, dac-ta hoặc qua-vai; move bỏ trống là camera đứng yên. Đối thoại thì thêm cuts để đổi khung mỗi 2-4 giây ngay trong cảnh, hay cắt sang mặt người nghe. Đừng dùng day-vao (hình từ từ phóng to): cần gần hơn thì cắt sang cỡ gần hơn. Người di chuyển thì đặt go, máy không đọc action và motion. Đọc read_guide director để chọn.
- Nhân vật phải đụng vào thế giới quanh họ: trước khi chia cảnh đọc read_guide interaction. Mỗi cảnh có một việc đang làm; lời gọi tên động tác nào thì hình làm đúng động tác đó; đạo cụ thì có người dùng.
- Trước khi gửi cảnh, check_scenes thử nhiều ý một lượt. Gửi xong xem hình ngay bằng view_sketch, chưa cần vẽ hay dựng.
- Bạn là người rà, không phải chủ kênh. Hai lần bắt buộc, app chặn nếu thiếu: chia cảnh xong, trước khi mời duyệt (stage board), và dựng xong, trước khi xuất kể cả bản nháp (stage video). get_scene_review cho biết còn cảnh nào; xem hết khung, sửa chỗ yếu, rồi review_scenes khai riêng từng cảnh. Cảnh đổi là phải rà lại. Đừng mời chủ kênh xem khi left còn lớn hơn 0.
- Một người đổi hình ở vài cảnh: add_cast với of là người gốc. Lời và giọng vẫn của người gốc.
- Dừng lại ở ba chỗ: chọn góc kể, duyệt lời, duyệt cảnh; trừ tập đang bật chế độ tự động. Chỉ chia cảnh cho ý đã duyệt lời.
- Video dài nằm ngang, từ 10 phút trở lên. Bản short dọc cắt từ chính video đó: chọn 2-4 đoạn tự đứng được, có câu mở gây tò mò và câu chốt.`

export type Tool = <S extends z.ZodRawShape>(name: string, description: string, inputSchema: S, readOnlyHint: boolean, run: (args: z.infer<z.ZodObject<S>>) => Promise<unknown>) => void
export interface Api { get: (path: string) => Promise<any>; post: (path: string, body?: object, ownerSaid?: string, auto?: string, asked?: string) => Promise<any>; upload: (path: string, data: Buffer, asked?: string) => Promise<any> }
/** Gửi file có sẵn trên đĩa theo dòng. */
export type SendFile = { sendFile: (path: string, file: string, ownerSaid?: string) => Promise<any> }

const Id = z.string().min(1)
const Slug = Id.describe('slug của tập, xem list_episodes')
const Beat = Id.describe('id của ý, xem get_episode phần script')
const AnsweredNote = z.string().optional().describe('Chép nguyên văn note của chủ kênh mà lần gửi này trả lời')

const PARTS = ['research', 'script', 'lines', 'storyboard', 'shorts', 'review'] as const
function part({ episode, research, script, board, shorts, review }: EpisodeDetail, name: (typeof PARTS)[number], only?: string): object {
  if (name === 'research') return { episode, ...research }
  if (name === 'review') return { episode, ...review }
  if (!script) return { episode, message: 'Chưa có kịch bản: chủ kênh cần chọn góc kể trên trang, hoặc bảo bạn chọn thay (choose_angle).' }
  const role = research.angles.find((a) => a.id === script.angleId)?.role
  if (only && !script.beats.some((b) => b.id === only)) throw new Error(`Không có ý "${only}" trong kịch bản. Các ý: ${script.beats.map((b) => b.id).join(', ')}`)
  const mine = (id: string) => !only || id === only
  if (name === 'lines') return { beats: script.beats.filter((b) => mine(b.id)).map(({ id, idea, approved, note, lines }) => ({ id, idea, approved, ...(note && { note }), lines: lines.map(({ id: line, speaker, text }) => ({ id: line, speaker, text })) })) }
  if (name === 'script') return { episode, researchRev: research.rev, ...(role && { role }), ...script, beats: script.beats.filter((b) => mine(b.id)).map(({ approvedBasis, previousLines, lineSeconds, ...beat }) => beat) }
  if (name === 'shorts') return { episode, rev: shorts.rev, shorts: shorts.shorts.map(({ approvedBasis, ...short }) => short) }
  return { episode, rev: board.rev, cast: script.cast, ...(script.host && { host: script.host, hostScenes: hostScenes(board, script.host, script.cast) }), beats: board.beats.filter((b) => mine(b.beatId)).map(({ basis, approvedBasis, ...beat }) => beat) }
}

/** Câu trích nào chưa thấy trong trang nguồn. */
function quotesOf({ facts, sources }: Research, only?: string[]) {
  const all = facts.filter((f) => !only || only.includes(f.id)).flatMap((f) => f.citations.map((c) => ({ ...c, fact: f.id, url: sources.find((s) => s.id === c.sourceId)?.url })))
  const pick = (found: string) => all.filter((c) => c.found === found).map(({ fact, quote, url }) => ({ fact, quote, url }))
  return { yes: pick('yes').length, no: pick('no'), unread: pick('unread'), ...(all.some((c) => !c.found) && { unchecked: all.filter((c) => !c.found).length }) }
}

export function addEpisodeTools(tool: Tool, { get, post }: Pick<Api, 'get' | 'post'>): void {
  const at = (slug: string, rest = '') => `/api/episodes/${encodeURIComponent(slug)}${rest}`
  const beatAt = (slug: string, beat: string, rest: string) => at(slug, `/beats/${encodeURIComponent(beat)}/${rest}`)
  /** Lời nhắc sau khi gửi: tập đang chạy tự động tới chặng này thì agent tự duyệt, không mời chủ kênh. */
  const saved = async (slug: string, step: AutoStop, ask = 'Mời chủ kênh xem ở tab Kịch bản trên trang.') => {
    const auto: AutoView | null = await get(at(slug, '/auto?brief=1')).catch(() => null)
    return { saved: true, next: auto?.on && reaches(auto.until, step) ? 'Tập đang chạy tự động: tự đọc lại, sửa chỗ chưa ổn, rồi tự chọn và tự duyệt. Không cần mời chủ kênh.' : ask }
  }

  tool('get_channel_profile', 'Hồ sơ kênh: giọng kể, kiểu hài, điều cần tránh, luật tư liệu, và rules: luật của kênh rút ra từ những lần chủ kênh chê. Đọc trước khi viết.', {}, true, () => get('/api/profile'))
  tool('list_episodes', 'Danh sách các tập. details: true thì có thêm tiêu đề video, độ dài (estimated là ước tính), đang làm tới đâu (stage), nhãn chủ kênh đánh dấu (mark: doing đang làm, paused tạm dừng, done hoàn thành, posted đã đăng YouTube), số short, và những tập trong Thùng rác (trash).', {
    details: z.boolean().optional(),
  }, true, ({ details }) => get(details ? '/api/studio' : '/api/episodes'))
  tool('get_story_prompt', 'Lời nhờ soạn sẵn để chủ kênh chép sang ChatGPT, Gemini hay AI khác: tìm tư liệu, viết lời thoại, chế cho vui, theo hồ sơ kênh. Trên trang là nút Nhờ AI khác viết. Đưa nguyên văn cho chủ kênh.', {
    topic: z.string().optional().describe('Truyện nào. Bỏ trống thì lấy theo tập'), slug: Slug.optional(), wish: z.string().optional().describe('Chủ kênh muốn thêm gì: phe và vai của nhân vật kênh, kiểu chế'), rewrite: z.boolean().optional().describe('Kèm lời đang có của tập để nhờ viết lại'),
  }, true, async ({ topic, slug, wish, rewrite }) => (await get(`/api/story-prompt?${new URLSearchParams({ ...(topic && { topic }), ...(slug && { episode: slug }), ...(wish && { wish }), ...(rewrite && { rewrite: '1' }) })}`)).prompt)
  tool('get_episode', 'Một phần của tập: research (nguồn, sự kiện, góc kể), script (ý, mọi cách diễn, lời, nhận xét), lines (bản gọn: chỉ mã câu, người nói, lời đang dùng; đủ để chia cảnh), storyboard (cảnh), shorts (bản dọc cắt ra) hoặc review (góp ý cho cả tập, và chủ kênh đã chọn sửa góp ý nào).', {
    slug: Slug, part: z.enum(PARTS), beat: Id.optional().describe('Chỉ lấy một ý, cho script, lines và storyboard'),
  }, true, async ({ slug, part: name, beat }) => part(await get(at(slug)), name, beat))
  tool('get_drawing_needs', 'Những gì storyboard cần mà chưa có: nhân vật, biểu cảm, nền, đạo cụ. look: style kênh đang chốt, behind là số thứ còn theo style khác, changing là số thứ đang đổi style, video còn dùng hình cũ.', { slug: Slug }, true, async ({ slug }) => { const { needs, look } = await get(at(slug)); return { ...needs, look } })

  tool('draw_missing', 'Vẽ hết những thứ storyboard cần mà chưa có hình: nhân vật, biểu cảm, nền, đạo cụ. source paper: lắp từ bộ khung giấy, có hình ngay (có thể mất một hai phút). source comfy: xếp hàng cho ComfyUI. Không vẽ trùng thứ đang chờ duyệt. skipped ghi thứ chưa vẽ được và lý do.', {
    slug: Slug, source: z.enum(['paper', 'comfy']),
  }, false, ({ slug, source }) => post(at(slug, '/draw-missing'), { source }))
  tool('create_episode', 'Tạo tập mới.', {
    title: Id, topic: Id,
  }, false, (args) => post('/api/episodes', args))
  tool('propose_short', 'Đề xuất một bản short dọc cắt từ video dài. Chỉ chọn câu có sẵn trong lời đã duyệt, không viết lời mới. Nên 45-90 giây, tối đa 3 phút.', {
    slug: Slug, title: Id, reason: z.string().optional().describe('Vì sao đoạn này đứng một mình vẫn hiểu và vui'), lineIds: z.array(Id).min(1),
  }, false, async ({ slug, ...short }) => {
    const { shorts } = await post(at(slug, '/shorts'), short)
    return { ...await saved(slug, 'video'), seconds: Math.round(shorts.at(-1).seconds) }
  })
  tool('check_dialogue', 'Soát lời cả tập bằng những thứ đếm được: kể nhiều quá, câu cụt đều, đối đáp ngắn, hỏi một câu đáp một câu chốt, người kể bình phẩm, khuôn câu quen của AI, người chưa có cách nói riêng, câu nhắc chuyện cũ mà trước đó chưa ai nói tới, ý chỉ có nói mà không ai làm gì. Gọi sau khi viết xong lời, trước khi mời chủ kênh duyệt. Hết lời nhắc chưa có nghĩa là lời đã hay: vẫn phải đọc to.', { slug: Slug }, true, async ({ slug }) => {
    const { script } = await get(at(slug)) as EpisodeDetail
    if (!script) return { message: 'Chưa có kịch bản.' }
    return { narrated: Math.round(script.narrated * 100) / 100, issues: checkDialogue(script) }
  })
  tool('propose_story_review', 'Gửi một lượt góp ý cho cả tập sau khi đọc một mạch bằng read_episode. Không đổi lời nào; chủ kênh chọn sửa góp ý nào. Đọc read_guide director trước.', {
    slug: Slug, summary: Id.describe('Nhận xét chung, 1-3 câu, nói cả chỗ đang hay'),
    points: z.array(PointInputSchema).min(1).describe(`Quan trọng nhất đứng đầu. kind: ${Object.entries(POINT_KINDS).map(([k, v]) => `${k} (${v})`).join(', ')}. suggestion phải đủ cụ thể để làm ngay`),
  }, false, async ({ slug, ...batch }) => {
    await post(at(slug, '/review'), batch)
    return saved(slug, 'script', 'Mời chủ kênh chọn ở tab Kịch bản, bước Lời, mục "Góp ý cả tập". Chỉ sửa góp ý có decision là fix.')
  })
  tool('finish_story_point', 'Báo đã làm xong một góp ý mà chủ kênh chọn sửa, kèm một câu nói đã sửa thế nào.', { slug: Slug, id: Id.describe('id của góp ý'), reply: Id }, false, async ({ slug, id, reply }) => {
    await post(at(slug, `/review/${encodeURIComponent(id)}/finish`), { reply })
    return { saved: true }
  })
  tool('add_research', 'Thêm nguồn, sự kiện và góc kể. Chỉ thêm, không sửa mục cũ. Sai một mục thì cả lô không được ghi. Ghi xong app tự mở trang nguồn tìm từng câu trích: quotes.no là câu không thấy trong trang (đọc lại trang rồi sửa bằng correct_fact), quotes.unread là trang app không đọc được.', {
    slug: Slug, sources: z.array(SourceSchema).optional(), facts: z.array(FactInputSchema).optional().describe('Mỗi sự kiện cần trích dẫn: sourceId và quote nguyên văn, tối đa 300 ký tự'),
    angles: z.array(AngleSchema).optional().describe('Mỗi góc kể 3-15 ý, mỗi ý dẫn ít nhất một sự kiện. role: host đứng phe nào, làm vai gì (chủ kênh đã trả lời, chưa hỏi thì hỏi trước), muốn gì, bị ai cản (bắt buộc khi hồ sơ kênh có host)'),
  }, false, async ({ slug, ...batch }) => {
    const { sources, facts, angles } = await post(at(slug, '/research'), batch)
    // Tư liệu đã ghi xong, nên kiểm câu trích trục trặc cũng không tính là lỗi.
    const checked: Research | null = batch.facts?.length ? await post(at(slug, '/check-quotes'), { facts: batch.facts.map((f) => f.id) }).catch(() => null) : null
    return { ...await saved(slug, 'script'), total: { sources: sources.length, facts: facts.length, angles: angles.length }, ...(checked && { quotes: quotesOf(checked, batch.facts!.map((f) => f.id)) }) }
  })
  tool('check_quotes', 'Mở lại mọi trang nguồn và tìm từng câu trích của tập, bỏ qua cách gõ dấu, hoa thường, dấu câu. Chỉ nhắc, không đổi sự kiện nào. no: trang có mở được mà không thấy câu đó, phải đọc lại trang rồi sửa bằng correct_fact. unread: trang không mở được, là PDF hoặc cần trình duyệt. unchecked: số câu chưa kịp kiểm vì trang chậm, gọi lại để kiểm tiếp.', { slug: Slug }, false, async ({ slug }) => quotesOf(await post(at(slug, '/check-quotes'), {})))
  tool('correct_fact', 'Sửa một sự kiện bị sai. Ý và cảnh dùng nó sẽ được đánh dấu đã cũ.', {
    slug: Slug, id: Id, text: z.string().optional(), citations: z.array(CitationInputSchema).optional(), disputed: z.boolean().optional(),
  }, false, async ({ slug, id, ...change }) => {
    const { facts } = await post(at(slug, `/facts/${encodeURIComponent(id)}`), change)
    return facts.find((f: { id: string }) => f.id === id)
  })
  tool('add_cast', 'Thêm nhân vật vào tập mà không đổi lời: dùng khi muốn cho ai đó đứng trong cảnh dù họ không nói (linh hồn, người qua đường, con vật). Cũng dùng khi một người cần hình khác ở vài cảnh (Thạch Sanh tay không, mặc giáp): đặt of là người gốc, tên riêng cho bản đó; lời vẫn ghi người gốc, cảnh để bản đó trong actors thì bản đó tự nói, đúng giọng cũ. Thêm xong thì create_character, rồi cho vào cảnh.', {
    slug: Slug, cast: z.array(CastInputSchema).min(1).describe('name là tên tiếng Việt; description tả ngoại hình bằng tiếng Anh; manner là cách nói {address: xưng hô với từng người, habit: tật nói, hides: điều đang giấu}, gửi lại là thay; bỏ trống slug để app tự đặt; of là slug của người gốc khi đây chỉ là một bản hình khác của họ, null để gỡ'),
  }, false, async ({ slug, cast }) => ({ cast: (await post(at(slug, '/cast'), { cast })).cast }))
  tool('propose_stagings', 'Đề xuất 1-3 cách diễn cho một ý. Không đổi lời đang dùng. Khi được chọn, câu chép y hệt câu đang dùng thì giữ nguyên id, giọng đã thu. Trả về các id cách diễn của ý và slug của mọi người trong tập.', {
    slug: Slug, beat: Beat, stagings: z.array(StagingInputSchema.extend({
      acts: z.array(ActPlanSchema).min(1).max(8).describe('Nghĩ ra TRƯỚC khi viết lines: ai (who) làm gì bằng tay chân (does), và vì thế đồ vật hay cảnh vật đổi khác ra sao (changes: núi mọc lên, nước dâng, bát vỡ, món đồ đổi chủ). Mỗi ý ít nhất một việc có changes. Lời viết sau phải bám vào các việc này, và cảnh phải diễn đúng chúng'),
    })),
    cast: z.array(CastInputSchema).optional().describe('Nhân vật mới trong lời thoại; slug bỏ trống thì app đặt theo tên, lệch tên thì app sửa lại và sửa luôn speaker; description tả ngoại hình bằng tiếng Anh. manner là cách nói {address: xưng hô với từng người, habit: tật nói, hides: điều đang giấu}: đặt trước khi viết lời, cả cho người đã có'), answeredNote: AnsweredNote,
  }, false, async ({ slug, beat, ...batch }) => {
    const { beats, cast } = await post(beatAt(slug, beat, 'stagings'), batch)
    return { ...await saved(slug, 'script'), cast: Object.fromEntries(cast.map((c: { slug: string; name: string }) => [c.slug, c.name])), stagings: beats.find((b: { id: string }) => b.id === beat).stagings.map((s: { id: string }) => s.id) }
  })
  tool('propose_scenes', 'Gửi cảnh cho một ý đã duyệt lời. Cảnh chủ kênh chưa đụng tới thì bản này thay thẳng bản trước (waiting: false); đã duyệt, sửa hay nhận xét rồi thì bản này là đề xuất chờ nhận (waiting: true). Sai chỗ nào thì báo hết một lần, kèm số cảnh. lineIds của các cảnh phải đủ và đúng thứ tự các câu của ý. sounds là tiếng động: id ở list_sounds, lineId là câu nó đi kèm (bỏ trống là đầu cảnh), at end là ngay khi đọc xong câu. fx là hiệu ứng cắt giấy (lật trang, xé giấy, mưa, chớp, dấu "!?"...), gắn vào câu giống sounds; who là người được nhấn, text là chữ trên bảng thời gian. Đồ vật tự chuyển động: gay-tren-tay (who là người đang cầm món đó; đặt cùng câu với đòn don-... thì gãy đúng lúc trúng), gay-doi (who là đạo cụ), cam-lay (cầm lấy rồi mang theo; người khác cam-lay cùng món ở câu sau là trao tay), nho-len và mac-vao (who là người, foe là đạo cụ), moc-len (who là đạo cụ: mọc từ dưới lên), nhay-ra (who là đạo cụ, foe là người mà nó nhảy ra, bỏ trống được), roi-xuong (who là đạo cụ, foe là người làm rơi), bay-len (who là người hoặc đạo cụ), chom-len và phun-lua (who là con vật trong props); nước rơi trúng, sóng đập vào thì nuoc-ban (who là người hay đạo cụ bị nước đập vào); cảnh cuối của tập đặt khep-man ở câu cuối, at end; đạo cụ phải có trong props của cảnh. shot là cỡ cảnh và camera: size toan (thấy hết nền), trung (đối thoại), can (cận mặt who), dac-ta (sát mặt who, hoặc sát một đạo cụ khi who là tên đạo cụ), qua-vai (nhìn who qua vai người kia, cần hai người); move yen, day-vao, lui-ra, lia-trai, lia-phai, theo (chạy theo who), phong-nhanh (lao vào mặt who sau nửa giây), nghieng (máy lệch), lo-ra (giữ cận mặt who một giây rồi vọt ra size để lộ điều bất ngờ quanh họ; mỗi tập 2-3 lần); bỏ trống shot thì 1-2 người là trung, còn lại là toan. cuts là đổi khung ngay giữa cảnh, tối đa 12 chỗ: lineId và at (start hoặc end của câu), hoặc part thay cho at để cắt giữa câu (0.5 là nửa câu), size, who (người hoặc đạo cụ được nhìn, bỏ trống là người nói câu đó), move lo-ra là vọt ra từ khung ngay trước thay vì cắt phắt, size phải rộng hơn khung đó; lia-sang là lia liền từ khung ngay trước sang who, dùng khi có người chỉ vào thứ gì (who được là tên đạo cụ, size can hoặc dac-ta); đối thoại thì khoảng 2-4 giây một lần, hay nhìn người nghe. Người đi ngang trong cảnh thì đặt go (left, center, right, out-left, out-right) và goAt là câu bắt đầu đi. enter (left, right) là vào từ ngoài khung bên đó, run là chạy thay vì đi: lính chạy vào báo tin rồi chạy ra là enter, go out-left hoặc out-right, goAt là câu ngay sau lời báo tin, run true; app tự quay người theo hướng chạy ở hai đầu. Người trong cảnh tự quay mặt vào nhau; riêng cái đầu tự quay về phía người đang nói, muốn khác thì đặt heads của người đó, danh sách {lineId, look: trai | thang | phai}, [] là đầu đứng yên; muốn cả người hướng khác thì đặt look (trai, thang, phai, tính theo người xem; lung là quay lưng về phía khán giả, chỉ có ở nhân vật bộ khung) và turn (id ở list_turns). Người đang nói tự khua tay nhẹ; muốn cử chỉ rõ ý thì đặt gesture (id ở list_gestures), khong là đứng yên tay; gestureAt là câu mà cử chỉ bắt đầu cùng, nhờ vậy người không nói cũng làm đúng lúc. reacts là người nghe phản ứng sau khi một câu dứt, danh sách {lineId, kind, part}: gat (gật), lac (lắc), giat-minh, liec (liếc sang người vừa nói), sung (sững người rồi chớp mắt hai cái); part 0-1 là giữa câu thay vì sau câu; người đó phải đang ở trong khung hình lúc ấy, mỗi cảnh một phản ứng thôi. frozen true là đứng im phăng phắc, không chớp mắt, không thở. pose là dáng cả người (dung, ngoi, cuoi, nam, quy, cui, nga, bo, tan, da). on là tên một đạo cụ trong props mà người đó ngồi, cưỡi hay nằm lên, chép đúng tên; bỏ trống pose thì theo đồ vật (ngựa: cưỡi, nôi: nằm, ghế: ngồi), và đồ vật đi cùng người đó. depth gan là đứng sát ống kính, xa là nhỏ ở phía sau. light là ánh sáng của cảnh: ngay, chieu, dem, bao, lua, nha, hoặc khong; bỏ trống thì app lấy theo trời của nền, chỉ đặt khi muốn khác nền. Đánh nhau thì đặt fx don-chem, don-dam, don-do (bị đỡ), don-huc, don-quet (hạ cả đám): who đánh foe, fall là có ngã không; tiếng va tự có.', {
    slug: Slug, beat: Beat, scenes: z.array(SceneInputSchema), answeredNote: AnsweredNote,
  }, false, async ({ slug, beat, ...batch }) => {
    const { beats } = await post(beatAt(slug, beat, 'scenes'), batch)
    return { ...await saved(slug, 'scenes'), waiting: Boolean(beats.find((b: { beatId: string }) => b.beatId === beat).proposal) }
  })
  tool('check_scenes', 'Kiểm thử cảnh mà không lưu gì. beats là các cảnh định gửi, nhiều ý một lần; bỏ trống thì kiểm mọi cảnh đang có của tập. problems là lỗi phải sửa mới gửi được. hints là lời nhắc dàn cảnh, xét cả tập: khung hình quá ngắn, người nói không có trong hình, nhiều cảnh liền cùng cỡ, hai bản hình của một người, băng gạc bỗng mất, nhiều cảnh liền chỉ đứng nói, đạo cụ không ai đụng tới, lời có động tác mà đúng câu đó không ai làm, lời chỉ vào thứ không thấy trong khung, việc ghi trong acts mà cảnh không diễn, đồ vật tự mọc mà không ai ra tay, đồ vật hay người bỗng hiện, bỗng mất, nhảy chỗ, nền đổi giữa chừng, quá 15 giây không ai làm gì, việc xảy ra lúc đang cận mặt, người nghe trơ ra, kéo ra để lộ mà không lộ gì. Nhắc thì sửa; cố ý thì phải nói lý do lúc rà cảnh (keep của review_scenes).', {
    slug: Slug, beats: z.array(z.object({ beat: Beat, scenes: z.array(SceneInputSchema) })).min(1).optional(),
  }, true, async ({ slug, beats }) => { const [rules, found] = await Promise.all([rulesFor(get, 'canh'), post(at(slug, '/check-scenes'), { beats })]); return { ...(rules.length && { rules }), ...found } })
  const Stage = z.enum(REVIEW_STAGES).describe('board: cảnh vừa chia, trước khi duyệt. video: cảnh đã dựng, trước khi xuất')
  tool('get_scene_review', 'Bảng rà từng cảnh của bạn: left là số cảnh chưa qua. state unseen là chưa xem đủ khung (look nói xem bằng gì), seen là xem rồi chưa rà, fix là bạn đã ghi lỗi chưa sửa, done là qua. hints là lời nhắc của máy cho cảnh đó. Mặc định chỉ trả cảnh chưa qua.', {
    slug: Slug, stage: Stage, all: z.boolean().optional().describe('Cả cảnh đã qua'),
  }, true, async ({ slug, stage, all }) => {
    const view: SceneReviewView = await get(at(slug, `/scene-review?stage=${stage}`))
    return { ...view, scenes: view.scenes.filter((s) => all || s.state !== 'done') }
  })
  tool('review_scenes', 'Khai kết quả rà, tối đa 12 cảnh một lần, chỉ sau khi đã xem hết khung của cảnh đó. Viết điều bạn THẤY trong hình, không chép từ dự định. Cảnh không ai làm gì ngoài nói, lời chỉ vào thứ không thấy, đồ vật tự hiện ra thì ghi problem rồi sửa, đừng cho qua.', {
    slug: Slug, stage: Stage, scenes: z.array(z.object({
      ...SceneNoteSchema.shape,
      doing: SceneNoteSchema.shape.doing.describe('Ai làm gì, với đồ vật hay cảnh vật nào, ở câu nào. Riêng cho từng cảnh'),
      said: SceneNoteSchema.shape.said.describe('Lời nhắc tới gì, thứ đó thấy ở đâu trong khung hình nào'),
      joins: SceneNoteSchema.shape.joins.describe('So với cảnh ngay trước: nền, đồ vật, chỗ đứng, dáng có nối tiếp không'),
      problem: SceneNoteSchema.shape.problem.describe('Còn lỗi phải sửa. Có là cảnh chưa qua'),
      keep: SceneNoteSchema.shape.keep.describe('Máy còn nhắc mà cố ý để nguyên: vì sao'),
    })).min(1).max(12),
  }, false, async ({ slug, ...body }) => {
    const view: SceneReviewView = await post(at(slug, '/scene-review'), body)
    return { saved: true, left: view.left, next: view.scenes.filter((s) => s.state !== 'done').slice(0, 12).map(({ id, number, state, look }) => ({ id, number, state, look })) }
  })
}
