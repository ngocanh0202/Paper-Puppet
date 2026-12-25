# Paper Puppet, mốc 1: Chọn style và nhân vật đồng nhất. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Chủ kênh chọn được một style trên trang duyệt, rồi duyệt 3 nhân vật, mỗi nhân vật 4 biểu cảm, vẽ bằng ComfyUI trên máy Arc B580.

**Architecture:** Server cục bộ là nơi duy nhất ghi dữ liệu; CLI (cho agent) và trang web (cho chủ kênh) đều gọi HTTP API của nó. Hàng đợi tuần tự gửi workflow sang ComfyUI. Biểu cảm được tạo bằng cách sửa ảnh, sau đó code chỉ ghép vùng mặt lên hình gốc, nên phần thân giống hệt từng pixel.

**Tech Stack:** Node ≥ 22.12, TypeScript (ESM), Fastify, Zod, sharp, React + Vite, Vitest. Mô hình: FLUX.2 klein 4B fp8.

**Spec:** `docs/superpowers/specs/2026-12-25-youtube-pipeline-design.md` (mục 3, 5, 7, 10, 11, 12 mốc 1)

## Global Constraints

- Server chỉ lắng nghe `127.0.0.1`, cổng `4310`. ComfyUI chỉ được mở trong mạng nội bộ.
- Địa chỉ ComfyUI đọc từ `config.local.json` (`{"comfyUrl":"http://<ip>:8000"}`), file này nằm trong `.gitignore`.
- Chỉ server ghi vào `data/`. CLI và web không ghi file trực tiếp.
- Mỗi tài liệu JSON có `rev: number`; ghi với `rev` cũ bị từ chối (HTTP 409).
- Hình đã duyệt không bao giờ bị ghi đè hay xóa. Vẽ lại luôn tạo asset mới.
- Style đã khóa thì không sửa được; muốn đổi phải tạo phiên bản mới.
- Không dùng node hoặc model chỉ chạy CUDA. Model phải có giấy phép thương mại; ngoại lệ duy nhất là OmniVoice (CC-BY-NC), phải kèm cảnh báo.
- Không cài gì lên máy ComfyUI khi chủ kênh chưa đồng ý danh sách.
- Hoạt hình 2D vẽ hoàn toàn, không ghép ảnh mặt người thật.
- Chữ trên giao diện và thông báo lỗi bằng tiếng Việt; tên trong code bằng tiếng Anh.
- Hình 832x1216, nền phẳng `#FF00FF`. Màu này dành riêng cho nền, không dùng trong bảng màu.

## Review Focus

1. ComfyUI tắt giữa lúc đang vẽ: job quay về `waiting`, tự chạy tiếp khi có lại, không ra hình trùng (Task 5).
2. Server khởi động lại khi job đang chạy: nhận lại kết quả bằng `promptId` đã lưu thay vì vẽ lại (Task 5).
3. Tên tiếng Việt như "Hoằng Tháo", "Đinh Bộ Lĩnh", hoặc hai tên trùng slug: thư mục hợp lệ, không đè lên nhau (Task 1).
4. Model vẽ nền không phẳng hoặc sai màu: báo lỗi rõ, giữ hình gốc, không cho ra hình tách nền hỏng (Task 4).
5. Khung mặt chưa đặt hoặc vượt ra ngoài hình: từ chối trước khi gửi ComfyUI (Task 6).

## File Structure

```
package.json, tsconfig.json, vite.config.ts, vitest.config.ts, .gitignore
src/shared/schema.ts        Zod schema và type dùng chung
src/server/store.ts         đọc/ghi JSON có rev, ghi media
src/server/slug.ts          tên tiếng Việt → slug
src/server/comfy/client.ts  gọi API ComfyUI
src/server/comfy/workflow.ts nạp workflow, điền tham số, kiểm tra với object_info
src/server/images.ts        tách nền, ghép vùng mặt
src/server/jobs.ts          hàng đợi
src/server/prompts.ts       ghép prompt
src/server/styles.ts        style thử, khóa style
src/server/characters.ts    phương án, biểu cảm, duyệt
src/server/app.ts, main.ts  HTTP API, khởi động
src/cli/main.ts             lệnh `pup` cho agent
src/web/                    App.tsx, api.ts, StyleTab.tsx, CharacterTab.tsx, styles.css
workflows/*.api.json, workflows/manifest.json
tests/fakeComfy.ts, tests/*.test.ts
.claude/skills/paper-puppet-characters/SKILL.md
data/                       channels/, library/, jobs.json (không đưa vào git)
```

---

### Task 1: Khung dự án và kho dữ liệu

