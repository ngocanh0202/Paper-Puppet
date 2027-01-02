---
name: paper-puppet-characters
description: Dùng khi chủ kênh muốn chọn, trộn hoặc chốt style vẽ, tạo hoặc sửa nhân vật, vẽ biểu cảm, vẽ nền, đạo cụ, vẽ bằng bộ khung giấy không cần ComfyUI, vẽ hết những thứ còn thiếu, hay xem vì sao Paper Puppet không vẽ được hình.
---

# Style và nhân vật của Paper Puppet

Mọi thao tác đi qua `npx tsx src/cli/main.ts <lệnh>`, dưới đây viết tắt là `pup <lệnh>`. Server phải đang chạy (`npm start`). Trang duyệt: http://127.0.0.1:4310

## Luật
- Không tự duyệt, không tự chọn hình gốc. Chủ kênh làm trên trang, hoặc bảo bạn làm thay: khi đó dùng công cụ MCP `choose_base`, `review_image` với `ownerSaid` là nguyên văn câu họ nói. Lệnh `pup` không có việc này. Tập đang bật chế độ tự động thì theo `read_guide auto` (skill `paper-puppet-auto`): bạn tự chọn, tự duyệt.
- Không sửa file trong `data/`. Chỉ đọc hình ở đó.
- Chỉ `style lock` khi chủ kênh đã nói rõ chọn style nào. Khóa rồi không sửa được, chỉ tạo phiên bản mới.
- Chưa có sự đồng ý thì không tải model hay cài node.
- Lệnh lỗi thì báo nguyên văn. ComfyUI tắt thì việc tự chờ, không gửi lại lần nữa.
- Nhân vật của kênh (`host` trong hồ sơ kênh) dùng chung cho mọi tập, dù đứng phe nào: chỉ tạo một lần, dùng lại mãi, và phải nhận ra ngay giữa đám lính khác. Đừng vẽ người khác giống họ. Lính Quèn mặc định mang khuôn mặt icon của app (trong bộ khung giấy là `head: cat-ngang`): giữ khuôn mặt này, muốn đổi thì đổi phụ kiện, và đừng dùng nó cho ai khác.

## Chọn cách vẽ
| | Bộ khung giấy | ComfyUI |
|---|---|---|
| Cần gì | Không cần gì thêm | Máy có card đồ họa, model đã tải |
| Có hình | Ngay | Vài chục giây tới vài phút mỗi hình |
| Bạn làm | Chọn món, màu; tự vẽ SVG món còn thiếu | Viết mô tả tiếng Anh |

Trong một tập chỉ dùng một cách, để hình không lệch nét. Chủ kênh chưa nói dùng cách nào thì hỏi một câu rồi làm.
Làm nháp rồi đổi: có thể dựng cả tập bằng bộ khung giấy, sau đó chủ kênh chốt một style ComfyUI và bảo đổi cả tập (MCP `switch_episode_style`, hoặc nút *Đổi cả tập sang ComfyUI* ở *Cần vẽ*). Video giữ hình nháp tới khi hình mới được duyệt. Đổi xong thì chủ kênh chọn hình gốc, đặt khung mặt, rồi `draw_missing` với `comfy` để vẽ biểu cảm. Đổi ý thì gọi lại với `keepDraft: true`. Nhân vật và nền dùng chung với tập khác cũng đổi theo, hãy nhắc chủ kênh trước.

Muốn làm nhanh cả tập: `pup ep fill <tập> --source paper` (hoặc `comfy`) vẽ mọi thứ storyboard cần mà chưa có. Đọc `skipped` rồi làm tiếp phần đó.

## Vẽ bằng bộ khung giấy
1. Kênh chưa chốt style: `pup style paper` tạo style giấy xếp lớp kèm 3 hình mẫu. Chủ kênh vẫn là người chốt.
2. `pup paper parts` để biết có những món nào. Chỉ dùng đúng id trong đó.
3. Nhân vật: `pup char create`, rồi `pup char paper <slug> --file recipe.json`. Recipe chỉ ghi món muốn chọn, món khác app tự chọn theo mô tả:
   `{"build":"map","head":"beo","hat":"non-la","beard":"ria-vuot","outfit":"ao-lao-dong","outfitColor":"#7f8a45","holdRight":"cheo"}`
