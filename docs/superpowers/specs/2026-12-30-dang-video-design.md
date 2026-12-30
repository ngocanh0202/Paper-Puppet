# Đăng video: ảnh bìa, tiêu đề, mô tả, hashtag, và chọn nơi lưu

Chủ kênh duyệt ngày 30/12/2026.

## Vì sao
Dựng xong một tập thì chủ kênh vẫn phải làm ảnh bìa và chữ đăng ở chỗ khác. Mục **Đăng video** trong tab Dựng video cho ra đủ thứ để chép sang YouTube. App không tự đăng.

## Cách làm đã chọn
1. **Lấy một giây của video rồi chỉnh thành ảnh bìa** (chọn): đúng nét của tập, không cần ComfyUI.
2. Ghép mới từ kho: tự do hơn, nhưng lâu và dễ lệch với nội dung.
3. Nhờ ComfyUI vẽ: dễ lệch mặt, chữ Việt hay sai.

## Ảnh bìa
- Mỗi mẫu giữ **bản chụp** của cảnh ở giây đã chọn, nên sửa video sau đó không làm ảnh bìa đổi theo, và sửa ảnh bìa không đụng tới timeline.
- Chỉnh được: giây lấy hình, khung nhìn, từng người và đồ vật (biểu cảm, há miệng, hướng, chỗ, cỡ, xoay, ẩn), các dòng chữ (chữ, chỗ, cỡ, màu, kiểu viền hay dải giấy, xoay).
- Vẽ bằng `drawFrame` của video, chữ vẽ ở `src/shared/cover.ts`. 1280x720, JPG dưới 2 MB. Còn thiếu hình đã duyệt thì xem được nhưng không xuất được.
- App nhắc khi chữ nhỏ, quá nhiều chữ, hoặc nằm dưới ô thời lượng ở góc phải.

## Tiêu đề, mô tả, hashtag
- Video dài và từng short có phần riêng. Short chưa có ảnh bìa.
- Hashtag của kênh nằm ở `hashtags` trong hồ sơ kênh; tập chỉ thêm cái riêng.
- Chữ để chép = mô tả, hashtag, phần ghi nguồn nhạc, ghép lúc xem chứ không lưu, nên đổi nhạc là đúng theo.
- Nhắc, không chặn: tiêu đề quá 100 ký tự, dài trên 60, viết hoa cả câu, tên tập nằm xa đầu câu, quá 5 hashtag, mô tả quá 5000.

## Ai quyết
Agent gửi gợi ý. Trường chủ kênh đã sửa, mẫu ảnh bìa chủ kênh đã chỉnh hoặc đã chọn thì agent không đổi được. Chọn và sửa là `AUTO('post')`; tập tự động cần có tiêu đề và ảnh bìa mới coi là xong.

## Nơi lưu
Bấm xuất video hay ảnh bìa thì trang hỏi lưu ở đâu, điền sẵn thư mục `renders` của tập trong kho dữ liệu. Chọn thư mục khác: file vẫn nằm trong kho (để xem lại, ghi chú, so bản cũ), app chép thêm một bản sang đó, không bao giờ đè file có sẵn. Chép hỏng thì bản xuất vẫn là xong và ghi rõ vì sao chưa chép được.
