# Paper Puppet, mốc 3: Giọng và dựng video. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Từ kịch bản và cảnh đã duyệt, chủ kênh có giọng đọc, xem và tự chỉnh trên timeline kiểu CapCut, rồi xuất MP4 ngang cho video dài và MP4 dọc cho từng bản short.

**Architecture:** Server dựng timeline nháp từ storyboard và độ dài giọng thật. Một hàm `drawFrame` duy nhất vẽ một khung hình lên canvas 2D: trình duyệt dùng nó để xem trước, server dùng nó (`@napi-rs/canvas`) để chụp khung cho agent và xuất MP4 qua ffmpeg. Khối trên timeline tính giờ theo đầu cảnh, nên đổi giọng chỉ dời cảnh sau, không phá chỗ đã tự chỉnh.

**Tech Stack:** Như mốc 2, thêm `@napi-rs/canvas` (MIT), `ffmpeg-static` (GPL-3, gọi như chương trình riêng), font Be Vietnam Pro (OFL, kèm trong repo). Giọng AI: VieNeu-TTS v3 Turbo (Apache 2.0) qua HTTP.

**Spec:** `docs/superpowers/specs/2026-12-25-youtube-pipeline-design.md` (mục 6 bước 5-8, 7 "Quy tắc cứng", 8, 9 "Tự chỉnh", 11, 12 mốc 3)

## Hai chỗ khác thiết kế ban đầu, chờ chủ kênh đồng ý

**1. Không dùng Remotion, tự vẽ bằng canvas.** Trong spec, Remotion là [Đề xuất].

| Cách | Được | Mất |
|---|---|---|
| **Canvas tự viết (chọn)** | Chuyển động cắt giấy chỉ là dời, xoay, phóng hình, nên code nhỏ. Không cần mở Chrome để xuất. Test chạy được trong Node. Không vướng giấy phép | Tự viết hiệu ứng và timeline |
| Remotion | Có sẵn trình phát và bộ xuất | Miễn phí chỉ cho cá nhân và nhóm tới 3 người; phải tải Chrome riêng; vẫn phải tự viết timeline |

Đo thử trên máy này: 1080p với một nền, ba nhân vật có bóng và chữ đạt khoảng 23 hình/giây với một luồng, tức 13 phút video mất chừng 17 phút. Task 6 chia nhiều luồng để rút ngắn.

**2. Giọng AI mặc định là VieNeu-TTS, không phải OmniVoice.**

| | VieNeu-TTS v3 Turbo | OmniVoice |
|---|---|---|
| Bật kiếm tiền | Được: Apache 2.0, trang model ghi rõ giọng mẫu và âm thanh tạo ra dùng thương mại được | Không: code Apache 2.0 nhưng model là CC-BY-NC |
| Máy chạy | CPU, không cần card. Hãng đo 10 giây tiếng mất khoảng 6 giây trên Core i5 đời 12 | Card B580 qua XPU |
| Tiếng Việt | Làm riêng cho tiếng Việt, 25 giọng Bắc Trung Nam, nhân bản giọng | Một trong hơn 600 ngôn ngữ |

Chưa nghe thử giọng nào. OmniVoice nằm ở Task 11, không bắt buộc: chỉ làm nếu chủ kênh nghe thử và vẫn muốn dùng cho video không kiếm tiền.

## Global Constraints

- Mọi quy tắc trong `AGENTS.md` áp dụng, nhất là mục **MCP đi song song với tool**: mỗi task thêm API thì thêm công cụ MCP và gọi nó trong `tests/mcpOwner.test.ts` ngay trong commit đó.
- Xuất 1920x1080 cho video dài, 1080x1920 cho short, 30 hình/giây, H.264 + AAC 48 kHz.
- Chỉ hình đã duyệt mới vào bản xuất thật. Bản nháp dùng khung thế chỗ cho hình chưa có, và luôn có chữ `NHÁP`.
- Một người dẫn chuyện đọc hết. Câu thoại vẫn ghi nhân vật nào nói, để hiện chữ và mấp máy miệng đúng người.
- Đổi giọng hoặc lời thì các cảnh sau tự dời. Khối đã tự chỉnh thời điểm giữ vị trí so với đầu cảnh; chồng nhau thì báo.
- Trường chủ kênh đã tự chỉnh thì agent không đổi được, trừ khi gửi kèm `ownerSaid`.
- Xem trước và xuất file dùng chung `drawFrame`. Không viết bản vẽ thứ hai.
- Mọi hàm vẽ tính theo thời điểm `t`, không dùng đồng hồ hay số ngẫu nhiên.
- Không gửi lời, giọng hay hình ra dịch vụ ngoài. `voiceUrl` chỉ nhận địa chỉ máy này hoặc mạng nội bộ.
- Nhân bản giọng chỉ với giọng của chính chủ kênh hoặc giọng được cho phép. Trang và công cụ MCP đều ghi rõ điều này.

## Review Focus

1. Chủ kênh đang kéo khối thì agent sửa timeline: không mất thao tác nào, hoặc báo xung đột rõ ràng (Task 4, 9).
2. Lời đổi sau khi đã thu giọng: câu đó báo "giọng đã cũ", bản thu cũ vẫn còn, không tự xóa (Task 2).
3. Thu âm bị từ chối quyền micro, file tải lên hỏng, file dài hàng giờ: báo rõ, không tạo bản thu rỗng (Task 2, 7).
4. Đang xuất thì tắt server, hết ổ đĩa, hoặc timeline bị sửa: không để lại file MP4 hỏng trông như file thật (Task 6).
5. Câu thoại rất dài hoặc cảnh có 4 nhân vật trên khung dọc: chữ và người không tràn khung (Task 5, 10).

