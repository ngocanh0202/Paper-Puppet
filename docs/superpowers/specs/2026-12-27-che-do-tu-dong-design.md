# Chế độ tự động cho từng tập

Chủ kênh duyệt ngày 2026-12-27 ("ok nhé").

## Muốn gì

Chủ kênh giao một tập rồi đi làm việc khác. Agent đi thẳng từ tư liệu tới MP4 mà không dừng chờ duyệt, cuối cùng kể lại đã tự quyết gì. Chủ kênh sửa gì cũng được, lúc đang chạy lẫn sau đó, và agent không đè lên.

App không có AI bên trong: agent (Claude Code, Codex, opencode) vẫn là bên làm, nên app và agent phải mở. Bật nút trên trang chỉ là cho phép; vẫn phải nhắn agent bắt đầu.

## Các cách đã cân nhắc

- **Cho phép theo từng tập, server canh (chọn).** Server biết tập nào đang bật và từng phần là của ai.
- Agent tự ghi `ownerSaid` bằng câu giao việc chung: không cần viết gì thêm, nhưng nhật ký thành câu bịa và không có gì giữ phần chủ kênh đã sửa.
- App tự gọi AI: phải giữ khóa và tính tiền, trái với cách app đang làm.

## Cách hoạt động

`episodes/<tập>/auto.json`: `on`, nhật ký `notes`, báo cáo `report`, và ba bảng để canh: `mine` (phần nào agent viết, kèm giá trị băm), `held` (phần chủ kênh bỏ duyệt), `tries` (số lần đã đổi).

- **Bật** cần lời chủ kênh (hoặc bấm trên trang). **Tắt** thì ai cũng làm được. Báo cáo xong là tự tắt.
- Khi bật, agent được làm không cần `ownerSaid` đúng các việc này của tập đó: chọn góc kể, đặt ý, chọn cách diễn, sửa và duyệt lời, nhận, sửa và duyệt cảnh, sửa và duyệt short, chọn góp ý cả tập, chọn hình gốc, duyệt hình nhân vật, nền, đạo cụ mà tập có dùng. Việc nào cũng ghi vào `owner-actions.json` với `auto: <tập>`.
- **Không đè:** phần đã có nội dung mà không khớp bản agent ghi lần cuối là của chủ kênh, server từ chối. Chủ kênh tự duyệt một phần cũng là giữ phần đó. Phần chủ kênh bỏ duyệt thì agent không duyệt lại được. Viết nhận xét vào phần nào là giao phần đó cho agent sửa lại.
- **Không lặp mãi:** mỗi phần đổi tối đa 5 lần một lượt chạy.
- **Vẫn phải hỏi:** tải model, cài thêm, giấy phép chưa rõ; hồ sơ kênh, style, cài đặt; xóa; món, kiểu quay, cử chỉ tự tạo. Những việc này vẫn cần `ownerSaid`.
- **Báo cáo xong** bị từ chối khi còn thiếu: lời hoặc cảnh chưa duyệt, hình, giọng, timeline cũ, chưa xuất video dài hoặc short. Không làm được thì nói lý do ở `unfinished`. Server tự ghi thêm điều cần xem lại: tập ngắn hơn 10 phút, sự kiện còn tranh cãi, cảnh báo lúc xuất.
- App không đăng video. Luôn khuyên chủ kênh xem hết trước khi đăng.

## Trên trang

Nút **Tự động** ở thanh trên của tập, mở ra: công tắc, câu để nhắn agent, thứ cần chọn trước (style, giọng), nhật ký, câu agent đang hỏi, báo cáo.

## Cho agent

Công cụ `set_auto_mode`, `get_auto_mode`, `log_auto_step`, `finish_auto_mode`; hướng dẫn `read_guide auto`; lệnh gọi sẵn `tu-dong`.
