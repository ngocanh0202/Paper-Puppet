---
name: paper-puppet-characters
description: Dùng khi chủ kênh muốn chọn, trộn hoặc chốt style vẽ, tạo hoặc sửa nhân vật, vẽ biểu cảm, hay xem vì sao Paper Puppet không vẽ được hình.
---

# Style và nhân vật của Paper Puppet

Mọi thao tác đi qua `npx tsx src/cli/main.ts <lệnh>`, dưới đây viết tắt là `pup <lệnh>`. Server phải đang chạy (`npm start`). Trang duyệt: http://127.0.0.1:4310

## Luật
- Không tự duyệt, không tự chọn hình gốc. Chủ kênh làm trên trang, hoặc bảo bạn làm thay: khi đó dùng công cụ MCP `choose_base`, `review_image` với `ownerSaid` là nguyên văn câu họ nói. Lệnh `pup` không có việc này.
- Không sửa file trong `data/`. Chỉ đọc hình ở đó.
- Chỉ `style lock` khi chủ kênh đã nói rõ chọn style nào. Khóa rồi không sửa được, chỉ tạo phiên bản mới.
- Chưa có sự đồng ý thì không tải model hay cài node.
- Lệnh lỗi thì báo nguyên văn. ComfyUI tắt thì việc tự chờ, không gửi lại lần nữa.

## Trước khi vẽ
`pup doctor`. Nếu `ok` là false, đọc `problems` cho chủ kênh trước, đừng vẽ thử.

## Style
1. `pup style seed`, rồi `pup style generate all` (15 hình). Xem tiến độ bằng `pup jobs`.
2. Mời chủ kênh xem tab Style. Muốn trộn ("nét của A, màu của B"): lấy `file` trong `pup style list`, rồi
   `pup style add --name "Trộn A B" --prompt "<mô tả tiếng Anh>" --ref <file A> --ref <file B>` và `pup style generate <id>`.
   Tối đa 2 hình `--ref`.
3. Một hình hỏng thì vẽ lại riêng hình đó: `pup style generate <id> --sample <nguoi-dan-chuyen|hoang-thao|linh-nam-han>`.
   Chủ kênh chọn lượt đẹp nhất trên trang.
4. Chủ kênh tự chốt trên trang, hoặc bảo bạn: `pup style lock <id>`. Bảng màu tự đọc từ hình.
5. Vẽ nhầm: `pup cancel <id|all>`.

## Nhân vật
1. `pup char list` trước. Đã có nhân vật thì dùng lại, không tạo bản thứ hai.
2. `pup char create --name "Ngô Quyền" --desc "<ngoại hình, trang phục, tiếng Anh>"`, rồi `pup char options <slug>`.
   Mô tả chỉ nói về nhân vật. Không nhắc tới nét vẽ hay màu nền, vì style đã khóa lo phần đó.
   Tránh trang phục màu hồng cánh sen: màu đó dùng để tách nền.
3. Nhận xét của chủ kênh → `--note` tiếng Anh cụ thể. "Mặt ngố hơn" → `goofier face, wider eyes further apart`.
4. Chủ kênh chọn hình gốc xong, khoanh khung mặt trên trang, hoặc nhờ bạn: mở hình gốc, tìm vùng chứa lông mày, mắt, miệng
   (tính bằng pixel), rồi `pup char face-box <slug> x y w h`. Khung nên nằm gọn trong mặt, không chạm mũ hay cổ.
5. `pup char express <slug> all`. Biểu cảm có `warning` thì nói rõ để chủ kênh xem kỹ.

## Đưa kết quả lên GitHub
`pup share` ghi hình thu nhỏ và số đo vào `results/`. Commit thư mục đó rồi push bằng tài khoản `ngocanh0202`.
