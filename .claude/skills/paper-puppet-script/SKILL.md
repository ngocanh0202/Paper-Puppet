---
name: paper-puppet-script
description: Dùng khi chủ kênh muốn làm một tập phim, tìm tư liệu, chọn góc kể, viết hoặc sửa kịch bản, chia cảnh (storyboard), hay sửa theo nhận xét ở tab Kịch bản.
---

# Kịch bản và storyboard của Paper Puppet

Mọi thao tác đi qua `npx tsx src/cli/main.ts <lệnh>`, dưới đây viết tắt là `pup <lệnh>`. Server phải đang chạy (`npm start`). Trang duyệt: http://127.0.0.1:4310, tab **Kịch bản**. Bước này không cần ComfyUI.

Bạn chỉ **đề xuất**. Chọn góc kể, chọn cách diễn, sửa lời và duyệt là việc của chủ kênh trên trang. Chủ kênh bảo làm thay thì dùng công cụ MCP có `ownerSaid`, chép nguyên văn câu họ nói; chưa bảo thì dừng và mời họ. Lệnh `pup` không có việc này. Tập đang bật chế độ tự động thì theo `read_guide auto` (skill `paper-puppet-auto`): bạn tự chọn, tự duyệt.

## Nhân vật của kênh: vai phụ cho vui
Trường `host` trong hồ sơ kênh là nhân vật đại diện chủ kênh. Họ **không có trong truyện gốc**; họ là gia vị thêm vào cho người xem thấy thú vị, còn nhân vật chính vẫn là người của truyện gốc. `host` là null thì bỏ qua mục này.

**✋ Hỏi chủ kênh trước: tập này host đứng phe nào, làm vai gì?** Đọc truyện xong thì gợi ý 2-3 vai hợp truyện, có cả phe địch, rồi chờ trả lời. Hồ sơ kênh và tập trước không phải là câu trả lời. Chủ kênh đã nói rồi thì khỏi hỏi lại. Không muốn có host thì `role` ghi "Không tham gia tập này".

- **Một tuyến nhỏ, có đầu có đuôi.** Vài lần xuất hiện nối thành một chuyện riêng: nhận việc → thấy điều lạ → bị cản hoặc không ai tin → hậu quả buồn cười. Mỗi lần xuất hiện phải làm một việc hoặc nói chuyện với ai đó. Ý nào không cần host thì để yên.
- **Chế thoải mái, giữ tinh thần.** Phần của host và người quanh họ (tướng địch khinh địch, lính cãi nhau) bịa tự do, `invented: true`. Giữ nguyên điều truyện gốc muốn nói: ai thắng, vì sao thắng, công của ai, và sự kính trọng với người anh hùng. Host không phải lý do thắng thua.
- **Phe địch thì cười phe địch.** Host gian một chút, hèn một chút, và thua vì phe mình chủ quan. Không biến người xâm lược thành người đúng.
- **Hai kiểu nói.** `dialogue` với speaker là slug của host là nói với người trong truyện. `narration` (speaker `nguoi-dan-chuyen`) là kể với khán giả: có host trong cảnh thì app cho chính họ mở miệng nói, nên cảnh có host thì viết lời kể theo mắt của vai họ đang đóng; cảnh không có host thì là giọng ngoài hình, kể bình thường.
- **Diễn được thì đừng kể.** Tin tức, mệnh lệnh, cãi cọ thì để nhân vật nói với nhau. `narrated` khoảng 0,15-0,35.
- **Biết lùi.** Lúc mất mát hay lúc hoành tráng của nhân vật chính thì host im hoặc vắng mặt.
- Host dùng chung một hình ở mọi tập. Vẻ gian, vẻ sợ làm bằng biểu cảm (`nghi-ngo`, `venh-vao`, `so`) và cách đứng, cách chạy.

