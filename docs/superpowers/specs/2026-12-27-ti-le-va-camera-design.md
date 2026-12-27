# Tỉ lệ và camera

Trạng thái: chủ kênh đã duyệt 2026-12-27. Đợt 1 trong các đợt xử lý [issue 1](https://github.com/ngocanh0202/Paper-Puppet/issues/1).

## Vì sao
Tập Thánh Gióng có 95 cảnh nhưng cảnh nào cũng cùng một cỡ khung:

- Người nào cũng cao 72% khung, đạo cụ nào cũng 32%. Gióng 3 tuổi cao bằng mẹ, gà cao gần nửa người.
- Nền tự phóng to ở cả 95 cảnh, kể cả cảnh ghi "tĩnh".
- "Cận cảnh", "lia", "lùi ra" chỉ là chữ trong ô Chuyển động, máy không đọc. Muốn có thì phải chỉnh tay từng khối, và chưa ai làm.

## Kết quả cần đạt
1. Nhìn vào biết ngay ai là trẻ con, ai là người lớn, con gà nhỏ cỡ nào.
2. Mỗi cảnh có cỡ cảnh và cách camera di chuyển, chọn lúc chia cảnh, dựng ra đúng như vậy.
3. Camera chạy theo được một người đang chạy ngang.
4. Không ai chọn gì thì camera đứng yên.

**Không làm trong đợt này:** bước chân, cúi lạy, nét mặt chuyển dần (đợt nhân vật); đám đông, đồ nằm trên đất (đợt bối cảnh); giọng (issue 2).

**Không được xảy ra:** chỗ chủ kênh đã kéo tay bị xê dịch; bản xem thử khác bản xuất; tập cũ tự đổi khi chưa bấm dựng lại.

## Các cách đã cân nhắc
| Cách | Được | Mất |
|---|---|---|
| Chỉ sửa skill, để AI chỉnh từng khối | Không phải viết code | Không có camera thật. AI đã từng bỏ qua bước này |
| Giả camera bằng cách dời từng hình trong cảnh | Ít đụng phần vẽ | Người, đồ, nền phải dời khớp nhau; kéo tay một hình là lệch |
| **Camera là một khối riêng trên timeline** | Mọi thứ trong cảnh đi cùng nhau. Khóa, hoàn tác, cắt khối, MCP dùng lại cái đang có | Phải sửa phần kéo thả trên khung xem |

Chọn cách cuối. Đây là lựa chọn của người viết, chủ kênh duyệt cùng bản này.

## 1. Cỡ thật
- Nhân vật và đạo cụ có thêm `size`: cao bằng bao nhiêu lần **một người lớn**. Người lớn là 1, trẻ 3 tuổi 0,55, gà 0,25, ngựa 1,1. Nhận từ 0,03 tới 4.
- Chưa ai đặt thì app đoán. Người: mô tả có chữ trẻ em, hoặc dáng `tre-em`, là 0,55; mô tả nói là lùn (`lùn`, `short-statured`, `dwarf`) là 0,7; còn lại là 1. Đạo cụ: theo bảng cỡ của các món trong bộ khung giấy; không nhận ra thì 0,44, tức cỡ hiện nay so với người.
- Chỉnh ở tab Nhân vật và tab Kho, bằng thanh kéo cạnh bóng một người lớn để so. AI đặt được khi chủ kênh chưa đặt; chủ kênh đặt rồi thì AI chỉ đổi khi được bảo.
- Đổi cỡ thì các tập có dùng hình đó hiện "đã cũ". Bấm dựng lại mới đổi.
- Khung dọc đang co từng hình cho vừa bề ngang, làm mất tỉ lệ. Sửa thành co cả nhóm theo cùng một hệ số.

## 2. Camera của cảnh
Cảnh trong storyboard có thêm `shot`:

```json
{ "shot": { "size": "can", "move": "day-vao", "who": "me-giong" } }
```

| `size` | Khung hình |
|---|---|
| `toan` | Thấy hết nền, người lớn cao 50% khung |
| `trung` | Người lớn cao 72% khung, như hiện nay |
| `can` | Từ ngực trở lên của `who` |

| `move` | Camera |
|---|---|
| `yen` | Đứng yên |
| `day-vao`, `lui-ra` | Tiến vào hoặc lùi ra chậm, tới hết cảnh |
| `lia-trai`, `lia-phai` | Lia ngang |
| `theo` | Bám theo `who` |

- Bỏ trống `shot`: có 1-2 người là `trung`; 3 người trở lên hoặc không có ai là `toan`; luôn `yen`.
- Bỏ trống `who`: lấy người nói câu đầu của cảnh, không có thì người đứng gần giữa nhất.
- `trung` tự lùi ra vừa đủ khi có người cao hơn khung, như Gióng lúc đã lớn.
- Camera không bao giờ ra ngoài mép nền. `can` phóng tối đa 3 lần với người lớn để hình không vỡ; người nhỏ (trẻ em) được tới 4,5 lần, vì 3 lần thì vẫn thấy cả người.
- Phụ đề, bảng thời gian, mưa, chuyển cảnh dính vào khung, không phóng theo camera. Dấu "!?" và tia sáng đi theo người.
- Bản dọc giữ cách xếp riêng của nó: `can` phóng vào `who`, `theo` giữ `who` ở giữa, `lia` rút ngắn cho vừa bề ngang.
- Ô chữ Chuyển động vẫn còn để ghi ý đồ.

## 3. Chạy ngang
- Nhân vật trong cảnh có thêm `go`: đi tới `left`, `center`, `right`, hoặc ra khỏi khung bằng `out-left`, `out-right`; `goAt` là câu bắt đầu đi, bỏ trống là đầu cảnh.
- Trong lúc đi, người tự quay mặt về hướng đi và nhún theo nhịp. **Chân chưa bước** cho tới đợt nhân vật.
- Đi cùng `move: "theo"` thì camera bám theo, trễ một nhịp cho mềm.
- Chạy đường dài: nền được nối thêm bằng chính nó lật gương, tối đa một màn mỗi bên. Đã xem thử: hai mặt trời trông rất lộ, nên phần nối thêm được vẽ riêng không có mặt trời, mặt trăng. Cây và nhà vẫn lặp lại.

## 4. Nền có chiều sâu
- Nền của bộ khung giấy được vẽ lại từ công thức thành hai tờ: **xa** (trời, mây, núi) và **gần** (mặt đất, nhà, cây). Khi camera chạy ngang, tờ xa trôi bằng 40% tờ gần. Nền trong nhà giữ một tờ.
- Hai tờ này vẽ to hơn hình đã duyệt để cận cảnh không mờ. Cất riêng, không đụng hình đã duyệt, không cần duyệt lại.
- Nền ComfyUI hoặc hình có sẵn là một tờ liền: vẫn lia và phóng được, nhưng không có chiều sâu và cận cảnh sẽ mờ hơn.

## 5. Trên trang và MCP
- **Storyboard:** mỗi cảnh thêm ba ô chọn *Cỡ cảnh*, *Camera*, *Nhìn vào ai*; mỗi nhân vật thêm ô *Đi tới*.
- **Dựng video:** thêm hàng *Camera* trên timeline. Cắt khối camera làm hai để đổi cỡ giữa cảnh. Chọn khối thì hiện khung đầu và khung cuối, kéo được.
- **Kéo hình** trên khung xem phải đúng tay ở mọi cỡ cảnh.
- **MCP:** gửi cảnh nhận `shot`, `go`; chỉnh timeline nhận khối `camera`; thêm công cụ đặt cỡ, cả bản của agent lẫn bản làm thay chủ kênh. `view_frame` thấy đúng như bản xuất.

## 6. Skill
- `paper-puppet-script`: mỗi cảnh phải ghi `shot`. Người di chuyển thì dùng `go`, không chỉ viết bằng chữ.
- `paper-puppet-director`: bỏ cách chỉnh cỡ người bằng tay để ra toàn cảnh, cận cảnh. Thay bằng `shot`: ý mới mở bằng `toan`, đối thoại dùng `trung`, phản ứng dùng `can`; không để quá ba cảnh liền cùng cỡ; `theo` chỉ dành cho lúc có người chạy.
- `paper-puppet-characters`: kiểm tra `size` của cả đoàn trước khi dựng.

## 7. Tập cũ
- Mở tập cũ không đổi gì. Bấm dựng lại mới có cỡ thật và camera; cảnh chưa có `shot` dùng mặc định ở mục 2.
- Hình đã kéo tay thì đổi số liệu để hiện ra **đúng chỗ cũ, cỡ cũ** trên khung ngang.
- Nền đã tự chỉnh hiệu ứng thì giữ. Nền chưa ai đụng thì bỏ phóng to tự động.

## Chi tiết cho người làm
- Thêm track `camera`. Khối có `place` (tâm nhìn; `scale` là độ phóng, 1 là thấy hết nền), `to` (khung cuối, có thể trống) và `who` (bám theo). Phép biến hình áp dụng trong `drawScene`, cho nền, người, đạo cụ và dấu nhấn.
- Tọa độ trong cảnh là tọa độ của `toan`: người lớn 0,5, chân ở 0,95. Ba chỗ đứng là 0,31, 0,5 và 0,69, để qua `trung` (phóng 1,44) ra đúng 0,22, 0,5 và 0,78 như hiện nay.
- Hình người được cắt sát mép nên cỡ vẽ là `0,5 × size`, không dựa vào khoảng trống trong ảnh.
- `go` thành trường `path` của khối nhân vật. Vị trí ở giây `t` tính từ một hàm thuần, dùng chung cho vẽ, camera và khung bắt chuột.
- `drawFrame` vẫn là hàm thuần theo `t`: độ trễ của camera tính bằng công thức, không cộng dồn qua các khung.
- `forShort` phải cắt đúng cả khối camera và `path`.
- Hai tờ nền làm như hình quay mặt ở `turns.ts`: vẽ khi cần, cất cạnh hình gốc, có số phiên bản.

## Cách kiểm tra
- Test: mặc định camera đứng yên; `trung` với người lớn cho chỗ đứng và cỡ như trước; trẻ em thấp hơn mẹ ở cả khung ngang và dọc; camera không lộ mép nền; hình kéo tay không xê dịch sau khi dựng lại; short cắt đúng.
- Đo thời gian vẽ một khung Full HD trước và sau.
- Chép dữ liệu Thánh Gióng ra thư mục tạm, dựng lại 6 cảnh: 1 (dấu chân), 15 (gà), 24 (cận cảnh Gióng), 66 (Gióng vươn vai), 72 (ra trận, chạy) và 78 (lạy mẹ). Đặt cạnh khung cũ để chủ kênh so.
