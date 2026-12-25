# Paper Puppet, mốc 2: Kịch bản và storyboard. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Từ một chủ đề, chủ kênh có được kịch bản hài có nguồn và storyboard đã duyệt, sẵn sàng cho bước thu giọng và dựng video.

**Architecture:** Agent (Claude Code, Codex, opencode) lo tìm tư liệu và viết, qua CLI hoặc MCP. Server chỉ kiểm tra quy tắc, lưu, và tính phần nào "đã cũ"; server không gọi model ngôn ngữ nào. Agent chỉ **thêm đề xuất**, còn bản đang dùng chỉ đổi khi chủ kênh chọn, sửa hoặc duyệt trên trang.

**Tech Stack:** Như mốc 1: Node ≥ 22.12, TypeScript, Fastify, Zod, React, Vitest. Không thêm thư viện.

**Spec:** `docs/superpowers/specs/2026-12-25-youtube-pipeline-design.md` (mục 1, 2, 6 bước 1-3, 10, 12 mốc 2)

## Global Constraints

- Mọi quy tắc trong `AGENTS.md` áp dụng cho kế hoạch này.
- Ghi nguồn cho từng sự kiện; đưa ra 3 góc kể; mỗi ý có 2-3 cách diễn theo khung: sự kiện → tình huống có nhân vật và mâu thuẫn → câu chốt.
- Phần bịa để gây cười được đánh dấu tách khỏi sự kiện thật.
- Tập đầu nhắm 3-5 phút.
- Sửa một bước trước thì phần phụ thuộc được đánh dấu "đã cũ", không tự xóa hay tự làm lại.
- AI không ghi đè chỗ chủ kênh đã tự sửa.
- Hồ sơ kênh là phần duy nhất phụ thuộc thể loại. Không viết chữ "lịch sử" vào logic server hay giao diện.
- Một người dẫn chuyện đọc hết, nhưng mỗi câu ghi rõ nhân vật nào đang nói.
- Mốc này không cần ComfyUI, và không cần đã chốt style.

## Review Focus

1. Chủ kênh đã sửa lời, rồi chọn thử cách diễn khác: phải hỏi trước, và bản đã sửa vẫn lấy lại được (Task 3).
2. Agent gửi đề xuất đúng lúc chủ kênh đang gõ: không mất chữ bên nào (Task 3, Task 7).
3. Sự kiện hóa ra sai và được sửa sau khi đã duyệt kịch bản: ý và cảnh liên quan phải báo "đã cũ", phần khác không bị ảnh hưởng (Task 3, 4).
4. Nguồn là đường dẫn giả kiểu `javascript:` hoặc không phải URL: bị từ chối, vì trang sẽ hiện nó thành link bấm được (Task 2).
5. Storyboard nhắc tới nhân vật hoặc biểu cảm chưa có: vẫn duyệt được, và hiện rõ danh sách cần vẽ (Task 4).

## File Structure

```
src/shared/episode.ts          Zod schema và hàm tính thời lượng của tập
src/server/profile.ts          hồ sơ kênh
src/server/episodes.ts         tạo, đọc, liệt kê tập; tổng hợp trạng thái
src/server/research.ts         nguồn, sự kiện, góc kể
src/server/script.ts           ý, cách diễn, lời thoại, duyệt
src/server/storyboard.ts       cảnh, danh sách cần vẽ
src/server/episodeExport.ts    bản đọc Markdown
src/server/episodeRoutes.ts    đường dẫn API của tập (gắn vào app.ts)
src/cli/episode.ts             lệnh `pup ep ...`
src/mcp/episodeTools.ts        công cụ MCP của tập
src/web/script/                ScriptTab, ResearchStep, BeatCard, StoryboardStep
.claude/skills/paper-puppet-script/SKILL.md
```

Dữ liệu trong `data/`:

```
channels/<kênh>/profile.json
episodes/<slug>/{episode,research,script,storyboard}.json
episodes/<slug>/versions/script-<rev>.json     kịch bản cũ khi đổi góc kể
```

---

### Task 1: Schema, hồ sơ kênh và tập phim

**Files:**
- Create: `src/shared/episode.ts`, `src/server/profile.ts`, `src/server/episodes.ts`
- Modify: `src/server/services.ts`, `src/server/prompts.ts`; ba nơi hiểu "all" hoặc đếm biểu cảm: `src/cli/run.ts`, `src/mcp/server.ts`, `src/web/CharacterTab.tsx`
- Test: `tests/episodes.test.ts`