## File Structure

```
src/shared/timeline.ts         schema timeline; tính giờ tuyệt đối; cắt timeline cho short
src/shared/draw.ts             drawFrame: vẽ một khung hình, dùng cho cả web và server
src/shared/motion.ts           danh sách hiệu ứng và công thức của chúng
src/server/library.ts          kho nền và đạo cụ
src/server/audio.ts            gọi ffmpeg: đổi định dạng, đo độ dài và độ lớn, trộn tiếng
src/server/voice.ts            bản thu của từng câu
src/server/tts.ts              gọi VieNeu; hàng đợi đọc
src/server/timeline.ts         dựng nháp, sửa, khóa trường, hoàn tác
src/server/frames.ts           nạp hình, font; chụp một khung
src/server/render.ts           kiểm tra trước khi xuất, xuất MP4, tiến độ
src/server/videoRoutes.ts      đường dẫn API của mốc này
src/cli/video.ts               lệnh `pup voice|cut ...`
src/mcp/videoTools.ts          công cụ của agent (việc của chủ kênh vẫn ở ownerTools.ts)
src/web/voice/                 bước 5: thu, nghe, chọn giọng
src/web/video/                 tab Dựng video: Preview, Timeline, Inspector, RenderPanel
assets/fonts/                  Be Vietnam Pro và giấy phép OFL
.claude/skills/paper-puppet-video/SKILL.md
```

Dữ liệu trong `data/`:

```
library/{backgrounds,props}/<slug>.json + hình
library/sounds/<id>.wav + sounds.json          nhạc, tiếng động, kèm nguồn và giấy phép
episodes/<tập>/voice.json, voice/<takeId>.wav
episodes/<tập>/timeline.json, versions/timeline-<rev>.json
episodes/<tập>/renders/<id>.json, <id>.mp4
```

---

### Task 1: Kho nền và đạo cụ

Mốc 1 chỉ vẽ được nhân vật. Tập Bạch Đằng cần 11 nền và 18 đạo cụ.

**Files:**
- Create: `src/server/library.ts`, `tests/library.test.ts`
- Modify: `src/shared/schema.ts`, `src/server/prompts.ts`, `src/server/jobs.ts` (thêm loại đích), `src/server/services.ts`, `src/server/app.ts`, `src/server/storyboard.ts` (`needs`), `src/mcp/server.ts`, `src/mcp/ownerTools.ts`, `src/web/CharacterTab.tsx` (thêm hai mục Nền, Đạo cụ)

**Interfaces:**
- Consumes: `JobQueue.add`, `saveAsset(store, dir, job, image, extra)`, `StyleService.active/version`, `mutate`
- Produces:

```ts
type ItemKind = 'background' | 'prop'
interface LibraryItem { rev: number; kind: ItemKind; slug: string; name: string; description: string; styleVersion: number; options: ImageAsset[] }
class LibraryService {
  create(channel: string, kind: ItemKind, input: { name: string; description: string }): Promise<LibraryItem>
  list(kind: ItemKind): Promise<LibraryItem[]>
  draw(kind: ItemKind, slug: string, opts: { note?: string; count?: number }): Promise<Job[]>
  review(kind: ItemKind, slug: string, assetId: string, status: AssetStatus, rev: number): Promise<LibraryItem>
  approved(kind: ItemKind, name: string): Promise<ImageAsset | undefined>   // hình duyệt gần nhất
  receive(job: Job, image: Buffer): Promise<void>
}
// JobTarget thêm: { kind: 'item'; itemKind: ItemKind; item: string }
// Needs.backgrounds và Needs.props chỉ còn những thứ chưa có hình đã duyệt
```

**Giá trị đã chốt**
- `name` là đúng chữ trong storyboard (so sánh không phân biệt hoa thường và khoảng trắng thừa). `description` là tiếng Anh, để vẽ.
- Nền vẽ 1344x768, không tách nền; prompt ghi `no people, no text`, khoảng giữa thoáng để đặt nhân vật. Đạo cụ vẽ 832x832 trên nền `#FF00FF` rồi tách nền.
- API: `GET/POST /api/library/:kind`, `POST /api/library/:kind/:slug/draw`, `POST /api/library/:kind/:slug/review` (`OWNER_ONLY`).
- MCP: `list_library`, `create_library_item`, `draw_library_item`; `review_library_item` ở `ownerTools.ts`.

- [ ] **Step 1: Viết test thất bại** `tests/library.test.ts`

```ts
test('nền giữ nguyên hình, đạo cụ được tách nền')          // cutoutFile undefined / có
test('vẽ lại là thêm hình, hình cũ còn nguyên')
test('needs bớt đi thứ đã có hình duyệt, và chỉ thứ đó', async () => {
  // storyboard có nền 'Cửa sông Bạch Đằng', đạo cụ 'Cọc gỗ'
  // duyệt hình nền tên 'cửa sông  bạch đằng' → backgrounds: [], props: 1
})
test('chưa khóa style → InvalidError nói phải chốt style trước')
```

- [ ] **Step 2: Chạy** `npm test -- tests/library.test.ts`. Expected: FAIL, không tìm thấy `library.ts`.
- [ ] **Step 3: Viết `LibraryService`, đường dẫn API, công cụ MCP, và hai mục trên trang** (dùng lại thẻ phương án của nhân vật).
- [ ] **Step 4: Bổ sung `tests/mcpOwner.test.ts`, chạy** `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: background and prop library`

---

### Task 2: Bản thu của từng câu

