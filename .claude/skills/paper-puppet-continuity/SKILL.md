---
name: paper-puppet-continuity
description: Dùng khi chủ kênh muốn rà cả tập xem mọi thứ có ăn khớp với nhau không - lời với hình, cảnh trước với cảnh sau, nền có hợp chuyện không, đạo cụ có thừa hay bỗng dưng mất không, nhân vật có nhảy chỗ không - trước khi xuất bản thật, hoặc khi thêm nhân vật, tình tiết, câu đùa vào một tập đã xong.
---

# Rà liền mạch cho Paper Puppet

`paper-puppet-director` hỏi chuyện có **hay** không. Skill này hỏi chuyện có **khớp** không: người xem có lúc nào phải hỏi "ủa, sao lại ở đây?", "cái đó đâu ra?", "vừa nằm mà?" không.

Làm ở hai lúc, **cả hai đều bắt buộc**: sau khi chia cảnh (sửa còn rẻ), và sau khi dựng, trước khi xuất. Tập đã có ghi chú của chủ kênh thì sửa hết ghi chú rồi mới rà, vì sửa một cảnh hay làm lệch cảnh kế bên.

## Rà bắt buộc: từng cảnh, hai lần
Chủ kênh không phải người đi tìm lỗi. App ghi lại bạn đã mở xem khung nào, và **không cho bạn duyệt cảnh hay xuất video (kể cả nháp)** khi còn cảnh chưa rà.

| | Trước khi mời duyệt cảnh | Sau khi dựng, trước khi xuất |
|---|---|---|
| `stage` | `board` | `video` |
| Xem | `view_sketch` từng ý tới khung cuối | `view_scenes` tới khung cuối; cảnh có người đi, cử chỉ, đồ vật động thì thêm `view_motion` khoảng 30 giây một lần với `count: 12` |
| Khai | `review_scenes` | `review_scenes` |

1. `get_scene_review` với `stage`: còn cảnh nào, phải xem bằng gì, máy nhắc gì (`hints`).
2. Xem hình **trước**, đọc lời sau. Trả lời cho từng cảnh: ai đang làm gì bằng tay chân? Lời nhắc thứ gì, thứ đó ở đâu trong khung? Đồ vật, nền, chỗ đứng có nối tiếp cảnh trước không?
3. Trả lời là "đứng nói chuyện", "không thấy", "bỗng có" thì đó là lỗi: **sửa luôn**, xem lại, rồi mới khai. Chưa sửa được ngay thì ghi `problem`.
4. `review_scenes`: viết điều **thấy** trong hình, riêng cho từng cảnh. Còn `hints` mà cố ý để thì nói vì sao ở `keep`; lý do phải là lý do của câu chuyện, không phải "máy nhắc nhầm" cho xong.
5. Cảnh đổi, hoặc cảnh ngay trước nó đổi, thì phải xem và rà lại. `left` bằng 0 mới mời chủ kênh.

Ghi chú của chủ kênh nói về một cảnh thì tìm **mọi cảnh khác mắc cùng kiểu** và sửa luôn trong phạm vi họ cho phép, đừng đợi họ ghi từng cái.

## 1. Lập bảng cả tập
Video đã dựng thì đọc `read_video`: từng cảnh theo thứ tự phát, có phút giây, nền, người, đạo cụ và lời đang dùng. Chưa dựng thì đọc `read_episode` và `get_episode` phần `storyboard`. Kết quả dài được chia trang: đọc tới trang cuối rồi mới lập bảng. Chưa dựng mà muốn thấy hình thì `view_sketch` từng ý, mỗi lần cắt khung một hình. Chạy `check_scenes` trước để app tìm hộ những chỗ máy đếm được.

Viết cho mình một bảng, mỗi cảnh một dòng, đừng bỏ cảnh nào:

| Cột | Ghi gì |
|---|---|
| Ở đâu, lúc nào | tên nền, trong nhà hay ngoài trời, ngày hay đêm |
| Ai | mỗi người: đứng bên nào, dáng lúc vào và lúc hết cảnh (đứng, nằm, đang chạy), mặc gì, tay cầm gì |
| Đồ vật | từng món, đang ở đâu, còn hay đã gãy, đã ăn, đã đưa cho ai |
| Lời nhắc tới | người, vật, con số, nơi chốn, hành động có trong câu |
| Vì sao có cảnh này | cảnh trước gây ra nó bằng cách nào |

Rồi so **từng cặp cảnh liền nhau**. Lỗi nằm ở giữa hai dòng, đọc riêng từng cảnh thì không thấy.

## 2. Soi từng cặp cảnh

**Chuyện**
- Nối hai cảnh bằng "vì thế" hoặc "nhưng" được không? Chỉ nối được bằng "rồi thì" là đang thiếu một nhịp: ai quyết định, ai báo tin, họ tới đó bằng cách nào.
- Người mới xuất hiện đã được giới thiệu chưa? Người đang quan trọng mà vắng ba cảnh liền thì đang ở đâu?
- Thứ gì được nhắc kỹ ở đầu thì sau có dùng không? Thứ gì cứu cả trận ở cuối thì đầu đã thấy chưa?
- Câu "có sách chép khác", "nhưng thật ra": người xem có nghe ra **khác ở chỗ nào** ngay trong câu đó không? Nói cả hai bản cạnh nhau, và cho hình khác hẳn.
- Hai câu liền nhau có cùng một người nói hết ý không? Đại từ "nó", "ổng" có rõ là ai không?
- Ai làm lại một việc lần thứ hai (nhổ thêm bụi nữa, chạy vòng nữa) thì **đã thấy vì sao phải làm lại** chưa? Thấy bằng hình, không chỉ nghe nửa câu.

**Nền**
- Nền có đúng nơi câu chuyện đang ở không? Đọc tên nền thôi không đủ, phải nhìn hình.
- Cùng một nơi thì **cùng một nền**. Đang đánh nhau ngoài đồng thì bụi tre để nấp cũng phải ở ngoài đồng đó, không phải ở cổng làng đẹp như tranh.
- Đổi nơi thì phải thấy vì sao: người đi ra, chuyển cảnh, hoặc một câu nói tới nơi mới.
- Giờ giấc, thời tiết có đi tới không: đang đêm sang trưa rồi lại đêm là sai. Chuyện qua nhiều ngày thì nói ra.
- Nền có mang dấu của việc vừa xảy ra không? Làng vừa cháy thì cảnh sau không thể xanh mướt.
- Thứ đáng lẽ phải động mà đứng im: lửa, cờ, nước, mưa. Lửa của bộ khung giấy tự cháy; lửa tự vẽ thì thêm `bap-bung`. Người đứng trong đám cháy mà không ai phản ứng cũng là lỗi.
- Đồ trong nền có hợp thời, hợp nhà không? Nhà nghèo không có đồ sang.

**Đồ vật**
- Vết thương phải theo người: ai vừa ăn đòn thì các cảnh sau vẫn đeo `bang-gac`, tới khi truyện nói là khỏi (`check_scenes` nhắc chỗ quên).
- Đếm: lời nói "một ngọn đèn" thì trong hình đúng một. Nền đã vẽ sẵn thứ đó thì đừng thêm đạo cụ trùng.
- Món đồ từ đâu ra, đi đâu? Bát cơm vừa ăn sạch thì cảnh sau là bát không hoặc không còn. Gậy gãy rồi thì tay không cầm gậy nữa.
- Áo mới thì phải thấy lúc mặc. Đưa đồ ăn thì phải thấy lúc đi lấy. Trao tay, nhặt lên thì dùng `cam-lay`; cảnh sau còn cầm thì đặt lại ở đầu cảnh.
- Đồ người ta đang cầm có cản việc họ đang làm không: vác bao thì tay không vẫy.

