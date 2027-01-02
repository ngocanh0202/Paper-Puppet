# Hình sống động hơn, và AI nhớ lời chê

Ngày 02/01/2027. Chủ kênh đã duyệt ngày 02/01/2027. Làm sau [ảnh bìa](2027-01-02-anh-bia-noi-bat-design.md) và sau khi phần tương tác với cảnh (`2027-01-02-tuong-tac-voi-canh-design.md`, phiên khác đang làm) đã vào bản chính.

## Vì sao

Đo trên 8 tập đã dựng, 632 cảnh:

| Thấy gì | Số |
|---|---|
| Lượt nhân vật có chớp mắt | 0 (hiệu ứng có sẵn, không ai đặt) |
| Lượt nhân vật có mặt mà cả cảnh không nói | 420 |
| Cảnh có từ hai người trở lên | 531 |
| Lần camera lùi ra | 5, đều ở Thánh Gióng |

App đã tự nhún người đang nói và tự quay đầu người nghe sang người nói. Ngoài hai việc đó, ai không có việc thì đứng như ảnh chụp.

Lời chê thì nằm trong ghi chú của từng tập: tập Sơn Tinh có 11 cái ("camera zoom cận cảnh quá", "thoại khó hiểu quá"...). AI làm tập sau không đọc tới chúng.

Tham khảo: video của Tre Motion về làm hoạt hình bằng Claude.

## Nguyên tắc chung

**Video đã dựng giữ nguyên hình.** Timeline có thêm dấu `lively`, chỉ đặt khi dựng **lần đầu** một tập. Tập cũ dựng lại, sửa cảnh hay thêm cảnh đều không tự có. Muốn bật cho tập cũ thì chủ kênh bấm một nút trên trang, hoặc bảo AI; đây là sửa video nên vẫn hỏi trước, ghi vào *AI đã sửa* và lấy lại được. Phần 1 và phần 5 theo dấu này. Phần 2 và 4 chỉ có khi cảnh ghi ra.

**Mọi chuyển động tính từ giây `t`,** không dùng số ngẫu nhiên lúc vẽ: bản xem thử và bản xuất giống hệt nhau.

Đã cân nhắc thêm hiệu ứng vào từng khối nhân vật thay vì dùng một dấu: dễ hơn, nhưng danh sách hiệu ứng đầy rác, chủ kênh đã khóa khối nào thì khối đó không có, và tắt thì phải gỡ từng cái.

## 1. Tự chớp mắt, thở, nhún khi dừng

| Việc | Thế nào |
|---|---|
| Chớp mắt | nhắm 0,15 giây, cách nhau 2,5-5 giây, mỗi người một nhịp; thỉnh thoảng chớp đôi |
| Thở | thân cao thêm rồi trở lại dưới 1%, chu kỳ khoảng 3,5 giây, chân không rời đất |
| Dừng bước | tới nơi thì người chúi nhẹ theo hướng đi rồi bật lại trong 0,35 giây; chạy thì mạnh hơn đi |

- Đang đánh nhau, đang ngã, quay lưng thì không áp dụng những gì không hợp. Đã có `chop-mat` đặt tay thì nhịp tự động nhường. Người ngồi trên đồ vật không thở làm đồ vật phồng theo.
- Nhân vật vẽ bằng ComfyUI không có hình nhắm mắt: vẫn thở và nhún, không chớp.
- Con vật, đồ vật không thở.
- **Lời nhắc "hình đứng yên" không tính chớp mắt và thở là chuyển động.** Nếu tính thì lời nhắc đó mất tác dụng.
- Cảnh cần người đứng im phăng phắc thì ghi `frozen: true` cho người đó.

## 2. Người nghe phản ứng trễ một nhịp

Trong cảnh, mỗi người có thêm `reacts`: danh sách `{ lineId, kind, part? }`.

| `kind` | Chuyện gì xảy ra |
|---|---|
| `gat` | gật đầu hai cái |
| `lac` | lắc đầu hai cái |
| `giat-minh` | nảy lùi một chút, rồi về chỗ |
| `liec` | quay đầu sang người vừa nói, giữ gần một giây rồi quay lại |
| `sung` | đứng im, không thở không chớp, 1 giây, rồi chớp mắt hai cái |