**Interfaces:**
- Consumes: `Store.read/write/list`, `ConflictError`, `uniqueSlug(name, taken)`, `mutate(store, rel, schema, change)`
- Produces:

```ts
// episode.ts (Zod schema cùng tên + "Schema")
interface Source { id: string; title: string; url: string }
interface Fact { id: string; text: string; citations: { sourceId: string; quote: string }[]; disputed: boolean }
interface Outline { id: string; idea: string; factIds: string[] }
interface Angle { id: string; title: string; hook: string; summary: string; outline: Outline[] }
interface Research { rev: number; sources: Source[]; facts: Fact[]; angles: Angle[]; chosenAngle?: string }

interface Line { id: string; kind: 'narration' | 'dialogue'; speaker: string; text: string; invented: boolean }
interface Staging { id: string; situation: string; conflict: string; punchline: string; lines: Line[]; reply?: string }
interface Beat { id: string; idea: string; factIds: string[]; stagings: Staging[]; chosen?: string; lines: Line[];
  edited: boolean; previousLines?: Line[]; note?: string; approvedBasis?: string }
interface CastMember { slug: string; name: string; description?: string }
interface Script { rev: number; angleId: string; cast: CastMember[]; beats: Beat[] }

interface SceneActor { character: string; expression: string; position: 'left' | 'center' | 'right'; action?: string }
interface Scene { id: string; background: string; props: string[]; actors: SceneActor[]; lineIds: string[]; motion?: string }
interface SceneSet { id: string; scenes: Scene[] }
interface BoardBeat { current?: SceneSet; proposal?: SceneSet; edited: boolean; note?: string; basis?: string; approvedBasis?: string }
interface Storyboard { rev: number; beats: Record<string, BoardBeat> }     // khóa: Beat.id

interface Episode { rev: number; slug: string; channel: string; title: string; topic: string; minMinutes: number; maxMinutes: number }
interface Profile { rev: number; voice: string; humor: string; avoid: string[]; research: string[]; secondsPerWord: number; pauseSeconds: number }
lineSeconds(text: string, p: Pick<Profile, 'secondsPerWord' | 'pauseSeconds'>): number
NARRATOR = 'nguoi-dan-chuyen'

// profile.ts
class ProfileService { get(channel): Promise<Profile>; save(channel, patch: Partial<Omit<Profile,'rev'>>, rev): Promise<Profile> }
// episodes.ts
class EpisodeService { create(channel, { title, topic, minMinutes?, maxMinutes? }): Promise<Episode>; get(slug): Promise<Episode>; list(): Promise<Episode[]> }
```

**Giá trị đã chốt**
- Tập mặc định 3-5 phút. `create` ghi `episode.json` và `research.json` rỗng.
- Hồ sơ mặc định của kênh `lich-su-hai`, tự tạo khi đọc lần đầu:
  - `voice`: `Người dẫn chuyện tỉnh bơ, kể như buôn chuyện với bạn, thỉnh thoảng cà khịa nhân vật.`
  - `humor`: `Biến sự kiện khô khan thành tình huống đời thường có người muốn một điều và bị cản lại. Câu chốt ngắn, nằm ở cuối.`
  - `avoid`: `Đùa trên nỗi đau của nạn nhân`, `Bôi nhọ một dân tộc, tôn giáo hay người đang sống`, `Chép câu đùa của kênh khác`, `Giải thích câu đùa`
  - `research`: `Mỗi sự kiện có ít nhất một nguồn đã mở ra đọc`, `Số liệu và ngày tháng nên có hai nguồn độc lập`, `Chỗ sử gia còn tranh cãi phải đánh dấu`
  - `secondsPerWord` 0.28, `pauseSeconds` 0.4. Đây là ước lượng, sẽ chỉnh theo giọng thật ở mốc 3.
- `lineSeconds` = số tiếng (tách theo khoảng trắng) × `secondsPerWord` + `pauseSeconds`; câu rỗng là 0.
- `EXPRESSIONS` thêm `vui` (Vui, `cheerful, big smile`), `buon` (Buồn, `sad, drooping eyebrows, watery eyes`), `ngac-nhien` (Ngạc nhiên, `surprised, eyes wide, eyebrows raised high`), `nghi-ngo` (Nghi ngờ, `suspicious, squinting, one eyebrow lowered`), và trường `core: boolean`. Chỉ 4 biểu cảm của mốc 1 có `core: true`; `express all` và bộ đếm "đã duyệt" chỉ tính nhóm này.

- [ ] **Step 1: Viết test chưa đạt**