4. **Nhìn hình trả về trước khi báo xong.** Hỏi: có nhận ra ngay là ai không, tay có che mất món đang cầm không, có giống nhân vật khác không. Chưa ổn thì sửa đúng món đó: `--from <id hình>` và recipe chỉ có món cần đổi. `notes` nói gì thì xử lý điều đó.
   Một người cần thêm bản hình khác (tay không, mặc giáp): `create_character` cho bản đó rồi vẽ bằng recipe của người gốc, chỉ đổi món khác; ghi `of` là người gốc ở `add_cast` để hai bản chung tên, lời và giọng.
5. Làm cho mỗi người khác nhau từ xa: đổi **dáng người, mũ, màu áo** trước, rồi mới tới mắt, râu, nét riêng. Đừng cho cả đoàn cùng một kiểu mũ, trừ khi là lính cùng đội. Một chi tiết buồn cười cho mỗi người là đủ.
6. Chủ kênh chọn hình gốc rồi thì `pup char express <slug> all`. Hình có ngay, không cần khoanh khung mặt. Vẽ lại vẫn ra hình cũ: muốn nét mặt khác thì đổi `eyes`, `brows` ở hình gốc.
7. Nền và đạo cụ: `pup paper item <background|prop> <slug> --file recipe.json`. Nền thì chừa khoảng giữa cho nhân vật, đặt đồ hai bên, món gần có `y` lớn hơn. Món mà cảnh có người cầm, có người chỉ vào để camera lia tới, hoặc nó rơi, mọc lên, nhảy ra (cái ao, giọt nước, con cá, dãy núi) thì là **đạo cụ riêng**, đừng vẽ dính vào nền; đồ cầm tay đặt `size` khoảng 0,1-0,3.
8. Món sẽ dùng lại (mũ của một đạo quân, trống đồng, cờ hiệu) thì cất vào **Món của tôi** thay vì vẽ lại bằng `extras`: xem hệ tọa độ từng loại ở `own.kinds` của `pup paper parts`, viết `{"kind":"hat","name":"Mũ da sói","words":["wolf hat"],"svg":"..."}`, rồi `pup paper add --file mon.json` (MCP: `preview_my_part` xem trước, `add_my_part`). Ghi `fill="main"`, `fill="trim"` ở chỗ muốn đổi màu được. Chủ kênh duyệt ở tab Kho xong thì ghi id (`my-...`) vào recipe như món có sẵn. `pup paper mine` xem những món đang có.
9. Quay mặt sang bên: không phải vẽ thêm, app uốn từ hình gốc. Kiểu có sẵn là `hoi-quay`, `chech`, `quay-han`, và `quay-lung` là quay hẳn lưng lại (MCP `list_turns`, xem bằng `preview_turn`). Quay lưng thì tóc phủ gáy, đồ đeo lưng nằm ngoài áo, đồ trước ngực không thấy nữa: nhân vật hay quay lưng nên có mũ, tóc hoặc món đeo lưng dễ nhận. Chủ kênh muốn kiểu khác thì thử `preview_turn` trên vài nhân vật có mũ, râu, dáng khác nhau, chỉnh `angle` trước rồi mới tới `move`, ưng rồi `add_turn` và mời chủ kênh duyệt ở tab Kho, phần Kiểu quay. Món trong Món của tôi trông gãy khi quay thì vẽ thêm `side`: cùng hệ tọa độ, người quay chếch sang phải.
10. Cử động tay: không phải vẽ thêm. Cử chỉ có sẵn ở MCP `list_gestures`. Muốn cử chỉ khác thì `preview_gesture` với `frames` trên vài nhân vật dáng khác nhau, có người cầm đồ, xem sáu lúc liên tiếp; ưng rồi `add_gesture` và mời chủ kênh duyệt ở tab Kho, phần Cử chỉ. Tay chạm vào mặt, bụng, hay chạm nhau thì ghi `to` để người to nhỏ đều chạm đúng; vươn ra ngoài thì ghi góc. Nhân vật ComfyUI tay dính liền nên không dùng được. Chân cũng vậy: đi, chạy, ngồi, cưỡi, quỳ, ngã chỉ có ở bộ khung giấy và không phải vẽ thêm. Áo dài tới đất thì chỉ thấy mũi chân, nên người hay đánh nhau, cưỡi ngựa thì mặc áo ngắn hoặc giáp.
11. **Cỡ thật.** App đoán: người lớn 1, người được tả là lùn 0,7 (Lính Quèn thuộc loại này, luôn thấp hơn người khác), trẻ em 0,55, đạo cụ theo tên. Trước khi dựng, xem `size` của cả đoàn ở `list_characters` và của đạo cụ ở `list_library`, thấy sai thì `set_size`: 1 là cao bằng người lớn, thiếu niên 0,8, trẻ 3 tuổi 0,55, người khổng lồ 1,8, gà 0,25, ngựa 1,1. Hay sai nhất là đạo cụ tên lạ (app cho 0,44) và nhân vật lớn lên giữa truyện. Chủ kênh đã đặt thì không đổi.

