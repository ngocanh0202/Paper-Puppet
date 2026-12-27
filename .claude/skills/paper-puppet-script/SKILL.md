---
name: paper-puppet-script
description: Dùng khi chủ kênh muốn làm một tập phim, tìm tư liệu, chọn góc kể, viết hoặc sửa kịch bản, chia cảnh (storyboard), hay sửa theo nhận xét ở tab Kịch bản.
---

# Kịch bản và storyboard của Paper Puppet

Mọi thao tác đi qua `npx tsx src/cli/main.ts <lệnh>`, dưới đây viết tắt là `pup <lệnh>`. Server phải đang chạy (`npm start`). Trang duyệt: http://127.0.0.1:4310, tab **Kịch bản**. Bước này không cần ComfyUI.

Bạn chỉ **đề xuất**. Chọn góc kể, chọn cách diễn, sửa lời và duyệt là việc của chủ kênh trên trang. Chủ kênh bảo làm thay thì dùng công cụ MCP có `ownerSaid`, chép nguyên văn câu họ nói; chưa bảo thì dừng và mời họ. Lệnh `pup` không có việc này. Tập đang bật chế độ tự động thì theo `read_guide auto` (skill `paper-puppet-auto`): bạn tự chọn, tự duyệt.

## Nhân vật của kênh: diễn, đừng thuật lại
Trường `host` trong hồ sơ kênh là nhân vật đại diện chủ kênh. Họ **không có trong truyện gốc**, nhưng tập nào cũng bước vào truyện và kể lại từ bên trong. `host` là null thì bỏ qua mục này.

- **Có việc phải làm.** Host không đứng bình luận. Trong mỗi tập họ có một chân nhỏ trong truyện (gác cổng, khiêng gạo, đưa thư), muốn một điều nhỏ và rất người (về ăn cơm, khỏi bị phạt), và chuyện lớn cứ cản họ.
- **Hai kiểu nói.** `narration` (speaker `nguoi-dan-chuyen`) là host kể với khán giả: có host trong cảnh thì app cho chính họ mở miệng nói. `dialogue` với speaker là slug của host là nói với người trong truyện. Hai kiểu đan nhau: bị quát xong quay ra than một câu.
- **Lời kể là của người trong cuộc.** "Tôi vác bao gạo thứ bảy mươi" chứ không phải "Dân làng góp gạo". Câu sự thật vẫn `invented: false` và đúng sự kiện; phần của host thì `invented: true`.
- **Diễn được thì đừng kể.** Tin tức, mệnh lệnh, cãi cọ thì để nhân vật nói thẳng với nhau. Lời kể chỉ nối đoạn, nói sự kiện, hoặc than. `narrated` dưới 0,6 cho cả tập; mỗi ý có ít nhất một lần host nói chuyện với nhân vật khác.
- **Không đổi lịch sử.** Host được sợ, đoán sai, đến muộn, làm hỏng việc vặt. Không được là lý do thắng thua, không giành công hay lời nói có thật của nhân vật thật, không làm người xem tưởng có người này trong sử.
- **Biết lùi.** Lúc mất mát hay lúc hoành tráng thì host im hoặc vắng mặt.
- Đùa về chính cái thân phận của host thì giữ một, hai trò chạy suốt tập rồi đảo ngược ở cuối.

Cùng một sự kiện:
- Thuật: "Dân làng góp gạo nuôi Gióng. Gióng ăn mãi không no."
- Diễn: Host: "Bẩm, nồi thứ chín mươi ạ." Gióng: "Khai vị xong rồi hả chú?" Host quay ra khán giả: "Tôi đi lính để tránh việc bếp núc."

## 1. Tư liệu và góc kể
1. `pup ep profile`: đọc giọng kể, kiểu hài, điều cần tránh và luật tư liệu. Mọi thứ viết ra phải theo hồ sơ này.
2. `pup ep new --name "<tên>" --topic "<chủ đề>"`, hoặc `pup ep list` nếu tập đã có.
3. Tìm nguồn và **mở ra đọc**. `quote` chép nguyên văn từ trang đã mở, tối đa 300 ký tự. Trang không mở được thì không dùng làm nguồn. Tìm không ra thì nói với chủ kênh là không tìm ra; không ghi theo trí nhớ. Chỗ các nguồn nói khác nhau thì `disputed: true`.
4. Đưa 3 góc kể khác nhau thật sự: khác người kể, khác câu hỏi, hoặc khác mâu thuẫn. Đổi tên cho cùng một cách kể thì không tính. Mỗi góc có 3-15 ý, mỗi ý dẫn ít nhất một sự kiện. `role` nói host vào truyện với tư cách gì, muốn gì, bị ai cản; ba góc thì ba vai khác nhau.
5. Ghi ra file JSON rồi `pup ep research <tập> --file <file>`. `id` tự đặt, chữ thường không dấu. Gửi nhiều lần được, mỗi lần chỉ thêm mục mới.
6. ✋ Dừng. Mời chủ kênh chọn góc kể trên trang.