```ts
test('tạo tập: slug tiếng Việt, mặc định 3-5 phút, có research rỗng')      // 'Trận Bạch Đằng' → 'tran-bach-dang'
test('hai tập trùng tên không đè nhau')                                     // 'tran-bach-dang-2'
test('minMinutes lớn hơn maxMinutes, hoặc chủ đề rỗng → InvalidError')
test('hồ sơ kênh có sẵn mặc định; sửa một trường giữ nguyên trường khác; rev cũ → ConflictError')
test('lineSeconds: 10 tiếng = 3.2 giây, câu rỗng = 0')
test('"all" vẫn chỉ vẽ 4 biểu cảm chính (8 hình), biểu cảm mới vẽ riêng được')
```

- [ ] **Step 2:** Chạy `npm test -- tests/episodes.test.ts`. Expected: FAIL vì thiếu module.
- [ ] **Step 3: Cài đặt**; thêm `profiles`, `episodes` vào `createServices`. Thư mục lạ trong `episodes/` bị bỏ qua khi liệt kê, như `CharacterService.list`.
- [ ] **Step 4:** Chạy `npm test` và `npm run typecheck`. Expected: PASS, kể cả test mốc 1.
- [ ] **Step 5: Commit** `feat: episodes and channel profile`.

---

### Task 2: Tư liệu và góc kể

**Files:**
- Create: `src/server/research.ts`
- Test: `tests/research.test.ts`

**Interfaces:**
- Consumes: Task 1
- Produces:

```ts
class ResearchService {
  get(slug): Promise<Research>
  add(slug, batch: { sources?: Source[]; facts?: Fact[]; angles?: Angle[] }): Promise<Research>   // agent, chỉ thêm
  correctFact(slug, factId, change: { text?: string; citations?: Fact['citations']; disputed?: boolean }): Promise<Research>
  chooseAngle(slug, angleId, rev): Promise<Research>                                              // chủ kênh
}
```

**Quy tắc**
- `id` do agent đặt, dạng `^[a-z0-9-]+$`, không trùng trong tập. Cả lô hợp lệ mới ghi; sai một mục thì không ghi gì, và lỗi nêu `id` của mục sai.
- `url` phải là `http:` hoặc `https:`. `quote` dài 1-300 ký tự: đoạn trong nguồn chứng minh sự kiện, để chủ kênh đối chiếu nhanh.
- Mỗi sự kiện có ít nhất 1 trích dẫn tới nguồn có thật trong tập. Mỗi góc kể có 3-15 ý; mỗi ý dẫn ít nhất 1 sự kiện có thật.
- `chooseAngle` chỉ ghi lựa chọn. Tạo kịch bản là việc của Task 3.

- [ ] **Step 1: Viết test chưa đạt**

```ts
test('thêm nguồn, sự kiện và 3 góc kể trong một lần gửi')
test('sự kiện không có nguồn, hoặc dẫn nguồn không tồn tại → lỗi nêu id, file không đổi')
test.each(['javascript:alert(1)', 'data:text/html,x', 'wikipedia.org', ''])('url "%s" bị từ chối')
test('id trùng bị từ chối, dữ liệu cũ giữ nguyên')
test('góc kể dẫn sự kiện không tồn tại, hoặc có 2 ý → lỗi')
test('correctFact đổi lời nhưng giữ id; bỏ hết trích dẫn → lỗi')
test('chọn góc kể với rev cũ → ConflictError; góc không có → NotFoundError')
```

- [ ] **Step 2:** Chạy `npm test -- tests/research.test.ts`. Expected: FAIL.
- [ ] **Step 3: Cài đặt.** `add` và `correctFact` ghi bằng `mutate`; `chooseAngle` kiểm tra `rev` như `CharacterService.change`.
- [ ] **Step 4:** Chạy lại và typecheck. Expected: PASS.
- [ ] **Step 5: Commit** `feat: sourced research and story angles`.

---

### Task 3: Kịch bản

**Files:**
- Create: `src/server/script.ts`
- Test: `tests/script.test.ts`

**Interfaces:**
- Consumes: Task 1, 2
- Produces:

