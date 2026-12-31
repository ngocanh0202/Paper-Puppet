# Dựng hình tự động đỡ phải sửa tay

## Vì sao
Làm ba tập Sơn Tinh, Thánh Gióng, Tấm Cám, cùng tám kiểu lỗi lặp lại và đều phải sửa tay từng cảnh. Chủ kênh bảo sửa cả tám. Mục tiêu: dựng xong là gần đúng, chỗ còn lại thì thấy nhanh và sửa một lần.

Không làm: đổi cách vẽ, đổi storyboard đã duyệt, tự sửa chỗ chủ kênh đã khóa, dời hình của tập cũ khi chưa ai bấm dựng lại (trừ khung dọc và cận cảnh người ngồi, vốn tính lúc vẽ).

## Các cách đã cân nhắc
1. **Chỉ cảnh báo kỹ hơn.** Rẻ, nhưng người làm vẫn phải sửa tay từng chỗ. Bỏ.
2. **Sửa ở bản nháp storyboard.** Bản nháp không biết hình to nhỏ ra sao, và thêm hình vào đó thì cứ vẽ lại một hình là mọi timeline thành "đã cũ". Chỉ dùng cho việc không cần hình (đổi khung, nhún).
3. **Sửa ngay chỗ tính (khung dọc, camera, cảnh báo), và dời chỗ sau khi dựng, lúc đã có hình.** Chọn cách này.

## Tám mục

1. **Đạo cụ ở khung dọc đứng trên đất.** Trong cảnh có người, đạo cụ thôi nằm trên cao. Nó giữ chỗ tương đối với người (đứng giữa hai người thì vẫn ở giữa), cỡ theo cùng tỉ lệ với người. Món nhỏ đặt hơi thấp hơn chân người để không khuất. Món đang được cầm (lơ lửng, sát người) đi theo người đó. Món treo ở xa người thì hạ xuống đất: nền ở khung dọc bị cắt hai bên nên mái nhà, cái bàn thường không còn trong khung. Chỉnh `tall` bằng tay vẫn thắng. Cảnh cũ không có `framed` giữ như trước.
2. **Xem mỗi khung hình một tấm.** `view_scenes` chụp giữa từng khung (đầu mỗi cảnh và mỗi lần cắt), tối đa 16 tấm một lần, có số cảnh và giờ, kèm danh sách id và chỗ xem tiếp. Dùng được cho short.
3. **Tự tránh nhau.** Sau `build_timeline`, app dời những khối đè nhau tới chỗ trống gần nhất đã tính sẵn. Chỉ dời khối chưa ai chỉnh và đã có hình; không dời quá 0,25 bề ngang; không cho người bước qua người khác, vì hướng nhìn sẽ sai. Lần dời ghi ở `nudge`, không tính là chỉnh tay: storyboard đổi chỗ đứng thì theo storyboard. Vẽ hình sau khi dựng thì gọi `tidy_timeline` (trên trang: nút **Dời giúp chỗ đè nhau**), việc này dời cả khối agent từng chỉnh, chừa khối chủ kênh khóa, và hoàn tác được.
4. **Sửa một lần cho nhiều cảnh.** `edit_timeline` nhận thêm `many`: `{ track, ref, sceneIds?, set?, remove? }`. `place` và `tall` ở đây ghi thiếu được, phần không ghi giữ nguyên. Bỏ `sceneIds` là mọi cảnh có khối đó. Không trúng khối nào thì báo lỗi. Trúng khối chủ kênh khóa thì từ chối cả lô như trước.
5. **Tự đổi khung khi lời kể dài.** Lời kể từ 4,5 giây trở lên, cảnh đứng máy, không ai đi lại hay đánh nhau, chưa có chỗ cắt nào trong câu: app chia câu thành đoạn chừng 3,2 giây, xen khung gần của từng người trong cảnh với khung đang dùng, hết câu thì trả khung cũ. Chỗ cắt ghi theo **phần của câu** nên thu giọng thật vẫn đúng chỗ. Storyboard cũng đặt được: `cuts` có thêm `part` (0,1-0,9). Khối camera thêm tay thì khi dựng lại được dời theo lời, và cảnh có khối như vậy thì app không tự cắt thêm.
6. **Đồ vật biết nói thì nhún.** Người nói không có mặt mà tên khớp với đạo cụ trong cảnh (Con Gà với "Con gà trống") thì đạo cụ đó nhún theo câu, như người.
7. **Cận cảnh người ngồi, quỳ, bò, cúi.** Camera nhìn vào chỗ cái đầu thật sự đang ở, tính từ khớp chân của con rối.
8. **Món nhỏ đặt trên bàn thì không báo.** Đạo cụ hẹp hơn món kia và đáy nằm ở nửa trên của nó thì là đang đặt lên trên.

## Người dựng tự quyết
Số đo cụ thể trong code, miễn các ví dụ trên đúng khi nhìn hình thật.
