# Ảnh bìa nổi bật hơn

Ngày 02/01/2027. Chủ kênh đã duyệt ngày 02/01/2027.

## Vì sao

Tập Thánh Gióng sau hơn 4 giờ: 863 lượt hiển thị, tỷ lệ nhấp 1,6%. Số còn nhỏ, nhưng ảnh bìa là thứ đầu tiên người ta thấy, nên đáng làm trước.

Đếm 21 mẫu đã làm của 7 tập:

| Thấy gì | Số mẫu |
|---|---|
| Chữ vàng viền đen | 19 trên 21 |
| Chữ nằm ngang phía trên | 19 trên 21 |
| Có Lính Quèn | 16 trên 21 |
| Nền tối hơn người, hay có quầng sáng | 0 trên 21, vì app chưa làm được |

Người và nền cùng độ sáng nên chìm vào nhau; các tập nhìn như một khuôn; mặt thường nhỏ vì hiện cả người.

Tham khảo: video hướng dẫn làm thumbnail của Quạ HD (nền tối và mờ, quầng sáng sau lưng, chủ thể và chữ mỗi bên một phần, tối dần bốn góc).

**Xong là khi:** thu ảnh bìa còn rộng 168 điểm ảnh vẫn nhận ra ai, mặt gì, và đọc được chữ.

## Cách làm

1. **App tự tách lớp rồi đặt ánh sáng (chọn).** App vốn giữ từng người, từng đồ vật là lớp riêng nên viền gọn, sửa lại được, AI làm được qua MCP.
2. Chỉnh màu cả tấm ảnh sau khi vẽ: nhanh nhưng người và nền cùng tối, không tách được nhau.
3. Xuất từng lớp cho Photoshop: đẹp nhất nếu chủ kênh rành, nhưng mỗi tập thêm việc tay và AI không làm thay được.

## 1. Làm nổi chủ thể

Mẫu có thêm `light`, bỏ trống là như cũ:

- `on`: id của những người, đồ vật được làm nổi, 1-4 thứ.
- `tone`: không khí của nền, theo bảng dưới.
- `strength`: mạnh nhẹ 0-1, mặc định 0,7. Một thanh kéo lo cả độ tối, độ mờ, quầng sáng và bốn góc.

| `tone` | Nền | Quầng sáng | Hợp với |
|---|---|---|---|
| `dem` Đêm | xanh đậm, tối | vàng ấm | bí ẩn, hài tỉnh bơ |
| `lua` Lửa | đỏ nâu, tối | cam | đánh nhau, tức giận |
| `rung` Rừng | xanh lá đậm, tối | vàng chanh | ngoài trời, phiêu lưu |
| `nang` Nắng | giữ sáng, nhạt và mờ đi | trắng | vui, nhẹ nhàng |

Thứ tự vẽ, từ dưới lên: nền và những thứ không được chọn (mờ, tối) → tối dần bốn góc → quầng sáng theo đúng hình dáng chủ thể → chủ thể (đậm màu hơn một chút) → chữ.

- Chọn người đang ở trên đồ vật (bé Gióng trong nôi, tướng trên ngựa) thì đồ vật đó tự được chọn theo, và ngược lại.
- Hiệu ứng gắn vào một người (mồ hôi, dấu "!?") đi theo người đó.
- Chủ thể luôn nằm trên cùng. Cần giữ bụi cây che trước mặt thì chọn luôn bụi cây.
- Bỏ ẩn, ẩn hay dời chủ thể thì quầng sáng theo ngay. Đổi giây lấy hình thì bỏ `light`, vì là cảnh khác; trang nói rõ điều đó.
- Khung nhìn tính một lần từ cả cảnh rồi dùng chung cho mọi lớp, để các lớp không lệch nhau.

## 2. Bốn bố cục có sẵn

| `kind` | Cần | Xếp thế nào |
|---|---|---|
| `can-mat` Cận một mặt | 1 người | mặt cao gần nửa khung, lệch một bên; chữ bên kia |
| `doi-dau` Đối đầu | 2 người | mỗi người một bên, nhìn vào nhau; chữ ở giữa phía trên |
| `to-nho` To và nhỏ | 1 nhỏ, 1 to (người hoặc đồ vật) | thứ to chiếm một phần ba khung, tràn mép; người nhỏ đứng cạnh; chữ phía trên người nhỏ |
| `mon-la` Món đồ lạ | 1 đồ vật, thêm 1 người nếu muốn | món đồ lớn ở một bên, mặt người nhìn vào nó; chữ phía trên mặt |

