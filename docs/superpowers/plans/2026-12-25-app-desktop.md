# App Paper Puppet cho Windows: kế hoạch

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** App Windows bấm là chạy, đủ tool và MCP, sáng/tối, bố cục và chuyển động kiểu desktop, GitHub Actions tự build bộ cài.

**Architecture:** Vỏ WinUI 3 (`desktop/`) bật server Node hiện có bằng Node đi kèm, hiện trang React trong WebView2. Server giữ cấu hình; trang và MCP đi qua API; vỏ hỏi `/api/status` để hiện trạng thái, hỏi khi đóng và báo thông báo.

**Tech Stack:** .NET 10, Windows App SDK 2.7.2 (WinUI, Foundation, Runtime), WebView2, xunit.v3 4.0.4, Node 26.15.1 đi kèm, yazl 3.3.1, yauzl 3.4.0, Inno Setup 6.

**Spec:** `docs/superpowers/specs/2026-12-25-desktop-app-design.md`

Đã thử trước khi viết kế hoạch: WinUI 3 build và chạy được chỉ bằng `dotnet publish`; phải có `EnableMsixTooling=true`, thiếu nó thì app tắt ngay lúc mở.

## Global Constraints

- Mọi luật trong `AGENTS.md`. Đường dẫn `/api/` mới phải có công cụ MCP và được gọi trong `tests/mcpOwner.test.ts`, cùng commit.
- Server chỉ nghe `127.0.0.1:4310`, chặn Host và Origin lạ như cũ. App không tự đổi cổng, không tắt chương trình không phải của nó.
- `npm start` vẫn chạy như cũ, vẫn đọc `config.local.json` và `data/`.
- App không tự chép, dời, xóa dữ liệu. Không ghi gì vào thư mục cài đặt.
- Không gọi cổng 4310 thật, không đụng `data/`, `~/.codex`, `~/.claude.json`, `~/.config/opencode` thật khi thử.
- Chuyển động: chỉ `transform` và `opacity` (màu khi đổi giao diện), 100-320 ms, tắt hết khi `prefers-reduced-motion`.
- Chữ đạt 4,5:1; viền điều khiển đang chọn và màu trạng thái 3:1.

## Review Focus

1. Thư mục dữ liệu nằm ở ổ rời đang rút: app phải báo, không được tạo kho trống mới (Task 1, 6).
2. Tên người dùng có dấu cách hoặc dấu tiếng Việt trong đường dẫn: bật server, sao lưu, nối agent vẫn đúng (Task 1, 2, 3, 6).
3. File cấu hình của agent có chú thích hoặc đã có MCP khác: không mất gì của họ (Task 3).
4. Bấm `Ctrl+Enter` liên tiếp hoặc khi duyệt bị từ chối: không duyệt nhầm ý chưa đọc (Task 5).
5. Sao lưu trong lúc agent đang ghi: file zip vẫn đọc lại được trọn vẹn (Task 2).

## Tasks

### Task 1: Cấu hình do server giữ

**Files:** Create `src/server/settings.ts`, `src/server/settingsRoutes.ts`, `src/shared/settings.ts`, `tests/settings.test.ts`. Modify `main.ts`, `services.ts`, `app.ts`, `store.ts` (file chưa có `rev` tính là 0), `comfy/client.ts`, `tts.ts` (đổi địa chỉ khi đang chạy), `src/mcp/ownerTools.ts`, `tests/kit.ts`, `tests/mcpOwner.test.ts`.

**Interfaces (Produces):**
- `SettingsSchema`: `{ rev, theme: 'system'|'light'|'dark', comfyUrl, voiceUrl, dataDir?, resultsDir?, backupDir?, lastBackup? }`.
- `class SettingsService { get(): Settings; view(): SettingsView; change(patch, rev); moveData(dir, rev) }`; `openSettings({ file, app, dataDir?, defaults }): Promise<SettingsService>`.
- `checkDataDir(dir, appDir?): Promise<void>` ném `InvalidError`.
- `GET /api/settings`, `POST /api/settings` (OWNER_ONLY), `POST /api/settings/data-dir` (OWNER_ONLY), `GET /api/status` → `StatusView { app: 'paper-puppet', version, dataDir, comfy: string|null, drawing, failed, speaking, render: { title, progress }|null, lastRender: { id, title, seconds, state }|null }`.
- Mã thoát của server: `75` cần bật lại, `76` thư mục dữ liệu không dùng được, `77` cổng bận.
- Biến môi trường: `PAPER_PUPPET_HOME` (có là chạy trong app), `PAPER_PUPPET_DATA`.
- MCP: `get_settings`, `get_status`, `change_settings`, `use_data_folder`.