- Mặc định bắt đầu **0,25 giây sau khi câu đó dứt**. `part` (0-1) là giữa câu. Cảnh hết sớm quá thì app tăng khoảng nghỉ cuối cảnh cho đủ, trừ khi chủ kênh đã chỉnh khoảng nghỉ đó.
- **AI chọn, app không tự đoán** gật hay giật mình: đoán sai là gật đầu với lời từ chối.
- Khác với `gestureAt` ở phần tương tác: cái đó là tay, bắt đầu **cùng** câu; cái này là đầu và cả người, **sau** câu. Dùng chung được.
- `check_scenes` nhắc khi từ bốn cảnh đối thoại liền nhau mà không người nghe nào phản ứng. Mỗi cảnh nên có nhiều nhất một phản ứng, trừ cảnh cả đám cùng giật mình.

## 3. Luật của kênh, rút ra từ lời chê

Hồ sơ kênh có thêm `rules`: `{ id, text, about, from? }`. `about` là lúc cần đọc: lời, cảnh, hình và video, giọng, ảnh bìa. `from` là tập và phút giây của lời chê.

- **Thêm luật:** trên trang, mỗi ghi chú ở tab Dựng video có nút *Ghi thành luật của kênh*, mở sẵn câu để sửa cho gọn. Xem, sửa, xóa ở hồ sơ kênh. Tối đa 40 luật, mỗi luật 200 ký tự, để AI đọc nổi.
- **Chỉ chủ kênh quyết.** AI thấy ghi chú lặp lại thì đề nghị câu luật rồi hỏi; được đồng ý mới ghi, kèm `ownerSaid`. Chế độ tự động cũng không tự ghi.
- **AI chắc chắn đọc:** luật đi kèm kết quả của chính công cụ đang dùng, không trông vào việc AI nhớ đọc hồ sơ. `get_channel_profile` trả hết; `read_episode`, `check_scenes`, `get_voice`, `get_timeline`, `get_publish` trả phần của bước đó.
- Luật chọi với skill thì luật thắng. Luật không đè được các luật an toàn của app.
- Luật không đi theo gói chia sẻ tập.
- Lần đầu: mình đề nghị vài luật từ 12 ghi chú đang có để chủ kênh chọn, không tự ghi.

## 4. Camera kéo ra để lộ bất ngờ

Thêm cách di chuyển `lo-ra`, *Kéo ra để lộ*: bắt đầu từ **khung ngay trước đó**, kéo nhanh ra cỡ cảnh mới trong 0,5 giây, hãm lại rồi đứng yên. Ví dụ: mặt Lính Quèn khoe "một mình tôi cân hết" (cận), kéo ra thấy cả đám quân địch sau lưng.

- Dùng trong `cuts`, đúng ở chữ cần lộ. Đặt cho khung đầu cảnh thì giữ cận mặt `who` 1 giây rồi mới kéo.
- Chỉ kéo **ra**: cỡ mới không rộng hơn khung trước thì `check_scenes` báo. Cỡ mới mà không lộ thêm ai hay thứ gì thì nhắc.
- Mỗi tập 2-3 lần; từ lần thứ 4 thì nhắc. Không có lần nào thì không nhắc, vì có chuyện không cần.
- Không thêm kiểu phóng to từ từ nào. `day-vao` giữ như cũ, skill vẫn bảo đừng dùng.

## 5. Ánh sáng và chiều sâu

App đã có hai tờ nền xa, gần trôi lệch nhau. Tập `lively` có thêm:

- **Bóng dưới chân:** vệt tối dẹt dưới mỗi người và đồ vật đứng trên đất; nhảy lên thì nhỏ và nhạt đi. Đang cưỡi, đang bay, nằm trong nôi thì không có bóng riêng.
- **Tờ nền xa nhạt đi** một chút về màu trời, để người nổi lên.
- **Màu ánh sáng theo giờ của cảnh,** phủ nhẹ lên cả người lẫn nền, và tối dần ở bốn góc.

Không khí tự lấy từ trời trong công thức của nền, chủ kênh và AI không phải đặt:

| Trời của nền | Ánh sáng |
|---|---|
| ban ngày, sương | gần như không đổi |
| bình minh, hoàng hôn | vàng cam |
| đêm | xanh đậm, góc tối hơn |
| bão | xám lạnh |
| trời đỏ lửa | cam đỏ |
| trong nhà | ấm, góc tối |

