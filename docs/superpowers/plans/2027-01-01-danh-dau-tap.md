# Đánh dấu và tìm tập Implementation Plan

**Goal:** Chủ kênh đánh dấu từng tập (đang làm, tạm dừng, hoàn thành, đã đăng), lọc theo nhãn, tìm theo tên, xem dạng lưới hoặc Kanban.

**Architecture:** `EpisodeService` đọc và ghi `mark.json`. `StudioService` gắn nhãn vào thẻ, không tính file này vào giờ sửa. Lọc và tìm là hàm thuần ở `src/shared/studio.ts`, trang chỉ vẽ.

**Spec:** `docs/superpowers/specs/2027-01-01-danh-dau-tap-design.md`

## Review Focus

- Đổi nhãn không đổi thứ tự tập, nhưng thẻ phải hiện nhãn mới ngay (bộ nhớ thẻ tính theo file).
- Hai trang cùng đổi: bản cũ nhận 409.
- Gói chia sẻ không có `mark.json`.

## Tasks

- [x] Hàm lọc và tìm, có test
- [x] Lưu nhãn, đường dẫn API, thẻ có nhãn, có test
- [x] Công cụ MCP `mark_episode`, gọi trong `tests/mcpOwner.test.ts`
- [x] Trang: nhãn trên thẻ, nút lọc, ô tìm, Kanban kéo thả; xem thật bằng trình duyệt ở cả hai nền
- [x] `AGENTS.md`, `README.md`