**Files:**
- Create: `package.json`, `tsconfig.json`, `vitest.config.ts`, `.gitignore`, `src/shared/schema.ts`, `src/server/store.ts`, `src/server/slug.ts`
- Test: `tests/store.test.ts`, `tests/slug.test.ts`

**Interfaces (Produces):**

```ts
// schema.ts (Zod schema cùng tên + "Schema")
type AssetStatus = 'pending' | 'approved' | 'rejected'
interface ImageAsset { id: string; file: string; cutoutFile?: string; status: AssetStatus;
  seed: number; prompt: string; workflow: string; styleVersion: number | null; note?: string; warning?: string; createdAt: string }
interface StyleCandidate { rev: number; id: string; name: string; prompt: string; refs: string[];
  images: Record<string, ImageAsset[]> }              // khóa: slug nhân vật mẫu
interface StyleSet { rev: number; version: number; name: string; prompt: string; palette: string[];
  lineWeight: string; headBodyRatio: string; refs: string[]; workflows: { create: string; edit: string }; lockedAt: string }
interface FaceBox { x: number; y: number; w: number; h: number }   // pixel trên hình gốc
interface Expression { closed?: ImageAsset; open?: ImageAsset; status: AssetStatus }
interface Character { rev: number; slug: string; name: string; description: string; styleVersion: number;
  options: ImageAsset[]; baseId?: string; faceBox?: FaceBox; expressions: Record<string, Expression[]> } // cuối mảng là mới nhất
interface Channel { rev: number; slug: string; name: string; activeStyle: number | null }

// store.ts
class ConflictError extends Error {}
class Store { constructor(root: string)
  read<T>(rel: string, schema: ZodType<T>): Promise<T | null>
  write<T extends {rev: number}>(rel: string, value: T, expectedRev: number): Promise<T>  // tạo mới: expectedRev = 0; trả về rev + 1
  saveMedia(rel: string, data: Buffer): Promise<string>   // lỗi nếu file đã có
  mediaPath(rel: string): string                          // lỗi nếu thoát khỏi root
  list(relDir: string): Promise<string[]> }
// slug.ts
slugify(name: string): string
uniqueSlug(name: string, taken: string[]): string
```

- [ ] **Step 1: Khởi tạo.** `git init -b main`, tạo nhánh `moc-1-chon-style`. `.gitignore`: `node_modules`, `dist`, `data`, `config.local.json`, `.superpowers`. Cài `fastify @fastify/static zod sharp react react-dom` và dev `typescript vite @vitejs/plugin-react vitest tsx @types/node @types/react @types/react-dom`. Scripts: `test`: `vitest run`, `typecheck`: `tsc --noEmit`, `dev:server`: `tsx watch src/server/main.ts`, `dev:web`: `vite`, `build`: `vite build`, `pup`: `tsx src/cli/main.ts`.
- [ ] **Step 2: Viết test chưa đạt**

```ts
expect(slugify('Hoằng Tháo')).toBe('hoang-thao')
expect(slugify('Đinh Bộ Lĩnh')).toBe('dinh-bo-linh')
expect(uniqueSlug('Lính', ['linh'])).toBe('linh-2')
expect(() => slugify('!!!')).toThrow('Tên không hợp lệ')

test('ghi với rev cũ bị từ chối và không đổi file')   // ghi rev 0→1, ghi lại với expectedRev 0 → ConflictError, đọc ra vẫn bản đầu
test('hai lần ghi đồng thời cùng rev: đúng một lần thành công')
test('saveMedia không ghi đè file đã có')
test('mediaPath chặn "../ngoai.png" và đường dẫn tuyệt đối')
```

- [ ] **Step 3:** Chạy `npx vitest run tests/store.test.ts tests/slug.test.ts`. Expected: FAIL vì thiếu module.
- [ ] **Step 4: Cài đặt** theo chữ ký trên. Ghi qua file tạm rồi `rename`; khóa theo từng đường dẫn bằng chuỗi Promise.
- [ ] **Step 5:** Chạy lại và `npm run typecheck`. Expected: PASS.
- [ ] **Step 6: Commit** `feat: project skeleton and revisioned store` (gồm cả `docs/`).

---

### Task 2: Kết nối ComfyUI

**Files:**
- Create: `src/server/comfy/client.ts`, `tests/fakeComfy.ts`
- Test: `tests/comfyClient.test.ts`

**Interfaces (Produces):**