**Files:**
- Create: `src/server/audio.ts`, `src/server/voice.ts`, `src/server/videoRoutes.ts`, `src/mcp/videoTools.ts`, `tests/voice.test.ts`, `tests/sounds.ts` (tạo tiếng bíp WAV cho test)
- Modify: `package.json`, `src/shared/episode.ts`, `src/server/services.ts`, `src/server/app.ts` (`/media/*` thêm `.wav`, `.mp4` và hỗ trợ Range), `src/mcp/ownerTools.ts`

**Interfaces:**
- Consumes: `ScriptService.get`, `lineSeconds`, `Store.saveMedia`
- Produces:

```ts
// audio.ts
toWav(input: Buffer): Promise<{ wav: Buffer; seconds: number; peakDb: number; mouth: string }>
//  WAV mono 48 kHz 16-bit, đã cắt im lặng hai đầu; `mouth`: mỗi ký tự 0/1 là một khung 1/15 giây
// voice.ts
interface Take { id: string; file: string; seconds: number; peakDb: number; mouth: string; source: 'record' | 'upload' | 'vieneu' | 'omnivoice';
  voice?: string; text: string; nonCommercial?: boolean; createdAt: string }
interface VoiceDoc { rev: number; lines: Record<string, { takes: Take[]; chosen?: string }> }
interface VoiceView { rev: number; seconds: number; lines: { lineId: string; beatId: string; takes: Take[]; chosen?: string; stale: boolean }[] }
class VoiceService {
  get(slug: string): Promise<VoiceView>
  add(slug: string, lineId: string, audio: Buffer, from: Pick<Take, 'source' | 'voice' | 'nonCommercial'>): Promise<VoiceView>
  choose(slug: string, lineId: string, takeId: string, rev: number): Promise<VoiceView>
}
```

**Giá trị đã chốt**
- `stale` khi `take.text` của bản đang chọn khác lời hiện tại (bỏ qua khoảng trắng thừa). So bằng chữ, không lưu cờ.
- Bản thu của chủ kênh (`record`, `upload` từ trang) được chọn ngay. Bản do agent hoặc giọng AI thêm chỉ được chọn khi câu chưa có bản nào, hoặc bản đang chọn đã cũ **và** cũng là giọng AI.
- Giới hạn: 60 giây một câu, 20 MB một file. Im lặng hoàn toàn (`peakDb < -50`) thì từ chối: `Không nghe thấy tiếng nào. Hãy kiểm tra micro`.
- API: `GET /api/episodes/:slug/voice`; `POST .../voice/:id/takes?source=upload` nhận thân nhị phân; `POST .../voice/:id/choose` (`OWNER_ONLY`).
- MCP: `get_voice`, `add_voice_file` (nhận đường dẫn tuyệt đối tới `.wav/.mp3/.m4a/.webm/.ogg` trên máy chạy MCP; tiến trình MCP đọc file rồi gửi lên), `choose_take` ở `ownerTools.ts`.

- [ ] **Step 1: Viết test thất bại** `tests/voice.test.ts`

```ts
test('tiếng 1 giây có 0,5 giây im lặng mỗi đầu → còn 1 giây ± 0,1; mouth có cả 0 và 1')
test('sửa lời sau khi thu: stale, bản thu và lựa chọn còn nguyên')
test('chủ kênh đã thu thì giọng AI thêm sau không giành chỗ', async () => {
  // add record → chosen = A; add vieneu → takes 2, chosen vẫn A
})
test.each(['file hỏng', 'im lặng', 'dài 61 giây'])('%s → InvalidError, không có bản thu nào được thêm')
test('/media trả đúng đoạn khi trình duyệt hỏi Range', async () => { /* 206, content-range */ })
```

- [ ] **Step 2: Chạy** `npm test -- tests/voice.test.ts`. Expected: FAIL vì thiếu `voice.ts`.
- [ ] **Step 3: `npm i @napi-rs/canvas ffmpeg-static`; viết `audio.ts` và `voice.ts`.** Gọi ffmpeg bằng `spawn` với mảng tham số, dữ liệu vào ra qua pipe.
- [ ] **Step 4: Thêm đường dẫn API và công cụ MCP; chạy toàn bộ test.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: voice takes per line`

---

### Task 3: Giọng AI bằng VieNeu-TTS

**Files:**
- Create: `src/server/tts.ts`, `tests/tts.test.ts`, `tests/fakeTts.ts`
- Modify: `src/server/main.ts` (`voiceUrl` trong `config.local.json`), `src/server/services.ts`, `src/server/videoRoutes.ts`, `src/mcp/videoTools.ts`, `README.md`

**Interfaces:**
- Consumes: `VoiceService.add`
- Produces:

```ts
class TtsClient {
  constructor(baseUrl: string)
  voices(): Promise<string[]>                          // GET /v1/voices
  speak(text: string, voice: string): Promise<Buffer>  // POST /v1/audio/speech, response_format 'wav'
}
interface TtsStatus { online: boolean; voices: string[]; waiting: number; failed: { slug: string; lineId: string; error: string }[] }
class TtsQueue { add(slug: string, lineIds: string[], voice: string): Promise<{ queued: number }>; status(): Promise<TtsStatus>; cancel(): void; idle(): Promise<void> }
```

**Giá trị đã chốt**
- `voiceUrl` mặc định `http://127.0.0.1:8100`. Server mẫu của VieNeu nghe ở cổng 8000, trùng ComfyUI Desktop, nên README phải chỉ cách đổi cổng.
- Đọc lần lượt từng câu. Gặp `429` thì chờ 2 giây rồi thử lại. Một câu lỗi không dừng cả loạt.
- Mỗi lần đọc xong một câu, nếu lời đã đổi so với lúc gửi thì đọc lại theo lời mới.
- API: `GET /api/tts`, `POST /api/episodes/:slug/voice/speak { lineIds?, voice }` (bỏ `lineIds` là mọi câu chưa có giọng hoặc đã cũ), `POST /api/tts/cancel`.
- MCP: `check_voice`, `speak_lines`, `cancel_speaking`. CLI: `pup voice speak <tập> --voice <tên>`.

