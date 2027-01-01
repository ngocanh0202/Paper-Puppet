# Gỡ vướng khi làm một tập: kế hoạch

> Làm lần lượt bằng superpowers:executing-plans, mỗi việc viết test trước, thấy đỏ, rồi mới viết code. Thiết kế: [spec](../specs/2027-01-01-go-vuong-khi-lam-tap-design.md).

**Ràng buộc chung:** đường dẫn mới có công cụ MCP và được gọi trong `tests/mcpOwner.test.ts`; việc trên trang có đường tương đương; không mạng thật trong test; chữ hiện ra là tiếng Việt.

## Việc 1: Một người nhiều bản
Sửa `src/shared/episode.ts` (`CastMember.of`), `src/server/script.ts`, `timeline.ts`, `storyboard.ts`, `render.ts`, `transfer/names.ts`, `src/shared/watch.ts`; thêm `src/shared/cast.ts` (`personOf(cast)`, `standIn(cast, actors)`); test `tests/versions.test.ts`.
- [ ] `of` sai (không có người đó, bản của bản, đang có lời) thì bị từ chối; `null` thì gỡ.
- [ ] Cảnh dùng bản khác: khối giọng mang slug của bản, phụ đề mang tên người gốc, cắt khung và hiệu ứng tìm ra người nói, cảnh sau không trượt vào lại, cỡ bằng người gốc.
- [ ] Không báo bỗng biến mất khi đổi bản; gói chia sẻ đổi tên cả `of`.
- [ ] Trang: chọn và thêm bản ở bước Cảnh, mục Cần vẽ; ô người nói không liệt kê bản.

## Việc 2: Mã ý, mã nhân vật, đọc gọn
Sửa `script.ts`, `src/mcp/episodeTools.ts`, `ownerTools.ts`; test trong `script.test.ts`, `mcpEpisode.test.ts`.
- [ ] Mã ý giữ nguyên lần đầu, thêm số khi đổi góc kể, cảnh cũ không dính vào; công cụ trả mã.
- [ ] Nhân vật lệch hoặc thiếu slug được đặt lại, lời đi theo.
- [ ] `part: 'lines'` và `beat`.

## Việc 3: Câu trích
Thêm `src/server/quotes.ts` (`pageText`, `hasQuote`, `openPage`), `ResearchService.checkQuotes`, `POST /api/episodes/:slug/check-quotes`, công cụ `check_quotes`; `add_research` tự gọi; trang Góc kể hiện kết quả; test `tests/quotes.test.ts`.
- [ ] So chữ: dấu thanh, mã HTML, thẻ cắt giữa câu, dấu ba chấm.
- [ ] `yes`, `no`, `unread`; không mở địa chỉ trong máy, kể cả qua chuyển hướng; agent không tự ghi `found`.

## Việc 4: Soát chuyện chưa cài trước
Sửa `src/shared/dialogue.ts`; test `dialogue.test.ts`.

## Việc 5: Kiểm cảnh một lần, soát cảnh
Sửa `storyboard.ts` (`sceneProblems`), thêm `src/shared/staging.ts` (`checkStaging`), `POST /api/episodes/:slug/check-scenes`, công cụ `check_scenes`, phần App soát cảnh trên trang; test `tests/staging.test.ts`, `storyboard.test.ts`.

## Việc 6: Sửa thẳng cảnh chưa duyệt
Sửa `storyboard.ts` (`settled`), `auto.ts`; test `storyboard.test.ts`, `auto.test.ts`.

## Việc 7: Phác thảo
`TimelineService.sketch`, `FrameService.shotsOf`, `MomentService.sketch`, `GET /api/episodes/:slug/board/:id/sketch`, công cụ `view_sketch`, nút Phác thảo trên trang; test `tests/sketch.test.ts`.

## Việc 8: Chế độ tự động dừng theo mốc, câu nhắc đúng
Sửa `src/shared/auto.ts`, `src/server/auto.ts`, `app.ts`, `AutoPanel.tsx`, công cụ MCP; test `auto.test.ts`.

## Việc 9: Hướng dẫn và phát hành
`AGENTS.md`, `README.md`, các SKILL.md. `npm test`, `npm run typecheck`, `npm run build`, mở trang xem thật, soát lại toàn bộ thay đổi, gộp vào `main`, tăng phiên bản, đẩy tag.
