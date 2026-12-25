# Paper Puppet

Công cụ làm video YouTube hài kiểu cắt giấy: chủ đề → kịch bản → storyboard → nhân vật → dựng video. Agent làm, chủ kênh duyệt ở từng bước.

Trả lời chủ kênh bằng **tiếng Việt**, dễ hiểu, ít thuật ngữ.

## Đọc trước khi làm

| Việc | Đọc |
|---|---|
| Hiểu sản phẩm và lý do | `docs/superpowers/specs/2026-12-25-youtube-pipeline-design.md` |
| Viết code | kế hoạch của mốc tương ứng trong `docs/superpowers/plans/` |
| Chọn style, vẽ nhân vật | `.claude/skills/paper-puppet-characters/SKILL.md` |
| Tìm tư liệu, viết kịch bản, chia cảnh | `.claude/skills/paper-puppet-script/SKILL.md` |
| Đọc giọng, dựng và xuất video | `.claude/skills/paper-puppet-video/SKILL.md` |
| Cài đặt, chạy, MCP | `README.md` |

**Tiến độ:** mốc 1 (style, nhân vật) đã có code, đang chờ chạy thử trên ComfyUI thật. Mốc 2 (kịch bản, storyboard, short) đã có code, tập đầu Bạch Đằng 938 đã có lời, cảnh và short chờ chủ kênh duyệt. Mốc 3 (giọng, dựng video) đã có code; chưa nghe giọng VieNeu thật và chưa xuất với hình thật. Mốc 4-5: ghim cho AI, hoàn thiện tập đầu.

## Lệnh

```
npm test                       # toàn bộ; npm test -- tests/jobs.test.ts cho một file
npm run typecheck
npm run build
npm start                      # build + server, http://127.0.0.1:4310
npm run dev:fake               # ComfyUI giả ở cổng 8000
npx tsx src/cli/main.ts <lệnh> # điều khiển tool; trên Windows dùng .\pup <lệnh>
```

Thử giao diện thì đặt biến `PAPER_PUPPET_DATA` tới thư mục tạm, đừng dùng `data/` thật của chủ kênh.

## Cấu trúc

- `src/server/`: Fastify và toàn bộ logic. `services.ts` ghép các phần; `app.ts` chỉ có đường dẫn API.
- Tập phim: `episodes.ts`, `research.ts` (nguồn, sự kiện, góc kể), `script.ts` (ý, cách diễn, lời), `storyboard.ts` (cảnh), `shorts.ts` (bản dọc cắt từ video dài), `profile.ts` (hồ sơ kênh), `episodeRoutes.ts` (API). Trạng thái "đã cũ" được tính bằng cách so giá trị băm lúc duyệt với hiện tại, không lưu cờ.
- Giọng và video: `voice.ts` (bản thu), `tts.ts` (VieNeu), `sounds.ts` (nhạc, tiếng động), `library.ts` (nền, đạo cụ), `timeline.ts` (dựng, chỉnh, hoàn tác), `frames.ts` (hình và giọng để vẽ một khung), `render.ts` + `renderWorker.ts` (MP4), `videoRoutes.ts` (API).
- `src/server/comfy/`: gọi ComfyUI, điền tham số vào `workflows/*.api.json` theo `workflows/manifest.json`.
- `src/shared/`: schema Zod dùng chung cho server và web. `draw.ts` vẽ một khung hình, `mix.ts` xếp tiếng: trang xem thử và bản xuất dùng chung, nên đừng viết cách vẽ riêng cho bên nào.
- `src/web/`: trang duyệt (React). `video/edits.ts` là các phép chỉnh timeline, thuần và có test. `src/cli/`: lệnh `pup`. `src/mcp/`: MCP server cho Codex, opencode, Strata; `ownerTools.ts` là các việc làm thay chủ kênh.
- `tests/kit.ts`: dựng cả hệ thống thật trên thư mục tạm, chỉ giả ComfyUI (`tests/fakeComfy.ts`).

## Luật không được phá

