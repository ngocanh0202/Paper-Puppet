# Bật giọng AI ngay trong app

Trạng thái: chủ kênh đã duyệt ngày 27/12/2026.

## Vì sao

Issue 2: chủ kênh không biết cài đặt VieNeu thế nào. Xem trên máy thì VieNeu, thư viện và model đều đã có; app trỏ tới cổng 7860 là trang web dùng thử của VieNeu, còn app cần dịch vụ `apps.openai_speech`. App chỉ báo "Chưa chạy" nên không ai đoán được sai ở đâu, và mỗi lần dùng đều phải gõ lệnh.

## Cách làm

| Cách | Được | Mất |
|---|---|---|
| Chỉ sửa hướng dẫn | Nhanh | Lần nào cũng gõ lệnh |
| **App bật bản đã cài (đã chọn)** | Bấm một nút | Người mới vẫn tự cài VieNeu một lần |
| App tự tải và cài | Dễ nhất cho người mới | Tải nhiều, dễ hỏng khi VieNeu ra bản mới |

## Chi tiết

- Chủ kênh chỉ thư mục VieNeu một lần (`voiceDir` trong cài đặt). App kiểm tra có `apps/openai_speech.py` và `.venv`; thiếu gì nói rõ lệnh phải chạy.
- `src/server/voiceHost.ts` chạy thẳng Python trong `.venv` của VieNeu, bằng CPU, nghe ở `127.0.0.1`, cổng lấy từ địa chỉ giọng AI. Không gọi `uv run`, vì lệnh đó có thể tự cài thêm thư viện.
- **Không tự tải model.** Bật với `HF_HUB_OFFLINE=1`. Thiếu model thì báo và chờ chủ kênh bấm *Tải model rồi bật* (khoảng 0,5 GB).
- App chỉ tắt dịch vụ do chính nó bật. Đóng app thì giọng tắt theo. Dịch vụ bật từ ngoài thì vẫn dùng được, app không tắt.
- Địa chỉ có chương trình khác trả lời (như trang dùng thử) thì trạng thái là `wrong`, kèm nút *Dùng cổng 8100*.
- Nghe thử từng giọng bằng một câu cố định, giữ trong bộ nhớ, không lưu vào dữ liệu.
- *Đọc hết bằng AI*: `voice/speak` với `start: true` bật dịch vụ nếu đang tắt, xếp hàng ngay và chờ dịch vụ lên rồi đọc, nên rời trang vẫn chạy. Bật không lên thì bỏ hàng chờ, lý do nằm ở trạng thái dịch vụ. Chưa chọn giọng thì chỉ bật, trả `needsVoice`. Không bao giờ tự tải model.
- MCP: `start_voice`, `stop_voice`, `preview_voice`; `check_voice` có thêm trạng thái dịch vụ. Tải model qua MCP thì cần `ownerSaid`.

## Mỗi vai một giọng (thêm ngày 01/01/2027)

- `voices` trong `voice.json` của tập: slug người nói → tên giọng. Bản hình khác (`of`) dùng giọng của người gốc.
- Câu đọc bằng giọng của người nói; chưa đặt thì theo người dẫn chuyện của tập, rồi tới `narratorVoice` của kênh. `voice` gửi kèm khi đọc thì thắng, cho lần đó thôi.
- Đổi giọng không tự đọc lại. `voice/speak` với `speakers` đọc lại những câu chưa có bản bằng giọng mới, trừ câu chủ kênh tự đưa tiếng vào.
- Chọn giọng là việc của chủ kênh (`voice/cast`, công cụ `set_cast_voices`). Tập tự động thì agent chọn được, trừ vai chủ kênh đã chọn.
- Cách chọn giọng theo vai nằm ở skill `paper-puppet-voice`.

## Không làm

Tự cài VieNeu, nhân bản giọng, tự bật giọng khi mở app.