**Ví dụ, truyện Thánh Gióng.** Chủ kênh trả lời: "phe địch, lính đi do thám cho tướng".
1. Tướng giặc sai Lính Quèn vào làng dò la. Host mặt `nghi-ngo`, giả làm người mua gạo.
2. Cậu bé ba tuổi ăn hết nồi này tới nồi khác. Host: "Bác ơi, nhà mình nuôi mấy người?" Bà mẹ: "Một."
3. Host chạy về cấp báo. Host: "Bẩm, bên đó có đứa bé ăn hết gạo cả làng!" Tướng: "Tốt. Khỏi đánh, chờ nó ăn cho hết lương." Host quay ra khán giả: "Tôi thấy tính kiểu này sai sai."
4. Gióng thắng đúng như truyện gốc. Host là một chấm nhỏ đang chạy ở góc xa.

### Đưa host vào tập đã viết xong
Dùng cả khi thêm tình tiết, câu đùa. Đọc mục 2b của `paper-puppet-continuity` (`read_guide continuity`) trước: viết chuỗi "vì... nên..." rồi mới viết câu. Giữ lời cũ nào còn làm được việc, đừng chỉ nhét thêm.

1. Đọc cả tập một mạch (`pup ep read <tập>`, MCP: `read_episode`), rồi hỏi phe và vai như trên. ✋ Chờ trả lời.
2. Chọn 3-5 chỗ chen cho tuyến của host. Chỗ tốt: trước một chuyện lạ để có người ngạc nhiên thay khán giả, đoạn lời kể dài có thể đổi thành đối thoại, và ngay sau câu chốt lớn để có người phản ứng.
3. Gửi góp ý cả tập (`pup ep review`, MCP: `propose_story_review`): `summary` ghi phe, vai chủ kênh đã chọn và tuyến của host trong 2-3 câu; mỗi chỗ chen là một điểm `kind: "other"` có `beatId`, `lineIds` là câu đứng ngay trước chỗ chen, `suggestion` viết sẵn các câu định thêm. ✋ Mời chủ kênh chọn Sửa hoặc Bỏ qua.
4. Mỗi ý có điểm được chọn Sửa: gửi **một** cách diễn gồm mọi câu của ý, câu cũ chép y nguyên từng chữ và đúng thứ tự, câu mới xen vào. Câu chép y nguyên thì giữ được giọng đã thu và cảnh; đổi một dấu phẩy là phải thu lại. Muốn bỏ hay đổi câu cũ thì đã phải nói rõ trong `suggestion`.
5. ✋ Mời chủ kênh chọn cách diễn đó và duyệt lời. Lời của ý đã sửa tay thì app hỏi thêm một câu xác nhận: nói trước với họ là bản mới đã chứa đủ các câu họ sửa.
6. Ý đã có cảnh: sửa bằng `edit_scenes`, **giữ id cảnh cũ** kẻo mất chỗ đã chỉnh trên timeline, thêm cảnh cho câu mới, gửi đủ cả ý. Cảnh cũ nằm vắt qua chỗ chen thì tách làm đôi.
7. Báo xong từng góp ý (`pup ep done`, MCP: `finish_story_point`), rồi nói với chủ kênh còn những câu mới nào cần đọc giọng.

## 1. Tư liệu và góc kể
1. `pup ep profile`: đọc giọng kể, kiểu hài, điều cần tránh và luật tư liệu. Mọi thứ viết ra phải theo hồ sơ này.
2. `pup ep new --name "<tên>" --topic "<chủ đề>"`, hoặc `pup ep list` nếu tập đã có.
3. Tìm nguồn và **mở ra đọc**. `quote` chép nguyên văn từ trang đã mở, tối đa 300 ký tự. Trang không mở được thì không dùng. Tìm không ra thì nói là không tìm ra; không ghi theo trí nhớ. Gửi xong app tự so từng câu với trang (`quotes`, hoặc MCP `check_quotes`): `no` là trang không có câu đó, đọc lại rồi sửa; `unread` là app không mở được trang. Chỗ các nguồn nói khác nhau thì `disputed: true`.
4. Đưa 3 góc kể khác nhau thật sự: khác người kể, khác câu hỏi, hoặc khác mâu thuẫn. Mỗi góc có 3-15 ý, mỗi ý dẫn ít nhất một sự kiện. Kênh có `host` thì ✋ hỏi phe và vai trước khi viết góc kể. `role` nói host đứng phe nào, làm vai gì, muốn gì, bị ai cản; phe và vai là điều chủ kênh đã trả lời, ba góc cùng dùng vai đó.
5. Ghi ra file JSON rồi `pup ep research <tập> --file <file>`. `id` tự đặt, chữ thường không dấu; id của ý giữ nguyên sang kịch bản. Gửi nhiều lần được, mỗi lần chỉ thêm mục mới.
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