**Người**
- Đang nằm, đang ngã, thì cảnh sau vẫn nằm, bò, hoặc đi vào từ ngoài khung. Không bỗng đứng thẳng.
- Người đi ra bên phải thì cảnh sau vào từ bên trái. Hai phe giữ nguyên bên của mình.
- Cùng một người ở hai cảnh liền nhau thì cùng hướng đầu, cùng áo, cùng cỡ, trừ khi vừa có chuyện làm họ đổi.
- Đánh nhiều người thì thấy **từng người một** lao tới và ngã. Ai chưa ngã thì phản ứng: lùi, run, bỏ chạy.
- Chuyện lớn vừa xảy ra trước mắt mà có người đứng yên như không: sửa bằng `reacts`, `gestureAt`, `go` (skill `paper-puppet-interaction`, mục 4). Người phản ứng có ở trong khung hình lúc đó không?
- Mấy cảnh liền khung đầu giống hệt khung cuối, ai cũng chỉ đứng nói: sửa theo skill `paper-puppet-interaction` (`read_guide interaction`).

**Chỗ đứng**
- Có ai đứng đè lên giếng, trống, đống rơm, lửa trại, biển gỗ, tảng đá của nền không? Nền cũng có đồ: nhìn hình nền trước rồi mới xếp người.
- Có ai che mặt người khác không? Vai chạm vai thì được, mất mặt thì không.
- Đồ to (ngựa, giá giáo, núi bao gạo) đặt trước, người xếp vào chỗ còn trống. Hết chỗ thì cho vài người ra hàng sau (`y` 0,80-0,88, `scale` nhỏ hơn, `layer` thấp hơn), đứng vào khe giữa hai người hàng trước.
- Dời một người thì dời giống thế ở mọi cảnh liền nhau cùng nơi, kẻo cắt cảnh là người nhảy chỗ.
- Cố ý thì để: đang nấp sau bụi tre, ướm chân lên vết chân, ngồi trên ngựa, vừa ngã chồng lên nhau.

**Lời với hình**
- Che lời lại, nhìn hình: hình có nói ngược lời không? Lời "bỏ chạy" mà hình đứng, lời "đông lắm" mà hình hai người.
- Lời gọi tên thứ gì thì hình có **đúng thứ đó, đủ lượng đó**: nói "bụi tre" mà tay cầm một cây là sai (món cầm tay `bui-tre` là cả bụi có gốc). Người, vật được nói tới phải nằm trong khung lúc đọc tới chữ đó.
- Hành động ở trong câu thì xảy ra **đúng lúc** đọc tới chữ đó, không sớm hơn hai giây. Các lời nhắc của `check_scenes` nghĩa là gì: bảng ở skill `paper-puppet-interaction`, mục 5.

## 2b. Thêm chuyện vào tập đã xong
Tập viết liền từ đầu thường chắc; chỗ thêm sau mới hay lỏng, vì người thêm nghĩ ra câu đùa trước rồi mới tìm chỗ nhét. Làm ngược lại:

1. **Đọc lại cả tập, không chỉ ý sắp sửa.** Ghi ra: ai đang muốn gì ở đoạn đó, thứ gì đã được cài ở đầu mà chưa dùng.
2. **Viết chuỗi "vì... nên..." của đoạn đó trước khi viết câu nào**, gồm cả việc thật của truyện gốc. Ví dụ trận Thánh Gióng: chém trúng khiên nên gươm gãy → hết gươm nên nhìn sang bên đường → cần vũ khí nên nhổ bụi tre → quật mạnh nên tre nát → tre nát nên phải nhổ bụi khác. Mắt xích nào chỉ nằm trong lời kể thì cho nó thành **hình**, hoặc để một nhân vật nhận ra.
3. **Tiếng cười mọc ra từ mắt xích.** Người của tuyến phụ phải cần đúng thứ mà nhân vật chính cũng đang cần (một bụi tre: người để nấp, người để đánh). Lần lặp thứ hai phải tệ hơn hoặc lật ngược lần một.
4. **Thử bỏ.** Bỏ câu này đi mà chuyện vẫn y nguyên và không ai mất gì thì bỏ thật. Thêm được 5 câu thì xem có bỏ được 3 câu cũ không.
5. **Cài trước, trả sau.** Thứ quan trọng ở đoạn mới phải được thấy hoặc nhắc từ sớm, lẫn trong một câu bình thường ở ý trước. Câu chốt hay nhất là câu nhắc lại nó.
6. **Sửa cảnh bằng `edit_scenes`, giữ nguyên id cảnh cũ.** `propose_scenes` cho ý đã có cảnh sẽ cấp id mới, và mọi chỗ đã chỉnh tay trên timeline của ý đó mất theo. Dựng xong thì so lại từng cảnh cũ với bản trước.
7. Xem bằng `view_scenes` khi **chưa đọc lời**: có hiểu vì sao người ta làm việc đó không? Không hiểu thì quay lại bước 2, đừng thêm lời giải thích.

