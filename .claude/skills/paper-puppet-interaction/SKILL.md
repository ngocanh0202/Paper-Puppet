---
name: paper-puppet-interaction
description: Dùng khi chia cảnh hoặc sửa cảnh để nhân vật thật sự cầm, đưa, nhặt, né, phản ứng với đồ vật và khung cảnh quanh mình; khi chủ kênh chê nhân vật chỉ đứng nói, cảnh tĩnh, đồ vật để trưng, lời nói một đằng hình một nẻo.
---

# Nhân vật chạm vào thế giới quanh mình

Người xem thấy cảnh "yếu" khi che tiếng đi thì cảnh nào cũng như nhau: mấy người đứng thành hàng, miệng mở ra đóng vào, đồ vật nằm cạnh không ai đụng. Skill này chữa đúng chỗ đó. Dùng **ngay lúc chia cảnh** (skill `paper-puppet-script`, mục 3): sửa sau khi dựng thì đắt hơn nhiều.

Bạn đề xuất, chủ kênh duyệt; làm thay họ thì cần `ownerSaid`. Tập đã dựng video thì hỏi trước khi sửa và chép câu cho phép vào `asked`. Tập đang bật chế độ tự động thì theo `read_guide auto`.

## 1. Trước khi viết cảnh: mỗi cảnh một việc đang làm
Lấy từ `acts` của cách diễn đã chọn (`get_episode` phần `script`): việc nào cũng phải có cảnh diễn nó. Ý cũ chưa có `acts` thì tự nghĩ theo bảng này.

Viết cho mình mỗi cảnh một dòng, đủ bốn cột. Cột nào trống thì nghĩ tiếp, chưa gửi cảnh.

| Cột | Hỏi | Ví dụ |
|---|---|---|
| Đang dở tay việc gì | Nếu không ai nói câu nào thì họ đang làm gì ở đây? | Lính Quèn đang bưng bát cơm |
| Chạm vào cái gì | Món nào đổi chỗ, đổi chủ, hỏng đi, hiện ra? | giọt nước rơi vào bát |
| Cảnh vật đáp lại ra sao | Gió, nước, con vật, mặt đất làm gì họ? | mưa xuống, họ che bát |
| Hết cảnh thì khác gì lúc đầu | Chụp khung đầu và khung cuối, có thấy khác không? | bát đang ở tay, giờ nằm dưới đất |

- **Khung đầu giống hệt khung cuối là cảnh chưa có gì xảy ra.** Không quá ba cảnh liền như vậy.
- **Đạo cụ có mặt thì phải có người dùng**, ít nhất một lần trong tập. Chỉ để cho đẹp thì vẽ luôn vào nền.
- **Tài phép, việc lạ thì phải có ba nhịp:** người ra tay → vật hiện ra, đổi khác → người đứng xem phản ứng. Đổi sang nền khác không thay được nhịp giữa.
- **Đồ vật có đời sống qua các cảnh.** Thứ sắp bị bay, bị gãy, bị cầm phải nằm đó từ một, hai cảnh trước. Hết việc thì thấy nó đi đâu. Hiện ra đúng lúc cần rồi mất là giả. Vừa bị ướt, bị ăn, bị vỡ thì cảnh sau dùng bản đã đổi (mâm ướt, bát vơi), không quay lại nguyên vẹn.
- **Cùng chỗ thì giữ nền, đồ, chỗ đứng.** Trời đổi thì vẽ bản thứ hai của đúng cái nền đó (cùng bố cục), đổi bằng `chop`, không nhảy sang nền khác.
- Không phải câu nào cũng cần động tác. Mỗi cảnh **một** việc rõ ràng là đủ; đoạn lắng, đoạn mất mát thì để yên.

## 2. Lời gọi tên việc gì thì hình làm đúng việc đó
Đọc từng câu, khoanh **động từ tay chân, đồ vật, tiếng kêu**. Mỗi chữ khoanh là một việc phải thấy hoặc nghe, **đúng lúc đọc tới**.