```ts
type Graph = Record<string, { class_type: string; inputs: Record<string, unknown> }>
class ComfyOfflineError extends Error {}
class ComfyRejectedError extends Error { nodeErrors: unknown }
type PromptState = { state: 'pending' } | { state: 'missing' } | { state: 'error'; message: string }
  | { state: 'done'; files: { filename: string; subfolder: string; type: string }[] }
class ComfyClient { constructor(baseUrl: string, clientId: string)
  systemStats(): Promise<{ version: string; devices: { name: string; type: string; vramTotal: number; vramFree: number }[] }>
  objectInfo(): Promise<Record<string, any>>
  uploadImage(name: string, data: Buffer): Promise<string>     // trả về tên dùng cho LoadImage
  submit(graph: Graph): Promise<string>                        // promptId
  status(promptId: string): Promise<PromptState>               // /history/{id}, rồi /queue
  download(f: { filename: string; subfolder: string; type: string }): Promise<Buffer> }
// fakeComfy.ts
startFakeComfy(opts?): Promise<{ url: string; submitted: Graph[]; uploads: string[];
  setOnline(v: boolean): Promise<void>; setImage(fn: (g: Graph) => Buffer): void; hold(v: boolean): void; close(): Promise<void> }>
```

- [ ] **Step 1: Viết `fakeComfy`** là một server Fastify thật trên cổng ngẫu nhiên, có `/system_stats`, `/object_info`, `/upload/image`, `/prompt`, `/history/:id`, `/queue`, `/view`. `setOnline(false)` đóng cổng, `true` mở lại đúng cổng đó và giữ lịch sử.
- [ ] **Step 2: Viết test chưa đạt**

```ts
test('gửi graph, chờ xong, tải đúng bytes hình')
test('server tắt → ComfyOfflineError')                       // cho mọi phương thức
test('400 từ /prompt → ComfyRejectedError kèm nodeErrors')
test('promptId không có trong history lẫn queue → missing')
test('history có status_str "error" → state error kèm exception_message')
```

- [ ] **Step 3:** Chạy `npx vitest run tests/comfyClient.test.ts`. Expected: FAIL.
- [ ] **Step 4: Cài đặt** bằng `fetch`, timeout 15 giây mỗi request. Body của `/prompt`: `{ prompt: graph, client_id }`. Lấy file từ mọi `outputs[*].images` và `outputs[*].audio`.
- [ ] **Step 5:** Chạy lại. Expected: PASS.
- [ ] **Step 6: Commit** `feat: comfyui client`.

---

### Task 3: Workflow và lệnh kiểm tra

**Files:**
- Create: `workflows/create.api.json`, `workflows/edit-1ref.api.json`, `workflows/edit-2ref.api.json`, `workflows/manifest.json`, `src/server/comfy/workflow.ts`
- Test: `tests/workflow.test.ts`

**Interfaces:**
- Consumes: `Graph`, `ComfyClient` (Task 2)
- Produces:

```ts
type WorkflowName = 'create' | 'edit-1ref' | 'edit-2ref'
interface WorkflowParams { prompt: string; seed: number; width: number; height: number; refs: string[] }
buildGraph(name: string, p: WorkflowParams): Promise<Graph>
interface DoctorReport { ok: boolean; device: string; vramTotalGb: number; problems: string[] }
doctor(client: ComfyClient): Promise<DoctorReport>
```

**Graph** (dựa trên mẫu chính thức `image_flux2_klein_image_edit_4b_distilled`; bỏ bước co giãn hình để hình sửa giữ đúng kích thước gốc):

| id | class_type | inputs |
|---|---|---|
| unet | UNETLoader | unet_name `flux-2-klein-4b-fp8.safetensors`, weight_dtype `default` |
| clip | CLIPLoader | clip_name `qwen_3_4b.safetensors`, type `flux2`, device `default` |
| vae | VAELoader | vae_name `flux2-vae.safetensors` |
| pos | CLIPTextEncode | clip, text **(prompt)** |
| neg | ConditioningZeroOut | conditioning ← pos |
| latent | EmptyFlux2LatentImage | **width, height**, batch_size 1 |
| sigmas | Flux2Scheduler | steps 4, **width, height** |
| sampler | KSamplerSelect | sampler_name `euler` |
| noise | RandomNoise | noise_seed **(seed)** |
| guider | CFGGuider | model, positive, negative, cfg 1 |
| sample | SamplerCustomAdvanced | noise, guider, sampler, sigmas, latent_image |
| decode | VAEDecode | samples, vae |
| save | SaveImage | images, filename_prefix `paper-puppet` |

Bản `edit-Nref` thêm cho mỗi hình tham chiếu i: `load{i}` LoadImage **(refs[i])** → `enc{i}` VAEEncode → `posRef{i}` và `negRef{i}` ReferenceLatent nối chuỗi từ `pos`/`neg`; `guider` nhận mắt xích cuối.

`manifest.json`: với mỗi workflow ghi `refCount`, `bindings` (tham số → danh sách `[nodeId, inputName]`), và `models` (`file`, `folder`, `url`, `bytes`, `license`). Ba model:

| File | Thư mục | Nguồn (huggingface.co) | Bytes |
|---|---|---|---|
| flux-2-klein-4b-fp8.safetensors | diffusion_models | black-forest-labs/FLUX.2-klein-4b-fp8 | 4070624520 |
| qwen_3_4b.safetensors | text_encoders | Comfy-Org/flux2-klein | 8044982048 |
| flux2-vae.safetensors | vae | Comfy-Org/flux2-dev | 336213556 |

- [ ] **Step 1: Viết test chưa đạt**

```ts
test('điền prompt, seed, kích thước vào đúng node')           // latent và sigmas đều nhận 832x1216
test('edit-2ref nối đủ hai hình vào cả positive và negative')
test('sai số lượng refs → lỗi "cần 2 hình tham chiếu, nhận 1"')
test('buildGraph không sửa bản gốc giữa hai lần gọi')
test('mọi liên kết trong graph trỏ tới node có thật')         // chạy trên cả 3 file
test('doctor nêu đúng tên node và model thiếu')               // thiếu ReferenceLatent; combo unet_name không có file
test('doctor báo khi thiết bị là cpu')                        // problems chứa "ComfyUI đang chạy bằng CPU"
test('doctor báo khi input bắt buộc của node không được điền')
```

- [ ] **Step 2:** Chạy `npx vitest run tests/workflow.test.ts`. Expected: FAIL.
- [ ] **Step 3: Cài đặt.** `doctor` đối chiếu graph với `/object_info`: tên node, input bắt buộc, giá trị combo.
- [ ] **Step 4:** Chạy lại. Expected: PASS.
- [ ] **Step 5: Commit** `feat: flux2 klein workflows and doctor`.

---

### Task 4: Xử lý hình: tách nền và ghép mặt

**Files:**
- Create: `src/server/images.ts`
- Test: `tests/images.test.ts` (tự vẽ hình thử bằng sharp)

**Interfaces (Produces):**

```ts
class BadBackgroundError extends Error {}
cutout(png: Buffer): Promise<Buffer>                       // PNG RGBA cùng kích thước
compositeFace(base: Buffer, edited: Buffer, box: FaceBox): Promise<{ image: Buffer; seamDiff: number }>
validateFaceBox(box: FaceBox, width: number, height: number): void
```

**Thuật toán đã chốt**
- `cutout`: lấy màu nền là trung vị của dải viền 8 px. Nếu khoảng cách RGB tới `#FF00FF` > 90, hoặc hơn 5% pixel viền lệch khỏi trung vị quá 40 → `BadBackgroundError`. Với mỗi pixel, d = khoảng cách tới màu nền: d ≤ 40 → alpha 0; 40 < d < 110 → alpha tuyến tính và khử ám hồng bằng cách trừ phần màu nền; còn lại giữ nguyên. Áp dụng toàn hình, nên lỗ giữa tay và thân cũng trong suốt.
- `compositeFace`: mặt nạ elip nội tiếp `box`, mờ dần 12 px **vào phía trong**; ngoài `box` lấy nguyên pixel của `base`. `seamDiff` là chênh lệch RGB trung bình (0-255) giữa `base` và `edited` trong vành 12 px ngay ngoài `box`.

- [ ] **Step 1: Viết test chưa đạt**

```ts
test('nền trong suốt, thân giữ nguyên màu, kể cả áo trắng và lỗ kín')
test('viền không còn ám hồng')                              // pixel alpha > 200 sát mép: không có R và B cùng vượt G quá 60
test('nền loang hoặc sai màu → BadBackgroundError')
test('ngoài khung mặt giống base từng byte')                // edited khác hẳn base ở mọi nơi
test('tâm khung mặt lấy từ edited')
test('edited lệch 10px cho seamDiff lớn hơn hình thẳng hàng')
test('edited khác kích thước → lỗi')
test('validateFaceBox từ chối khung âm, rỗng, tràn mép')
```

- [ ] **Step 2:** Chạy `npx vitest run tests/images.test.ts`. Expected: FAIL.
- [ ] **Step 3: Cài đặt** trên buffer raw của sharp.
- [ ] **Step 4:** Chạy lại. Expected: PASS.
- [ ] **Step 5: Commit** `feat: background removal and face compositing`.

---

### Task 5: Hàng đợi

**Files:**
- Create: `src/server/jobs.ts`
- Test: `tests/jobs.test.ts`

**Interfaces:**
- Consumes: `ComfyClient`, `buildGraph`, `Store`
- Produces:

```ts
type JobState = 'queued' | 'waiting' | 'running' | 'done' | 'failed'
interface Job { id: string; state: JobState; workflow: string; params: WorkflowParams; refFiles: string[];
  target: JobTarget; promptId?: string; error?: string; createdAt: string; ms?: number }
type JobTarget = { kind: 'style'; candidateId: string; sample: string }
  | { kind: 'option'; character: string }
  | { kind: 'expression'; character: string; expression: string; mouth: 'closed' | 'open'; index: number }
class JobQueue { constructor(store: Store, client: ComfyClient, onImage: (job: Job, image: Buffer) => Promise<void>, pollMs?: number)
  add(j: Pick<Job,'workflow'|'params'|'refFiles'|'target'>): Promise<Job>
  retry(id: string): Promise<Job>; list(): Job[]; start(): Promise<void>; stop(): Promise<void>; idle(): Promise<void> }
```

- [ ] **Step 1: Viết test chưa đạt**

```ts
test('chạy tuần tự theo thứ tự thêm vào')
test('tải hình tham chiếu lên trước khi gửi graph')
test('một job lỗi không chặn job sau')
test('offline → waiting; có lại thì xong, onImage gọi đúng một lần')
test('khởi động lại khi đang chạy: dùng lại promptId, submitted vẫn là 1')
test('promptId đã mất khỏi ComfyUI → gửi lại đúng một lần')
test('onImage ném lỗi → failed kèm thông báo, retry chạy được')
```

- [ ] **Step 2:** Chạy `npx vitest run tests/jobs.test.ts`. Expected: FAIL.
- [ ] **Step 3: Cài đặt.** Lưu `data/jobs.json` ở mỗi lần đổi trạng thái; lưu `promptId` ngay sau `submit`. Khi `waiting`, thử lại mỗi 5 giây (`pollMs` ghi đè trong test).
- [ ] **Step 4:** Chạy lại. Expected: PASS.
- [ ] **Step 5: Commit** `feat: persistent generation queue`.

---

### Task 6: Style và nhân vật

**Files:**
- Create: `src/server/prompts.ts`, `src/server/styles.ts`, `src/server/characters.ts`
- Test: `tests/styles.test.ts`, `tests/characters.test.ts`

**Interfaces:**
- Consumes: Task 1, 4, 5
- Produces:

```ts
// prompts.ts
SAMPLES: Record<'nguoi-dan-chuyen' | 'hoang-thao' | 'linh-nam-han', { name: string; description: string }>
SEED_STYLES: { id: string; name: string; prompt: string }[]
EXPRESSIONS: Record<'tinh-bo' | 'venh-vao' | 'so' | 'tuc', string>
characterPrompt(style: string, description: string, hasRefs: boolean): string
expressionPrompt(expression: string, mouth: 'closed' | 'open'): string
// styles.ts
class StyleService { seed(channel): Promise<StyleCandidate[]>; add(channel, { name, prompt, refs }): Promise<StyleCandidate>
  generate(channel, candidateId): Promise<Job[]>       // 3 hình, một cho mỗi nhân vật mẫu
  lock(channel, candidateId, { palette, lineWeight, headBodyRatio }): Promise<StyleSet> }
// characters.ts
class CharacterService { create(channel, { name, description }): Promise<Character>
  generateOptions(slug, { note?, count? }): Promise<Job[]>          // mặc định 4
  chooseBase(slug, assetId, rev): Promise<Character>; setFaceBox(slug, box, rev): Promise<Character>
  generateExpression(slug, expression, { note? }): Promise<Job[]>
  review(slug, target: { assetId } | { expression, index }, status, note, rev): Promise<Character>
  approvedFiles(slug): Promise<Record<string, { closed: string; open: string }>> }
```

**Nội dung cố định trong `prompts.ts`**

| Nhân vật mẫu | description |
|---|---|
| Người dẫn chuyện | `a witty young Vietnamese court historian, black scholar hat with two side flaps, teal robe, holding a rolled paper scroll` |
| Hoằng Tháo | `an arrogant young 10th century Chinese naval commander, dark iron helmet with a red tassel, crimson robe with a black belt, chin raised` |
| Lính Nam Hán | `a scrawny nervous 10th century foot soldier, straw conical hat, olive tunic, holding a wooden spear` |

| Style | prompt |
|---|---|
| `net-tho` Nét bút lông thô | `2D cartoon, thick wobbly hand-inked black outlines, flat muted colors, big head and small body, dot eyes, deadpan webcomic humor` |
| `giay-cat` Giấy cắt | `2D paper cut-out puppet, layered construction paper shapes, thin dark edges, visible paper grain, simple geometric body` |
| `dong-ho` Tranh dân gian | `2D cartoon inspired by Vietnamese Dong Ho folk woodblock prints, bold carved black lines, flat earthy red, ochre and indigo colors` |
| `mem-tron` Tròn mềm | `2D cartoon, clean uniform medium outlines, rounded bean-shaped body, bright flat colors, tiny limbs, large expressive eyebrows` |
| `phac-chi` Phác bút chì | `2D cartoon, loose sketchy charcoal pencil outlines, limited palette of cream, grey and one red accent, long lanky body` |

