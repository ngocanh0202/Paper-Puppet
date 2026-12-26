# Khớp tay và cử chỉ

Chủ kênh duyệt ngày 2026-12-26, sau khi xem bản thử.

## Vì sao

Tay từng dính liền vào hình, nên trong video nhân vật đứng yên một dáng. Chủ kênh muốn tay vơ lên vơ xuống và bẻ khớp được.

## Đã chọn

Nhân vật lắp từ bộ khung giấy có thêm một **bộ rối**: thân không tay, đầu, bắp tay, cẳng tay, ba kiểu bàn tay (nắm, xòe, chỉ), đồ cầm. Lúc dựng video, các mảnh được ráp ở vai và khuỷu theo cử chỉ.

- **Cử chỉ** là vài mốc thời gian, mỗi mốc ghi góc vai và khuỷu, hoặc chỗ bàn tay cần tới (`to`). Dùng được cho mọi nhân vật, mọi tập. Có sẵn 13 cử chỉ chọn được và kiểu *khua tay khi nói*.
- Người đang nói tự khua tay nhẹ quanh dáng tay gốc. Tay giấu sau lưng thì để yên; tay cầm đồ hoặc đang chống nạnh, ôm bụng thì chỉ nhúc nhích.
- Mỗi người trong cảnh có thêm `gesture`: một cử chỉ, `khong` là đứng yên tay. Trên timeline, khối nhân vật có `gestures`, đặt được giờ và độ dài.
- Chủ kênh tự thiết kế cử chỉ ở tab Kho, phần Cử chỉ: kéo khớp, ghi dáng. AI làm được qua MCP và chờ duyệt.
- Quay mặt vẫn dùng được cùng lúc: mỗi kiểu quay có bộ rối riêng.

## Cách khác đã cân nhắc

- Vẽ sẵn nhiều hình tay rồi thay nhau: giật, tốn hình, không bẻ tự do được.
- Uốn tay ngay trong ảnh: làm được cả với hình ComfyUI nhưng tay méo như cao su, lộ nền ở chỗ hở.

## Quy tắc

- Không có cử chỉ, hoặc bộ rối chưa vẽ xong, thì dùng hình liền như cũ. Bản xuất và ảnh chụp khung thì đợi.
- Cỡ và chỗ đứng luôn lấy theo hình liền, nên bật cử chỉ không làm nhân vật to nhỏ hay nhảy chỗ.
- Bàn tay cao hơn vai thì nằm trước mặt. Đang cầm đồ ở tay này thì cử chỉ một tay dùng tay kia.
- Nhân vật ComfyUI không có bộ rối: tay dính liền trong ảnh.
- Đổi cách ráp hoặc cách vẽ mảnh thì tăng `RIG` trong `src/server/gestures.ts`.
