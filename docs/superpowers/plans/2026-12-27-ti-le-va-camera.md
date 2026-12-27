# Tỉ lệ và camera Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Người, đạo cụ có cỡ thật; mỗi cảnh có cỡ cảnh và camera; camera chạy theo được người đang chạy.

**Architecture:** Tọa độ khối là tọa độ của cảnh toàn (`framed: true`, người lớn cao 0,5). Khối track `camera` giữ `shot`; `src/shared/camera.ts` tính khung nhìn ở giây `t`, `draw.ts` áp phép biến hình trong `drawScene`. Cảnh cũ không có `framed` vẽ y như trước tới khi dựng lại.

**Tech Stack:** Như hiện tại, không thêm thư viện.

**Spec:** `docs/superpowers/specs/2026-12-27-ti-le-va-camera-design.md`

## Global Constraints
- Người lớn 0,5; chân ở 0,95; `trung` phóng 1,44; `can` tối đa 3; `size` từ 0,03 tới 4; trẻ em 0,55; đạo cụ lạ 0,44.
- Mặc định `yen`; 1-2 người là `trung`, 0 hoặc từ 3 người là `toan`.
- `drawFrame` thuần theo `t`. API mới có MCP trong cùng lần làm. Luật trong `AGENTS.md` áp dụng.

## Review Focus
1. Hình đã kéo tay ở tập cũ: dựng lại vẫn đúng chỗ, kể cả sau khi hoàn tác (Task 3).
2. Người trong `shot.who` bị bỏ khỏi cảnh hoặc xóa khỏi timeline: camera về khung thường, không lỗi (Task 2, 4).
3. Câu của `goAt` chuyển sang cảnh khác hoặc bị xóa: đi từ đầu cảnh (Task 4).
4. Nhân vật mờ dần khi camera đang phóng: không bị cắt mất hay lệch chỗ (Task 2).
5. Người rất to hoặc rất nhỏ: vẫn nằm trong khung (Task 2).

## Tasks
### Task 1: Cỡ thật
**Files:** Create `src/shared/size.ts`, `tests/size.test.ts`; Modify `schema.ts`, `characters.ts`, `library.ts`, `app.ts`, `episodeTools.ts` hoặc `paperTools.ts`, `tests/mcpOwner.test.ts`
**Produces:** `sizeOfCharacter(c: Character): number`, `sizeOfProp(name: string, item?: LibraryItem): number`; `setSize(..., size, by: 'owner' | 'agent')`; `POST /api/characters/:slug/size`, `POST /api/library/:kind/:slug/size`; công cụ `set_size`
- [ ] Test: trẻ em 0,55; "Gà" 0,25; ngựa 1,1; tên lạ 0,44; đặt tay thắng đoán; agent không đè cỡ chủ kênh đã đặt; ngoài 0,03-4 báo lỗi
- [ ] Viết code, chạy test, commit

### Task 2: Camera trong phần vẽ
**Files:** Create `src/shared/camera.ts`, `tests/camera.test.ts`; Modify `timeline.ts` (shared), `draw.ts`, `sprite.ts`
**Produces:** `ShotSchema`, `Clip.shot`, `Clip.to`, `Clip.path`, `TimelineScene.framed`; `cameraAt(scene, input, t): View` với `View = { x, y, zoom }`; `pathAt(clip, t): { dx, dy, rotate }`
- [ ] Test: `trung` cho người lớn ra đúng khung cũ; `can` thấy đầu và ngực; không lộ mép nền; bám theo người; trẻ thấp hơn mẹ ở cả hai khung; vẽ hai lần giống nhau; mờ dần khi đang phóng
- [ ] Viết code, chạy test, commit

### Task 3: Dựng nháp và tập cũ
**Files:** Modify `src/server/timeline.ts`, `services.ts`, `tests/timeline.test.ts`
- [ ] Test: nháp có khối camera, nền đứng yên, cỡ theo `size`; đổi cỡ thì `stale`; kéo tay ở cảnh cũ giữ nguyên khung vẽ sau khi dựng lại và hoàn tác; short giữ camera và `path`
- [ ] Viết code, chạy test, commit

### Task 4: Storyboard
**Files:** Modify `episode.ts`, `storyboard.ts`, `drafts.ts`, `StoryboardStep.tsx`, tests
**Produces:** `Scene.shot?: { size, move?, who? }`, `SceneActor.go?`, `SceneActor.goAt?`
- [ ] Test: `who` không có trong cảnh, `theo` không có ai, `goAt` ngoài cảnh đều báo lỗi; chuyển câu thì `goAt` đi theo hoặc bị bỏ
- [ ] Viết code, chạy test, commit

### Task 5: Nền hai tờ
**Files:** Create `src/server/backdrops.ts`, `tests/backdrops.test.ts`; Modify `scene.ts`, `paper.ts`, `frames.ts`, `draw.ts`
**Produces:** `BackdropService.files(item, wait): Promise<{ far: string; near?: string } | undefined>`; khóa hình `bg:<tên>#xa`, `bg:<tên>#gan`
- [ ] Test: chồng hai tờ ra đúng nền cũ; tờ xa trôi ít hơn; nền có sẵn dùng một tờ; hình đã duyệt không đổi
- [ ] Viết code, chạy test, commit

### Task 6: Trang
**Files:** Modify `Stage.tsx`, `Timeline.tsx`, `Inspector.tsx`, `VideoTab.tsx`, `player.ts`, `edits.ts`, `CharacterTab.tsx`, `LibraryTab.tsx`, css
- [ ] Test `edits`: thêm, cắt đôi khối camera. Xem thật trên trình duyệt: kéo hình ở cận cảnh, khung đầu và cuối, thanh cỡ
- [ ] Viết code, commit

### Task 7: Skill, tài liệu, chạy thử
- [ ] Sửa 4 skill, `VIDEO_INSTRUCTIONS`, `AGENTS.md`
- [ ] Test, typecheck, build; đo giờ vẽ một khung; dựng 6 cảnh Thánh Gióng trên bản sao, so trước và sau