### Chủ kênh đưa kịch bản do AI khác viết
Nút **Nhờ AI khác viết** (MCP: `get_story_prompt`) soạn sẵn lời nhờ ChatGPT, Gemini. Chủ kênh dán câu trả lời cho bạn thì:
1. Coi đó là bản nháp, không phải nguồn. Mở từng đường link: có trang, có đúng câu trích thì mới ghi thành sự kiện; không có thì bỏ và nói với chủ kênh là đã bỏ gì.
2. Gửi nguồn, sự kiện và cả ba góc kể bằng `add_research`. ✋ Mời chủ kênh chọn góc.
3. Lời của mỗi ý gửi thành một cách diễn, giữ câu chữ của bản đó; câu có [chế] là `invented: true`, bỏ chữ [chế] khỏi lời. Câu không có [chế] mà không sự kiện nào chứng minh cũng là `invented: true`. Thêm một cách diễn của bạn nếu thấy hay hơn.
4. Bản đó làm sai kết quả hay nguyên nhân thật, hoặc chép câu đùa của kênh khác thì sửa và nói rõ.

## 2. Lời
1. `pup ep show <tập>`: lấy `id` của từng ý, và `note` nếu có. Chỉ cần id câu và lời thì `get_episode` phần `lines`.
2. **Đặt cách nói cho từng người trước khi viết câu nào**, ở `manner` trong `cast` (`address`, `habit`, `hides`). Đã có thì viết theo.
3. Mỗi ý viết 2-3 cách diễn khác nhau về **tình huống**, theo skill `paper-puppet-dialogue` (MCP: `read_guide` `dialogue`). Đọc nó trước khi viết câu nào.
4. `invented: true` cho mọi câu thêm vào để gây cười. `false` nghĩa là "đây là sự thật, có sự kiện chứng minh". Câu đùa không được làm người xem hiểu sai kết quả hay nguyên nhân thật.
5. `narration` luôn do `nguoi-dan-chuyen` nói. Nhân vật khác nói bằng `dialogue`, và phải có trong `cast`. `slug` app tự đặt theo tên; `description` tả ngoại hình bằng tiếng Anh để vẽ. Thêm người chỉ đứng trong cảnh thì dùng `add_cast` (MCP). **Một người đổi hình ở vài cảnh** (tay không, mặc giáp) cũng `add_cast`, với `of` là người gốc: lời vẫn ghi người gốc, cảnh đặt bản đó vào `actors`, giọng giữ nguyên.
6. `pup ep stage <tập> <ý> --file <file>`. Tổng thời lượng ước tính nằm ở `script.seconds`; `script.tooShort` là true khi dưới 10 phút, lúc đó nói cho chủ kênh biết. Không có mức tối đa. Một ý có thể dài 2 phút (tối đa 40 câu); cứ 20-30 giây chuyện phải đổi: thêm người vào, lộ ra một điều, hoặc cách chữa cháy vừa hỏng.
7. `check_dialogue` (MCP; trên trang là "App soát lời"): app chỉ ra câu nghe như máy viết. Nó chấm lời **đang dùng**, nên chạy sau khi đã chọn cách diễn. Sửa chỗ không cố ý rồi chạy lại.
8. ✋ Dừng. Mời chủ kênh chọn, sửa và duyệt lời.
9. Mọi ý đã có lời thì đọc skill `paper-puppet-director` (MCP: `read_guide` `director`), xem lại cả tập và gửi góp ý trước khi chia cảnh.