`characterPrompt` = `{style}. {description}. Full body, single character, standing, three-quarter view facing right, arms slightly away from body, neutral expression, mouth closed, centered with margin on all sides, flat solid pure magenta #FF00FF background, no shadow, no ground, no text.` Khi có refs, thêm vào đầu: `Draw a new character in exactly the same drawing style, line weight, colors and body proportions as the reference image. Do not copy the reference character.`

`expressionPrompt` = `Change only the facial expression to {mô tả}, mouth {closed | wide open as if talking}. Keep the same character, pose, clothes, line style, framing and magenta background.` Mô tả: `tinh-bo` deadpan and unimpressed; `venh-vao` smug, one eyebrow raised; `so` terrified, eyebrows up, sweat drop; `tuc` furious, eyebrows down.

**Quy tắc**
- Nhân vật tạo sau khi khóa style dùng `edit-1ref` với hình người dẫn chuyện của style đó làm mẫu; `note` nối vào cuối prompt.
- Tạo nhân vật trùng tên với một nhân vật mẫu: hình mẫu của style đã khóa trở thành phương án đầu tiên, nên người dẫn chuyện, Hoằng Tháo và lính giữ đúng hình chủ kênh đã thích.
- Biểu cảm dùng `edit-1ref` với hình gốc đã chọn, rồi `compositeFace`, rồi `cutout`. `seamDiff > 25` → `warning: 'Mặt có thể bị lệch, xem kỹ mép'`.
- `BadBackgroundError`: vẫn lưu hình gốc, không có `cutoutFile`, có `warning`, và không duyệt được.
- Duyệt một biểu cảm là duyệt cả cặp miệng đóng và mở.
- Đổi hình gốc sau khi đã có biểu cảm: từ chối, trừ khi chưa có biểu cảm nào được duyệt; khi đó các biểu cảm cũ chuyển thành `rejected`.
- `styles.refs` là đường dẫn trong `data/`; tối đa 2 (0 → `create`, 1 → `edit-1ref`, 2 → `edit-2ref`).

- [ ] **Step 1: Viết test chưa đạt** (dùng `fakeComfy` trả hình nền magenta)

```ts
test('generate tạo 3 hình cho một style, cùng seed giữa các style')
test('trộn style: 2 refs dùng edit-2ref; 3 refs bị từ chối')
test('khóa style cần đủ 3 hình; khóa lần hai tạo version 2, version 1 không đổi')
test('không tạo được nhân vật khi kênh chưa khóa style')
test('tạo "Hoằng Tháo" lấy hình mẫu của style đã khóa làm phương án đầu')
test('4 phương án có 4 seed khác nhau và cùng styleVersion')
test('vẽ lại theo nhận xét giữ nguyên các phương án cũ')
test('vẽ biểu cảm khi chưa có hình gốc hoặc khung mặt → lỗi, submitted không tăng')
test('khung mặt vượt mép → lỗi')
test('biểu cảm giống hình gốc từng byte ngoài khung mặt')
test('nền hỏng: có warning, không duyệt được')
test('vẽ lại biểu cảm đã duyệt: approvedFiles vẫn trả bản cũ cho tới khi bản mới được duyệt')
test('duyệt với rev cũ → ConflictError')
```

- [ ] **Step 2:** Chạy `npx vitest run tests/styles.test.ts tests/characters.test.ts`. Expected: FAIL.
- [ ] **Step 3: Cài đặt.** Kết quả job ghi vào tài liệu bằng cách đọc rev mới nhất rồi thử lại khi xung đột, để không làm mất thao tác duyệt của chủ kênh.
- [ ] **Step 4:** Chạy lại. Expected: PASS.
- [ ] **Step 5: Commit** `feat: style selection and character services`.

---

### Task 7: HTTP API và CLI

**Files:**
- Create: `src/server/app.ts`, `src/server/main.ts`, `src/cli/main.ts`
- Test: `tests/app.test.ts`, `tests/cli.test.ts`

**Interfaces:**
- Consumes: mọi service ở trên
- Produces: `createApp(deps: { store; queue; styles; characters; client }): FastifyInstance` và các đường dẫn:

| Method, path | Việc |
|---|---|
| GET `/api/doctor`, GET `/api/jobs`, POST `/api/jobs/:id/retry` | tình trạng |
| GET `/api/styles`, POST `/api/styles`, POST `/api/styles/seed` | style thử |
| POST `/api/styles/:id/generate`, POST `/api/styles/:id/lock` | vẽ, khóa |
| GET, POST `/api/characters`; GET `/api/characters/:slug` | nhân vật |
| POST `/api/characters/:slug/options` · `/base` · `/face-box` · `/expressions/:name` · `/review` | theo `CharacterService` |
| GET `/media/*` | hình trong `data/` |