- [ ] **Step 1: ✋ Xin đồng ý** cài Python package `vieneu` và tải model trên máy sẽ chạy giọng. Trước khi hỏi, đọc trang model để nói đúng dung lượng.
- [ ] **Step 2: Viết test thất bại** `tests/tts.test.ts` với server giả nói đúng ba đường dẫn trên

```ts
test('đọc mọi câu còn thiếu, bỏ qua câu đã có giọng')
test('429 thì chờ rồi đọc tiếp; lỗi 500 ở một câu thì các câu khác vẫn xong, lỗi được liệt kê')
test('lời đổi trong lúc đang đọc: bản thu cuối cùng khớp lời mới')
test('dịch vụ tắt → 503, lời báo chỉ cách bật')
test('voiceUrl ngoài mạng nội bộ bị từ chối lúc khởi động')
```

- [ ] **Step 3: Chạy** `npm test -- tests/tts.test.ts`. Expected: FAIL vì thiếu `tts.ts`.
- [ ] **Step 4: Viết code, chạy toàn bộ test.** Expected: PASS.
- [ ] **Step 5: Nghe thử thật.** Bật VieNeu, đọc 5 câu của tập Bạch Đằng bằng ba giọng. Ghi giây đọc trên giây tiếng. ✋ Chủ kênh chọn giọng. Nếu tên đường dẫn hay trường khác với bản giả thì sửa bản giả trước, rồi sửa code.
- [ ] **Step 6: Commit** `feat: Vietnamese AI narration with VieNeu-TTS`

---

### Task 4: Timeline

**Files:**
- Create: `src/shared/timeline.ts`, `src/shared/motion.ts` (chỉ danh sách tên hiệu ứng), `src/server/timeline.ts`, `tests/timeline.test.ts`
- Modify: `src/server/services.ts`, `src/server/videoRoutes.ts`, `src/mcp/videoTools.ts`, `src/mcp/ownerTools.ts`

**Interfaces:**
- Consumes: `VoiceService.get`, `StoryboardService.get`, `ShortService.get`, `mutate`
- Produces:

```ts
interface Place { x: number; y: number; scale: number; rotate: number; flip: boolean }   // x, y: 0-1 của khung, điểm tựa là chân hình
interface Clip { id: string; track: 'background' | 'prop' | 'actor' | 'caption' | 'voice' | 'sound'
  start: number; duration: number                       // giây, tính từ đầu cảnh
  ref?: string                                          // tên nền/đạo cụ, slug nhân vật, lineId, hoặc id âm thanh
  expression?: string; text?: string; place?: Place; tall?: Partial<Place>; layer?: number; size?: number
  volume?: number; effects: { name: EffectName; start: number; duration: number }[]
  locked: string[]                                      // tên trường chủ kênh đã tự chỉnh
  auto?: string }                                       // khóa của khối do máy dựng; khối tự thêm thì không có
interface TimelineScene { id: string; beatId: string; tail: number; clips: Clip[] }     // tail: khoảng nghỉ cuối cảnh
interface Timeline { rev: number; basis: string; scenes: TimelineScene[] }
type EffectName = 'slide-left' | 'slide-right' | 'slide-up' | 'fade-in' | 'fade-out' | 'bob' | 'shake' | 'tilt' | 'zoom-in' | 'zoom-out'

sceneSeconds(scene: TimelineScene): number              // câu cuối kết thúc + tail
layoutTimes(t: Timeline): { sceneId: string; start: number; seconds: number }[]
forShort(t: Timeline, lineIds: string[]): Timeline      // hàm thuần
type ClipPatch = { sceneId: string; id?: string; set?: Partial<Clip>; remove?: boolean }  // không có id: thêm khối
class TimelineService {
  get(slug: string): Promise<{ timeline: Timeline; stale: boolean; overlaps: string[]; canUndo: boolean; canRedo: boolean } | null>
  build(slug: string): Promise<...>                     // dựng lần đầu, hoặc cập nhật theo giọng và cảnh mới
  edit(slug: string, patches: ClipPatch[], rev: number, by: 'owner' | 'agent'): Promise<...>
  undo(slug: string, rev: number): Promise<...>;  redo(slug: string, rev: number): Promise<...>
}
```

