# Dựng hình tự động Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tám kiểu lỗi dựng hình lặp lại được app tự lo hoặc sửa một lần.

**Architecture:** Bốn mục là phép tính thuần trong `src/shared` (khung dọc, camera, đè nhau, nhún). Tự cắt khung nằm trong bản nháp ở `src/server/timeline.ts`. Tránh nhau chạy sau khi dựng, ở `FrameService` vì cần hình. Hai công cụ MCP mới và một dạng sửa mới đi cùng đường API của chúng.

**Tech Stack:** TypeScript, Zod, Fastify, React, vitest, @napi-rs/canvas.

**Spec:** `docs/superpowers/specs/2026-12-31-dung-hinh-tu-dong-design.md`

## Global Constraints

- Test trước, chạy bằng `npm test -- tests/<file>`; không gọi thẳng vitest.
- Tên trong code tiếng Anh; chữ cho người dùng và lỗi bằng tiếng Việt.
- Đường API mới phải có công cụ MCP và được gọi trong `tests/mcpOwner.test.ts` cùng commit.
- Không đè chỗ chủ kênh khóa. Không đụng `data/` thật.
- SKILL.md không dài quá `LIMIT` trong `src/mcp/pages.ts`.
- Cảnh không có `framed` vẽ như trước.

## Review Focus

- Thu giọng thật dài gấp đôi ước tính: chỗ cắt tự động và cắt tay phải nằm đúng phần cũ của câu.
- Dựng lại timeline đã có sẵn khối camera thêm tay: không được thành cắt đôi, cắt ba.
- Khung dọc chỉ có đạo cụ, hoặc nhiều đạo cụ hơn người: không món nào ra ngoài khung.
- Dời chỗ mà hai khối cứ đẩy nhau qua lại: phải dừng, không lặp mãi, không ghi khi không đổi.
- `many` trúng khối chủ kênh khóa: từ chối cả lô, không ghi nửa chừng.

---

### Task 1: Đạo cụ khung dọc đứng trên đất

**Files:** Modify `src/shared/layout.ts` (`standOf`, `TALL_SPLIT`). Test `tests/tall.test.ts` (mới).

**Interfaces:** Produces: `standOf` không đổi chữ ký.

- [ ] **Step 1: Viết test đỏ** với `standOf` ở khung 360x640, hai người ở x 0.31 và 0.69:
  - đạo cụ 0.12 ở x 0.5, y 0.95 → `y` từ 0.8 tới 0.92, `x` gần 0.5.
  - đạo cụ cao 0.9 ở x 0.1 → `y` là 0.8, đỉnh `y - scale` không nhỏ hơn 0.12.
  - đạo cụ 0.08 ở x 0.85, y 0.4 (không ai gần) → `y` ≥ 0.8.
  - đạo cụ 0.12 ở x 0.35, y 0.75 (sát người thứ nhất) → `y` nhỏ hơn 0.8 và |x − x người đó| < 0.2.
  - ba đạo cụ rộng: cả ba nằm trong 0..1.
  - `tall: { y: 0.5 }` thắng; cảnh không `framed` vẫn `y` 0.33.
- [ ] **Step 2:** `npm test -- tests/tall.test.ts`. Expected: FAIL vì `y` là 0.33.
- [ ] **Step 3:** Viết hàm riêng `tallProp(clip, scene, input, shrink)` trong `layout.ts`: nội suy `x` theo chỗ người ở khung ngang và khung dọc, cỡ `min(want * shrink, TALL_TOP, bề ngang vừa)`, `y` theo bốn trường hợp trên.
- [ ] **Step 4:** Chạy lại cùng `tests/camera.test.ts tests/framing.test.ts`. Expected: PASS.
- [ ] **Step 5:** Commit `fix: props stand on the ground in vertical video`.

### Task 2: Món nhỏ đặt trên bàn

**Files:** Modify `src/shared/crowd.ts`. Test `tests/crowd.test.ts`.

- [ ] **Step 1: Test đỏ:** nền có `ban-thap`, đạo cụ "Đĩa trầu" 0.08 có đáy ở mặt bàn → `[]`; cũng đĩa đó có đáy ở chân bàn → có báo; đĩa trên đạo cụ "bàn" → `[]`; người đứng trước bàn → vẫn báo.
- [ ] **Step 2:** `npm test -- tests/crowd.test.ts`. Expected: FAIL ở hai ca đặt trên bàn.
- [ ] **Step 3:** `const rests = (small: Body, box: Box) => boolean`: là đạo cụ, hẹp hơn `box`, đáy trong khoảng từ mép trên tới nửa `box`. Bỏ qua trong `hitsAt` cho cả nền và đạo cụ.
- [ ] **Step 4:** Chạy lại. Expected: PASS.
- [ ] **Step 5:** Commit `fix: a small prop resting on furniture is not a clash`.