```json
{
  "sources": [{ "id": "nguon-1", "title": "Tên trang hoặc tên sách", "url": "https://example.org/bai-viet" }],
  "facts": [{ "id": "dong-coc", "text": "Ngô Quyền cho đóng cọc nhọn xuống lòng sông.", "citations": [{ "sourceId": "nguon-1", "quote": "Câu chép nguyên văn từ nguồn." }], "disputed": false }],
  "angles": [{
    "id": "thuy-trieu", "title": "Dòng sông có giờ tan ca", "hook": "Có người mang cả hạm đội đi mà quên hỏi giờ nước rút.", "summary": "Kể theo con nước, từ lúc nước lên tới lúc nước rút.", "role": "Lính gác cọc, chỉ mong hết ca về ăn cơm, mà tướng bắt đợi tới khi nước rút.",
    "outline": [
      { "id": "nuoc-len", "idea": "Nước lên, thuyền địch vào sông", "factIds": ["dong-coc"] },
      { "id": "nuoc-dung", "idea": "Hai bên nhìn nhau", "factIds": ["dong-coc"] },
      { "id": "nuoc-rut", "idea": "Nước rút, bãi cọc lộ ra", "factIds": ["dong-coc"] }
    ]
  }]
}
```

Sự kiện sai: `pup ep fact <tập> <id> --file <file>` với `text`, `citations` hoặc `disputed`. Ý và cảnh dùng nó sẽ tự báo "đã cũ".

## 2. Lời
1. `pup ep show <tập>`: lấy `id` của từng ý, và `note` nếu chủ kênh có nhận xét.
2. Mỗi ý viết 2-3 cách diễn khác nhau về **tình huống**, theo khung: sự kiện → tình huống có nhân vật và mâu thuẫn → câu chốt.
3. Tự hỏi trước khi gửi: Ai muốn gì? Ai cản? Câu chốt có bất ngờ không, và có nằm ở cuối không? Đọc to lên có gượng không? Bỏ hết câu giải thích thì còn vui không? Trả lời không được thì viết lại.
4. `invented: true` cho mọi câu thêm vào để gây cười. `false` nghĩa là "đây là sự thật, có sự kiện chứng minh". Câu đùa không được làm người xem hiểu sai kết quả hay nguyên nhân thật.
5. `narration` luôn do `nguoi-dan-chuyen` nói. Nhân vật khác nói bằng `dialogue`, và phải có trong `cast`. `slug` là tên viết thường không dấu, nối bằng gạch ngang; `description` tả ngoại hình bằng tiếng Anh để vẽ.
6. `pup ep stage <tập> <ý> --file <file>`. Tổng thời lượng ước tính nằm ở `script.seconds`; `script.tooShort` là true khi dưới 10 phút, lúc đó nói cho chủ kênh biết. Không có mức tối đa. Một ý có thể dài 2 phút (tối đa 40 câu); cứ 20-30 giây cần một chuyện mới xảy ra hoặc một câu chốt nhỏ.
7. ✋ Dừng. Mời chủ kênh chọn, sửa và duyệt lời.
8. Mọi ý đã có lời thì đọc skill `paper-puppet-director` (MCP: `read_guide` `director`), xem lại cả tập và gửi góp ý trước khi chia cảnh.

```json
{
  "cast": [{ "slug": "linh-canh", "name": "Lính Canh", "description": "a sleepy scrawny soldier, straw conical hat, olive tunic" }],
  "stagings": [{
    "situation": "Lính canh báo tin nước rút như báo hết giờ làm", "conflict": "Sếp muốn họp tiếp, dòng sông muốn tan ca", "punchline": "Dòng sông không làm thêm giờ",
    "lines": [
      { "kind": "narration", "speaker": "nguoi-dan-chuyen", "text": "Dưới lòng sông đã có sẵn một bãi cọc.", "invented": false },
      { "kind": "narration", "speaker": "nguoi-dan-chuyen", "text": "Tôi biết, vì tôi vác từng cây.", "invented": true },
      { "kind": "dialogue", "speaker": "linh-quen", "text": "Nước rút rồi, cho em tan ca nhé?", "invented": true },
      { "kind": "dialogue", "speaker": "linh-canh", "text": "Sông về trước, chú ở lại.", "invented": true }
    ]
  }]
}
```

Ý có `note`: mỗi cách diễn phải có `reply`, một câu nói bạn đã sửa theo nhận xét ra sao. Gửi kèm `"answeredNote": "<chép nguyên văn note đã đọc>"` để nhận xét được đánh dấu là đã trả lời.