**Quy tắc dựng nháp**
- Mỗi cảnh storyboard là một `TimelineScene`. Các câu nối nhau, cách `pauseSeconds`. Câu chưa có giọng dùng `lineSeconds` ước tính, nên dựng nháp được trước khi thu.
- `tail` mặc định 0,3 giây, câu cuối của một ý 0,8 giây.
- Vị trí: trái 0,22, giữa 0,5, phải 0,78; chân ở 0,95; cao 0,72 khung. Nhân vật bên phải lật mặt vào trong. Đạo cụ ở 0,5 và nhỏ hơn, dàn đều nếu nhiều.
- Hiệu ứng mặc định: nhân vật mới so với cảnh trước thì trượt vào 0,4 giây; người đang nói thì nhún; nền phóng to chậm. Chỉ dẫn bằng chữ của storyboard do agent đọc rồi chỉnh bằng `edit_timeline`.
- `build` lại: khối `auto` cũ và mới khớp theo khóa; trường trong `locked` giữ nguyên, trường khác cập nhật. Khối chủ kênh tự thêm được giữ. Cảnh đã bỏ mà có khối tự chỉnh thì cất cả timeline cũ vào `versions/`.
- `edit` bởi chủ kênh thêm tên trường vào `locked`. `edit` bởi agent chạm trường đã khóa thì cả lô bị từ chối, lỗi nêu khối và trường. Agent có `ownerSaid` thì được tính là chủ kênh, và lần đó cũng được ghi vào `owner-actions.json` như các đường dẫn `OWNER_ONLY`.
- Lưu 100 bước hoàn tác. Hoàn tác tạo `rev` mới, không quay ngược số.
- `forShort`: giữ câu được chọn, bỏ khoảng thời gian của câu không chọn, cảnh không còn câu thì bỏ.
- API: `GET /api/episodes/:slug/timeline`, `POST .../timeline/build`, `/edit`, `/undo`, `/redo`. `edit` tự phân biệt chủ kênh và agent theo header; `undo`, `redo` là `OWNER_ONLY`.
- MCP: `get_timeline` (mặc định trả tóm tắt; có `sceneId` thì trả đủ khối), `build_timeline`, `edit_timeline`; ở `ownerTools.ts`: `edit_timeline_as_owner`, `undo_timeline`, `redo_timeline`.

- [ ] **Step 1: Viết test thất bại** `tests/timeline.test.ts`

```ts
test('thu một câu dài hơn 2 giây: cảnh sau lùi đúng 2 giây, khối đã tự chỉnh giữ start so với đầu cảnh')
test('build lại giữ trường đã khóa, cập nhật trường chưa khóa, giữ khối tự thêm')
test('agent sửa trường đã khóa → lỗi nêu tên khối và trường, cả lô không được ghi')
test('hai người sửa cùng rev → người sau nhận ConflictError, không mất sửa đổi của người trước')
test('hoàn tác rồi làm lại trả đúng nội dung; sửa mới thì xóa nhánh làm lại')
test('khối tự chỉnh dài hơn cảnh hoặc hai câu chồng nhau → có trong overlaps')
test('forShort: chỉ còn câu được chọn, tổng thời lượng bằng các câu đó cộng khoảng nghỉ', () => {
  // cảnh có câu 2s, 3s, 4s, nghỉ 0,4; chọn câu 1 và 3 → câu 3 bắt đầu ở 2,4
})
```

- [ ] **Step 2: Chạy** `npm test -- tests/timeline.test.ts`. Expected: FAIL vì thiếu `timeline.ts`.
- [ ] **Step 3: Viết hàm thuần trong `src/shared/timeline.ts`, rồi `TimelineService`, API, MCP.**
- [ ] **Step 4: Chạy toàn bộ test.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: timeline draft with owner locks and undo`

---

### Task 5: Vẽ một khung hình

**Files:**
- Create: `src/shared/draw.ts`, `src/server/frames.ts`, `assets/fonts/BeVietnamPro-{SemiBold,Bold}.ttf`, `assets/fonts/OFL.txt`, `tests/draw.test.ts`
- Modify: `src/shared/motion.ts`, `src/server/videoRoutes.ts`, `src/mcp/videoTools.ts`

**Interfaces:**
- Consumes: `Timeline`, `layoutTimes`, `forShort`, `CharacterService.approvedFiles`, `LibraryService.approved`, `Take.mouth`
- Produces:

```ts
interface Images { get(key: string): CanvasImageSource | undefined }   // 'bg:<tên>', 'prop:<tên>', 'actor:<slug>:<biểu cảm>:<closed|open>'
interface FrameInput { timeline: Timeline; images: Images; mouths: Record<string, string>; names: Record<string, string>; width: number; height: number; draft: boolean }
drawFrame(ctx: Context2D, input: FrameInput, t: number): void
imageKeys(timeline: Timeline): string[]
effectAt(effects: Clip['effects'], t: number): { dx: number; dy: number; scale: number; rotate: number; alpha: number }
wrapCaption(measure: (s: string) => number, text: string, maxWidth: number): string[]
// frames.ts
snapshot(slug: string, opts: { at: number; shortId?: string; width?: number }): Promise<Buffer>   // PNG
```

**Giá trị đã chốt**
- `Context2D` là phần chung của canvas trình duyệt và `@napi-rs/canvas`; không dùng `filter` hay API chỉ có một bên.
- Bóng giấy: vẽ sẵn một lần cho mỗi hình lúc nạp, không dùng `shadowBlur` ở từng khung.
- Chữ thoại: tối đa 2 dòng. Dài hơn thì chia thành nhiều lượt hiện nối nhau, thời gian chia theo số chữ. Vùng an toàn: ngang chừa 5% mỗi bên; dọc chừa 12% trên, 20% dưới vì giao diện Shorts và TikTok che chỗ đó.
- Khung dọc: nền cắt giữa theo chiều cao. Tối đa 2 người hiện to; từ 3 người thì thu nhỏ cho vừa bề ngang. `clip.tall` ghi đè vị trí tự động.
- Miệng: nhân vật đang nói dùng hình mở khi `mouth` ở thời điểm đó là 1. Lời dẫn chỉ làm người dẫn chuyện mấp máy nếu người đó có trong cảnh.
- Thiếu hình: `draft` vẽ bóng xám kèm tên và chữ `NHÁP`; không phải `draft` thì ném lỗi nêu tên hình thiếu.
- API: `GET /api/episodes/:slug/frame?at=&short=&width=`. MCP: `view_frame` trả hình.

- [ ] **Step 1: Viết test thất bại** `tests/draw.test.ts`, đọc pixel thật từ canvas

```ts
test('vẽ hai lần cùng t cho hai khung giống hệt từng byte')
test('nhân vật nói: khung có mouth 1 khác khung có mouth 0, và chỉ khác trong vùng của nhân vật đó')
test('người đứng bên trái nằm ở nửa trái, bị lật thì ảnh đối xứng')
test.each([[1920, 1080], [1080, 1920]])('câu 60 chữ ở %ix%i: mọi lượt chữ nằm trong vùng an toàn, tối đa 2 dòng')
test('khung dọc có 4 nhân vật: không ai bị cắt ở mép')
test('thiếu hình: bản nháp có khung thế chỗ, bản thật ném lỗi nêu tên')
```

- [ ] **Step 2: Chạy** `npm test -- tests/draw.test.ts`. Expected: FAIL vì thiếu `draw.ts`.
- [ ] **Step 3: Viết `motion.ts`, `draw.ts`, `frames.ts`, API và công cụ `view_frame`.**
- [ ] **Step 4: Chạy toàn bộ test. Chụp 6 khung nháp của một bản sao dữ liệu Bạch Đằng (3 ngang, 3 dọc) và mở xem thật.** Expected: chữ đọc được, không gì tràn khung.
- [ ] **Step 5: Commit** `feat: shared frame renderer and frame snapshots`

---

### Task 6: Trộn tiếng và xuất MP4

**Files:**
- Create: `src/server/render.ts`, `src/server/renderWorker.ts`, `tests/render.test.ts`
- Modify: `src/server/audio.ts` (`mix`), `src/server/services.ts`, `src/server/videoRoutes.ts`, `src/mcp/videoTools.ts`, `src/cli/video.ts`

**Interfaces:**
- Consumes: `drawFrame`, `layoutTimes`, `forShort`, `VoiceService.get`
- Produces:

```ts
mix(parts: { file: string; at: number; volume: number; fadeIn?: number; fadeOut?: number }[], seconds: number): Promise<Buffer>
interface RenderCheck { blockers: string[]; warnings: string[] }
interface Render { rev: number; id: string; shortId?: string; draft: boolean; state: 'waiting' | 'running' | 'done' | 'failed' | 'cancelled'
  progress: number; file?: string; seconds?: number; error?: string; timelineRev: number; createdAt: string }