### Task 3: Cận cảnh người ngồi

**Files:** Modify `src/shared/camera.ts`, `src/shared/paper/stance.ts`. Test `tests/camera.test.ts`.

**Interfaces:** Produces `headShift(pose: StanceName, rig?: LegRig): { x: number; y: number }` trong `stance.ts`: đầu dời bao nhiêu phần chiều cao người so với lúc đứng, `x` dương là về phía đang nhìn, `y` dương là xuống.

- [ ] **Step 1: Test đỏ:** `can` vào người `ngoi` dưới đất: tâm nhìn thấp hơn lúc đứng từ 0.1 tới 0.35 lần cỡ người; `quy` cũng thấp hơn; `cui` lệch về phía đang nhìn; ngồi trên đồ vật (`on`) và `dung` thì y như trước.
- [ ] **Step 2:** `npm test -- tests/camera.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Hiện thực; con rối có `legs` trong `input.puppets` thì dùng khớp thật, không thì khớp điển hình.
- [ ] **Step 4:** Chạy lại. Expected: PASS. Vẽ một hình thật ở Task 9 để so.
- [ ] **Step 5:** Commit `fix: close-ups look at the head of a seated person`.

### Task 4: Đồ vật biết nói thì nhún

**Files:** Modify `src/shared/names.ts`, `src/shared/timeline.ts` (`arrange`). Test `tests/cuts.test.ts` hoặc `tests/voices.test.ts` (mới).

**Interfaces:** Produces `voices(prop: string, speaker: string): boolean` trong `names.ts`.

- [ ] **Step 1: Test đỏ:** `voices('Con gà trống','con-ga')`, `voices('Chim vàng anh','vang-anh')`, `voices('Khung cửi (2)','khung-cui')` là true; `voices('Cọc gỗ','con-ga')`, `voices('Bàn','ba')` là false. `arrange`: đạo cụ nhận `bob` đúng giờ câu; người đó có mặt là actor thì không; `effects` đã chỉnh tay thì giữ.
- [ ] **Step 2:** Chạy. Expected: FAIL.
- [ ] **Step 3:** Hiện thực, so theo cả từ, bỏ dấu, bỏ số đuôi.
- [ ] **Step 4:** Chạy lại cùng `tests/timeline.test.ts tests/watch.test.ts`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: a prop that speaks nods along with its lines`.

### Task 5: Cắt khung theo phần của câu và tự cắt

**Files:** Modify `src/shared/timeline.ts` (`anchor.part`, `arrange`), `src/shared/episode.ts` (`SceneCutSchema.part`), `src/server/storyboard.ts`, `src/server/timeline.ts` (`draftScene`, `merge`), `src/web/script/StoryboardStep.tsx`, `src/web/script/drafts.ts`. Create `src/server/autoCuts.ts`. Test `tests/autoCuts.test.ts`, `tests/cuts.test.ts`.

**Interfaces:** Produces `autoCuts(scene: Scene, lines: { lineId: string; speaker: string; seconds: number }[]): SceneCut[]`; `SceneCut.part?: number`. Khối cắt giữa câu có id `cat.<lineId>.part.<part>`.

- [ ] **Step 1: Test đỏ:** lời kể 7 giây → 2 đoạn: `part` 0.5 rồi trả khung ở câu sau; lời kể 4 giây, lời thoại 7 giây, cảnh `theo`, cảnh có `go`, có đòn, cảnh không người, câu đã có `part` → không cắt. Hai người thì hai lần cắt nhìn hai người khác nhau. Sau `build`, thu câu dài gấp đôi rồi `build` lại: khối cắt vẫn ở nửa câu. Khối camera thêm tay ở 60% câu → sau khi thu vẫn ở 60%, và cảnh đó không có khối tự cắt. `stillParts` của cảnh lời kể 7 giây hết báo.
- [ ] **Step 2:** Chạy. Expected: FAIL.
- [ ] **Step 3:** Hiện thực. `merge` dời khối camera `auto: false` bằng phép đổi giờ từng đoạn theo khối giọng cũ và mới.
- [ ] **Step 4:** Chạy lại cùng `tests/timeline.test.ts`, short, chuyển tập. Expected: PASS.
- [ ] **Step 5:** Commit `feat: long narration cuts to a closer view by itself, tied to the line`.