```ts
interface BeatView extends Beat { stale: boolean; approved: boolean; seconds: number }
interface ScriptView extends Omit<Script, 'beats'> { beats: BeatView[]; seconds: number; range: 'short' | 'ok' | 'long' }
class ScriptService {
  start(slug, angleId, opts: { replace?: boolean }, researchRev): Promise<ScriptView>      // chủ kênh; gọi chooseAngle rồi dựng ý
  get(slug): Promise<ScriptView | null>
  propose(slug, beatId, batch: { stagings: Omit<Staging,'id'>[]; cast?: CastMember[]; answeredNote?: string }): Promise<ScriptView>   // agent
  // Các hàm dưới chỉ dành cho chủ kênh, đều kiểm tra rev
  choose(slug, beatId, stagingId, opts: { discardEdits?: boolean }, rev): Promise<ScriptView>
  editLines(slug, beatId, lines: Line[], rev): Promise<ScriptView>
  undoLines(slug, beatId, rev): Promise<ScriptView>
  setNote(slug, beatId, note: string, rev): Promise<ScriptView>
  setBeats(slug, beats: { id?: string; idea: string; factIds: string[] }[], rev): Promise<ScriptView>   // thêm, bỏ, đổi thứ tự
  approve(slug, beatId, approved: boolean, rev): Promise<ScriptView>
}
beatBasis(beat: Beat, research: Research): string
```

**Quy tắc**
- `beatBasis` là SHA-256 của: ý, `factIds`, nội dung (`text`, `disputed`) các sự kiện đó, và `lines` (bỏ `id`). `approve` lưu giá trị này vào `approvedBasis`. `approved` = đang khớp; `stale` = từng duyệt mà nay không khớp. Nhờ vậy sửa sự kiện hay lời đều tự lộ ra, không cần nơi khác nhớ đánh dấu.
- `propose` nhận 1-3 cách diễn, chỉ nối vào `stagings`, không đụng `lines`, `chosen`, `edited`. Nếu ý đang có `note`, `reply` là bắt buộc: một câu nói cách diễn này đáp lại nhận xét ra sao. `note` chỉ được xóa khi `answeredNote` giống hệt nó, nên nhận xét chủ kênh vừa gõ thêm không bị mất.
- Một cách diễn có 1-12 câu. `narration` có `speaker` là `nguoi-dan-chuyen`; `dialogue` có `speaker` nằm trong `cast`. `cast` luôn có sẵn người dẫn chuyện.
- Câu dẫn chuyện `invented: false` là lời khẳng định sự thật, nên ý chứa nó phải có `factIds`. Lời thoại nhân vật luôn được lưu là `invented: true`.
- `choose` chép câu của cách diễn vào `lines` với `id` mới. Nếu `edited` và không có `discardEdits` → `InvalidError('Bạn đã sửa lời của ý này. Đổi cách diễn sẽ thay bản đã sửa.')`. Có `discardEdits` thì bản cũ vào `previousLines`, và `undoLines` lấy lại được.
- `editLines` đặt `edited: true`. `approve` cần `lines` có ít nhất 1 câu không rỗng.
- `start` khi đã có kịch bản: cần `replace: true`; bản cũ được chép sang `versions/script-<rev>.json` trước khi thay, storyboard giữ nguyên và sẽ hiện là đã cũ.
- `range` so tổng giây với `minMinutes`/`maxMinutes` của tập.

- [ ] **Step 1: Viết test chưa đạt**

```ts
test('chọn góc kể dựng đủ ý theo thứ tự, chưa có lời')
test('agent đề xuất 3 cách diễn: chưa chọn thì lời vẫn trống; chọn thì lời được chép sang')
test('đề xuất thêm không đổi lời chủ kênh đã sửa')
test('đổi cách diễn khi đã sửa lời: bị chặn, cho phép rõ ràng thì undoLines lấy lại đúng bản đã sửa')
test('ý có nhận xét thì đề xuất phải có reply; trả lời đúng nhận xét thì nhận xét được xóa')
test('chủ kênh viết nhận xét mới trong lúc agent trả lời nhận xét cũ: nhận xét mới còn nguyên')
test('lời thoại của người ngoài cast → lỗi nêu tên; lời thoại luôn invented')
test('câu dẫn khẳng định sự thật trong ý không có sự kiện → lỗi')
test('sửa sự kiện: ý dùng nó thành stale và hết approved, ý khác vẫn approved')
test('sửa lời sau khi duyệt → stale; duyệt lại → hết stale')
test('đổi thứ tự ý giữ nguyên lời và trạng thái duyệt; bỏ ý không ảnh hưởng ý khác')
test('đổi góc kể: cần replace, bản cũ còn trong versions/')
test('agent đề xuất và chủ kênh sửa cùng lúc 20 lượt: đủ đề xuất, lời cuối là của chủ kênh')
test('range: 60 giây là short, 240 là ok, 400 là long')
```