## 3. Cảnh
1. Chỉ chia cảnh cho ý có `approved: true`.
2. Mỗi ý 1-12 cảnh, mỗi cảnh tối đa 4 nhân vật. Host có mặt ở quá nửa số cảnh (`hostScenes`), thường đứng bên lề, đang dở tay làm việc của mình. `lineIds` lấy từ `beats[].lines[].id`: đủ mọi câu, không lặp, đúng thứ tự.
3. Biểu cảm: `tinh-bo`, `venh-vao`, `so`, `tuc`, `vui`, `buon`, `ngac-nhien`, `nghi-ngo`. `position`: `left`, `center`, `right`. Nhân vật là hình giấy cắt: trượt, nhún, rung, nghiêng người, xoay, phóng to. Tay cử động được: người đang nói tự khua tay, muốn động tác riêng thì đặt `gesture` là id ở `list_gestures`, mỗi người một cử chỉ một cảnh, `khong` là đứng yên tay. Người đi ngang được bằng `go` (`left`, `center`, `right`, `out-left`, `out-right`) và `goAt` là câu bắt đầu đi, nhưng chân chưa bước. `enter` (`left`, `right`) là vào từ ngoài khung, `run: true` là chạy. Lính chạy vào báo tin rồi chạy ra: `{"position": "left", "enter": "left", "look": "lung", "go": "out-left", "goAt": "<câu của người nghe, ngay sau lời báo tin>", "run": true}`. Người không gập lưng, nhân vật ComfyUI không cử động tay: đừng viết động tác cần những thứ đó. Người trong cảnh tự quay mặt vào nhau, host nhìn khán giả khi cảnh có lời kể của họ, còn chỉ có đối thoại thì quay sang người kia. Muốn khác thì thêm `look`: `trai`, `thang`, `phai` (theo người xem), `lung` (quay lưng về phía khán giả) và `turn` là kiểu quay, xem `list_turns`.
   **Cảnh nào cũng ghi `shot`:** `size` là `toan` (thấy hết nền), `trung` (đối thoại), `can` (cận mặt); `move` là `yen`, `day-vao`, `lui-ra`, `lia-trai`, `lia-phai`, `theo`, bỏ trống là đứng yên; `who` là người camera nhìn vào. Ai di chuyển trong cảnh thì phải có `go`: chữ trong `action` và `motion` chỉ để người đọc, máy không làm theo. Cách chọn ở skill `paper-puppet-director`.
4. Dùng lại nền và đạo cụ giữa các cảnh, viết y hệt nhau, để ít phải vẽ.
5. Tiếng động đặt luôn trong `sounds` của cảnh, chọn theo mô tả ở `list_sounds`; cách chọn ở skill `paper-puppet-director`. Hiệu ứng cắt giấy đặt trong `fx`, cũng ở skill đó. Không cần thì bỏ trống.
6. `pup ep board <tập> <ý> --file <file>`. Ý đã có cảnh thì bản mới là đề xuất chờ chủ kênh nhận. Có `note` ở cảnh thì gửi kèm `answeredNote`.
7. ✋ Dừng. Mời chủ kênh duyệt cảnh. Sau đó `pup ep needs <tập>` cho biết còn phải vẽ gì; vẽ nhân vật theo skill `paper-puppet-characters`.

```json
{
  "scenes": [{
    "background": "Cửa sông lúc chiều, nước đang rút", "props": ["Bãi cọc gỗ"],
    "actors": [{ "character": "linh-canh", "expression": "so", "position": "left", "action": "nhún liên tục" }, { "character": "linh-quen", "expression": "buon", "position": "right" }],
    "lineIds": ["<id câu 1>", "<id câu 2>", "<id câu 3>", "<id câu 4>"], "shot": { "size": "toan", "move": "day-vao" }, "motion": "Zoom chậm vào bãi cọc"
  }]
}
```

## 4. Short dọc
Bản short cắt từ chính video dài, không viết lời mới. Sau khi lời đã duyệt, chọn 2-4 đoạn tự đứng được: câu đầu gây tò mò, có mâu thuẫn, kết bằng câu chốt. Nên 45-90 giây, tối đa 3 phút.
`pup ep short <tập> --file <file>` với `{"title": "...", "reason": "vì sao đoạn này đứng một mình được", "lineIds": [...]}`. ✋ Mời chủ kênh duyệt ở bước 4. Sau đó đọc giọng và dựng video theo skill `paper-puppet-video`.

## Lưu ý
- Phần ghi `stale: true` là đã cũ: nói với chủ kênh, đừng tự làm lại khi chưa được bảo.
- `pup ep read <tập>` in cả kịch bản để đọc một mạch.
- Lệnh lỗi thì đọc lời báo, sửa đúng chỗ đó rồi gửi lại. Cả lô bị từ chối thì chưa có gì được ghi.