```json
{
  "cast": [{ "slug": "linh-canh", "name": "Lính Canh", "description": "a sleepy scrawny soldier, straw conical hat, olive tunic", "manner": { "address": "xưng anh, gọi chú", "habit": "hỏi lại đúng chữ người kia vừa lỡ miệng, không cao giọng", "hides": "tối qua ngủ gật nên cũng không biết thiếu cọc từ bao giờ" } }],
  "stagings": [{
    "situation": "Đếm lại cọc trước giờ nước rút thì thiếu một cây, và Lính Quèn biết nó ở đâu", "conflict": "Lính Canh phải báo đủ số, Lính Quèn không dám nhận", "punchline": "Cây cọc thiếu đang chống mái bếp, và nồi cơm tối nay của cả hai nằm dưới đó",
    "lines": [
      { "kind": "narration", "speaker": "nguoi-dan-chuyen", "text": "Dưới lòng sông đã có sẵn một bãi cọc.", "invented": false },
      { "kind": "dialogue", "speaker": "linh-canh", "text": "Chú đếm lại hộ anh hàng thứ ba cái.", "invented": true },
      { "kind": "dialogue", "speaker": "linh-quen", "text": "Em đếm lúc sáng rồi. Từ sáng tới giờ có ai xuống đấy đâu mà thiếu được.", "invented": true },
      { "kind": "dialogue", "speaker": "linh-canh", "text": "Anh có bảo thiếu đâu?", "invented": true }
    ]
  }]
}
```

Ví dụ rút ngắn; ý thật dài hơn nhiều.

Ý có `note`: mỗi cách diễn phải có `reply`, một câu nói bạn đã sửa theo nhận xét ra sao. Gửi kèm `"answeredNote": "<chép nguyên văn note đã đọc>"` để nhận xét được đánh dấu là đã trả lời.

## 3. Cảnh
1. Chỉ chia cảnh cho ý có `approved: true`.
2. Mỗi ý thường 1-12 cảnh, chen thêm vào ý đã có cảnh, hay một trận đánh nhiều nhịp, thì tới 40; mỗi cảnh thường 1-4 nhân vật, cảnh đông người (đám lính, hội làng) tới 8, xếp thêm người ở `depth: "xa"`. Host chỉ có mặt ở cảnh thuộc tuyến của họ, hoặc đứng bên lề đang dở tay làm việc của mình. `lineIds` lấy từ `beats[].lines[].id`: đủ mọi câu, không lặp, đúng thứ tự.
3. Biểu cảm: `tinh-bo`, `venh-vao`, `so`, `tuc`, `vui`, `buon`, `ngac-nhien`, `nghi-ngo`. `position`: `left`, `center`, `right`. Nhân vật là hình giấy cắt: trượt, nhún, rung, nghiêng người, xoay, phóng to. Tay cử động được: người đang nói tự khua tay, muốn động tác riêng thì đặt `gesture` là id ở `list_gestures`, mỗi người một cử chỉ một cảnh, `khong` là đứng yên tay. Người đi ngang được bằng `go` (`left`, `center`, `right`, `out-left`, `out-right`) và `goAt` là câu bắt đầu đi, chân tự bước. `pose` là dáng cả người (`ngoi`, `cuoi`, `nam`, `quy`, `nga`, `tan`, `da`); ở trên đồ vật thì `on` là tên đạo cụ trong `props`, chép đúng tên: Gióng cưỡi ngựa sắt, em bé nằm nôi. `depth`: `gan` hoặc `xa` ống kính. Đánh nhau thì đặt đòn `don-...` trong `fx`, xem skill `paper-puppet-director`. `enter` (`left`, `right`) là vào từ ngoài khung, `run: true` là chạy. Lính chạy vào báo tin rồi chạy ra: `{"position": "left", "enter": "left", "look": "lung", "go": "out-left", "goAt": "<câu của người nghe, ngay sau lời báo tin>", "run": true}`. Người không gập lưng, nhân vật ComfyUI không cử động tay chân: đừng viết động tác cần những thứ đó. Người trong cảnh tự quay mặt vào nhau, host nhìn khán giả khi cảnh có lời kể của họ, còn chỉ có đối thoại thì quay sang người kia. Muốn khác thì thêm `look`: `trai`, `thang`, `phai` (theo người xem), `lung` (quay lưng về phía khán giả) và `turn` là kiểu quay, xem `list_turns`.
   **Cảnh nào cũng ghi `shot`:** `size` là `toan` (thấy hết nền), `trung` (đối thoại), `can` (cận mặt), `dac-ta` (sát mặt hoặc sát một đạo cụ), `qua-vai` (nhìn qua vai người kia); `move` là `yen`, `day-vao`, `lui-ra`, `lia-trai`, `lia-phai`, `theo`, `phong-nhanh`, `nghieng`, bỏ trống là đứng yên. Đừng dùng `day-vao`: chủ kênh không muốn hình từ từ phóng to, cần gần hơn thì cắt sang cỡ gần hơn; `who` là người camera nhìn vào. Ai di chuyển trong cảnh thì phải có `go`: chữ trong `action` và `motion` chỉ để người đọc, máy không làm theo. Cách chọn ở skill `paper-puppet-director`.
   **Đối thoại dài thì đổi khung ngay trong cảnh** bằng `cuts`, khỏi tách thành nhiều cảnh: mỗi chỗ là `lineId`, `at` (`start` hay `end` của câu), `size`, `who` (bỏ trống là người nói câu đó). Đầu người nghe tự ngoảnh theo; đổi bằng `heads`. Khoảng 2-4 giây một lần, và hay cắt sang **người nghe**.