- Nền vẽ bằng ComfyUI không có công thức: chỉ có bóng dưới chân.
- Cảnh đặt khác thì ghi `light`: một trong `ngay`, `chieu`, `dem`, `bao`, `lua`, `nha`, hoặc `khong` là tắt. Cảnh đang hồi tưởng thì bỏ ánh sáng này, vì đã có màu riêng.
- Chữ thoại và hiệu ứng chuyển cảnh không bị nhuộm màu.
- Không dùng `shadowBlur` hay làm mờ từng khung: xuất video sẽ chậm.

## Trang, MCP, skill

- **Trang:** ở bước chia cảnh có ô chọn phản ứng, *đứng im*, ánh sáng và *Kéo ra để lộ*; tab Dựng video có công tắc *Hình sống động* của tập; hồ sơ kênh có mục *Luật của kênh*.
- **MCP, cùng commit:** các trường mới của cảnh ở `propose_scenes`, `check_scenes`; bật tắt `lively`; thêm, sửa, xóa luật (có `ownerSaid`). Tên công cụ chốt trong kế hoạch.
- **Chia sẻ tập:** `reacts` nhắc id câu, không nhắc tên người, nhưng vẫn có test gửi rồi nhận ra y nguyên.
- **Skill:** phản ứng và `lo-ra` dạy ở `director`, người nghe làm gì thì nối với `interaction`, luật ở `script` và `video`. Đọc lại cả bộ skill theo AGENTS.md và giữ giới hạn một trang.

## Không làm

Đổi nét mặt giữa khối khi phản ứng (vẫn cắt khối như hiện nay); tóc và áo bay theo vật lý; đèn đuốc hắt sáng lên từng người; tự ghi luật thay chủ kênh; đổi video đã dựng khi chưa hỏi.

## Kiểm tra

- **Test:** tập dựng từ trước khi dựng lại không có dấu và vẽ ra không đổi điểm ảnh; cùng giây `t` cho cùng hình; lời nhắc đứng yên vẫn báo; phản ứng đúng giờ cả khi giọng dài ngắn khác đi và khi cắt short; `lo-ra` nối liền khung trước, không hở mép nền, cả khung ngang lẫn dọc; luật có trong từng công cụ và AI không tự ghi được; MCP gọi đủ.
- **Tốc độ:** xuất cùng một đoạn 60 giây trước và sau; chậm hơn quá 15% thì tối ưu hoặc bớt.
- **Nhìn thật:** dựng một bản sao tập Thánh Gióng ở thư mục tạm có bật `lively`, gửi chủ kênh hai đoạn trước và sau khoảng 30 giây. Chưa ưng thì chỉnh số, rồi mới gộp.

## Thứ tự làm

Mỗi bước là một nhánh, xong và đạt test thì mới tới bước sau.

1. Ảnh bìa nổi bật (spec riêng), làm được ngay.
2. Chờ phần tương tác với cảnh vào bản chính.
3. Luật của kênh: nhỏ, không đụng hình, có ích ngay cho tập kế tiếp.
4. Chớp mắt, thở, nhún; rồi phản ứng trễ, vì dùng chung cách nhúc nhích đầu và thân.
5. Kéo ra để lộ.
6. Ánh sáng và chiều sâu.
7. **Soát lại code phần tương tác với cảnh.** Đối chiếu từng điều trong spec của nó với code đang chạy, sau khi đã có các phần trên:
   - `cam-lay`, `moc-len`, `nhay-ra`: vẽ thật từng cái ở đầu, giữa, cuối; trao tay qua nhiều người; người cầm đang đi, đang cưỡi, quay lưng; khung dọc; cắt short giữa chừng.
   - `gestureAt`: câu bị xóa, bị tách, bị bỏ khỏi short; đi cùng `reacts` ở một người.
   - Lời nhắc `idle`, `unused`, `deed`: chạy lại trên 8 tập, đếm số nhắc đúng và nhắc nhầm.
   - Luật của dự án: AI không đè việc của chủ kênh, video cũ không đổi hình, MCP và trang đủ như nhau, gói chia sẻ không sót tên, skill không chọi nhau.
   - Lỗi tìm được thì báo chủ kênh theo mức nặng nhẹ. Lỗi rõ ràng thì sửa kèm test; chỗ nào là đổi ý thiết kế thì hỏi.
8. Báo kết quả, gửi đoạn xem thử, **hỏi trước khi phát hành**.