| Lời | Đặt trong cảnh |
|---|---|
| "một giọt nước rơi trúng bát" | đạo cụ "Giọt nước", fx `roi-xuong` gắn câu đó, `who` là "Giọt nước"; fx `nuoc-ban` cùng câu, `who` là cái bát; cắt `dac-ta` vào cái bát, giữ khung thêm một giây cho thấy nước tóe và người giật mình |
| "ông ấy vẫy tay, núi mọc lên" | `gesture: "ho-xung-phong"` với `gestureAt` là câu đó; đạo cụ "Dãy núi", fx `moc-len`; khung `toan` |
| "cái ao kia kìa" | ao là **đạo cụ trong cảnh**; người nói `chi-tay` đúng câu; `cuts` ngay câu đó với `who` là tên cái ao, cỡ `can`, `move: "lia-sang"` để camera lia theo tay chỉ; rồi cắt về người nghe |
| "thần gọi gió", "dâng nước đây" | người đó tự làm: `gesture` hô, gồng kèm `pose: "tan"` ở đúng câu, khung `trung` trở ra; câu sau đồ vật mới đáp lại. Kho thiếu cử chỉ thì `add_gesture`, đừng để đứng yên |
| "nước dâng lên" | đạo cụ "Sóng nước", fx `moc-len`; người đứng gần thì lùi (`go`) hoặc `so`. Sóng đập vào núi, vào đê: fx `nuoc-ban` với `who` là núi, đê |
| "trong giày em có con cá" | đạo cụ "Con cá", fx `nhay-ra`, `who` là "Con cá", `foe` là người đó |
| "đưa đây tôi xem" | hai fx `cam-lay` cùng một `foe`: người đưa cầm trước, người nhận cầm ở câu sau |
| "tôi ôm con gà chạy" | fx `cam-lay` ở đầu cảnh, rồi `go` có `run`: món đồ đi theo người |
| "nghe gà gáy" | tiếng trong `sounds` đúng câu đó. Kho chưa có thì nói với chủ kênh cần tiếng gì, đừng bỏ qua |
| "gốc cây kia có con dê" | con dê nằm **ở gốc cây**; người nói `chi-tay`, đầu người nghe quay theo (`heads`) |

Lời kể việc đã qua, việc ở nơi khác thì không cần diễn lại, nhưng đừng để câu đó đọc trên một hình đứng im: cho người kể đang làm dở việc gì đó.

## 3. Đồ nghề
Đạo cụ phải có tên trong `props` của cảnh. Mỗi cảnh tối đa 4 `fx`.

| Muốn | Dùng |
|---|---|
| cầm, nhặt, nhận một món rồi mang theo | `cam-lay`: `who` là người, `foe` là món đồ. Tay tự đưa ra. Người khác `cam-lay` cùng món ở câu sau là **trao tay** |
| mọc lên từ dưới đất, dưới nước | `moc-len`: `who` là món đồ. Trước đó chưa thấy nó |
| nhảy, bật, văng ra từ một người | `nhay-ra`: `who` là món đồ, `foe` là người (bỏ trống là từ dưới đất) |
| rơi từ trên xuống, tuột khỏi tay | `roi-xuong`: `foe` là người làm rơi, bỏ trống là rơi từ trên trời |
| nước tóe khi rơi trúng, đập vào, giẫm xuống | `nuoc-ban`: `who` là thứ bị nước đập vào (người hay đồ vật), đặt đúng lúc chạm |
| nhổ, mặc, gãy, bay, cưỡi, đánh | `nho-len`, `mac-vao`, `gay-doi`, `gay-tren-tay`, `bay-len`, `on`, `don-...`: bảng ở skill `paper-puppet-director` |
| đưa tay ra, chỉ, xua, gãi đầu đúng chữ | `gesture` với `gestureAt` là câu đó; id ở `list_gestures`. Người không nói câu nào cũng làm được |
| ngồi, quỳ, cúi, nấp | `pose`; ở trên đồ vật thì `on` |
| lại gần, tránh ra | `go` với `goAt`; vào từ ngoài thì `enter` |
| nhìn vào món đồ | `heads`: `[{"lineId": "<câu>", "look": "trai"}]`, quay về phía nó |

```json
{
  "background": "Nhà bà cụ dưới chân núi lúc nửa đêm", "props": ["Nửa cái bánh chưng"],
  "actors": [
    { "character": "linh-quen", "expression": "so", "position": "right" },
    { "character": "ba-cu", "expression": "nghi-ngo", "position": "left", "gesture": "chi-tay", "gestureAt": "<câu: Đưa đây tôi xem>" }
  ],
  "lineIds": ["<câu: Cháu có nửa cái bánh>", "<câu: Đưa đây tôi xem>"], "shot": { "size": "trung" },
  "fx": [
    { "name": "cam-lay", "who": "linh-quen", "foe": "Nửa cái bánh chưng" },
    { "name": "cam-lay", "who": "ba-cu", "foe": "Nửa cái bánh chưng", "lineId": "<câu: Đưa đây tôi xem>", "at": "end" }
  ]
}
```