4. Dùng lại nền và đạo cụ, viết y hệt nhau, để ít phải vẽ.
5. Tiếng động đặt luôn trong `sounds` của cảnh, chọn theo mô tả ở `list_sounds`; cách chọn ở skill `paper-puppet-director`. Hiệu ứng cắt giấy đặt trong `fx`, cũng ở skill đó. Không cần thì bỏ trống.
6. MCP: `check_scenes` thử trước nhiều ý một lượt, báo hết lỗi và nhắc chỗ dàn cảnh. Rồi `pup ep board <tập> <ý> --file <file>`. Cảnh chủ kênh chưa đụng tới thì bản mới thay thẳng; đã duyệt, sửa hay nhận xét thì là đề xuất chờ nhận. Có `note` thì kèm `answeredNote`. Xem ngay bằng `view_sketch`, chưa cần vẽ hay dựng.
7. Cả tập đã có cảnh thì rà liền mạch bằng skill `paper-puppet-continuity` trước khi mời duyệt.
8. ✋ Dừng. Mời chủ kênh duyệt cảnh. Sau đó `pup ep needs <tập>` cho biết còn phải vẽ gì; vẽ nhân vật theo skill `paper-puppet-characters`.

```json
{
  "scenes": [{
    "background": "Cửa sông lúc chiều, nước đang rút", "props": ["Bãi cọc gỗ"],
    "actors": [{ "character": "linh-canh", "expression": "so", "position": "left", "action": "nhún liên tục" }, { "character": "linh-quen", "expression": "buon", "position": "right" }],
    "lineIds": ["<id câu 1>", "<id câu 2>", "<id câu 3>", "<id câu 4>"], "shot": { "size": "toan" },
    "cuts": [{ "lineId": "<id câu 2>", "size": "trung" }, { "lineId": "<id câu 3>", "at": "end", "size": "can", "who": "linh-quen" }], "motion": "Camera đứng yên, bãi cọc lộ dần khi nước rút"
  }]
}
```

## 4. Short dọc
Bản short cắt từ chính video dài, không viết lời mới. Sau khi lời đã duyệt, chọn 2-4 đoạn tự đứng được: câu đầu gây tò mò, có mâu thuẫn, kết bằng câu chốt. Nên 45-90 giây, tối đa 3 phút.
`pup ep short <tập> --file <file>` với `{"title": "...", "reason": "vì sao đoạn này đứng một mình được", "lineIds": [...]}`. ✋ Mời chủ kênh duyệt ở bước 4. Sau đó đọc giọng và dựng video theo skill `paper-puppet-video`.

## Lưu ý
- Tập **đã dựng video** thì hỏi chủ kênh trước khi đụng vào phần dựng, và không bao giờ sửa thẳng file trong `data/`: xem mục "Hỏi trước khi sửa" ở skill `paper-puppet-video`.
- Phần ghi `stale: true` là đã cũ: nói với chủ kênh, đừng tự làm lại khi chưa được bảo.
- `pup ep read <tập>` in cả kịch bản để đọc một mạch.
- Cả lô bị từ chối thì chưa có gì được ghi: sửa đúng chỗ báo lỗi rồi gửi lại.
