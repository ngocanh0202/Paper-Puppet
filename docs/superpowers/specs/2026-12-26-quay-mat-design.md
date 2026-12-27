# Quay mặt sang bên

Chủ kênh đã xem phác thảo, đồng ý đưa vào app và muốn tự thiết kế thêm kiểu quay (2026-12-26).

## Mục tiêu
Nhân vật quay chếch sang trái hoặc phải, vẫn đúng người đó, đủ nét mặt và khớp miệng. Hai người trong một cảnh tự nhìn vào nhau. Chủ kênh và AI tạo thêm được kiểu quay mới.

## Cách làm
- Đã cân nhắc: vẽ thêm một bộ hình nghiêng cho từng món (đẹp nhất, nhưng hơn trăm món và món tự vẽ thì không có); bóp cả tấm hình nhân vật lúc dựng (rẻ, nhưng mặt méo); **coi đầu và thân là hình trụ rồi dời từng điểm của nét vẽ**. Chọn cách cuối: món nào cũng quay được ngay, viền giấy không méo.
- **Kiểu quay** (`src/shared/paper/turn.ts`): `angle` 10-45 độ, và `move` để xê dịch từng phần (mắt, mũi, miệng, tai, tóc, mũ, thân, hai tay). Có sẵn 3 kiểu; kiểu tự tạo nằm ở `data/library/turns.json`, chờ chủ kênh duyệt nếu do AI tạo. Bỏ một kiểu thì cảnh đang dùng vẫn vẽ được.
- Hình vẽ quay sang phải; sang trái là lật lúc dựng. Khối nhân vật có thêm `turn` là id của kiểu quay (không có là nhìn thẳng) và `face` là hướng nhìn. `face` tách khỏi `place.flip` để kéo người sang chỗ khác, trả về tự động, hay chỉnh riêng khung dọc đều không làm sai hướng.
- Hình quay được app vẽ từ công thức của hình gốc khi cần, cất ở `library/characters/<slug>/turned/`. Biểu cảm và kiểu quay đã duyệt thì hình quay không phải duyệt riêng. Chưa vẽ xong thì trang tạm hiện hình thẳng; bản xuất thì đợi.
- Nhân vật vẽ bằng ComfyUI vốn đã chếch sang phải (xem prompt), nên chỉ cần lật.
- Cảnh trong storyboard: `look` là `trai`, `thang`, `phai`; bỏ trống thì từ hai người trở lên nhìn vào nhau, người dẫn chuyện nhìn khán giả. `turn` chọn kiểu quay, bỏ trống là `chech`.
- **Quay phắt** là hiệu ứng `spin` của khối: lật giấy nhanh sang phía ngược lại và giữ phía đó.
- **Nghiêng người** (chủ kênh xin thêm lúc đang làm) là hiệu ứng `lean-left`, `lean-right`: cả hình ngả 12 độ quanh bàn chân, giữ, rồi đứng lại. Trái phải theo người xem, không đổi khi lật hình.
- **Món của tôi** có thêm `side`: hình nhìn từ bên, vẽ khi nhân vật quay phải. Không có thì app uốn từ hình nhìn thẳng.

## Chưa làm
Nhìn nghiêng hẳn (một mắt). Quay lưng làm sau, xem `2026-12-27-quay-lung-design.md`.
