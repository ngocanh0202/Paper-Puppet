# Bộ khung giấy: AI tự vẽ không cần ComfyUI

Chủ kênh duyệt ngày 26/12/2026: "duyệt, làm theo kiểu bộ khung đó đi. Đa dạng nhiều vào nhé".

## Vì sao
Model AI chỉ trả ra chữ (chủ kênh dùng Qwen 4) vẫn vẽ được nhân vật, nền, đạo cụ, để nháp hoặc dùng luôn. Bắt model vẽ người từ trang trắng thì tay chân lệch và mỗi người một kiểu, nên app giữ sẵn các món; model chọn món, màu, và chỉ vẽ SVG cho món còn thiếu.

## Cách đã cân nhắc
1. **Bộ khung và SVG vẽ thêm** (đã chọn): kiểu vẽ, khuôn mặt do app giữ, ít phụ thuộc model. Đổi lại phải có thật nhiều món để không giống nhau.
2. SVG tự do hoàn toàn: đa dạng nhất nhưng dễ hỏng dáng, không giữ được thân giống nhau giữa các biểu cảm.
3. Chỉ dùng ComfyUI: cần card và model 12,5 GB.

## Quyết định
- **Một nơi vẽ:** `src/shared/paper/` tạo SVG, dùng chung cho trang (xem ngay khi chỉnh) và server (`sharp` đổi sang PNG).
- **Công thức phẳng:** mỗi nhân vật là một danh sách trường tên món và màu, trường nào bỏ trống thì có mặc định. Model nhỏ điền JSON phẳng ít sai hơn. Sai tên món thì lỗi nói rõ các món có thật.
- **Công thức lưu trong hình** (`ImageAsset.recipe`), nên từ hình gốc vẽ ra được mọi biểu cảm ngay lập tức.
- **Thân giống từng pixel:** thân, mũ vẽ một lần; mỗi biểu cảm chỉ dán lớp mặt. Khung mặt tự tính, không cần khoanh.
- **Hạt giấy tính một lần:** trang để trình duyệt tính bằng bộ lọc SVG; server dùng đúng hàm nhiễu đó nhưng giữ lại kết quả, nên mỗi hình chỉ khoảng một giây.
- **Vẫn duyệt như cũ:** hình vào danh sách phương án ở trạng thái chờ. Không tự chọn hình gốc, không tự duyệt.
- **Style "Giấy xếp lớp"** vẽ ngay 3 nhân vật mẫu để chủ kênh chốt khi chưa có ComfyUI. ComfyUI về sau lấy chính hình đó làm mẫu. Kênh đang khóa style khác thì hình bộ khung kèm lời nhắc có thể lệch kiểu.
- **SVG vẽ thêm** chỉ nhận thẻ hình cơ bản, màu và số. Không ảnh ngoài, không script, không style, không tham chiếu. App ghi lại từ dữ liệu đã đọc chứ không chép nguyên chuỗi. Mỗi `<g>` ngoài cùng là một tờ giấy, app tự thêm viền, bóng, vân.
- **Chống giống nhau:** hình mới quá giống nhân vật có sẵn thì báo cho agent biết nên đổi món nào.
- **Vẽ hết những thứ còn thiếu** theo storyboard: `paper` lắp nháp theo tên và mô tả (không cần AI), món nào không khớp thì báo để agent vẽ riêng; `comfy` gửi mọi lượt vẽ. Thứ đang có hình chờ duyệt thì bỏ qua, nên bấm lại không vẽ trùng.
- Trang có khung "Lắp từ bộ khung" để chủ kênh tự chọn món, đổi màu, đổi ngẫu nhiên, không cần AI. MCP có đủ việc tương đương và trả hình về để model tự xem.