- [ ] Test: file viết tay chỉ có `comfyUrl` vẫn đọc được, sửa được và giữ khóa lạ; đổi `comfyUrl` thì `client.baseUrl` đổi ngay; `voiceUrl` ngoài mạng nhà bị từ chối; `rev` cũ nhận 409.
- [ ] Test `checkDataDir`: trống → được; có `channels/` hoặc `episodes/` → được; có file lạ → từ chối; nằm trong thư mục cài app → từ chối; đường dẫn tương đối → từ chối; đã lưu mà không còn → báo, không tạo mới.
- [ ] Test `moveData`: ngoài app thì từ chối và nói vì sao; đang vẽ, đọc giọng hoặc xuất thì từ chối; được thì lưu và gọi `restart` một lần, dữ liệu cũ còn nguyên.
- [ ] Viết code; trong app, stdin đóng thì dừng xuất, dừng hàng đợi, đóng server rồi thoát 0.
- [ ] `npm test`, commit.

### Task 2: Sao lưu

**Files:** Create `src/server/backup.ts`, `tests/backup.test.ts`. Modify `settingsRoutes.ts`, MCP, `package.json`.

**Interfaces:** `backup(store: Store, dataDir: string, toDir: string, now?: Date): Promise<{ file, files, bytes }>`; `POST /api/backup { folder? }` (OWNER_ONLY); MCP `back_up` có `ownerSaid`, không có `rev`.

- [ ] Test: giải nén ra giống từng byte, trừ `renders/` và `*.tmp`; tên có dấu tiếng Việt giữ đúng; JSON bị ghi liên tục trong lúc sao lưu vẫn hợp lệ; không ghi đè bản cũ cùng phút; thư mục đích nằm trong thư mục dữ liệu thì từ chối; hỏng giữa chừng không để lại file `.zip`.
- [ ] Viết: JSON đọc qua hàng đợi của `Store`; hình và tiếng đọc theo luồng; mở lại zip, so CRC32 từng mục rồi mới đổi tên từ `.part`.
- [ ] Commit.

### Task 3: Nối agent và đưa hướng dẫn qua MCP

**Files:** Create `src/server/agents.ts`, `tests/agents.test.ts`. Modify `settingsRoutes.ts`, MCP, `src/client/request.ts`, `src/web/api.ts`, `.claude/skills/*/SKILL.md`.

**Interfaces:** `class AgentLinks { list(): Promise<AgentView[]>; set(name: AgentName, connected: boolean): Promise<AgentView[]> }`, `AgentName = 'claude'|'codex'|'opencode'|'strata'`, `AgentView = { id, name, state: 'connected'|'other'|'off'|'missing', canConnect, command }`. `GET /api/agents`, `POST /api/agents/:name { connected }` (OWNER_ONLY), `GET /api/guides/:name`. MCP `list_agents`, `connect_agent`, `read_guide`.

Claude Code và Codex: gọi `claude mcp add|remove`, `codex mcp add|remove` của chính họ. opencode: thêm `mcp.servers.paper-puppet` vào `~/.config/opencode/opencode.json`; file có `mcp` kiểu cũ thì thêm ngay trong `mcp`; có chú thích hoặc chỉ có `.jsonc` thì đưa lệnh để chép. Trước khi đổi, chép file sang `<tên>.paper-puppet-<giờ>.bak`. Đổi xong đọc lại để kiểm tra.

- [ ] Test opencode: giữ MCP khác và mọi khóa; bỏ chỉ bỏ đúng mục của mình; có chú thích thì file không đổi một byte; kiểu cũ và kiểu mới.
- [ ] Test lệnh: chạy lệnh giả ghi lại tham số, đường dẫn có dấu cách và dấu tiếng Việt tới nguyên vẹn. Sau đó thử tay với `codex` và `claude` thật trên thư mục cấu hình tạm.
- [ ] Lời báo chưa chạy: `Paper Puppet chưa mở. Hãy mở app Paper Puppet, hoặc chạy npm start nếu dùng bản mã nguồn`.
- [ ] Commit.

### Task 4: Màu, chuyển động, icon

**Files:** Create `src/web/theme.css`, `src/web/motion.css`, `src/web/theme.ts`, `src/web/useArrivals.ts`, `assets/icon.svg`, `scripts/icon.mjs`, `desktop/PaperPuppet/Assets/app.ico`, `tests/theme.test.ts`. Modify mọi file CSS, `CharacterTab.tsx`, `index.html`.

- [ ] Test: không còn màu viết thẳng trong CSS/TSX ngoài `theme.css` và danh sách màu của hình (giấy, nền soi nhân vật, khung hình video); cả hai bảng có cùng tên biến; các cặp chữ/nền đạt 4,5:1; `useArrivals` chỉ báo mục xuất hiện sau lần đầu.
- [ ] Đổi màu thành biến, viết bảng sáng, đặt giao diện trước khi vẽ trang lần đầu để không nháy.
- [ ] Icon mẫu A từ SVG ra `.ico` 16, 20, 24, 32, 48, 64, 256 và favicon.
- [ ] Commit.

### Task 5: Bố cục desktop và màn Cài đặt

