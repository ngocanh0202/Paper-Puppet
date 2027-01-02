# Kế hoạch: bản sao lưu của một tập

Thiết kế: `docs/superpowers/specs/2027-01-02-ban-sao-luu-tap-design.md`. Mỗi bước: viết test, thấy đỏ, viết code, thấy xanh.

1. `Store.replace`: ghi đè có chủ ý, `rev` luôn tăng, chịu được file hỏng (`tests/copies.test.ts`).
2. `src/shared/copies.ts`: kiểu dữ liệu và phép so, thuần.
3. `src/server/copies.ts`: chụp, tỉa, đọc, so, lấy lại, xóa.
4. `copyRoutes.ts` và chỗ tự chụp trong `app.ts`; `studio.ts` bỏ qua `copies.json`.
5. MCP `copyTools.ts`, hướng dẫn, `tests/mcpOwner.test.ts`.
6. Trang: `src/web/studio/Copies.tsx`, mở từ ⋯ ở tab Tập phim.
7. AGENTS.md; chạy hết test, typecheck, build; mở trình duyệt xem thật.