### Task 6: Sửa một lần cho nhiều cảnh

**Files:** Modify `src/shared/timeline.ts` (`ManyPatchSchema`, `expandMany`), `src/server/videoRoutes.ts`, `src/mcp/videoTools.ts`, `src/mcp/ownerTools.ts`. Test `tests/many.test.ts`, `tests/mcpOwner.test.ts`.

**Interfaces:** Produces `expandMany(timeline: Timeline, many: ManyPatch[]): ClipPatch[]`; thân `edit` là `{ patches?, many?, rev }`, cần ít nhất một.

- [ ] **Step 1: Test đỏ:** `set.place.x` đổi ở cả ba cảnh, `scale` giữ; `sceneIds` giới hạn; `ref` khác hoa thường vẫn trúng; `remove`; không trúng khối nào → 400; một khối bị khóa → cả lô không ghi.
- [ ] **Step 2:** Chạy. Expected: FAIL.
- [ ] **Step 3:** Hiện thực.
- [ ] **Step 4:** Chạy lại. Expected: PASS.
- [ ] **Step 5:** Commit `feat: one edit for the same prop or person across scenes`.

### Task 7: Tự tránh nhau

**Files:** Modify `src/shared/timeline.ts` (`nudge`, `TimelineView.moved`), `src/shared/crowd.ts` (`Crowd.clipId`), `src/server/timeline.ts` (`nudge()`, `merge`), `src/server/frames.ts` (`tidy()`), `src/server/videoRoutes.ts`, `src/mcp/videoTools.ts`, `src/web/api.ts`, `src/web/video/RenderPanel.tsx`. Test `tests/tidy.test.ts`, `tests/mcpOwner.test.ts`.

**Interfaces:** Produces `FrameService.tidy(slug, { all: boolean }): Promise<Moved[]>`, `Moved = { sceneId; who; from; to }`; `POST /api/episodes/:slug/timeline/tidy`; công cụ `tidy_timeline`.

- [ ] **Step 1: Test đỏ:** nền có vại rượu ngay chỗ người đứng → sau build người ở chỗ trống, `check` hết báo, `kept` và `locked` rỗng; đổi `position` ở storyboard rồi build → theo storyboard; khối khóa không dời; người không bước qua người khác; gọi lần hai không tăng `rev`; `undo` trả về chỗ cũ.
- [ ] **Step 2:** Chạy. Expected: FAIL.
- [ ] **Step 3:** Hiện thực: tối đa 6 vòng, mỗi vòng dời một khối mỗi cảnh, ghi một lần ở cuối.
- [ ] **Step 4:** Chạy lại. Expected: PASS.
- [ ] **Step 5:** Commit `feat: people and props move out of each other's way after a build`.

### Task 8: Xem mỗi khung hình một tấm

**Files:** Modify `src/server/moments.ts`, `src/server/videoRoutes.ts`, `src/mcp/server.ts` (cạnh `view_motion`). Test `tests/moments.test.ts`, `tests/mcpOwner.test.ts`.

**Interfaces:** Produces `MomentService.takes(slug, shortId?): Promise<Take[]>`, `Take = { number; scene; sceneId; at; seconds; shot; who? }`; `GET .../takes` (JSON), `GET .../takes/sheet?from=&count=&short=&width=` (PNG); công cụ `view_scenes`.

- [ ] **Step 1: Test đỏ:** số tấm bằng số cảnh cộng số lần cắt; `at` nằm trong đúng khung; tờ PNG có đúng số ô; `from` quá cuối → 400.
- [ ] **Step 2:** Chạy. Expected: FAIL.
- [ ] **Step 3:** Hiện thực, dùng chung phần ghép tờ với `strip`.
- [ ] **Step 4:** Chạy lại. Expected: PASS.
- [ ] **Step 5:** Commit `feat: view one picture per shot`.

### Task 9: Hướng dẫn, và nhìn hình thật

**Files:** Modify `AGENTS.md`, SKILL.md của `video`, `director`, `auto`, `script`; hướng dẫn trong `src/mcp/videoTools.ts`.

- [ ] **Step 1:** Cập nhật hướng dẫn theo công cụ mới, gọt chỗ khác để vừa `LIMIT`.
- [ ] **Step 2:** Chép dữ liệu thật ra thư mục tạm, chạy server ở cổng khác, dựng lại, xem khung dọc, cận cảnh người ngồi, tờ khung, nút trên trang.
- [ ] **Step 3:** `npm test`, `npm run typecheck`, `npm run build`. Expected: đạt cả ba.
- [ ] **Step 4:** Commit `docs: guides for automatic staging`.
