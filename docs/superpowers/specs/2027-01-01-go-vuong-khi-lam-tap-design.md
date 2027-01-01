# Gỡ vướng khi làm một tập

Làm trọn kịch bản, cảnh và hình của tập Thạch Sanh (15 ý, 123 cảnh) lộ ra 15 chỗ vướng. Chủ kênh chọn làm 13, hai điểm còn lại nằm ở [Để lại sau](../../de-lai-sau.md).

**Đích:** AI ít phải gửi đi gửi lại, lỗi hiện ra sớm và một lần, chủ kênh xem được hình trước khi vẽ.
**Không làm:** nới quyền duyệt của chủ kênh, đè lên phần họ đã làm, thêm thư viện ngoài.

## 1. Một nhân vật có nhiều bản hình

Thạch Sanh cầm búa và Thạch Sanh tay không là một người: chung tên, lời, giọng, chỉ khác hình.

- Người trong `cast` có thêm `of`: slug của người mà họ là một bản khác. Mỗi bản vẫn là một nhân vật riêng trong kho, có hình và nét mặt riêng.
- Lời luôn ghi người gốc. Cảnh chọn bản nào đứng trong hình thì bản đó mở miệng nói (`standIn` trong `src/shared/cast.ts`). Người gốc có mặt thì người gốc nói.
- Chữ phụ đề hiện tên người gốc. Đổi bản giữa hai cảnh liền nhau không tính là bỗng biến mất, không trượt vào lại. Bản chưa đặt cỡ thì cao bằng người gốc.
- Không có bản của bản, không đặt cho người dẫn chuyện, không đặt cho ai đang có lời ghi tên mình. Gỡ bằng `of: null`.

Cách khác đã bỏ: nhiều bộ hình trong cùng một nhân vật của kho. Gọn hơn về tên, nhưng phải đổi mọi chỗ dùng `actor:<slug>:<nét mặt>` và dữ liệu đang có.

## 2. Kịch bản

- **Mã ý:** lần đầu chọn góc kể thì ý giữ nguyên `id` AI đã đặt. Đổi góc kể thì thêm số của bản kịch bản (`mo-dau-14`), để cảnh của kịch bản cũ không dính vào ý mới trùng tên. `choose_angle`, `set_beats` trả về danh sách mã ý.
- **Mã nhân vật:** `propose_stagings` nhận nhân vật không có `slug`, hoặc `slug` lệch tên: app tự đặt lại và sửa luôn người nói trong lời gửi kèm.
- **Câu trích:** server mở trang nguồn và tìm câu trích, bỏ qua hoa thường, dấu câu, khoảng trắng, cách đặt dấu thanh (hòa/hoà) và mã hóa chữ. Kết quả ghi ở `found` của câu trích: `yes`, `no`, `unread` (không mở được, là PDF, hay trang gần như trống). Chỉ nhắc, không chặn. Server không mở địa chỉ trong máy hay trong mạng nhà.
- **Chuyện chưa cài trước:** `check_dialogue` nhắc câu thoại nói "hôm ấy", "lần trước"... mà có từ hai chữ trở lên chưa từng xuất hiện trong lời trước đó.

## 3. Cảnh

- **Báo hết lỗi một lần**, kèm số cảnh. `check_scenes` kiểm thử cả tập mà không lưu gì.
- **App soát cảnh** (trang và `check_scenes`): khung dưới 0,8 giây, người nói không có trong hình, từ bốn cảnh liền cùng cỡ không đổi khung, hai bản của một người trong một cảnh, đổi bản giữa chừng, băng gạc mất ở vài cảnh giữa hoặc mất hẳn. Chỉ nhắc.
- **Phác thảo:** dựng nháp từ cảnh (kể cả đề xuất đang chờ) và vẽ mỗi lần cắt khung một tấm. Thứ chưa có hình thì là hình người trơn có tên. Không lưu, không cần dựng timeline.
- **Sửa thẳng cảnh chưa duyệt:** cảnh chỉ AI đụng tới thì bản gửi sau thay bản trước, cảnh giữ đúng các câu cũ thì giữ id. Chủ kênh đã duyệt, nhận, sửa hoặc đang có nhận xét (`settled`, `edited`, `note`) thì vẫn là đề xuất chờ nhận. Bỏ duyệt không làm mất dấu này.
- **Đọc gọn:** `get_episode` có phần `lines` chỉ gồm mã câu, người nói, lời; và `beat` để lấy một ý.

## 4. Chế độ tự động

- `until`: `script` (lời đã duyệt), `scenes` (cảnh đã duyệt) hoặc `video` (mặc định). Tới nơi là xong, `todo` chỉ tính tới đó, và quyền tự duyệt cũng chỉ tới đó: tập giao tới kịch bản thì AI không tự duyệt cảnh hay sửa video.
- Câu nhắc sau mỗi lần gửi theo đúng chế độ: đang tự động thì bảo AI tự kiểm rồi duyệt, không bảo mời chủ kênh.
