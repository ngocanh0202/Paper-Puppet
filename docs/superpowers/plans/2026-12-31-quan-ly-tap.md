# Tab Tập phim Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Một tab thấy hết các tập (bìa, tên, độ dài, đang ở đâu), mở, đổi tên, đưa vào thùng rác, lấy lại và xóa hẳn mà không làm hỏng gì khác.

**Architecture:** `Store` có phép dời nguyên thư mục một tập và chặn ghi vào tập đã dời. `TrashService` lo thùng rác và hỏi các phần chạy nền xem có đang bận với tập đó không. `StudioService` gom số liệu cho thẻ, nhớ theo dấu thời gian của file. Trang và MCP đều gọi cùng API.

**Tech Stack:** TypeScript, Zod, Fastify, React, vitest, WinUI 3 (C#).

**Spec:** `docs/superpowers/specs/2026-12-31-quan-ly-tap-design.md`

## Global Constraints

- Chỉ server ghi vào `data/`. Server chỉ nghe ở 127.0.0.1.
- Đổi tên, xóa, lấy lại, xóa hẳn: `OWNER_ONLY`, không gắn `AUTO`.
- Đường dẫn mới có công cụ MCP và được gọi trong `tests/mcpOwner.test.ts` cùng commit.
- Tên trong code tiếng Anh; chữ cho người dùng tiếng Việt, nói rõ làm gì tiếp. Màu chỉ ở `theme.css`.
- Test chạy qua `npm test -- tests/x.test.ts`, viết trước, thấy đỏ rồi mới viết code.
- Thử giao diện bằng `PAPER_PUPPET_DATA` tạm và cổng khác 4310.

## Review Focus

- Một lần ghi đang dở đúng lúc tập bị dời: không được mất tập, không được để lại thư mục rỗng ở `episodes/`.
- Tập có một file JSON hỏng: tab vẫn mở, các tập khác vẫn hiện, và tập hỏng vẫn xóa được.
- Windows giữ file trong tập: báo lỗi rõ, tập còn nguyên và vẫn ghi được.
- Xóa hẳn rồi tạo tập mới cùng tên: tập mới ghi được bình thường.
- Đổi tên thành chuỗi trống hoặc chỉ có dấu cách: từ chối.

---

### Task 1: Store dời được một tập và chặn ghi trễ

**Files:** Modify `src/server/store.ts`; Test `tests/store.test.ts`

**Interfaces — Produces:**
- `Store.moveEpisode(slug: string, to: 'trash' | 'episodes'): Promise<void>`: dời giữa `episodes/<slug>` và `trash/<slug>`.
- `Store.reopen(slug: string): void`: tên này được dùng lại (tạo tập mới).
- `Store.dropTrash(slug: string): Promise<void>`, `Store.sweepTrash(): Promise<void>`.
- Ghi vào `episodes/<slug>/…` khi tập đã dời thì ném `NotFoundError('Tập này đã bị xóa…')`.

- [ ] **Step 1: Viết test đỏ**: (a) dời đi rồi `write`, `saveMedia` vào tập đó đều bị từ chối và `episodes/<slug>` không mọc lại; (b) 20 lần `write` gọi cùng lúc với `moveEpisode`: xong hết thì `episodes/<slug>` không còn, `trash/<slug>` đọc được; (c) dời về thì ghi lại được; (d) mở `Store` mới trên cùng thư mục, tập trong thùng rác vẫn bị chặn ghi; (e) đích đã có thì từ chối, hai thư mục còn nguyên; (f) `dropTrash` xóa hẳn, `sweepTrash` dọn thư mục `trash/.xoa-*` còn sót; (g) rename lỗi EPERM mãi thì tập còn nguyên và ghi được.
- [ ] **Step 2: Chạy**: `npm test -- tests/store.test.ts`, chờ FAIL "moveEpisode is not a function".
- [ ] **Step 3: Viết code.** Trước khi dời: đánh dấu tập là đóng, chờ mọi lần ghi đang chạy của tập xong, rồi `rename` (thử lại khi EPERM, EACCES, EBUSY; không bao giờ `rm` nguồn). Lỗi thì mở lại và ném `InvalidError('Có file của tập đang được mở…')`. `dropTrash` đổi tên thành `trash/.xoa-<slug>-<uuid>` rồi mới `rm`.
- [ ] **Step 4: Chạy lại**, chờ PASS.
- [ ] **Step 5: Commit** `feat: an episode folder can move to the trash and back`

### Task 2: Thùng rác, đổi tên, và mọi chỗ dính tới

**Files:** Create `src/server/trash.ts`, `tests/trash.test.ts`; Modify `src/server/episodes.ts`, `render.ts`, `tts.ts`, `transfer/service.ts`, `transfer/match.ts`, `backup.ts`, `services.ts`, `episodeRoutes.ts`, `src/mcp/ownerTools.ts`, `tests/mcpOwner.test.ts`, `tests/mcp.test.ts`

**Interfaces — Produces:**
- `RenderService.busyWith(slug): boolean`, `TtsQueue.busyWith(slug): boolean`, `TransferService.busyWith(slug): boolean`.
- `EpisodeService.rename(slug, title, rev): Promise<Episode>`, `EpisodeService.taken(): Promise<string[]>` (tên thư mục ở cả `episodes` và `trash`).
- `TrashService.trash(slug)`, `restore(slug)`, `remove(slug)`, `list(): Promise<TrashCard[]>`; `TrashCard { slug, title, at?: string, recorded: number, renders: number, bytes: number }`.
- `POST /api/episodes/:slug/rename {title, rev}`, `POST /api/episodes/:slug/trash`, `POST /api/trash/:slug/restore`, `POST /api/trash/:slug/delete`.
- MCP: `rename_episode`, `trash_episode`, `restore_episode`, `delete_episode`.

- [ ] **Step 1: Viết test đỏ**: xóa thì mất khỏi `episodes.list()`, lấy lại thì lời, cảnh, giọng giống hệt; đang xuất, đang đọc giọng, đang chia sẻ thì từ chối kèm đúng tên việc và tập còn nguyên; tạo tập cùng tên khi bản cũ ở thùng rác thì ra `bach-dang-2`, lấy lại bản cũ được; nhận tập cũng tránh tên đó; `remove` từ chối tập chưa vào thùng rác; `recorded` chỉ đếm câu có bản thu tay; nhân vật, nền, tiếng không đổi file nào; sao lưu có thùng rác nhưng bỏ `trash/*/renders/`; tập có `script.json` hỏng vẫn xóa và lấy lại được; đổi tên trống bị từ chối, `rev` cũ nhận 409; agent không có `ownerSaid` nhận 403 cả khi tập đang tự động.
- [ ] **Step 2: Chạy** `npm test -- tests/trash.test.ts tests/mcpOwner.test.ts`, chờ FAIL.
- [ ] **Step 3: Viết code.** `services.start()` gọi `store.sweepTrash()`.
- [ ] **Step 4: Chạy lại** cùng `tests/backup.test.ts tests/transferClash.test.ts tests/mcp.test.ts`, chờ PASS.
- [ ] **Step 5: Commit** `feat: rename, trash, restore and delete an episode`

### Task 3: Số liệu cho thẻ

**Files:** Create `src/shared/studio.ts`, `src/server/studio.ts`, `tests/studio.test.ts`; Modify `services.ts`, `episodeRoutes.ts`, `src/mcp/episodeTools.ts`, `tests/mcpOwner.test.ts`

**Interfaces — Produces:**
- `EpisodeCard { slug, rev, title, name, seconds: number | null, estimated: boolean, stage: string, built: boolean, shorts: number, image?: string, changedAt: string, broken?: string }`; `title` là tên tập, `name` là tiêu đề video nếu có.
- `StudioService.view(): Promise<{ episodes: EpisodeCard[]; trash: TrashCard[] }>`, `GET /api/studio`; `list_episodes` gọi đường này.

- [ ] **Step 1: Viết test đỏ**: `stage` đi đúng thứ tự trong spec qua từng bước của kit; chưa dựng thì `seconds` là số ước tính của lời; đã dựng nhưng thiếu giọng thì `estimated: true`; đủ giọng thì khớp `totalSeconds`; có bìa đã chọn thì `image` trỏ tới bìa, đổi chữ trên bìa thì địa chỉ đổi; một tập hỏng file thì thẻ có `broken` và tập khác vẫn đủ; tập sửa sau đứng trước; gọi hai lần không đổi gì thì lần hai không đọc lại lời.
- [ ] **Step 2: Chạy** `npm test -- tests/studio.test.ts`, chờ FAIL.
- [ ] **Step 3: Viết code.** Nhớ thẻ theo `mtimeMs` của các file JSON trong tập và của thư mục `renders`.
- [ ] **Step 4: Chạy lại**, chờ PASS.
- [ ] **Step 5: Commit** `feat: one call gives every episode with cover, length and stage`

### Task 4: Tab trên trang và cột trái của app

**Files:** Create `src/web/studio/StudioTab.tsx`, `src/web/studio/studio.css`; Modify `src/web/shell.ts`, `App.tsx`, `api.ts`, `script/ScriptTab.tsx`, `desktop/Core/PageMessage.cs`, `desktop/PaperPuppet/MainWindow.xaml.cs`; Test `tests/shell.test.ts`, `desktop/Core.Tests/ShellTests.cs`

**Interfaces — Consumes:** API của Task 2, 3. **Produces:** tab `studio` đứng đầu `TABS`, phím Ctrl+1 tới Ctrl+6.

- [ ] **Step 1: Viết test đỏ**: `readShellMessage({type:'go',tab:'studio'})` nhận; `TABS` của trang và `PageMessage.Tabs` trong file C# giống nhau và cùng thứ tự.
- [ ] **Step 2: Chạy** `npm test -- tests/shell.test.ts`, chờ FAIL.
- [ ] **Step 3: Viết code.** Mở tập là ghi `paper-puppet-episode` rồi `go(...)`. Xóa hỏi lại một câu ngay trên thẻ; xóa hẳn nói rõ mất bao nhiêu câu đã thu, video, dung lượng, và file đã lưu ra ngoài vẫn còn. Hình bìa lỗi thì về khung giấy trống.
- [ ] **Step 4: Chạy** test, `npm run typecheck`, `npm run build`, `npm run test:app`.
- [ ] **Step 5: Mở trình duyệt thật** trên bản chép dữ liệu: sáng, tối, cửa sổ hẹp, xóa, lấy lại, đổi tên, mở.
- [ ] **Step 6: Commit** `feat: an Episodes tab to see and manage every episode`

### Task 5: Tài liệu

- [ ] **Step 1:** Cập nhật `AGENTS.md` (bảng đọc trước, mục Tập phim), hướng dẫn trong `src/mcp/server.ts`.
- [ ] **Step 2:** `npm test`, `npm run typecheck`, `npm run build` đều đạt.
- [ ] **Step 3: Commit** `docs: the Episodes tab and the trash`