- [ ] **Step 2:** Chạy `npm test -- tests/script.test.ts`. Expected: FAIL.
- [ ] **Step 3: Cài đặt.** Băm `JSON.stringify` của mảng có thứ tự cố định.
- [ ] **Step 4:** Chạy lại và typecheck. Expected: PASS.
- [ ] **Step 5: Commit** `feat: script beats, stagings and approvals`.

---

### Task 4: Storyboard

**Files:**
- Create: `src/server/storyboard.ts`
- Test: `tests/storyboard.test.ts`

**Interfaces:**
- Consumes: `ScriptService.get`, `beatBasis`, `CharacterService.list/approvedFiles`, `EXPRESSIONS`
- Produces:

```ts
interface BoardView { rev: number; beats: (BoardBeat & { beatId: string; stale: boolean; approved: boolean })[] }
interface Needs { characters: { slug: string; name: string; description?: string }[];       // chưa có trong kho
  expressions: { character: string; expression: string }[];                                  // có nhân vật, chưa duyệt biểu cảm
  backgrounds: { description: string; beatIds: string[] }[]; props: { description: string; beatIds: string[] }[] }
class StoryboardService {
  get(slug): Promise<BoardView>
  propose(slug, beatId, scenes: Omit<Scene,'id'>[], answeredNote?: string): Promise<BoardView>   // agent; xóa note như ScriptService.propose
  // Chỉ dành cho chủ kênh, đều kiểm tra rev
  acceptProposal(slug, beatId, rev): Promise<BoardView>
  declineProposal(slug, beatId, note: string | undefined, rev): Promise<BoardView>
  editScenes(slug, beatId, scenes: Scene[], rev): Promise<BoardView>
  setNote(slug, beatId, note: string, rev): Promise<BoardView>
  approve(slug, beatId, approved: boolean, rev): Promise<BoardView>
  needs(slug): Promise<Needs>
}
```

**Quy tắc**
- `propose` chỉ nhận ý đã duyệt kịch bản và còn khớp. Ý chưa có cảnh thì ghi thẳng vào `current`; đã có thì vào `proposal`, thay đề xuất cũ chưa nhận.
- Mỗi ý có 1-6 cảnh, mỗi cảnh tối đa 4 nhân vật. Ghép `lineIds` của các cảnh theo thứ tự phải bằng đúng danh sách `id` câu của ý: đủ, không lặp, đúng thứ tự. Lỗi nêu câu bị thiếu hoặc thừa.
- `character` phải có trong `cast`; `expression` phải là khóa của `EXPRESSIONS`.
- `basis` là giá trị băm của `lines` lúc ghi cảnh. Lời đổi sau đó → `stale`. `approvedBasis` là giá trị băm của `basis` cùng `current.scenes`; `approved` khi còn khớp và không `stale`. `editScenes` và `acceptProposal` ghi lại `basis`. `approve` bị từ chối khi `stale` hoặc còn `proposal` chưa xử lý.
- `needs` tính trên các ý có `current`; gộp trùng; nền và đạo cụ gộp theo chữ đã bỏ khoảng trắng thừa, không phân biệt hoa thường. Nền và đạo cụ chỉ liệt kê ở mốc này, việc vẽ chúng thuộc mốc 3.

- [ ] **Step 1: Viết test chưa đạt**

```ts
test('chỉ nhận cảnh cho ý đã duyệt kịch bản')
test('cảnh bỏ sót, lặp hoặc đảo thứ tự câu → lỗi nêu đúng câu')
test('đề xuất thứ hai không đụng cảnh hiện tại; nhận thì thay, từ chối thì giữ và lưu nhận xét')
test('nhân vật ngoài cast hoặc biểu cảm lạ → lỗi')
test('sửa lời sau khi có cảnh → cảnh stale, không duyệt được; ý khác không đổi')
test('needs: nhân vật chưa có, biểu cảm chưa duyệt, nền gộp trùng; vẫn duyệt được cảnh')
test('needs trống dần khi nhân vật có biểu cảm được duyệt')
test('đổi góc kể: cảnh của ý không còn trong kịch bản không hiện, file vẫn giữ')
```

- [ ] **Step 2:** Chạy `npm test -- tests/storyboard.test.ts`. Expected: FAIL.
- [ ] **Step 3: Cài đặt.**
- [ ] **Step 4:** Chạy lại và typecheck. Expected: PASS.
- [ ] **Step 5: Commit** `feat: storyboard scenes and drawing needs`.

---

