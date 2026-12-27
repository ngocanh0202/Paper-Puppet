# Nhân vật của kênh

Chủ kênh yêu cầu ngày 2026-12-27: có một nhân vật là chính mình, không có trong truyện gốc, tham gia vào truyện và kể lại. "Chỉ là một thằng lính quèn thôi."

## Vì sao

Tập Thánh Gióng có 116/122 câu là lời kể và 0/95 cảnh có người dẫn chuyện: bộ skill coi người dẫn là một giọng đọc nên AI viết thành thuật lại.

## Cách làm

- **`host` trong hồ sơ kênh:** tên, ngoại hình, tính cách. Mặc định là *Lính Quèn*; `null` là tắt; hồ sơ lưu từ bản cũ thì tự có mặc định. `slug` tính từ tên nên mọi tập dùng chung một hình trong kho.
- **Ngoại hình của Lính Quèn:** khuôn mặt của icon app (đầu giấy kem, hai chấm mắt, một đường cắt ngang làm miệng, không tai mũi) mặc đồ lính nghèo: nón dấu, áo rách, khăn đỏ, gùi, giáo, băng cá nhân. Dáng lùn, đầu to, cao 0,7 lần người lớn khác. Nhìn là biết không thuộc về truyện. Trong bộ khung giấy, khuôn mặt này là `cat-ngang`: chọn nó thì tai, mũi, mắt, lông mày, râu, da đổi theo cho hợp, và 8 biểu cảm vẽ bằng dáng của đường cắt (`slit` trong `face.ts`). Người bốc ngẫu nhiên không bao giờ ra mặt này. Kênh đã lưu ngoại hình riêng thì giữ nguyên.
- **`role` của góc kể:** host đứng phe nào, làm vai gì, muốn gì, bị ai cản. Phe và vai do chủ kênh trả lời cho từng tập, AI phải hỏi. Kênh có host mà thiếu `role` thì server từ chối góc kể đó.
- **Host nói lời kể.** `narration` vẫn do `nguoi-dan-chuyen` nói trong kịch bản, để luật sự kiện và nguồn không đổi. Lúc dựng, host có mặt trong cảnh thì chính họ mở miệng và nhìn khán giả; vắng mặt thì là giọng ngoài hình. Lời host nói với nhân vật khác là `dialogue`, luôn `invented`.
- **Đo để nhắc, không chặn:** `narrated` (phần thời lượng là lời kể, nên dưới 0,6) và `hostScenes`. Trang nhắc khi quá nhiều lời kể; báo cáo của chế độ tự động nhắc thêm khi host chưa xuất hiện ở cảnh nào.
- Host không được đổi kết quả hay giành công của nhân vật thật, và biết vắng mặt ở đoạn mất mát.

## Gia vị phụ, và đưa vào tập đã viết

Chủ kênh nói rõ thêm cùng ngày: host là "một gia vị phụ làm tăng sự thú vị", đứng phe nào cũng được, kể cả phe địch, chế thoải mái miễn giữ tinh thần truyện gốc. Bản đầu bắt host có mặt ở mọi ý và quá nửa số cảnh là quá tay, đã bỏ.

- Host có một tuyến nhỏ có đầu có đuôi, không cần có mặt ở mọi ý.
- Tập đã có lời thì chen theo quy trình góp ý cả tập, chủ kênh chọn từng chỗ.
- Chọn cách diễn mới thì câu y hệt câu đang dùng giữ nguyên `id` (`keepIds` trong `script.ts`). Giọng đã thu, cảnh và short bám theo `id`, nên chen thêm câu không làm mất chúng.

Đã cân nhắc: cho host thay hẳn `nguoi-dan-chuyen` trong dữ liệu. Bỏ, vì phải đổi mọi tập đang có và lời kể ngoài hình vẫn cần.