### Tự vẽ món còn thiếu
Đạo cụ dùng `{"svg":"<svg viewBox=\"0 0 800 800\">...</svg>"}`. Món gắn lên người dùng `extras` với `at` là chỗ gắn, tọa độ ghi ở `extras.spots`.
- Nghĩ như cắt giấy: 3-8 mảng to, màu phẳng, mỗi mảng một `<g>` hoặc một hình. Mảng sau nằm trên mảng trước.
- Không vẽ viền, bóng, vân giấy: app tự thêm. Không dùng gradient, `style`, chữ, ảnh.
- `opacity` chỉ dùng cho chi tiết nằm trên mảng khác; phần mờ nằm riêng ngoài nền sẽ bị bỏ.
- Vẽ to, chiếm khoảng 80% khung. Lỗi trả về nói rõ chỗ sai: sửa đúng chỗ đó rồi gửi lại.
- Ví dụ cái trống con: `<g><path d="M200 300 H600 L560 640 H240 Z" fill="#c43a3c"/></g><g><ellipse cx="400" cy="300" rx="205" ry="60" fill="#ecdcb4"/></g>`

## Trước khi vẽ bằng ComfyUI
`pup doctor`. Nếu `ok` là false, đọc `problems` cho chủ kênh trước, đừng vẽ thử.

## Style bằng ComfyUI
1. `pup style seed`, rồi `pup style generate all` (15 hình). Xem tiến độ bằng `pup jobs`.
2. Mời chủ kênh xem tab Style. Muốn trộn ("nét của A, màu của B"): lấy `file` trong `pup style list`, rồi
   `pup style add --name "Trộn A B" --prompt "<mô tả tiếng Anh>" --ref <file A> --ref <file B>` và `pup style generate <id>`.
   Tối đa 2 hình `--ref`.
3. Một hình hỏng thì vẽ lại riêng hình đó: `pup style generate <id> --sample <nguoi-dan-chuyen|hoang-thao|linh-nam-han>`.
   Chủ kênh chọn lượt đẹp nhất trên trang.
4. Chủ kênh tự chốt trên trang, hoặc bảo bạn: `pup style lock <id>`. Bảng màu tự đọc từ hình.
5. Vẽ nhầm: `pup cancel <id|all>`.

## Nhân vật bằng ComfyUI
1. `pup char list` trước. Đã có nhân vật thì dùng lại, không tạo bản thứ hai.
2. `pup char create --name "Ngô Quyền" --desc "<ngoại hình, trang phục, tiếng Anh>"`, rồi `pup char options <slug>`.
   Mô tả chỉ nói về nhân vật. Không nhắc tới nét vẽ hay màu nền, vì style đã khóa lo phần đó.
   Tránh trang phục màu hồng cánh sen: màu đó dùng để tách nền.
3. Nhận xét của chủ kênh → `--note` tiếng Anh cụ thể. "Mặt ngố hơn" → `goofier face, wider eyes further apart`.
4. Chủ kênh chọn hình gốc xong, khoanh khung mặt trên trang, hoặc nhờ bạn: mở hình gốc, tìm vùng chứa lông mày, mắt, miệng
   (tính bằng pixel), rồi `pup char face-box <slug> x y w h`. Khung nên nằm gọn trong mặt, không chạm mũ hay cổ.
5. `pup char express <slug> all`. Biểu cảm có `warning` thì nói rõ để chủ kênh xem kỹ.

## Đưa kết quả lên GitHub
`pup share` ghi hình thu nhỏ và số đo vào `results/`. Commit thư mục đó rồi push bằng tài khoản `ngocanh0202`.