### Task 5: API và lệnh `pup ep`

**Files:**
- Create: `src/server/episodeRoutes.ts`, `src/server/episodeExport.ts`, `src/cli/episode.ts`
- Modify: `src/server/app.ts` (gắn route), `src/cli/run.ts` (nhóm `ep`), `src/server/share.ts`, `src/client/request.ts`
- Test: `tests/episodeApi.test.ts`, `tests/share.test.ts`

**Interfaces:**
- Consumes: mọi service ở Task 1-4
- Produces: `episodeRoutes(app: FastifyInstance, services: Omit<Services,'start'>): void`, `episodeMarkdown(slug): Promise<string>`, và:

| Đường dẫn (dưới `/api`) | Ai |
|---|---|
| GET, POST `/episodes`; GET `/episodes/:slug` (gộp `episode`, `research`, `script`, `board`, `needs`); GET `/profile` | cả hai |
| POST `/episodes/:slug/research` · `/facts/:id` · `/beats/:id/stagings` · `/beats/:id/scenes` | cả hai |
| POST `/profile`; `/episodes/:slug/angle` · `/beats` (danh sách ý) | chủ kênh |
| POST `/episodes/:slug/beats/:id/` + `choose` · `lines` · `undo` · `note` · `approve` | chủ kênh |
| POST `/episodes/:slug/board/:id/` + `accept` · `decline` · `scenes` · `note` · `approve` | chủ kênh |

**Chốt chặn "chủ kênh":** CLI và MCP gửi header `x-paper-puppet-actor: agent` (đặt một chỗ trong `client/request.ts`). Đường dẫn dành cho chủ kênh trả 403 `Việc này chỉ chủ kênh làm được trên trang` khi có header đó. Áp dụng cả cho `/characters/:slug/base`, `/characters/:slug/review` và `/styles/:id/pick` của mốc 1. Đây là rào chống agent làm nhầm, không phải bảo mật.

**Lệnh:** `ep list | show <slug> | profile | new --name <tên> --topic <chủ đề> [--min --max] | research <slug> --file <json> | fact <slug> <id> --file <json> | stage <slug> <beat> --file <json> | board <slug> <beat> --file <json> | needs <slug> | read <slug>`. Nội dung dài đưa qua `--file` vì dấu tiếng Việt và ngoặc kép dễ hỏng trên dòng lệnh Windows; `--file -` đọc từ stdin. `read` in bản Markdown.

**Bản Markdown:** tiêu đề, thời lượng ước tính, từng ý với lời (câu bịa có dấu `(hư cấu)`), cảnh, sự kiện, rồi danh sách nguồn có link. `share` ghi thêm `results/<slug>.md` cho mỗi tập đã có kịch bản.

- [ ] **Step 1: Viết test chưa đạt**

```ts
test('đi trọn đường qua API: tạo tập → tư liệu → góc kể → cách diễn → duyệt → cảnh → duyệt')
test.each(ownerOnlyPaths)('%s trả 403 khi agent gọi, và dữ liệu không đổi')      // liệt kê đủ, gồm 3 đường dẫn mốc 1
test('CLI: ep research --file đọc JSON UTF-8 có BOM; JSON hỏng → báo tên file')
test('CLI: --file - đọc từ stdin')
test('Markdown đánh dấu câu hư cấu, có link nguồn, thoát ký tự đặc biệt trong tiêu đề nguồn')
test('share ghi results/<slug>.md')
```

- [ ] **Step 2:** Chạy `npm test -- tests/episodeApi.test.ts tests/share.test.ts`. Expected: FAIL.
- [ ] **Step 3: Cài đặt.** `createApp` chỉ gọi `episodeRoutes`, không chứa thêm logic.
- [ ] **Step 4:** Chạy `npm test` và typecheck. Expected: PASS.
- [ ] **Step 5: Commit** `feat: episode api, cli and readable export`.

---

### Task 6: MCP và hướng dẫn viết kịch bản

**Files:**
- Create: `src/mcp/episodeTools.ts`, `.claude/skills/paper-puppet-script/SKILL.md`
- Modify: `src/mcp/server.ts` (gọi `addEpisodeTools`, bổ sung `INSTRUCTIONS`)
- Test: `tests/mcpEpisode.test.ts`, `tests/mcp.test.ts` (17 → 26 công cụ)

**Interfaces:**
- Consumes: đường dẫn "cả hai" ở Task 5
- Produces: 9 công cụ. Chỉ đọc: `get_channel_profile`, `list_episodes`, `get_episode`, `get_drawing_needs`. Ghi: `create_episode`, `add_research`, `correct_fact`, `propose_stagings`, `propose_scenes`.

