---
name: paper-puppet-publish
description: Dùng khi chủ kênh muốn làm ảnh bìa (thumbnail), đặt tiêu đề, viết mô tả, chọn hashtag cho một tập hoặc short, hay hỏi nên đăng video thế nào.
---

# Đăng video của Paper Puppet

Làm bằng công cụ MCP `paper-puppet`; trên trang là nút **Đăng video** ở tab Dựng video. Bạn **gợi ý**, chủ kênh chọn. Làm thay họ thì dùng `choose_publish` có `ownerSaid`, chép nguyên văn câu họ nói. Tập đang bật chế độ tự động thì tự chọn, bỏ trống `ownerSaid`. App không đăng lên YouTube; đừng nói là đã đăng.

## Trước khi làm
1. `get_channel_profile`, `get_publish`, `read_video` (hoặc `read_episode`): biết giọng kênh, chuyện có gì, và chủ kênh đã tự viết phần nào (`owner`). Phần đó giữ nguyên.
2. Viết ra một câu: người lạ thấy video này thì **tò mò điều gì**? Tiêu đề và ảnh bìa cùng gợi đúng một điều đó, và video phải trả lời thật.

## Tiêu đề
- Gửi 3-5 cái khác nhau thật sự: một cái theo tình huống lạ nhất, một cái theo người kể (nhân vật của kênh), một cái theo câu hỏi. Đổi vài chữ không tính là khác.
- Tên truyện đứng đầu, vì người ta tìm bằng tên truyện. Dưới 60 ký tự thì điện thoại không cắt. Số tập và tên kênh để cuối, hoặc bỏ.
- Nói đúng chuyện trong video. Không viết hoa cả câu, không giật gân ("SỰ THẬT KINH HOÀNG"), không nhiều dấu chấm than hay biểu tượng.
- `why` là một câu cho chủ kênh biết cái đó hay ở đâu.

## Ảnh bìa
Làm **3 mẫu khác nhau về khoảnh khắc**, không phải ba màu chữ của một hình.
1. Tìm khoảnh khắc: mặt biểu cảm mạnh nhất, cảnh chênh lệch to nhỏ, hoặc món đồ lạ nhất. Dò bằng `view_motion`, đừng lấy khung đầu cảnh khi người còn đang trượt vào.
2. `make_cover` với `at`, `view` phóng gần (thường 1,3-2,5) để thấy rõ một hoặc hai khuôn mặt, và `texts`.
3. Chỉnh bằng `edit_cover`: ẩn người và đồ thừa, đổi `expression` cho mạnh hơn, `talking: true` cho người đang la, đẩy người sang một bên để chừa chỗ cho chữ.
4. Chữ 2-5 chữ, `size` từ 0,14. Chữ **thêm** điều tiêu đề chưa nói, đừng chép lại tiêu đề. Không đè lên mặt, không để ở góc phải dưới (YouTube che bằng ô thời lượng).
5. `view_cover`, rồi `view_cover` với `small: true`. Ở cỡ nhỏ mà không đọc được chữ hoặc không thấy mặt ai đang làm gì thì làm lại. Xử lý hết `issues` và `missing`.

Đặt `name` cho từng mẫu theo ý của nó ("Mặt sứ giả hoảng"), để chủ kênh dễ nói chọn mẫu nào.

## Mô tả
- Hai câu đầu hiện ngay dưới tiêu đề và trong kết quả tìm kiếm: tên truyện, rắc rối, ai kể.
- Thêm một câu nói rõ là hoạt hình hài dựa trên truyền thuyết hay lịch sử, lời thoại có thêm thắt. Có sự kiện thật thì ghi nguồn chính.
- Đừng tự chép hashtag hay phần ghi nguồn nhạc: app tự nối vào.

## Hashtag
Tổng 3-5 cái kể cả của kênh. Của tập là tên truyện, tên nhân vật; của kênh (chủ đề, tên kênh) nằm trong hồ sơ, muốn đổi thì hỏi chủ kênh rồi `update_profile` với `hashtags`. Không dùng hashtag không liên quan để câu người xem: YouTube có thể gỡ video.

## Short
`propose_publish` với `shortId`: tiêu đề ngắn hơn (dưới 40 ký tự), nói câu hỏi mở đầu của đoạn đó. Mô tả một câu, nhắc xem bản đầy đủ. Không cần ảnh bìa.

## Kết thúc
✋ Mời chủ kênh mở **Đăng video** chọn tiêu đề và ảnh bìa, nói bạn nghiêng về cái nào và vì sao. Chọn rồi thì `export_cover`; họ muốn lưu chỗ khác thì đưa đúng thư mục họ nói vào `folder`.