class RenderService {
  check(slug: string, shortId?: string): Promise<RenderCheck>
  start(slug: string, opts: { shortId?: string; draft: boolean }): Promise<Render>
  list(slug: string): Promise<(Render & { outdated: boolean })[]>
  cancel(slug: string, id: string): Promise<void>
}
```

**Giá trị đã chốt**
- Chặn bản thật: hình chưa có hoặc chưa duyệt; chưa có timeline. Cảnh báo, không chặn: câu thiếu giọng, giọng đã cũ, timeline đã cũ, lời, cảnh hoặc short chưa duyệt, khối chồng nhau, short quá 3 phút. Có bản thu `nonCommercial` thì cảnh báo: `Có N câu dùng giọng không được phép kiếm tiền`.
- Lưu bản chụp timeline lúc bấm xuất; sửa timeline sau đó không ảnh hưởng, bản xuất được ghi `outdated`.
- Chia video thành đoạn theo ranh giới cảnh, vẽ song song bằng `worker_threads`, số luồng `min(4, floor(số nhân / 3))`, mỗi luồng một ffmpeg `libx264 -preset veryfast -crf 20 -pix_fmt yuv420p`, rồi ghép không mã hóa lại và gắn tiếng AAC 192k, `+faststart`.
- Tiếng chuẩn hóa về -14 LUFS, đỉnh không quá -1 dB.
- Ghi vào `<id>.part.mp4`, chỉ đổi tên thành `<id>.mp4` khi ffmpeg thoát 0 và độ dài đúng ± 0,1 giây. Khởi động lại server thì bản `running` thành `failed` với lời `Server đã tắt giữa chừng`, file `.part` bị xóa.
- Mỗi lần chỉ xuất một video, các bản khác chờ.
- API: `GET /api/episodes/:slug/renders`, `POST .../renders`, `POST .../renders/:id/cancel`, `GET .../render-check?short=`. MCP: `check_render`, `start_render`, `list_renders`, `cancel_render`. CLI: `pup cut render <tập> [--short <id>] [--draft]`.

- [ ] **Step 1: Viết test thất bại** `tests/render.test.ts`, video 2 giây ở cỡ 320x180

```ts
test('MP4 mở được: đúng cỡ, 30 hình/giây, có tiếng, độ dài ± 0,1 giây')
test('khung giữa của MP4 khớp drawFrame cùng thời điểm', async () => { /* lệch trung bình mỗi kênh < 6 */ })
test('ranh giới hai đoạn không mất, không lặp khung', async () => { /* số khung = round(giây * 30) */ })
test('tiếng bíp đặt ở giây 1 nằm ở giây 1 ± 0,05 trong file xuất')
test('hình chưa duyệt chặn bản thật nhưng không chặn bản nháp')
test('hủy hoặc ffmpeg lỗi giữa chừng: không có file .mp4, trạng thái đúng')
test('server khởi động lại: bản đang xuất thành failed')
```

- [ ] **Step 2: Chạy** `npm test -- tests/render.test.ts`. Expected: FAIL vì thiếu `render.ts`.
- [ ] **Step 3: Viết `mix`, `renderWorker.ts`, `RenderService`, API, MCP, CLI.**
- [ ] **Step 4: Chạy toàn bộ test.** Expected: PASS.
- [ ] **Step 5: Đo thật** bằng bản nháp 60 giây 1080p, ghi hình/giây với 1, 2, 4 luồng vào commit. Nhiều luồng không nhanh hơn thì dùng số luồng nhanh nhất.
- [ ] **Step 6: Commit** `feat: export MP4 for episodes and shorts`

---

### Task 7: Trang thu giọng

**Files:**
- Create: `src/web/voice/VoiceStep.tsx`, `src/web/voice/recorder.ts`, `src/web/voice/voice.css`
- Modify: `src/web/script/ScriptTab.tsx` (bước 5. Giọng), `src/web/api.ts`

**Interfaces:**
- Consumes: API của Task 2, 3
- Produces: `useRecorder(): { state: 'idle' | 'recording' | 'denied'; level: number; start(): Promise<void>; stop(): Promise<Blob> }`

**Cách dùng:** từng câu một dòng: lời, nút Thu, Nghe, Tải lên, Đọc bằng AI, danh sách bản thu để chọn, nhãn `Giọng đã cũ`. Chế độ **Thu liên tục**: hiện câu to giữa màn hình, phím cách để bắt đầu và dừng, dừng xong tự sang câu sau, phím `R` để thu lại. Trên cùng: đã có mấy câu trên tổng, tổng thời lượng thật, chọn giọng AI, nút đọc mọi câu còn thiếu.

- [ ] **Step 1: Viết trang.** Quyền micro bị từ chối thì hiện cách bật lại trong trình duyệt, và vẫn dùng được Tải lên.
- [ ] **Step 2: Thử bằng trình duyệt thật** trên thư mục tạm, mở Edge với `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream`: thu 3 câu liên tục, nghe lại, thu lại câu 2, đổi lời câu 1 rồi thấy `Giọng đã cũ`, từ chối micro. Expected: đều đúng, không lỗi console.
- [ ] **Step 3: Chạy** `npm test && npm run typecheck && npm run build`. Expected: PASS.
- [ ] **Step 4: Commit** `feat: record narration line by line`

---

### Task 8: Tab Dựng video, xem trước

**Files:**
- Create: `src/web/video/VideoTab.tsx`, `src/web/video/Preview.tsx`, `src/web/video/player.ts`, `src/web/video/video.css`
- Modify: `src/web/App.tsx`, `src/web/api.ts`

**Interfaces:**
- Consumes: `drawFrame`, `imageKeys`, `layoutTimes`, `forShort`
- Produces: `class Player { load(input: PlayerInput): Promise<void>; play(): void; pause(): void; seek(t: number): void; readonly time: number; onTick(cb: (t: number) => void): () => void }`

**Giá trị đã chốt**
- Giờ phát lấy từ `AudioContext.currentTime`, hình chạy theo tiếng. Chỉ nạp trước tiếng của 30 giây kế tiếp.
- Bố cục theo spec mục 9: danh sách cảnh bên trái, khung xem ở giữa, bảng chỉnh bên phải, timeline ở dưới. Nút đổi giữa **Video dài** và từng bản **Short**, khung xem đổi 16:9 và 9:16.
- Phím: cách để phát và dừng, mũi tên lùi hoặc tới 1 khung, Shift + mũi tên 1 giây.

- [ ] **Step 1: Viết `player.ts`, khung xem và danh sách cảnh.**
- [ ] **Step 2: Thử bằng trình duyệt thật:** phát 20 giây, tua, đổi sang short, thu lại một câu rồi thấy timeline cập nhật. So khung xem trước ở 3 thời điểm với `GET /frame` cùng cỡ. Expected: lệch trung bình mỗi kênh < 6, tiếng và hình lệch dưới 0,1 giây sau 20 giây phát.
- [ ] **Step 3: Chạy** `npm test && npm run typecheck && npm run build`. Expected: PASS.
- [ ] **Step 4: Commit** `feat: video preview`

---

### Task 9: Tự chỉnh trên timeline

**Files:**
- Create: `src/web/video/Timeline.tsx`, `src/web/video/Inspector.tsx`, `src/web/video/edits.ts`, `tests/edits.test.ts`
- Modify: `src/web/video/VideoTab.tsx`, `src/web/video/Preview.tsx` (kéo, phóng, xoay ngay trên khung), `src/server/videoRoutes.ts` (thêm âm thanh vào kho), `src/mcp/videoTools.ts`

**Interfaces:**
- Consumes: `ClipPatch`, API Task 4
- Produces: hàm thuần `moveClip`, `trimClip`, `splitClip`, `duplicateClip` `(timeline, clipId, ...) => ClipPatch[]`; `snap(t: number, points: number[], pxPerSecond: number): number`

**Giá trị đã chốt**
- Các hàng: Cảnh nền, Đạo cụ, Nhân vật, Chữ thoại, Giọng kể, Tiếng động và nhạc. Hàng Ghim cho AI để dành cho mốc 4, chưa hiện.
- Dời, đổi độ dài, cắt đôi (`S`), xóa (`Delete`), nhân bản (`Ctrl+D`), hoàn tác (`Ctrl+Z`), làm lại (`Ctrl+Shift+Z`), thêm khối từ kho. Hít vào mép khối và đầu phát trong 8 px.
- Bảng chỉnh: biểu cảm (chưa vẽ thì ghi `chưa vẽ` kèm nút vẽ), lời hiện trên màn hình, cỡ chữ, âm lượng, hiệu ứng, vị trí. Trường đã khóa có dấu khóa, bấm vào để trả về tự động.
- Kéo xong mới lưu, một lần kéo là một bước hoàn tác. Gặp 409 thì tải bản mới, áp lại thao tác nếu khối còn đó; khối đã mất thì báo.
- Khối âm thanh trong kho bắt buộc ghi nguồn và giấy phép. API `GET/POST /api/sounds`; MCP `list_sounds`, `add_sound`.

- [ ] **Step 1: Viết test thất bại** `tests/edits.test.ts`

```ts
test('cắt đôi khối ở giây 2: hai khối liền nhau, tổng độ dài không đổi, hiệu ứng nằm đúng nửa của nó')
test('kéo mép trái không làm độ dài dưới 1 khung và không đổi điểm kết thúc')
test('hít vào mép gần nhất trong 8 px, xa hơn thì không')
test('xung đột 409: áp lại lên bản mới khi khối còn, báo khi khối đã mất')
```

- [ ] **Step 2: Chạy** `npm test -- tests/edits.test.ts`. Expected: FAIL vì thiếu `edits.ts`.
- [ ] **Step 3: Viết code.**
- [ ] **Step 4: Thử bằng trình duyệt thật, chuột thật:** kéo khối, kéo nhân vật trên khung xem, cắt đôi, hoàn tác 5 lần, làm lại; trong lúc đang kéo thì cho agent sửa khối khác qua API. Expected: không mất thao tác bên nào, không lỗi console.
- [ ] **Step 5: Chạy** `npm test && npm run typecheck && npm run build`. Expected: PASS.
- [ ] **Step 6: Commit** `feat: edit the timeline by hand`

---

### Task 10: Khung dọc và bảng xuất

**Files:**
- Create: `src/web/video/RenderPanel.tsx`
- Modify: `src/web/video/VideoTab.tsx`, `src/web/video/Inspector.tsx` (đang xem short thì sửa `tall`)

**Interfaces:**
- Consumes: API Task 6, `clip.tall`

**Cách dùng:** đang xem short mà kéo nhân vật thì chỉ đổi khung dọc, video dài không đổi. Bảng xuất: chọn video dài hoặc các bản short, hiện điều đang chặn và cảnh báo với nút nhảy tới đúng chỗ, nút **Xuất nháp** và **Xuất thật**, thanh tiến độ, hủy, nút mở và tải file.

- [ ] **Step 1: Viết code.**
- [ ] **Step 2: Thử bằng trình duyệt thật:** kéo người trong short rồi xem lại video dài không đổi; xuất nháp một short, hủy một bản, mở file MP4 đã xuất. Expected: đúng, file phát được.
- [ ] **Step 3: Chạy** `npm test && npm run typecheck && npm run build`. Expected: PASS.
- [ ] **Step 4: Commit** `feat: vertical framing and export panel`

---

### Task 11 (không bắt buộc): Giọng OmniVoice

Chỉ làm khi chủ kênh đã nghe thử và muốn dùng, và khi mốc 1 đã xuất được `workflows/voice-smoke.api.json` từ ComfyUI thật.

**Files:** Modify: `workflows/manifest.json`, `src/server/comfy/workflow.ts`, `src/server/tts.ts`, `tests/tts.test.ts`

- [ ] **Step 1: Viết test thất bại:** `đọc bằng omnivoice tạo bản thu nonCommercial: true, và check báo cảnh báo giấy phép`.
- [ ] **Step 2: Nối workflow vào `TtsQueue`** như một nguồn thứ hai. Không gọi node nào chưa có trong file JSON thật.
- [ ] **Step 3: Chạy toàn bộ test, đọc 3 câu trên máy B580.** Commit `feat: OmniVoice narration for non-monetised videos`

---

### Task 12: Skill, tài liệu và chạy thử cả tập

**Files:**
- Create: `.claude/skills/paper-puppet-video/SKILL.md`
- Modify: `README.md`, `AGENTS.md` (tiến độ, cấu trúc), `src/mcp/server.ts` (hướng dẫn), spec mục 5 và 8 (canvas thay Remotion, VieNeu là giọng AI mặc định)

- [ ] **Step 1: Viết skill:** thứ tự làm; cách đổi chỉ dẫn chuyển động bằng chữ trong storyboard thành `effects`; xem lại bằng `view_frame` ở đầu, giữa, cuối mỗi cảnh; dừng cho chủ kênh nghe giọng và xem bản nháp.
- [ ] **Step 2: Chạy cả tập trên bản sao dữ liệu Bạch Đằng chỉ bằng MCP:** đọc bằng VieNeu, dựng timeline, chỉnh theo storyboard, xuất nháp video dài và 4 short. Ghi thời gian từng bước.
- [ ] **Step 3: Xem lại** 20 khung rải đều của video dài và 5 khung mỗi short; kiểm tra tiếng không vỡ, chữ khớp lời.
- [ ] **Step 4: Chạy** `npm test && npm run typecheck && npm run build`. Expected: PASS.
- [ ] **Step 5: Commit** `docs: video skill and guides`. ✋ Mời chủ kênh xem bản nháp.

## Khi nào mốc này xong

- Chủ kênh nghe được giọng đã chọn, xem được bản nháp cả tập, tự kéo chỉnh và hoàn tác được.
- Có file MP4 ngang của video dài và MP4 dọc của 4 bản short. Trước khi có hình thật từ máy B580, đó là **bản nháp** với khung thế chỗ; bản thật chờ mốc 1 vẽ xong nhân vật, nền và đạo cụ.
- Mọi việc trên làm được chỉ bằng MCP, và `tests/mcpOwner.test.ts` chứng minh điều đó.