## 3. Nhờ máy tìm
`check_render`. Trong `warnings` có những chỗ máy tự thấy, kèm phút giây:
- người đang ở nền này bỗng sang nền khác mà không có chuyển cảnh. Có chuyển cảnh thì máy im, nhưng cùng nhóm người đang nói dở mà đổi nền thì vẫn là lỗi (`hop`);
- người đang nằm bỗng đứng;
- đạo cụ trùng với thứ nền đã vẽ sẵn;
- người đè lên đồ vật hay che mặt nhau, kèm số `x` gần nhất hết đè. `tidy_timeline` dời giúp, nhưng chỉ tính trong từng cảnh: xem lại cảnh kế bên;
- người bỗng biến mất, hình đứng yên quá lâu, cỡ sai.

Máy chỉ đo chỗ đè ở khung ngang, bỏ qua người đang đi, đang trúng đòn. Bản short thì tự nhìn.

Máy không hiểu chuyện: danh sách trống không có nghĩa là khớp. Chỗ máy báo mà cố ý thì để yên và nói lý do.

## 4. Nhìn tận mắt
`view_frame` ở **giây cuối của cảnh trước và giây đầu của cảnh sau**, cho từng cặp bạn còn ngờ. Có người đi hay đánh nhau thì `view_motion` qua chỗ nối. Bảng ở mục 1 đúng mà hình sai thì hình mới là thứ người xem thấy.

## 5. Sửa và báo
Xếp theo mức người xem vấp: **không hiểu chuyện** trước, rồi **thấy sai**, cuối cùng là **hơi gợn**. Tập đã dựng video thì đưa danh sách này cho chủ kênh và **hỏi trước khi sửa** (chép câu họ nói vào `asked`). Cách sửa từ nhẹ tới nặng, chọn cái nhẹ nhất mà hết lỗi:

1. Đổi dáng, hướng, chỗ đứng, giờ của khối (`edit_timeline`).
2. Đổi nền sang nền của cảnh bên cạnh, bỏ đạo cụ thừa, thêm chuyển cảnh.
3. Thêm một cảnh ngắn không lời 1,5-3 giây: đi tới, nhặt lên, mặc vào, nhìn nhau.
4. Thêm hay sửa một câu. Câu đã có giọng thì phải đọc lại; người mới có lời thì chọn giọng trước (`read_guide voice`, mục 5).
5. Vẽ nền hay biến thể nhân vật mới (đang ôm bao, mặc áo mới).

Mục 3 tới 5 là đổi cảnh, lời, hình của chủ kênh: tập đang tự động thì làm luôn; không thì nói rõ rồi chờ họ bảo, chép nguyên văn vào `ownerSaid`. Sửa xong thì so lại **cả hai cặp** quanh cảnh đó.

Báo cho chủ kênh mỗi lỗi một dòng: phút giây, người xem sẽ thắc mắc gì, đã sửa hay đề nghị sửa ra sao. Không có lỗi thì nói đã so bao nhiêu cặp cảnh và không thấy gì. Đừng bịa lỗi cho đủ.