- **Lúc có việc thì khung phải đủ rộng để thấy cả tay lẫn món đồ:** `toan` hoặc `trung`. Cận mặt (`can`) để dành cho phản ứng, **sau** khi việc đã xong. Cả cảnh toàn `can` thì có làm gì người xem cũng không thấy. Món nhỏ thì cắt `dac-ta` thẳng vào nó, `who` là tên món.
- Món đồ về chỗ cũ khi sang cảnh mới. Cảnh sau họ vẫn cầm thì đặt lại `cam-lay` ở đầu cảnh.
- Nhân vật ComfyUI tay dính liền: món đồ vẫn bay tới, nhưng tay không đưa ra.
- Hành động to cần thời gian: để cạnh một câu dài, hoặc tăng `tail`.

## 4. Người đứng cạnh không phải tượng
Mỗi việc lớn thì **mọi người trong khung** có phần của mình, mỗi người một kiểu: một người giật lùi (`go`), một người che đầu (`do-don`), một người tỉnh bơ. Người tỉnh bơ chỉ buồn cười khi người khác đang hoảng.

**Người nghe phản ứng trễ một nhịp** bằng `reacts` của người đó: `[{"lineId": "<câu vừa nghe>", "kind": "sung"}]`. App bắt đầu 0,25 giây sau khi câu dứt và tự nghỉ thêm cho kịp thấy; `part` (0-1) là giữa câu.

| `kind` | Khi nào |
|---|---|
| `gat` | đồng ý, dạ vâng cho xong |
| `lac` | không tin, không chịu, chê |
| `giat-minh` | tin dữ, bị gọi trúng tên |
| `liec` | nghe câu đáng ngờ, liếc người nói rồi làm như không có gì |
| `sung` | câu quá vô lý: đơ một giây rồi chớp mắt hai cái. Buồn cười nhất, để dành |

- Mỗi cảnh **một** phản ứng, trừ khi cả đám cùng giật mình. Chọn theo nghĩa của câu: gật với lời từ chối là sai chuyện.
- Người đó phải **đang ở trong khung hình** lúc câu dứt: có `cuts` ngay sau đó thì nhìn vào chính họ.
- `gestureAt` là tay, cùng lúc với câu. `reacts` là đầu và cả người, sau câu. Dùng chung được.
- Người tự chớp mắt và thở, đừng thêm gì cho việc đó. Tượng, người nín thở, người giả chết thì `frozen: true`.

Cảnh vật cũng là một vai: gió thì chiếu bay, áo ướt thì ai đó than; nước lên thì đồ trôi; con vật đứng cạnh thì ăn vụng, giẫm chân, kêu đúng lúc không nên.

## 5. Soát
1. `check_scenes`, sửa hết rồi mới để lại chỗ cố ý. Máy chỉ dò theo chữ và theo `fx`, `gesture`, `go`, `on`: hết nhắc chưa phải là hay.

| Nhắc | Nghĩa là |
|---|---|
| `deed` | lời có động tác mà **đúng câu đó** không ai làm; người khác vẫy tay ở câu khác không tính |
| `pointed` | lời chỉ vào một thứ mà khung không đưa tới thứ đó |
| `promised` | `acts` của ý ghi một việc mà không cảnh nào diễn, hoặc không thấy thứ gì đổi khác |
| `magic` | núi, sóng tự mọc mà không thấy ai ra tay |
| `hidden` | việc tay chân xảy ra lúc khung đang cận mặt |
| `sudden`, `moved`, `hop` | đồ vật bỗng có, bỗng mất; người nhảy chỗ; nền đổi giữa chừng |
| `splash` | nước rơi trúng, sóng đập vào mà không tóe ra |
| `quiet`, `idle` | quá 15 giây, hoặc nhiều cảnh liền, không ai làm gì ngoài nói |
| `unused`, `deaf` | đạo cụ không ai đụng tới; người nghe trơ ra |

2. `view_sketch` từng ý, **không đọc lời**: nhìn hình có đoán được đang xảy ra chuyện gì không? Không đoán được thì quay lại mục 1, đừng thêm lời giải thích.
3. Dựng rồi thì `view_motion` qua từng chỗ có việc: món đồ có tới đúng tay, đúng chữ không, có bị khung cắt mất hay bị người che không.
4. Khai từng cảnh bằng `review_scenes` theo mục "Rà bắt buộc" của skill `paper-puppet-continuity`. Thiếu thì app không cho duyệt cảnh, không cho xuất.
5. Mở đầu soát kỹ nhất: 10 giây đầu, tắt tiếng, người lạ có thấy **ai, muốn gì, bị gì cản** không?
