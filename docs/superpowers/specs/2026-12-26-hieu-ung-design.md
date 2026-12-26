# Hiệu ứng cắt giấy

Chủ kênh đã xem phác thảo và chọn cả 12 (2026-12-26).

## Mục tiêu
Chuyển cảnh, thời tiết và dấu nhấn kiểu cắt giấy, dùng được cho mọi tập, chỉnh tay được và AI đặt được. Không cần file hình, không cần ComfyUI.

## Cách làm
- Đã cân nhắc: video phủ có sẵn (nặng, lệch style, vướng giấy phép), hình PNG theo khung (phải vẽ và duyệt), vẽ bằng nét trong code. Chọn cách cuối: nét nào cũng đúng kiểu giấy, chạy giống nhau ở trang xem thử và bản xuất.
- `src/shared/fx.ts`: danh sách, tên tiếng Việt, độ dài mặc định, tiếng hợp với nó. `src/shared/drawFx.ts`: cách vẽ, chỉ phụ thuộc giờ và cỡ khung.
- Timeline có thêm track `fx`; `ref` là tên hiệu ứng, `who` là người được nhấn. Cảnh có thêm `fx`, cách gắn vào câu giống `sounds`.
- **Chuyển cảnh** luôn ở đầu cảnh, vẽ khung cuối của cảnh trước đè lên cảnh mới. Không làm video dài thêm, giọng không bị dời. Cảnh đầu tiên thì chuyển từ giấy trắng. Cảnh mở đầu short bỏ chuyển cảnh.
- **Phủ lên cảnh:** mưa và lá kéo tới hết cảnh; chớp và khói diễn một lần. Chớp chỉ sáng một lần, không nháy.
- **Nhấn nhân vật** tự tìm chỗ theo người được nhấn và luôn nằm trong khung; chủ kênh kéo đi được. Khung dọc có chỗ riêng.
- Thêm trên timeline thì kèm tiếng hợp với nó nếu kho có. AI đặt trong cảnh thì tự chọn tiếng, để không bị hai tiếng.

## Chưa làm
Chỉnh màu, chữ trong dấu, và tự thêm hiệu ứng mới từ app.
