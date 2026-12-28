# Nhạc nền, khớp chân, đánh nhau, góc quay

Chủ kênh yêu cầu ngày 28/12/2026, sau khi xem tập Thánh Gióng: muốn nhạc nền như kênh Thanh Pahm, và thấy góc quay, đánh nhau, cảnh cưỡi ngựa, cảnh nằm nôi chưa được. Đã duyệt hướng làm và thứ tự: **nhạc → khớp chân và dáng → đánh nhau → góc quay**.

## Vì sao đang chưa được (đo trên tập Thánh Gióng, 111 cảnh)
- Kho không có bản nhạc nào; tiếng dài bị dừng ở cuối cảnh.
- Người chỉ có dáng đứng. Người cưỡi ngựa, em bé trong nôi thật ra đứng phía sau đồ vật, nên chân thò ra bên dưới.
- Đánh nhau chỉ có một cử chỉ chém. Không chạm vào ai, người kia không phản ứng.
- 65 trên 112 khối camera đứng yên; 170 trên 201 lượt người đứng đúng ba chỗ mặc định, chân cùng một hàng.

## Không làm
- Không tự tải hay tự gắn nhạc chủ kênh chưa chọn. Bộ đi kèm app chỉ nhận bài họ đã chọn.
- Không quay vòng quanh người, không nhìn từ trên xuống: hình là giấy phẳng.
- Nhân vật ComfyUI không có khớp chân, vì chân dính liền trong ảnh.
- Chân không mượt như phim hoạt hình: bước theo nhịp giật của con rối giấy.

## 1. Nhạc nền
- `music` nằm trong timeline: danh sách đoạn nhạc `{id, sound, from, to, volume}`; `from`, `to` là id cảnh (gồm cả cảnh `to`). Gắn theo cảnh nên thu lại giọng hay chia lại cảnh thì nhạc vẫn đúng đoạn, và short lấy đúng phần của nó.
- Nhạc ngắn hơn đoạn thì lặp, nối chồng nhau. Hai đoạn chồng nhau thì đoạn bắt đầu sau thắng. Có người nói thì tự nhỏ lại.
- Đoạn chủ kênh đặt thì `owner: true`: agent không đổi, không bỏ.
- Âm thanh có `credit`; giấy phép CC BY thì video phải ghi nguồn. App soạn sẵn phần ghi nguồn cho từng video.
- Bộ đi kèm app có 18 bài chủ kênh bảo thêm hết (28/12/2026): 14 bài CC BY của Kevin MacLeod có sẵn phần ghi nguồn, 4 bài CC0. Kho giữ chúng ở dạng nén (`.ogg`), lúc trộn mới giải nén.

Cách khác đã cân nhắc: để nhạc là khối `sound` kéo dài qua nhiều cảnh. Bỏ, vì khối thuộc về một cảnh: xóa cảnh đó là mất nhạc, và short không có cảnh đầu thì mất nhạc.

## 2. Khớp chân và dáng
- Mỗi chân có đùi, cẳng, bàn; gập ở hông và gối, vẽ từ công thức như tay. Bộ rối có thêm mảnh chân và mảnh thân không chân.
- Dáng (`pose`): `dung`, `ngoi`, `cuoi`, `nam`, `quy`, `nga`, `tan`, `da`. Đi và chạy tự có bước chân khi người di chuyển.
- Gắn vào đồ vật (`on`): người ngồi trên lưng ngựa, nằm trong nôi, đi theo đồ vật đó. Đồ vật có chỗ ngồi và phần che phía trước.
- Quần và giáp trước; tà dài thì chỉ mũi chân thò ra khi đi, và rẽ tà khi cưỡi.

## 3. Đánh nhau
- Đòn là **một khối hiệu ứng**: `don-chem`, `don-dam`, `don-do`, `don-huc`, `don-quet`. `who` đánh `foe`; `don-quet` hạ mọi người ở phía trước. `fall` đổi việc ngã hay không, `volume` 0 là tắt tiếng.
- Lấy đà, lao tới, vệt vung, khựng hình, rung, tiếng va, văng ra đều tính từ khối đó (`src/shared/fight.ts`).

Cách khác đã cân nhắc: đổi đòn ra cử chỉ, đường đi, hiệu ứng và tiếng riêng. Bỏ, vì dời hay xóa một đòn sẽ phải sửa năm sáu khối và rất dễ lệch nhau.

## 4. Góc quay
- Thêm cỡ `qua-vai`, `dac-ta`; cách di chuyển `phong-nhanh`, `nghieng`; người đứng gần, xa (`depth`).
- `check_render` nhắc khi nhiều cảnh liền nhau cùng cỡ, cùng chỗ đứng.

## MCP
Mỗi phần có công cụ hoặc tham số tương ứng trong cùng lần làm, và phần hướng dẫn cho đạo diễn.
