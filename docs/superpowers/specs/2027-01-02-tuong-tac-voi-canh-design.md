# Nhân vật tương tác với cảnh

Chủ kênh xem tập Sơn Tinh Thủy Tinh và thấy "hơi yếu về tương tác nhân vật với các cảnh xung quanh". Đo trên dữ liệu thật ngày 02/01/2027, trước khi sửa:

| Tập | Cảnh | Cảnh không có việc gì | Đạo cụ không ai đụng tới |
|---|---|---|---|
| Sơn Tinh Thủy Tinh | 43 | 24 | 12 trên 12 |
| Tấm Cám | 87 | 61 | 22 trên 25 |
| Sự tích dưa hấu | 90 | 74 | 15 trên 19 |
| Thánh Gióng | 72 | 14 | 8 trên 11 |

"Có việc" là cảnh có cử chỉ riêng, đi lại, dáng khác đứng, ngồi, nằm, đòn đánh hoặc đồ vật tự chuyển động. Khua tay khi nói và nhún theo lời là app tự thêm cho mọi người nên không tính.

**Vì sao:** không lời nhắc nào của app nói tới việc này; các skill chỉ dạy cỡ cảnh và nhịp cắt; và tool thiếu đúng những động tác hay gặp nhất: cầm, trao tay, mọc lên, nhảy ra, làm cử chỉ đúng một câu cho trước.

**Không làm:** đổi hình của tập đã dựng; chặn gửi cảnh khi thiếu tương tác.

## 1. Ba hiệu ứng đồ vật mới

| Tên | `who` | `foe` | Chuyện gì xảy ra |
|---|---|---|---|
| `cam-lay` | người | món đồ | món đồ tới tay người đó trong 0,5 giây rồi đi theo họ tới hết cảnh, vẽ trước thân |
| `moc-len` | món đồ | không có | chưa hiện trước đó; trồi từ dưới lên đúng chỗ của nó |
| `nhay-ra` | món đồ | người, bỏ trống được | chưa hiện trước đó; bật từ chân người đó thành vòng cung rồi nảy xuống chỗ của nó |

- Hai khối `cam-lay` cùng món, khác người là trao tay: khối sau bắt đầu từ tay người trước, không phải từ dưới đất.
- Ai `cam-lay` thì tay tự đưa ra (cử chỉ mới `dua-ra`), trừ khi cảnh đặt `khong` hoặc chủ kênh đã chỉnh cử chỉ.
- Hiệu ứng cũ giữ nguyên cách chạy, nên video đã dựng không đổi hình.

## 2. Cử chỉ đúng câu

Người trong cảnh có thêm `gestureAt`: id của câu mà cử chỉ bắt đầu cùng. Bỏ trống thì như trước, là câu đầu của chính họ. Nhờ vậy người không nói cũng phản ứng được đúng lúc.

## 3. Ba lời nhắc mới khi soát cảnh

Hiện ở `check_scenes`, trang Kịch bản và báo cáo tự động. Chỉ nhắc, không chặn.

- `idle`: từ bốn cảnh liền nhau có người mà không ai làm gì ngoài đứng, ngồi nói.
- `unused`: đạo cụ có mặt trong tập mà không cảnh nào có người ở trên hay hiệu ứng nào đụng tới.
- `deed`: lời có chữ chỉ động tác ("rơi trúng", "đưa đây", "vẫy tay"...) mà cảnh đó không có việc gì.

`deed` dò theo một danh sách chữ nên có lúc nhắc nhầm câu kể việc ở nơi khác. Chữ nhiều nghĩa ("đào", "kéo") không đưa vào.

## 4. Hướng dẫn

Skill mới `paper-puppet-interaction` (`read_guide interaction`, lệnh gọi sẵn `tuong-tac`). Các skill khác trỏ tới nó ở đúng bước cần. `AGENTS.md` thêm luật: tạo hay sửa một skill thì rà lại toàn bộ skill.
