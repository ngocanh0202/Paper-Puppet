# Chia sẻ trọn một tập Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gửi nguyên một tập sang máy khác bằng link (cùng wifi, Cloudflare, ngrok) hoặc bằng file, nhận về mà không đè gì.

**Architecture:** Một gói zip `.paperpuppet` dùng chung cho mọi đường gửi. Một bộ đi qua mọi chỗ nhắc tên (`names.ts`) vừa dùng để gom, vừa để đổi tên lúc nhận, nên hai việc không thể lệch nhau. Link chạy trên một server HTTP riêng, chỉ đọc.

**Tech Stack:** Node 22, Fastify, Zod 4, yazl/yauzl, React 19, vitest.

**Spec:** `docs/superpowers/specs/2026-12-31-chia-se-tap-design.md`

## Global Constraints
- Chỉ server ghi vào `data/`; không ghi đè hay xóa hình có sẵn; nhận hỏng thì chỉ gỡ thứ lượt đó vừa tạo.
- Server chính chỉ nghe `127.0.0.1`. Server chia sẻ: cổng 4320 trở lên, link có mã 128 bit, chỉ đọc.
- Bỏ khỏi gói: `turned/ puppet/ sheets/ gait/ fire/`, `auto.json`, `said`, `folder`, `savedTo`, `saveError`.
- Mọi đường dẫn `/api/` có công cụ MCP và được gọi trong `tests/mcpOwner.test.ts`.
- Lỗi và chữ cho người dùng bằng tiếng Việt; màu chỉ ở `theme.css`.
- Commit và push bằng `ngocanh0202`, nhánh `feat/share-episode`. Không đẩy tag.

## Review Focus
- Nhận lại đúng tập đó lần hai: thêm tập " (2)", không nhân đôi nhân vật, nền, tiếng.
- Bên nhận sửa tên hay cỡ nhân vật rồi mới nhận tập sau: thêm bản mới, bản đã sửa giữ nguyên.
- Đứt mạng giữa chừng rồi có lại: tải tiếp; máy gửi đã dừng thì báo rõ thay vì treo.
- Tập còn dang dở (chưa có timeline, giọng hay hình): vẫn gửi và nhận được.
- Tên người dùng Windows, tên tập có dấu cách và dấu tiếng Việt: đường dẫn và tên file vẫn đúng.

---

### Task 1: Nền cho việc nhận
**Files:** Modify `src/server/store.ts`, `profile.ts`, `script.ts`, `research.ts`, `styles.ts`, `app.ts`, `src/shared/episode.ts`. Test `tests/store.test.ts`, `tests/host.test.ts`, `tests/styles.test.ts`.

**Produces:**
- `Store.create<T extends {rev:number}>(rel, value: T): Promise<T>` giữ nguyên `rev`, đã có file thì `ConflictError`.
- `Store.place(rel, from: string): Promise<string>` chép file từ ngoài vào, đã có thì lỗi `EEXIST`.
- `EpisodeSchema.made?: { host: Host | null; secondsPerWord: number; pauseSeconds: number }`; `ProfileService.of(episode): Promise<Profile>`.
- `StyleService.locked(channel): Promise<StyleSet[]>`, `StyleService.use(channel, version, rev): Promise<Channel>`.
- `POST /api/styles/versions/:version/use {rev}`; `GET /api/styles` thêm `versions`, `rev`.

- [ ] Test: `create` giữ `rev: 7`, có dấu niêm, gọi lần hai bị từ chối; `place` không đè.
- [ ] Test: tập có `made` thì `script.get` trả `host`, `pauseSeconds` theo `made`, dù hồ sơ kênh khác.
- [ ] Test: khóa hai style, `use(1)` đổi `active` về 1, không tạo phiên bản; `rev` cũ bị 409; phiên bản không có bị 404.
- [ ] Chạy thấy đỏ, viết code, chạy thấy xanh, commit.

### Task 2: Gom và đổi tên
**Files:** Create `src/server/transfer/names.ts`. Test `tests/transferNames.test.ts`.

**Produces:** `interface Names { character, background, prop, sound, turn, gesture: (x: string) => string }`, và các hàm thuần `mapScript`, `mapBoard`, `mapTimeline` (kể cả `undo`, `redo`, nhạc), `mapPublish`, `mapRender`, `mapEpisode`, mỗi hàm `(doc, Names) => doc` không sửa bản gốc.

Chỗ dễ sót: id của khối tự dựng có chứa tên (`<cảnh>.<hàng>.<tên>`), nằm ở `clips[].id`, `removed`, và khóa `parts` của ảnh bìa; `who`, `foe` có thể là người hoặc đạo cụ.

- [ ] Test: đổi tên mọi loại trong một tập có đủ `fx`, `cuts`, `on`, nhạc, hoàn tác, ảnh bìa; sau đó không còn chuỗi nào chứa tên cũ, và dựng nháp lại không sinh khối trùng.
- [ ] Test: hàm đồng nhất thì ra đúng bản gốc.
- [ ] Đỏ, code, xanh, commit.

### Task 3: Đóng gói
**Files:** Create `src/server/transfer/format.ts`, `pack.ts`. Test `tests/transferPack.test.ts`.

**Produces:** `packEpisode(services, slug, { renders, to }): Promise<{ file, bytes, manifest }>`, `measure(services, slug): Promise<{ bytes, renders: { count, bytes } }>`, `ManifestSchema` (`format: 1`).

