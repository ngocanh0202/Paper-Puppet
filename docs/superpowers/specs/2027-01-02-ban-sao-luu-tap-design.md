# Bản sao lưu của một tập

Chủ kênh yêu cầu ngày 02/01/2027: "một tính năng backup copy tập phim, để khi AI agent khác làm hỏng thì có cái đối chiếu mà làm lại". Các chi tiết dưới đây do agent tự quyết, chưa được chủ kênh duyệt từng điểm.

## Vì sao

| Đã có | Còn thiếu |
|---|---|
| Sao lưu cả kho ra zip (Cài đặt) | Phải tự giải nén, không so được, lấy lại là đè cả kho |
| Nhật ký AI sửa video | Chỉ có timeline, không có lời, cảnh, giọng đang chọn |
| `versions/` | Chỉ cất ở vài lúc, không có chỗ xem |

## Các cách đã cân nhắc

1. **Bản chụp các tài liệu của tập, so và lấy lại từng phần (chọn).** Nhẹ vì hình và tiếng không bao giờ bị ghi đè, chỉ cần giữ tài liệu trỏ tới chúng.
2. Nhân bản thành một tập thứ hai. Dễ hiểu, nhưng danh sách tập đầy bản trùng và không chỉ ra khác ở đâu.
3. Chép cả thư mục, gồm tiếng và video. Nặng gấp nhiều lần mà không cứu thêm được gì.

## Giữ gì

Bảy phần: tư liệu, lời, cảnh, giọng đang chọn, timeline, short, bài đăng. Mỗi bản là một file nén `episodes/<slug>/copies/<id>.json.gz`, danh sách ở `copies.json`. Giữ nguyên văn từng file, nên file đang hỏng cũng chụp được.

Không giữ: nhãn, tên tập, ghi chú và góp ý, nhật ký, video đã xuất. Hình nhân vật, nền, đạo cụ dùng chung cũng không: lấy lại chúng sẽ làm đổi tập khác.

## Khi nào chụp

- **Tự động**, trước khi agent ghi vào tập: lần đầu sau khi chủ kênh vừa sửa, và sau đó cách ít nhất 30 phút. Nội dung không đổi thì không chụp thêm.
- **Bấm tay** hoặc bảo agent, đặt tên được.
- **Trước khi lấy lại** một bản cũ, để đổi ý được.

Bản tự động: giữ 20 bản mới nhất và bản đầu tiên của mỗi ngày. Bản bấm tay không bao giờ tự xóa.

## So và lấy lại

So bản sao với tập bây giờ, theo từng phần: câu nào đổi chữ, thêm, mất; cảnh nào đổi nền, người, đạo cụ; câu nào đổi giọng; cảnh nào của timeline đổi mấy khối. Agent đọc được nguyên nội dung cũ để làm lại.

Lấy lại cả tập hoặc vài phần:

- Kiểm mọi phần đọc được trước, rồi mới ghi. Phần mà lúc chụp chưa có thì giữ nguyên.
- `rev` luôn tăng, không lùi: trang đang mở bản cũ nhận 409 chứ không đè.
- Bản thu có sau khi chụp vẫn còn trong danh sách bản thu. Câu mà bản sao chưa có giọng thì giữ giọng hiện tại.
- Đang xuất video hoặc đang đọc giọng AI thì từ chối.

## Ai được làm

Xem, so, chụp: ai cũng được. Lấy lại, xóa bản sao: `OWNER_ONLY`, không gắn `AUTO`. Agent lấy lại thay chủ kênh thì có ghi vào nhật ký sửa video.

## Ảnh hưởng chỗ khác

- Thùng rác dời cả thư mục nên bản sao đi theo; xóa hẳn thì mất cùng.
- Sao lưu cả kho có kèm bản sao. Gói chia sẻ thì không.
- Chụp không tính là sửa tập.
- Chụp tự động gặp lỗi thì ghi vào log và để agent làm tiếp.