- Bố cục là **một lần bấm**: nó đặt khung nhìn, chỗ đứng, chỗ của chữ, rồi chủ kênh kéo tay tiếp như thường. Không lưu thành chế độ.
- Nội dung chữ, màu chữ và biểu cảm giữ nguyên. Người, đồ vật không dùng tới thì ẩn đi, bấm là hiện lại.
- `flip` đổi bên trái phải.
- Bấm bố cục thì bật luôn làm nổi cho những thứ vừa chọn, nếu mẫu chưa có.
- Chữ không đè lên mặt và không nằm góc phải dưới, kể cả khi chữ dài xuống hai dòng.

## 3. Tô một từ khác màu

Dòng chữ có thêm `hot` (đoạn chữ cần tô, phải có trong dòng) và `hotColor`. Ví dụ "ĐỨA BÉ **BA TUỔI?**". Chỉ tô chỗ khớp đầu tiên. Sửa lời làm mất đoạn đó thì tự bỏ tô.

## 4. Ba lời nhắc mới

Chỉ nhắc, không chặn xuất.

- **Mặt nhỏ:** không có mặt nào cao từ 22% khung trở lên. Không áp dụng khi ảnh bìa chỉ có đồ vật.
- **Chìm vào nền:** độ sáng và màu quanh viền chủ thể quá gần với chính chủ thể. Chưa chọn chủ thể thì xét người to nhất.
- **Giống tập trước:** so với ảnh bìa đã chọn của 3 tập sửa gần nhất khác. Trùng cả ba điều sau thì nhắc và nói tên tập đó: cùng màu chữ, chữ cùng vùng, và cùng không khí nền (hay cùng không có).

Đã đo trên 21 mẫu có sẵn: mặt to nhất cao 20-43% khung nên giữ mốc 22%. Người khác vùng quanh mình 11-72 điểm (thang 0-255); mốc là 30, và 15 khi đã có quầng sáng. Với mốc đó, 7 trên 21 mẫu cũ bị nhắc chìm nền, 1 bị nhắc mặt nhỏ, 14 bị nhắc giống tập khác.

## 5. Trang và AI

**Trang** (Đăng video, chỉnh ảnh bìa): hàng nút 4 bố cục; mục *Làm nổi* có ô chọn ai, 4 không khí, thanh mạnh nhẹ, nút bỏ; ô tô chữ trong phần chỉnh chữ; một hàng nhỏ cỡ điện thoại đặt mẫu này cạnh bìa 3 tập gần nhất.

**MCP**, trong cùng commit: `make_cover` và `edit_cover` nhận `light`, `layout`, `hot`, `hotColor`. Gửi cùng lúc thì bố cục áp trước, phần chỉnh riêng áp sau. `view_cover` có `beside: true` để AI xem cùng hàng nhỏ như trên trang.

**Skill `paper-puppet-publish`:** ba mẫu phải khác nhau cả khoảnh khắc lẫn bố cục; luôn làm nổi chủ thể; nhân vật chính của tập đứng trước, Lính Quèn chỉ vào khi câu đùa cần; đừng mặc định chữ vàng phía trên; xem `beside` trước khi mời chủ kênh. Thêm một dòng: kênh nào có mục thử nghiệm hình thu nhỏ trong YouTube Studio thì đưa cả 3 mẫu vào đó.

## 6. Giữ nguyên

- Mẫu đã làm vẽ ra **y như cũ**, không đổi điểm ảnh nào.
- Ảnh bìa vẫn không đụng tới timeline và video. Cách vẽ video không đổi.
- Mẫu chủ kênh đã chỉnh hoặc đã chọn thì AI không sửa, chỉ làm mẫu mới. Ai được làm gì giữ như hiện nay.
- Ảnh xuất 1280x720, dưới 2 MB. Vẽ một mẫu có làm nổi không quá 1 giây khi hình đã nạp.
- Chia sẻ tập: `light` chỉ nhắc id khối trong chính mẫu đó, nên không phải khai thêm gì ở `transfer/names.ts`.

## Không làm

Chữ nổi khối 3D (không hợp chất giấy); ghép ảnh ngoài; vẽ bìa bằng ComfyUI; ảnh bìa cho short; tự đăng hay tự đọc số liệu YouTube; tự đổi mẫu đã có.

## Kiểm tra

- **Test tự động:** mẫu cũ không đổi điểm ảnh; nền tối đi mà chủ thể không tối; người trong nôi kéo theo nôi; các lớp không lệch; từng bố cục với nhân vật cao, thấp, ngồi trên đồ vật và chữ dài, không che mặt, không ra ngoài khung; tô chữ khi xuống dòng; ba lời nhắc có và không; AI bị chặn ở mẫu của chủ kênh; MCP nhận đủ trường mới.
- **Nhìn thật:** trang ở nền sáng và tối; ảnh ở cỡ 168 điểm.
- **Thử trên bản sao tập Thánh Gióng:** làm 3 mẫu mới, đặt cạnh 3 mẫu cũ để chủ kênh so. Dữ liệu thật không bị đụng tới.