`get_episode` nhận `part: 'research' | 'script' | 'storyboard'` để không trả cả tập một lần.

**SKILL.md và `INSTRUCTIONS` phải nêu:**
1. Đọc hồ sơ kênh trước. Giọng và kiểu hài lấy từ đó.
2. Mở nguồn ra đọc rồi mới ghi sự kiện; `quote` chép nguyên văn từ nguồn. Không mở được thì không dùng nguồn đó. Không tìm ra thì nói là không tìm ra.
3. Đưa 3 góc kể khác nhau thật sự (khác người kể, khác câu hỏi, khác mâu thuẫn), không phải 3 cách đặt tên.
4. Mỗi ý 2-3 cách diễn khác nhau về **tình huống**. Tự kiểm tra trước khi gửi: ai muốn gì, ai cản, câu chốt có bất ngờ không, đọc to lên có gượng không.
5. Chi tiết thêm vào để gây cười luôn đánh dấu `invented`. Không để câu đùa làm người xem hiểu sai kết quả lịch sử.
6. Có `note` của chủ kênh thì trả lời đúng nhận xét đó.
7. Dừng và mời chủ kênh vào trang ở ba chỗ: chọn góc kể, duyệt lời, duyệt cảnh.
8. Ví dụ JSON tối thiểu, chạy được, cho `research`, `stage` và `board`.

- [ ] **Step 1: Viết test chưa đạt**

