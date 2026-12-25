# Kho âm thanh, tiếng theo cảnh và đạo diễn

Chủ kênh duyệt ngày 2026-12-26: "duyệt, làm hết cả 4 phần đi".

## Vì sao
AI không nghe được. Muốn AI tự chọn tiếng thì mỗi âm thanh phải có tên và **mô tả nội dung** do người nghe viết. Tool cũng chưa có bước nào nhìn cả tập một lượt: từng ý thì hay, nhưng cả tập có thể chùng hoặc lặp.

## 1. Kho âm thanh
- `Sound` thêm `kind` (nhóm) và `description`. File cũ không có hai trường này vẫn đọc được.
- Tab "Kho hình" đổi tên thành **Kho**, có hai phần Hình và Âm thanh. Phần Âm thanh dùng được khi chưa chốt style: tìm (bỏ qua dấu), lọc nhóm, nghe, thêm, sửa, bỏ khỏi kho.
- Bỏ khỏi kho chỉ đánh dấu `removed`, file còn nguyên để video đang dùng nó không mất tiếng.
- Sửa và bỏ là việc của chủ kênh (`rev`, `ownerSaid`). Agent được thêm mới, kèm mô tả.

## 2. Bộ tiếng có sẵn
- `assets/sounds/pack.json` và các file cạnh nó. Lúc mở, server chép những tiếng chưa có vào kho, id `pack-<slug>`. Tiếng chủ kênh đã bỏ hoặc đã sửa thì không đụng tới.
- Chỉ nhận CC0, từng tiếng ghi trang nguồn. Chủ kênh nghe và chọn trước khi đưa vào.

## 3. Tiếng theo cảnh
- Cảnh có thêm `sounds`: `{ sound, lineId?, at?: 'start' | 'end', volume? }`. Không có `lineId` là đầu cảnh; `at: 'end'` là ngay khi đọc xong câu.
- Cảnh cũ không có `sounds` giữ nguyên giá trị băm, nên các lần duyệt cũ còn hiệu lực.
- Dựng timeline tạo khối tiếng tự động, neo vào câu: đọc lại giọng thì tiếng đi theo. Khối đã bị kéo, chỉnh, xóa thì dựng lại không đụng tới.
- Tiếng ngắn phát hết, độ to 0,6. Tiếng dài hơn 6 giây coi là tiếng nền: độ to 0,2, dừng ở cuối cảnh, vào và ra êm.
- Câu bị bỏ khỏi bản short thì tiếng neo vào câu đó cũng bỏ.
- Trên trang, chuyển câu sang cảnh khác thì tiếng đi theo câu.

## 4. Đạo diễn
- Skill `paper-puppet-director`, đọc qua MCP bằng `read_guide` chủ đề `director`.
- Agent đọc cả tập rồi gửi một lượt góp ý: nhận xét chung và các góp ý, mỗi góp ý gồm loại, ý hoặc câu liên quan, vấn đề, cách sửa đề nghị.
- Chủ kênh chọn **Sửa** hoặc **Bỏ qua** cho từng góp ý, ở bước Lời, mục "Góp ý cả tập". Agent chỉ sửa góp ý được chọn, bằng đường đề xuất sẵn có, rồi báo đã làm gì.
- Lời đổi sau khi góp ý thì lượt đó được đánh dấu đã cũ. Lượt mới không xóa lượt cũ.

## Không làm
AI tự tạo âm thanh; tải từ Freesound ngay trong app (cần khóa API); tự hạ nhạc khi có người nói.