**Files:** Create `src/web/shell.ts`, `src/web/SettingsTab.tsx`, `src/web/settings.css`, `src/web/script/Review.tsx`, `src/web/script/review.ts`, `src/web/Splitter.tsx`, `src/web/ClipMenu.tsx`, `tests/review.test.ts`, `tests/shell.test.ts`. Modify `App.tsx`, `ScriptTab.tsx`, `BeatCard.tsx`, `StoryboardStep.tsx`, `ShortStep.tsx`, `VoiceStep.tsx`, `VideoTab.tsx`, `Timeline.tsx`, `LibraryTab.tsx`, CSS; `library.ts` + `app.ts` + MCP `add_library_image` để kéo hình có sẵn vào kho.

**Interfaces:**
- `<Review items: { id, title, note?, approved, stale }[] label empty>{(id) => ReactNode}</Review>`; nút duyệt mang `data-approve`; `nextAfter(items, id): string` trả về mục chưa duyệt kế tiếp, vòng lại từ đầu, hết thì đứng yên.
- Tin trang → vỏ: `{type:'ready'|'tab', tab}`, `{type:'theme', theme}`, `{type:'pick', id}`, `{type:'open', path}`, `{type:'reveal', file}`. Vỏ → trang: `{type:'go', tab}`, `{type:'picked', id, path|null}`.
- `POST /api/library/:kind/:slug/image` nhận PNG, JPEG, WebP; đạo cụ không có nền trong suốt và không phải nền `#FF00FF` thì báo như hình vẽ.

- [ ] Test `nextAfter`; `Ctrl+Enter` chỉ bấm nút `data-approve` đang bật và chỉ sang mục khác khi mục đó đã thành "đã duyệt"; bấm tiếp khi đang chờ thì bỏ qua.
- [ ] Test thêm hình: giữ hình cũ, chờ duyệt, từ chối file không phải hình.
- [ ] Viết các màn theo bảng trong spec; dưới 900 px cuộn như cũ.
- [ ] Mở Edge thật, chụp mọi màn ở hai giao diện và ba cỡ cửa sổ; chạy lại bài thử chỉnh timeline và thu giọng.
- [ ] Commit.

### Task 6: Vỏ WinUI 3

**Files:** `desktop/PaperPuppet/` (vỏ), `desktop/Core/` (phần không dính giao diện), `desktop/Core.Tests/`.

**Interfaces (Core):** `ServerHost` (bật, chờ sẵn sàng 30 giây, dừng bằng đóng stdin rồi mới tắt hẳn sau 15 giây, bật lại một lần khi chết), `StatusWatcher.Next(StatusView) → IReadOnlyList<Notice>`, `PageMessage.Parse(origin, json)`, `WindowMemory`, `ShellSettings.Read(home)`, `KillOnClose` (Job Object).

- [ ] Test Core với một server Node thật chạy trên thư mục tạm và cổng tạm: bật, dừng, mã 75, 76, 77, chết giữa chừng, quá giờ, đường dẫn có dấu; `StatusWatcher` chỉ báo một lần cho mỗi bản xuất; `PageMessage` bỏ tin từ địa chỉ khác.
- [ ] Viết vỏ: thanh tiêu đề, cột trái, màn chờ, hộp thoại lần đầu và lúc đóng, thông báo, một cửa sổ duy nhất, quyền micro, liên kết ngoài.
- [ ] Mở app thật trên dữ liệu tạm, chụp màn hình, thử từng tình huống trong mục Kiểm tra của spec.
- [ ] Commit.

### Task 7: Đóng gói, bộ cài, CI/CD

**Files:** Create `scripts/pack.mjs`, `desktop/installer.iss`, `desktop/THIRD-PARTY.md`, `scripts/smoke.mjs`, `.github/workflows/ci.yml`, `.github/workflows/release.yml`. Modify `package.json` (`tsx` sang `dependencies`, lệnh `app`), `.gitignore`.

- [ ] `npm run app` ra `.out/app/` chạy được trên máy không có Node; Node tải về phải khớp SHA-256.
- [ ] `smoke.mjs`: chạy bản đóng gói với dữ liệu tạm, `/api/status` trả lời, MCP đi kèm liệt kê đủ công cụ, xuất được một bản nháp ngắn.
- [ ] Đẩy nhánh, xem CI chạy thật tới khi xanh. Release chỉ thử bằng `workflow_dispatch`, tạo file để tải, không phát hành.
- [ ] Commit.

### Task 8: README, AGENTS.md, kiểm tra cuối

- [ ] README viết lại theo spec, có hình thật của app. `AGENTS.md` thêm `desktop/`, lệnh, cách ra phiên bản.
- [ ] Toàn bộ test, typecheck, build, test C#; review cả nhánh bằng một người đọc mới; sửa lỗi quan trọng có test.
- [ ] Gộp vào `main`, đẩy lên GitHub.