```ts
test('agent làm hết phần của mình qua MCP, chủ kênh duyệt qua service')
test('không có công cụ chọn góc kể, chọn cách diễn hay duyệt')
test('get_episode từng phần; part sai → lỗi')
test('ví dụ JSON trong SKILL.md được server chấp nhận')       // trích các khối ```json rồi gửi thật
```

- [ ] **Step 2:** Chạy `npm test -- tests/mcpEpisode.test.ts tests/mcp.test.ts`. Expected: FAIL.
- [ ] **Step 3: Cài đặt.**
- [ ] **Step 4:** Chạy `npm test` và typecheck. Expected: PASS.
- [ ] **Step 5: Commit** `feat: script tools for mcp agents and writing skill`.

---

### Task 7: Tab Kịch bản

**Files:**
- Create: `src/web/script/ScriptTab.tsx`, `ResearchStep.tsx`, `BeatCard.tsx`, `StoryboardStep.tsx`, `drafts.ts`, `script.css`
- Modify: `src/web/App.tsx`, `src/web/api.ts`
- Test: `tests/drafts.test.ts`

**Interfaces:**
- Consumes: API ở Task 5; `Act`, `api`, `media` của mốc 1
- Produces: `useDraft(key: string, saved: string)` dựa trên hàm thuần `mergeDraft({ base, draft, saved }): { value: string; conflict: boolean }` trong `drafts.ts`.

**Bố cục**

```
[ Kịch bản ] [ Style ] [ Nhân vật ]
Tập: Trận Bạch Đằng ▾   ① Góc kể  ② Lời  ③ Cảnh        ước tính 4:10 (nhắm 3-5 phút)
┌ Ý 3. Nước rút, bãi cọc lộ ra ───────────── Chờ duyệt ┐
│ [Lính báo tin xấu]  [Dòng sông tan ca]  [Cọc chào]    │  ← cách diễn, bấm để chọn
│ Dẫn chuyện │ Nước bắt đầu rút…              sự thật ① │  ← sửa ngay tại chỗ
│ Lính       │ Sếp ơi, nước rút rồi ạ :(      hư cấu    │
│ Nhận xét cho AI [                ]  [Lưu]  [Duyệt ý này]│
└───────────────────────────────────────────────────────┘
```

**Hành vi**
- Bước 1: các góc kể đặt cạnh nhau, có câu mở đầu và danh sách ý; bấm số sự kiện để xem trích dẫn và link nguồn (`rel="noopener noreferrer"`, mở tab mới). Sự kiện còn tranh cãi có nhãn.
- Bước 2: như hình trên. Sửa chữ, thêm, bỏ, đổi thứ tự câu; đổi thứ tự và bỏ ý. Đổi cách diễn khi đã sửa thì hỏi trong thẻ, không dùng hộp thoại của trình duyệt. Có nút *Lấy lại bản đã sửa* khi có `previousLines`.
- Bước 3: mỗi cảnh là một khung 16:9: nền là ô màu có chữ mô tả, nhân vật là hình đã duyệt đặt trái/giữa/phải, hoặc bóng xám ghi tên nếu chưa vẽ; lời nằm dưới. Đề xuất mới hiện **cạnh** cảnh hiện tại với nút *Nhận* và *Từ chối*. Cuối trang là danh sách **Cần vẽ**, có nút tạo nhân vật và vẽ biểu cảm khi kênh đã chốt style.
- Phần đã cũ có nhãn `Đã cũ: sự kiện hoặc lời vừa đổi`, nút *Duyệt lại*.
- Trang tải lại dữ liệu mỗi 2 giây không được ghi đè chữ đang gõ: chưa sửa thì theo bản mới; đang sửa mà bản lưu cũng đổi thì giữ chữ đang gõ và báo `Bản lưu vừa đổi`. Rời ô hoặc dừng gõ 1 giây thì tự lưu.
- Chưa có tập: hướng dẫn nhắn agent `làm tập về <chủ đề>`, kèm nút tạo tập trống.
- *Hồ sơ kênh* mở từ góc phải, sửa được giọng, kiểu hài, điều cần tránh.

- [ ] **Step 1: Viết test chưa đạt**

```ts
expect(mergeDraft({ base: 'a', draft: 'a', saved: 'b' })).toEqual({ value: 'b', conflict: false })
expect(mergeDraft({ base: 'a', draft: 'ax', saved: 'a' })).toEqual({ value: 'ax', conflict: false })
expect(mergeDraft({ base: 'a', draft: 'ax', saved: 'b' })).toEqual({ value: 'ax', conflict: true })
expect(mergeDraft({ base: 'a', draft: 'b', saved: 'b' })).toEqual({ value: 'b', conflict: false })
```

- [ ] **Step 2:** Chạy `npm test -- tests/drafts.test.ts`. Expected: FAIL.
- [ ] **Step 3: Cài đặt** `drafts.ts`, rồi các thành phần. `ScriptTab` chỉ tải `/api/episodes/:slug` của tập đang mở.
- [ ] **Step 4:** Chạy `npm test`, typecheck, `npm run build`. Expected: PASS.
- [ ] **Step 5: Kiểm tra bằng trình duyệt thật** với `dev:fake` và dữ liệu tạm (`PAPER_PUPPET_DATA`): đi hết 3 bước; đang gõ thì cho agent gửi đề xuất, chữ không mất; sửa sự kiện để thấy nhãn đã cũ; đổi cách diễn rồi lấy lại bản đã sửa. Chụp ba bước ở 1366x768 và soi lại.
- [ ] **Step 6: Commit** `feat: script and storyboard review tab`.

---

### Task 8: Viết thử tập đầu (cần chủ kênh)

**Files:**
- Create: `docs/moc-2-ket-qua.md`
- Modify: `README.md` (cách làm một tập), `AGENTS.md` (cấu trúc mới)

- [ ] **Step 1:** Cập nhật README và AGENTS.md. Chạy song song `npm test`, `npm run typecheck`, `npm run build`. Expected: đạt cả ba. Commit, rồi push.
- [ ] **Step 2: ✋ Chủ kênh** chốt chủ đề tập đầu; mặc định là trận Bạch Đằng năm 938.
- [ ] **Step 3:** Agent tạo tập, tìm tư liệu, đưa 3 góc kể. ✋ Chủ kênh chọn trên trang.
- [ ] **Step 4:** Agent đề xuất cách diễn cho từng ý. ✋ Chủ kênh chọn, sửa, nhận xét, duyệt.
- [ ] **Step 5:** Agent đề xuất cảnh. ✋ Chủ kênh duyệt.
- [ ] **Step 6: Chốt mốc.** Đạt khi mọi ý và cảnh đã duyệt, không còn gì "đã cũ", ước tính 3-5 phút, và chủ kênh đọc `pup ep read` từ đầu đến cuối rồi nói là thấy vui. Ghi vào `docs/moc-2-ket-qua.md`: số cách diễn đã đề xuất, bao nhiêu được dùng nguyên, bao nhiêu phải sửa, và chủ kênh hay sửa kiểu gì. Điều chủ kênh hay sửa thì đưa vào hồ sơ kênh.

## Ngoài phạm vi mốc này

Vẽ nền và đạo cụ, nhiều tư thế cho một nhân vật (cảnh chỉ ghi `action` bằng chữ), thu giọng, timeline, xuất MP4. Chúng thuộc mốc 3. Ghim trên timeline thuộc mốc 4.
