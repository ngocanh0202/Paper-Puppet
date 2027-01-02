# Kế hoạch: giọng OmniVoice

Thiết kế: `docs/superpowers/specs/2027-01-03-omnivoice-design.md`. Mỗi bước: viết test, thấy đỏ, viết code, thấy xanh.

1. `src/shared/voice.ts`, `src/server/omniVoice.ts`: kho giọng mẫu (thêm, xóa) và lời gọi tới dịch vụ.
2. `TtsQueue`: chọn bên đọc theo tên giọng, gắn `nonCommercial`, bật đúng bên cần.
3. `VoiceHost`: tách phần riêng của VieNeu thành `VoiceEngine`, thêm OmniVoice; `assets/omnivoice/server.py`.
4. Cài đặt `omniUrl`, `omniDir`; API; chặn agent tự chọn giọng OmniVoice.
5. MCP và `tests/mcpOwner.test.ts`.
6. Trang: Cài đặt, bước Giọng.
7. Skill (rà cả bộ), AGENTS.md, README. Chạy hết test, typecheck, build, mở trình duyệt xem thật.