Kênh mặc định `lich-su-hai`, tự tạo khi khởi động. Mã lỗi: dữ liệu sai 400, không có 404, `ConflictError` 409, ComfyUI tắt 503. Body lỗi: `{ error: string }` tiếng Việt.

Lệnh CLI, in JSON ra stdout, lỗi ra stderr với exit code 1:

```
pup doctor | jobs
pup style list | seed | add --name --prompt [--ref <file>]... | generate <id|all> | lock <id> --palette a,b,c --line <mô tả> --ratio <mô tả>
pup char list | show <slug> | create --name --desc | options <slug> [--note] [--count] | face-box <slug> x y w h | express <slug> <biểu cảm|all> [--note]
```

CLI **không có** lệnh duyệt hay chọn hình gốc: đó là việc của chủ kênh trên trang. `style lock` chỉ chạy khi chủ kênh đã nói chọn style nào.

- [ ] **Step 1: Viết test chưa đạt**

```ts
test('mỗi loại lỗi trả đúng mã 400/404/409/503 và có error tiếng Việt')
test('/media/..%2f..%2fpackage.json bị chặn')
test('request có Origin lạ hoặc Host lạ bị từ chối 403')        // chặn trang web khác gọi vào server cục bộ
test('CLI: create rồi show trả đúng nhân vật')
test('CLI khi server chưa chạy: "Chưa bật Paper Puppet. Chạy: npm run dev:server"')
test('CLI báo lệnh không tồn tại với "char approve"')
```

- [ ] **Step 2:** Chạy `npx vitest run tests/app.test.ts tests/cli.test.ts`. Expected: FAIL.
- [ ] **Step 3: Cài đặt.** `main.ts` thiếu `config.local.json` thì vẫn chạy, `/api/doctor` trả hướng dẫn tạo file. Dùng `parseArgs` của `node:util`.
- [ ] **Step 4:** Chạy lại. Expected: PASS.
- [ ] **Step 5: Commit** `feat: local api and agent cli`.

---

### Task 8: Trang duyệt

**Files:**
- Create: `index.html`, `vite.config.ts` (proxy `/api`, `/media` → 4310), `src/web/main.tsx`, `App.tsx`, `api.ts`, `StyleTab.tsx`, `CharacterTab.tsx`, `styles.css`
- Tham khảo bố cục: `.superpowers/brainstorm/1507-1798197447/content/review-editor-v2.html`, tab Nhân vật

**Interfaces:**
- Consumes: API ở Task 7
- Produces: `api.ts` có một hàm cho mỗi đường dẫn, ném `ApiError { status; message }`.

**Hành vi**
- Thanh trên: tên Paper Puppet, tab **Style** và **Nhân vật**, trạng thái ComfyUI (`Đã nối: <card>` hoặc `Mất kết nối, việc đang chờ: N`), số hình đang vẽ. Hỏi lại server mỗi 2 giây.
- **Style:** bảng, mỗi hàng một style, ba cột là ba nhân vật mẫu, nên so cùng nhân vật giữa các style được. Bấm hình để phóng to. Nút `Chọn style này` hiện câu `Nhắn Claude Code: "chốt style <tên>"`, vì việc khóa còn cần bảng màu và tỉ lệ do agent đọc từ hình.
- **Nhân vật:** danh sách bên trái; 4 phương án mới nhất, các lượt cũ gập lại; nút `Chọn làm hình gốc`; kéo khung chữ nhật trên hình gốc để đặt khung mặt; lưới biểu cảm, mỗi ô nhấp nháy miệng đóng/mở khi rê chuột, có `Duyệt` và `Trả lại` kèm ô nhận xét; hàng **Soi cạnh nhau** đặt nhân vật này với mọi nhân vật đã có biểu cảm được duyệt, cùng chiều cao, trên nền đổi được (kem, trắng, đậm).
- Asset có `warning` hiện nhãn cảnh báo; thiếu `cutoutFile` thì nút `Duyệt` bị khóa kèm lý do.
- 409: hiện `Dữ liệu vừa thay đổi, đã tải lại. Bạn thao tác lại giúp.` và giữ nguyên chữ đang gõ.

- [ ] **Step 1: Cài đặt** theo hành vi trên. `app.ts` phục vụ `dist/` khi có.
- [ ] **Step 2: Kiểm tra** `npm run typecheck` và `npm run build`. Expected: không lỗi.
- [ ] **Step 3: Kiểm tra bằng tay** với `fakeComfy` (thêm script `dev:fake`: `tsx tests/runFake.ts`): tạo nhân vật, chọn hình gốc, kéo khung mặt, vẽ và duyệt biểu cảm, soi cạnh nhau; mở hai tab để tạo 409; tắt fake để thấy trạng thái mất kết nối. Chụp màn hình hai tab ở 1366x768.
- [ ] **Step 4: Commit** `feat: style and character review page`.