1. **Chỉ server ghi vào `data/`.** CLI, MCP và web đều đi qua API. Không sửa file trong `data/` bằng tay.
2. **Chủ kênh quyết, agent làm thay khi được bảo.** Chọn, sửa, duyệt là việc của chủ kênh; đường dẫn đó gắn `OWNER_ONLY`. Agent chỉ làm qua công cụ MCP có `ownerSaid`, khi chủ kênh đã bảo đúng việc đó, và chép nguyên văn câu họ nói. Không bịa câu, không suy từ im lặng, không gọi thẳng API. Phần chủ kênh chưa chọn thì hỏi. Mỗi lần làm thay được ghi vào `data/owner-actions.json`. CLI không có các việc này.
3. **Không ghi đè việc của chủ kênh.** Tài liệu JSON có `rev`: thao tác của người gửi kèm `rev` và nhận 409 nếu cũ; thao tác của hệ thống dùng `mutate()` để đọc lại rồi thử lại.
4. **Không ghi đè hay xóa hình.** Vẽ lại là thêm hình mới. Style đã khóa thì chỉ tạo phiên bản mới.
5. **Thân nhân vật giống từng pixel giữa các biểu cảm.** Chỉ vùng trong khung mặt được thay. Màu `#FF00FF` dành riêng cho nền.
6. Server chỉ nghe ở `127.0.0.1` và chặn Host/Origin lạ. Không nới lỏng.
7. Không dùng node hoặc model chỉ chạy CUDA: máy vẽ là Intel Arc B580 12 GB, chạy XPU.
8. Kiểm tra giấy phép thương mại của mọi model. OmniVoice là CC-BY-NC, không dùng cho video kiếm tiền.
9. Không tải model hay cài node khi chủ kênh chưa đồng ý.
10. **MCP làm được mọi việc của tool.** Xem mục dưới.

## MCP đi song song với tool

Người dùng MCP phải điều khiển được toàn bộ tool như đang ngồi trước trang duyệt. Thêm hay đổi chức năng nào thì làm MCP của nó **trong cùng một commit**:

1. Đường dẫn API mới thì có công cụ MCP gọi tới nó: việc của agent ở `server.ts` hoặc `episodeTools.ts`, việc của chủ kênh ở `ownerTools.ts` (dùng `owner(...)`, tự có `rev` và `ownerSaid`).
2. Gọi công cụ đó trong `tests/mcpOwner.test.ts`. Test này đối chiếu với mọi đường dẫn `/api/` và báo đỏ nếu còn thiếu. Không bỏ qua hay loại trừ đường dẫn nào để test xanh.
3. Việc chỉ có trên trang (kéo thả, xem thử, thu giọng) cũng cần đường tương đương: nhận số liệu hoặc file, và trả về thứ agent xem được, như hình chụp khung.
4. Công cụ chỉ đọc đánh dấu `readOnlyHint`. Kết quả gọn, không trả dữ liệu nội bộ. Cập nhật phần hướng dẫn trong `server.ts` khi quy trình đổi.

## Viết code

- Test trước: viết test, thấy nó thất bại đúng lý do, rồi mới viết code. Sửa lỗi cũng bắt đầu bằng một test tái hiện lỗi.
- Test chạy code thật. Chỉ giả ComfyUI, vì máy viết code không có.
- Tên trong code bằng tiếng Anh. Chữ hiện cho người dùng và thông báo lỗi bằng tiếng Việt, nói rõ phải làm gì tiếp.
- Lỗi do người dùng ném `InvalidError` (400), không tìm thấy ném `NotFoundError` (404).
- Trước khi báo xong: `npm test`, `npm run typecheck`, `npm run build` đều đạt. Sửa giao diện thì mở trình duyệt xem thật.
- Chưa chạy với ComfyUI thật thì nói rõ là chưa, đừng nói là đã hoạt động.

## Dễ vấp trên Windows

- Chạy test qua `npm test`, không gọi thẳng `vitest`: ổ `d:` viết thường làm vitest bị nạp hai lần.
- Windows không cho thay file đang được đọc, nên `Store` xếp hàng cả đọc lẫn ghi. Đọc JSON trong `data/` luôn qua `Store`.
- MCP dùng stdout làm kênh truyền: không `console.log` trong `src/mcp/`.

## Git

- Repo: https://github.com/ngocanh0202/Paper-Puppet (riêng tư). Luôn commit và push bằng tài khoản **`ngocanh0202`**, với địa chỉ noreply của GitHub, đặt trong cấu hình git của riêng repo. Máy có thể đang đăng nhập tài khoản khác: kiểm tra `gh auth status` trước khi push.
- Không commit `data/`, `config.local.json`, khóa hay mật khẩu.
- Máy viết code và máy chạy ComfyUI là hai máy khác nhau, trao đổi qua repo này. `pup share` ghi kết quả vào `results/` để máy kia xem.