- [ ] Test: gói có đủ tài liệu, hình, tiếng tập dùng; không có nhân vật tập khác, `auto.json`, `said`, `savedTo`, thư mục dẫn xuất.
- [ ] Test: tập chỉ mới có tư liệu vẫn gói được; tắt `renders` thì không có MP4.
- [ ] Đỏ, code, xanh, commit.

### Task 4: Mở gói và nhận
**Files:** Create `src/server/transfer/unpack.ts`, `receive.ts`. Modify `timeline.ts`, `render.ts`, `storyboard.ts`, `shorts.ts`, `storyReview.ts` (đưa hàm băm ra ngoài, thêm `settle`). Test `tests/transfer.test.ts`.

**Produces:** `openPackage(file, dir): Promise<Opened>`, `planReceive(services, opened): Promise<Plan>`, `receive(services, opened): Promise<{ slug }>`; `Plan { title, reused: string[], added: string[], notes: string[], style?: number }`.

- [ ] Test hai máy: khung hình giống từng pixel, đã duyệt vẫn là đã duyệt, timeline và bản xuất vẫn là mới.
- [ ] Test từng dòng bảng "Khi trùng"; nhận hai lần; tập còn dang dở.
- [ ] Test gói hỏng: sửa một byte, thiếu file, `..`, đuôi lạ, định dạng 2, nhắc tới file không có; kho không đổi.
- [ ] Test ghi hỏng giữa chừng: kho về như trước.
- [ ] Đỏ, code, xanh, commit.

### Task 5: Server chia sẻ và tải về
**Files:** Create `src/server/transfer/host.ts`, `fetch.ts`. Test `tests/transferLink.test.ts`.

**Produces:** `ShareHost.open(file, info, { lan, port? })`, `.links()`, `.progress()`, `.close()`; `download(link, dir, onProgress, signal): Promise<string>`.

- [ ] Test: tải đúng từng byte; ngắt giữa chừng thì tải tiếp bằng Range; sai mã, đường lạ, POST đều 404; máy gửi đã dừng thì báo rõ.
- [ ] Test: `http` tới địa chỉ công cộng, link không đúng dạng bị từ chối.
- [ ] Đỏ, code, xanh, commit.

### Task 6: Cloudflare và ngrok
**Files:** Create `src/server/transfer/tunnel.ts`, `tools.ts`. Modify `.gitignore`. Test `tests/transferTunnel.test.ts` với `tests/fakeTunnel.mjs`.

**Produces:** `Tunnel.open(kind, port, token?): Promise<string>`, `.close()`; `Tools.view()`, `.install(kind)`, `.setToken(token | null)`.

- [ ] Test: đọc được link từ chương trình giả; chương trình chết thì báo lý do; đóng thì tiến trình tắt; token không nằm trong tham số lệnh hay kết quả API; mã SHA-256 sai thì không giữ file.
- [ ] Đỏ, code, xanh, commit.

### Task 7: API, MCP
**Files:** Create `src/server/transfer/service.ts`, `src/server/transferRoutes.ts`, `src/shared/transfer.ts`, `src/mcp/transferTools.ts`. Modify `services.ts`, `app.ts`, `settingsRoutes.ts`, `ownerTools.ts`, `server.ts`. Test `tests/transferApi.test.ts`, `tests/mcpOwner.test.ts`.

| Đường dẫn | Công cụ |
|---|---|
| `GET /api/transfer` | `get_transfer` (chỉ đọc) |
| `GET /api/episodes/:slug/transfer` | `measure_episode` (chỉ đọc) |
| `POST /api/transfer/share`, `/stop` | `share_episode`, `stop_sharing` |
| `POST /api/transfer/export` | `export_episode` |
| `POST /api/transfer/fetch`, `/upload` | `open_shared_episode` (`link` hoặc `path`) |
| `POST /api/transfer/receive`, `/discard` | `receive_episode`, `discard_shared_episode` |
| `POST /api/transfer/tools/:name`, `/ngrok-token` | `install_tunnel`, `set_ngrok_token` |
| `POST /api/styles/versions/:version/use` | `use_style_version` |

Mọi `POST` là `OWNER_ONLY`.

- [ ] Test vòng đời qua API: chia sẻ, tải, xem trước, nhận, dừng; gửi file lên theo dòng; agent không có lời chủ kênh bị 403.
- [ ] Đỏ, code, xanh, commit.

### Task 8: Trang
**Files:** Create `src/web/script/Share.tsx`, `Receive.tsx`, `share.css`. Modify `api.ts`, `ScriptTab.tsx`, `StyleTab.tsx`, `SettingsTab.tsx` nếu cần.

- [ ] Bảng Chia sẻ tập, bảng Nhận tập phim (dán link, chọn file, kéo thả), nút Dùng style này cho kênh ở bảng nhận và tab Style.
- [ ] Mở hai server trên hai thư mục tạm, gửi và nhận thật bằng trình duyệt, xem cả nền sáng và tối.
- [ ] Commit.

### Task 9: Tài liệu và rà lại
- [ ] `AGENTS.md` (bảng đọc, cấu trúc, luật 6), `README.md`, SKILL.md nào nhắc tới gửi tập.
- [ ] Người rà độc lập đọc cả nhánh; sửa những gì đúng.
- [ ] `npm test`, `npm run typecheck`, `npm run build`; push nhánh.