---

### Task 9: Hướng dẫn cho agent

**Files:**
- Create: `.claude/skills/paper-puppet-characters/SKILL.md`, `README.md`

- [ ] **Step 1: Viết SKILL.md.** `description`: dùng khi chủ kênh muốn chọn style, tạo hoặc sửa nhân vật của Paper Puppet. Nội dung: chạy `pup doctor` trước; tìm nhân vật cũ bằng `pup char list` trước khi tạo; chuyển nhận xét tiếng Việt thành `--note` tiếng Anh cụ thể; tự mở hình để xem và đề xuất khung mặt; trộn style bằng `style add` với tối đa 2 `--ref`; không tự duyệt thay chủ kênh; không sửa file trong `data/`; báo lỗi nguyên văn khi ComfyUI tắt.
- [ ] **Step 2: Viết README** cho chủ kênh: bật ComfyUI cho mạng nội bộ (Settings → Server-Config → Listen Address `0.0.0.0`, cổng 8000, chỉ cho phép mạng Private trong Windows Firewall), tạo `config.local.json`, lệnh chạy, và nhắc sao lưu thư mục `data/` vì nó không nằm trong git.
- [ ] **Step 3: Kiểm tra** mọi lệnh nêu trong hai file đều chạy được với `fakeComfy`.
- [ ] **Step 4: Commit** `docs: agent skill and setup guide`.

---

### Task 10: Chạy thật trên B580 (cần chủ kênh)

**Files:**
- Create: `docs/moc-1-ket-qua.md`, `workflows/voice-smoke.api.json`

- [ ] **Step 1: ✋ Chủ kênh** bật mạng nội bộ theo README và cho địa chỉ IP. Chạy `npm run pup -- doctor`. Nếu báo CPU: làm theo spec mục 3 (bản cài tay với PyTorch XPU), hỏi chủ kênh trước.
- [ ] **Step 2: ✋ Xin đồng ý cài** ba model ở Task 3 (tổng khoảng 12,5 GB) và node `ComfyUI-OmniVoice-TTS` cùng model bf16 (khoảng 2 GB). Chỉ cài những thứ được đồng ý. Expected: `doctor` trả `ok: true`.
- [ ] **Step 3: Đo.** Vẽ 1 hình `create` và 1 hình `edit-1ref`, mỗi loại chạy 3 lần. Ghi thời gian lần đầu, các lần sau, và VRAM vào `docs/moc-1-ket-qua.md`. Hết bộ nhớ thì thử lần lượt: khởi động ComfyUI với `--lowvram`, rồi bản nén nhỏ hơn. Quá 60 giây mỗi hình ở các lần sau: báo chủ kênh trước khi đi tiếp.
- [ ] **Step 4: Thử giọng.** Dựng workflow OmniVoice trong ComfyUI với `device: xpu`, `dtype: bf16`, xuất API JSON vào `workflows/voice-smoke.api.json`. Đọc câu: `Năm 938, quân Nam Hán kéo thuyền sang, và họ rất tự tin.` ✋ Chủ kênh nghe và nhận xét. Ghi kết quả kèm lưu ý giấy phép CC-BY-NC. Không chạy được thì ghi lỗi; việc này không chặn phần hình.
- [ ] **Step 5: Vẽ style.** `pup style seed`, `pup style generate all` (15 hình). ✋ Chủ kênh chọn hoặc trộn; lặp tới khi chốt, rồi `pup style lock`.
- [ ] **Step 6: Vẽ 3 nhân vật** với 4 biểu cảm `tinh-bo`, `venh-vao`, `so`, `tuc` (24 hình biểu cảm). ✋ Chủ kênh duyệt ở hàng Soi cạnh nhau.
- [ ] **Step 7: Chốt mốc.** Đạt khi cả 3 nhân vật đủ 4 biểu cảm được duyệt và chủ kênh xác nhận là đồng nhất. Không đạt: đơn giản hóa style và lặp lại Step 5; vẫn không đạt thì dừng và lập kế hoạch train LoRA. Ghi tỉ lệ hình bị trả lại.
- [ ] **Step 8:** Chạy song song `npm test`, `npm run typecheck`, `npm run build`. Expected: đạt cả ba. Commit `docs: milestone 1 results`.

## Ngoài phạm vi mốc này

Kịch bản, storyboard, nền và đạo cụ, giọng kể trong trang, timeline, xuất MP4, ghim cho AI, nhiều tư thế cho một nhân vật. Chúng thuộc mốc 2-5.
