# Tab Tập phim: xem, mở, đổi tên, xóa và lấy lại tập

Chủ kênh duyệt ngày 31/12/2026, kèm lời dặn: xem lại chức năng xóa có ảnh hưởng gì không.

## Vì sao

Tập phim chỉ nằm trong ô chọn nhỏ ở tab Kịch bản và Dựng video. Không có chỗ nào nhìn cả xưởng: tập nào xong, dài bao nhiêu, bìa ra sao. App cũng chưa đổi tên hay xóa được tập.

## Làm gì

Tab **Tập phim** đứng đầu, cả trên trang và cột trái của app Windows. Mỗi tập một thẻ:

| Phần | Lấy từ đâu |
|---|---|
| Ảnh bìa | Mẫu bìa đã chọn. Chưa có thì khung hình đầu video. Chưa dựng thì khung giấy trống |
| Tên | Tiêu đề video dài đã chọn. Chưa có thì tên tập. Hai tên khác nhau thì tên tập hiện nhỏ bên dưới |
| Độ dài | Timeline. Còn câu chưa có giọng, hoặc chưa dựng, thì ghi "ước tính" |
| Đang ở đâu | Một câu: Chọn góc kể, Đang viết lời, Đang chia cảnh, Chờ giọng, Chưa dựng, Chưa xuất, Đã xuất |
| Short | Số bản short |

- **Mở**: đã dựng thì vào Dựng video, chưa thì vào Kịch bản, đúng tập đó.
- **⋯**: Mở kịch bản, Đổi tên, Chia sẻ, Xóa.
- Trên cùng: **+ Tập mới**, **Nhận tập phim**. Hai nút ở tab Kịch bản vẫn giữ.
- Dưới cùng: **Thùng rác**, chỉ hiện khi có tập trong đó: Lấy lại, Xóa hẳn.
- Đổi tên chỉ đổi tên hiển thị của tập. Tên thư mục và tiêu đề video đăng lên không đổi.

## Các cách xóa đã cân nhắc

1. **Thùng rác, lấy lại được (chọn).** Mất thêm một bước khi muốn giải phóng ổ cứng.
2. Xóa hẳn ngay. Gọn, nhưng giọng tự thu và video đã xuất thì không cứu được.
3. Chỉ ẩn. An toàn nhưng không bao giờ giải phóng ổ cứng.

## Xóa ảnh hưởng tới đâu

Thư mục `episodes/<slug>` được **đổi tên nguyên khối** thành `trash/<slug>`, cùng ổ đĩa. Hoặc chuyển trọn, hoặc không đổi gì: không có chuyện xóa dở. Vì mọi chỗ khác tìm tập qua `episodes/`, tập biến mất ở mọi nơi ngay lập tức.

| Chỗ có thể hỏng | Xử lý |
|---|---|
| Đang xuất video, đang đọc giọng AI, đang gói để chia sẻ: việc chạy nền ghi tiếp vào tập, làm sống lại một thư mục rỗng | Từ chối, nói rõ đang vướng việc gì và bảo hủy hoặc chờ |
| Trang khác hay AI còn mở tập, tự lưu trễ sau khi xóa | `Store` từ chối mọi lần ghi vào tập đang nằm trong thùng rác hoặc vừa xóa hẳn |
| Tạo hoặc nhận tập cùng tên, trùng thư mục với tập trong thùng rác, nên không lấy lại được | Tên thư mục trong thùng rác vẫn tính là đã dùng |
| Video đang phát, phần mềm diệt virus đang giữ file (Windows không cho dời) | Thử lại một lát; vẫn vướng thì báo đóng video đang mở, tập còn nguyên |
| Nhân vật, nền, đạo cụ, tiếng dùng chung | Không đụng tới. Nhân vật không xóa được, còn tiếng bỏ khỏi kho vẫn giữ file, nên tập lấy lại vẫn đủ hình tiếng |
| Trang đang nhớ tập vừa xóa | Tab Kịch bản và Dựng video vốn tự chuyển sang tập đầu danh sách |
| Sao lưu | Thùng rác nằm trong thư mục dữ liệu nên được sao lưu cùng; video đã xuất trong đó cũng bỏ qua như với tập thường |
| File đã lưu ra thư mục khác (video, bìa, gói chia sẻ) | Không đụng tới, và câu hỏi lại nói rõ điều này |
| Tập đang bật chế độ tự động | Agent đang làm tập đó nhận lỗi "không có tập". Lấy lại thì chế độ như cũ |

**Xóa hẳn** chỉ làm được với tập đang trong thùng rác. Trước khi xóa hẳn, trang nói sẽ mất gì: số câu đã thu giọng, số video đã xuất, dung lượng. Đổi tên thư mục sang tên tạm trước rồi mới xóa file; app tắt giữa chừng thì lần mở sau dọn nốt. Không tự dọn thùng rác theo thời gian.

## Ai được làm

Xem danh sách: ai cũng được. Đổi tên, xóa, lấy lại, xóa hẳn: `OWNER_ONLY`, luôn cần `ownerSaid`. Chế độ tự động không được xóa hay đổi tên, nên không gắn `AUTO`.

Mọi việc có công cụ MCP: `list_episodes` thêm bìa, độ dài, trạng thái và thùng rác; `rename_episode`, `trash_episode`, `restore_episode`, `delete_episode`.

## Không làm

Kéo thả sắp xếp, thư mục con, chọn nhiều tập một lúc, nhân bản tập, tự dọn thùng rác.

## Tôi tự quyết

- Sắp xếp theo lần sửa gần nhất, mới trước.
- Phím tắt đi theo thứ tự tab mới: Ctrl+1 là Tập phim, các tab cũ lùi một số, tới Ctrl+6.
- Lần đầu mở app sau khi cập nhật vẫn vào tab đang nhớ; máy mới thì vào Tập phim.
