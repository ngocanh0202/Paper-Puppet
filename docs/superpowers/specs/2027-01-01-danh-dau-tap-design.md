# Đánh dấu và tìm tập ở tab Tập phim

Chủ kênh duyệt ngày 01/01/2027, thêm yêu cầu có ô tìm kiếm và hai chế độ xem.

## Vì sao

Số tập đã nhiều. App biết tập làm tới bước nào (chờ giọng, đã xuất), nhưng không biết chủ kênh định làm gì với nó: đang làm, để đó, xong hẳn, hay đã lên YouTube.

## Làm gì

| `mark` | Chữ trên app | Nghĩa |
|---|---|---|
| `doing` | Đang làm | Mặc định: tập mới, tập chưa đánh dấu |
| `paused` | Tạm dừng | Để đó, làm sau |
| `done` | Hoàn thành | Làm xong, chưa đăng |
| `posted` | Đã đăng | Đã lên YouTube |

- Nhãn màu trên thẻ, bấm vào là đổi. Dòng trạng thái app tự tính vẫn giữ.
- Hai chế độ xem, app nhớ chế độ đã chọn:
  - **Lưới**: như trước, thêm hàng nút lọc theo nhãn.
  - **Kanban**: bốn cột theo nhãn, kéo thẻ sang cột khác là đổi nhãn. Nhãn trên thẻ vẫn bấm đổi được, cho người dùng bàn phím. Trong cột, tập vừa sửa đứng trước; không tự xếp tay.
- Hàng nút lọc kèm số tập. App nhớ nút đã chọn. Ở *Tất cả*, tập Đã đăng xếp cuối.
- Ô tìm theo tên tập và tiêu đề video: bỏ dấu, không cần đúng thứ tự từ. Dùng chung với nút lọc; số trên nút đếm theo chữ đang tìm, để biết tập cần tìm nằm ở nhãn nào. Không thấy gì thì nói rõ và có nút bỏ lọc.

## Cách hoạt động

- Chỉ là nhãn: không khóa, không ẩn, không xóa. App không tự đổi nhãn.
- Lưu ở `episodes/<slug>/mark.json`, riêng khỏi `episode.json`: đổi nhãn không tính là sửa tập nên tập không nhảy lên đầu, và gói chia sẻ không mang nhãn theo.
- Vào Thùng rác rồi lấy lại thì nhãn còn nguyên.
- Đổi nhãn là việc của chủ kênh (`OWNER_ONLY`, không `AUTO`), công cụ MCP `mark_episode`. `list_episodes` với `details` trả nhãn.

## Không làm

Lưu link YouTube, tự kiểm tra trên YouTube, tự xếp thứ tự trong cột, thêm cột riêng, tìm trong lời thoại.
