---
name: paper-puppet-director
description: Dùng khi chủ kênh muốn xem lại cốt truyện cả tập, hỏi tập này hay chưa, chùng chỗ nào, muốn đạo diễn phân cảnh, nhịp cắt, cỡ cảnh, khoảng lặng, hay đặt tiếng động, hiệu ứng chuyển cảnh, mưa, chớp, dấu "!?", hồi tưởng quá khứ.
---

# Đạo diễn cho Paper Puppet

Skill `paper-puppet-script` viết từng ý, `paper-puppet-video` dựng. Skill này nhìn **cả tập một lượt**: chuyện có kéo người xem đi tới cuối không, rồi hình và tiếng nên kể chuyện đó ra sao.

Lệnh `npx tsx src/cli/main.ts` viết tắt là `pup`. Công cụ MCP `paper-puppet` làm được mọi việc dưới đây. Bạn **góp ý**, chủ kênh chọn. Làm thay họ thì dùng công cụ có `ownerSaid`, chép nguyên văn câu họ nói. Tập đang bật chế độ tự động thì theo `read_guide auto` (skill `paper-puppet-auto`): bạn tự chọn, tự duyệt.

## 1. Xem lại cốt truyện
Làm khi mọi ý đã có lời, trước khi chia cảnh.

1. `pup ep profile`, rồi `pup ep read <tập>`: đọc một mạch từ đầu tới cuối như người xem, chưa ghi gì. Nhớ lại chỗ nào mình muốn lướt.
2. Viết ra cho chính bạn, mỗi ý một dòng: người xem đang **muốn biết điều gì** khi ý này bắt đầu, và ý này trả lời hay mở thêm câu hỏi nào. Ý không làm cả hai là ý đang đứng yên.
3. Soi từng mục:

| `kind` | Tự hỏi |
|---|---|
| `hook` | 15 giây đầu có một chuyện lạ, một người gặp rắc rối, hay một câu hỏi chưa? Mở bằng năm sinh, bối cảnh, lời chào là chưa |
| `conflict` | Rắc rối ở ý sau có lớn hơn ý trước không? Ai đang muốn gì, và vì sao chưa có được? |
| `pace` | Chỗ nào quá 30 giây chỉ có giải thích? Chuyện có đổi rắc rối khi rắc rối cũ chưa xong không? Hai ý dài liền nhau cùng một kiểu? |
| `repeat` | Cùng một kiểu đùa, một câu cửa miệng, một thông tin xuất hiện lần thứ ba mà không có gì mới? Lặp lần cuối để đảo ngược thì được |
| `other` | Tuyến phụ của nhân vật của kênh (`host`) có đầu có đuôi không, có đúng phe và vai chủ kênh chọn (`role`) không, có lúc nào họ lấn nhân vật chính không? Họ là gia vị: vắng ở vài ý là bình thường. Tập chưa có họ thì hỏi chủ kênh có muốn thêm không, làm theo mục "Đưa host vào tập đã viết xong" ở skill `paper-puppet-script`. `narrated` trên 0,35 là đang thuật lại. Lời nghe như máy viết không? Chạy `check_dialogue`, cách sửa ở skill `paper-puppet-dialogue` |
| `punchline` | Câu chốt có nằm cuối không, có câu nào giải thích sau nó không, người xem có đoán trước được không? |
| `history` | Câu `invented: false` có đúng với sự kiện và câu trích không? Câu đùa có làm hiểu sai ai thắng, vì sao thắng không? Chỗ `disputed` có nói là còn tranh cãi không? |
| `picture` | Có câu nào chỉ nghe mà không hình dung ra cảnh nào không? |
| `sound` | Có khoảnh khắc nào nên để tiếng động hoặc im lặng kể thay lời không? |

4. Chọn **3-8 góp ý đáng nhất**, xếp từ quan trọng nhất. Tập đang ổn thì nói là ổn, đừng bịa ra lỗi.
5. Mỗi góp ý: `problem` nói rõ chỗ nào và người xem sẽ thấy gì; `suggestion` cụ thể tới mức làm được ngay. "Cần hấp dẫn hơn" không phải góp ý.
6. `pup ep review <tập> --file <file>`:

```json
{
  "summary": "Đoạn bãi cọc rất chắc. Mở đầu còn chậm và ý 4 lặp lại ý 2.",
  "points": [
    { "kind": "hook", "beatId": "<id của ý>", "lineIds": ["<id của câu>"], "problem": "Ba câu đầu kể tiểu sử, chưa có chuyện gì xảy ra.", "suggestion": "Mở bằng lúc thuyền đầu tiên mắc cọc, rồi mới lùi lại hỏi vì sao." }
  ]
}
```

7. ✋ Dừng. Mời chủ kênh chọn **Sửa** hoặc **Bỏ qua** ở tab Kịch bản, bước Lời, mục "Góp ý cả tập".
8. `pup ep show <tập>`, phần `review`: chỉ làm góp ý có `decision: "fix"` và chưa có `reply`. Sửa lời thì gửi cách diễn mới (`pup ep stage`); sai sự kiện thì tra nguồn rồi `pup ep fact`. Thêm, bỏ, gộp hay đổi thứ tự ý là việc của chủ kênh: nói rõ cách xếp mới rồi mời họ sửa trên trang, hoặc họ bảo làm thay thì dùng `set_beats` có `ownerSaid`. Xong thì `pup ep done <tập> <id góp ý>` với `{"reply": "đã sửa thế nào"}`.
9. `skip` là đã quyết, đừng nêu lại ở lượt sau. `stale: true` nghĩa là lời đã đổi sau lượt góp ý: đọc lại rồi mới dựa vào nó.

## 2. Đạo diễn hình
Nghĩ mỗi ý như một tiểu phẩm nhỏ: **đặt tình huống, đẩy lên, vỡ ra**. Chia cảnh theo ba nhịp đó, không chia đều theo số câu.

- **Sang cảnh mới khi có gì đó đổi:** đổi chỗ, đổi người, lộ ra thông tin mới. Cùng một cuộc nói chuyện thì ở lại một cảnh và đổi khung bằng `cuts`.
- **Nhịp:** lúc đối thoại căng thì đổi khung 2-4 giây một lần; đoạn kể, đoạn lắng thì để yên 4-8 giây (`check_render` có nhắc khung quá dài). Đứng yên cũng là lựa chọn. Càng gần lúc vỡ chuyện cắt càng nhanh, rồi dừng hẳn 1-2 giây ở mặt người vừa bị lộ.
- **`cuts` của cảnh:** `[{"lineId": "<câu>", "size": "can"}, {"lineId": "<câu>", "at": "end", "size": "can", "who": "<người nghe>"}]`, tối đa 12 chỗ. Bỏ `who` là nhìn người nói. `"part": 0.5` là cắt giữa câu; lời kể dài thì app tự cắt. Một cuộc cãi nhau: mở `trung` cho thấy chỗ đứng → `can` người hỏi → `can` người nghe khi câu hỏi vừa dứt, trước khi họ trả lời → `qua-vai` khi giằng co.
- **Cỡ cảnh và camera đặt bằng `shot` của cảnh**, ngay khi chia cảnh. Đừng phóng to nhân vật để giả cỡ cảnh.
- **Toàn cảnh** (`toan`) để người xem biết đang ở đâu: mở ý mới, đổi chỗ, hoặc cho thấy một người bé xíu trước chuyện quá lớn. Mỗi ý mở bằng một cảnh `toan`.
- **Trung cảnh** (`trung`) cho đối thoại.
- **Cận cảnh** (`can`, kèm `who`) cho phản ứng, cho lúc nhận ra mình sai, cho người đang giấu chuyện. Đối thoại thì dùng thoải mái, xen với `trung` và `qua-vai`. Ở `can` đạo cụ và người khác thường ra khỏi khung, nên câu nào cần thấy đạo cụ thì đừng dùng.
- **Đặc tả** (`dac-ta`, kèm `who` là người hoặc tên đạo cụ): đôi mắt trước câu chốt, cái nồi sắp trào. Cả tập ba bốn lần.
- **Qua vai** (`qua-vai`, `who` là người đối diện ống kính): hai người căng với nhau. Đổi `who` theo người đang nói. Cần đúng hai người ở hai bên.
- **Gần và xa** (`depth`): `gan` cho người nghe lén, `xa` cho đám đông, người bị bỏ quên.
- **Chừa chỗ cho đồ trong nền.** Xem hình nền trước khi xếp người: giếng, trống, lửa trại, đống rơm đã chiếm một góc. Cảnh có ngựa hay đồ to thì hai, ba người là đủ; đông hơn thì đẩy bớt ra `xa`.
- **Không quá ba cảnh liền cùng một cỡ.**
- **Camera mặc định đứng yên, và phần lớn cảnh nên đứng yên.** **Không dùng `day-vao`** (hình từ từ phóng to), cũng đừng phóng chậm bằng `zoom-in` hay `to` của khối camera: chủ kênh không thích. Căng dần thì cắt thẳng sang cỡ gần hơn. Chỉ dùng khi chủ kênh bảo đúng cảnh đó. `lui-ra` để lộ ra điều nằm ngoài khung; `lia-trai`, `lia-phai` để đi qua một dãy người, một quang cảnh; `theo` chỉ khi có người chạy; `phong-nhanh` là cú lao vào mặt gây cười, cả tập một hai lần, ngay sau câu sốc; `nghieng` khi chuyện hỏng, loạn.
- **Người chạy:** `go: "out-right"` cho người đó, `shot: {"size": "toan", "move": "theo", "who": "<slug>"}` cho cảnh. Cưỡi ngựa phi ra trận là `on: "<tên con ngựa>"`, `go: "out-right"`, `run: true`.
- **Lời gọi tên việc gì thì hình phải làm việc đó, ở khung đủ rộng để thấy ai làm.** Nói "ối, lửa!" thì `toan` có cả ngựa lẫn người nói, và ngựa phun lửa đúng chữ đó.
- **Chuyện lớn thì đám đông phản ứng, cảnh sau nối tiếp:** lính nhảy cẫng, chạy ra sau lưng tướng, rồi vẫn ở đó.
- **Cao trào cần nhịp kết:** cho thấy tên đầu sỏ thua ra sao đã.
- **Dáng kể chuyện trước lời** (`pose`): quỳ khi lạy hay van xin, ngồi bệt khi nản, `cui` khi chào hay xin lỗi (cả đám cúi cùng câu), `tan` khi sắp đánh, `nga` khi sốc, `bo` khi trốn hoặc lết đi vì sợ (có `go` hay `enter` thì tay chân tự bò). Ai ngồi, nằm, cưỡi trên đồ vật thì đặt `on`, đừng cho đứng phía sau đồ vật.
- **Một trận đánh** cần ít nhất ba cảnh: `toan` hoặc `qua-vai` cho thấy hai bên và ai mạnh hơn; đòn (`don-...`) ở `toan` hoặc `trung` để thấy cả người đánh lẫn người ngã; rồi `can` vào mặt người vừa trúng hoặc người đứng xem. Cả tập một `don-quet`. Cái cười nằm ở sau đòn, nên để yên khoảng 1 giây.
- **Một người đánh cả đám thì hạ từng người một.** Mỗi kẻ địch một khối `don-...` riêng, cách nhau 1,5-2 giây; kẻ sau `enter` lao vào khi kẻ trước vừa ngã. Khối kéo tới hết cảnh thì người ngã nằm yên. Đổi đòn cho khỏi lặp, và để lại một kẻ cuối cùng chưa bị đánh đã tự ngã vì sợ.
- **Vũ khí gãy thì gãy lúc đang đánh trúng:** `gay-doi` đặt đúng giây chạm của đòn, trong cùng cảnh.
- **Chạy vào báo tin, rồi chạy ra.** Người nghe (tướng, vua) đứng `right` hoặc `center`, quay mặt về khán giả để thấy họ biến sắc; người báo tin `enter` từ một bên, đứng nghiêng nhìn người nghe (mặc định, đừng đặt `look: "lung"`: người xem mất mặt người đang nói), `go` ra đúng bên vừa vào, `goAt` là câu người nghe đáp lại, `run: true`. Cảnh cần ít nhất hai câu, dài 4 giây trở lên. Thêm tiếng chân ở đầu cảnh; người dừng thì tiếng tự dừng.
- **Quay lưng thì mất mặt.** Dùng khi cái cười nằm ở mặt người nghe, khi giấu chuyện, khi bỏ đi, khi lính đứng xem tướng cãi nhau. Đừng để ai quay lưng lúc nói câu chốt, đừng để host quay lưng lúc kể với khán giả, và không quá một người quay lưng trong một cảnh. Chỉ nhân vật bộ khung giấy có hình quay lưng.
- **Host là cầu nối với khán giả.** Lúc họ quay ra than thì `trung` hoặc `can` với `who` là host, người khác vẫn làm việc phía sau. Lúc chuyện lớn diễn ra thì họ nhỏ ở góc `toan`.
- **Cái cười thường nằm ở mặt người nghe.** Sau câu ngớ ngẩn, cắt sang người đứng nghe với `tinh-bo` hoặc `nghi-ngo`. Khoảng một phần ba số chỗ `cuts` nên nhìn người không nói.
- **Giữ trái phải:** hai phe đối đầu thì mỗi phe một bên suốt cả tập, để người xem không lạc.
- **Hướng mặt kể ai đang nghe ai.** Mặc định mọi người nhìn vào nhau. `look: "thang"` khi nói với khán giả hay đơ ra; quay đi khi giận hoặc giấu chuyện. Quay phắt (`spin`) đúng một lần, ngay chữ gây sốc.
- **Đầu tự quay về phía người đang nói, thân đứng yên** (người đứng giữa ngoảnh qua ngoảnh lại rất vui). Muốn khác thì đặt `heads` của người đó: `[{"lineId": "<câu>", "look": "thang"}]` là câu đó ngoảnh ra khán giả; `[]` là không thèm nhìn.
- **Chuyện phụ phía sau:** hai người trước cãi nhau tỉnh bơ, sau lưng (`depth: "xa"`) có kẻ đang ngã, đang đánh nhau, cả hàng lính cùng cúi. Không ai nhắc tới nó.

Máy không đọc `motion`, `action`: muốn camera hay người di chuyển thật thì phải có `shot`, `go`.

### Hiệu ứng cắt giấy
Đặt trong `fx` của cảnh ngay khi chia cảnh, tối đa 4 cái mỗi cảnh:

```json
{ "fx": [
  { "name": "lat-trang" },
  { "name": "cham-hoi", "lineId": "<id của câu>", "at": "end", "who": "<slug nhân vật>" }
] }
```

| Nhóm | `name` | Hợp lúc |
|---|---|---|
| Chuyển cảnh (từ cảnh trước sang cảnh này) | `lat-trang` | sang ý mới |
| | `xe-giay` | bất ngờ, kế hoạch đổ bể |
| | `man-giay` | mở màn, hết một hồi |
| | `lo-tron` | kết một câu đùa, hết phần |
| Hết phim | `khep-man` ở câu cuối, `at: "end"` | **cảnh cuối của mọi video dài**; để `tail` khoảng 2 giây |
| Phủ lên cảnh | `mua`, `la-roi` (tới hết cảnh) | buồn, chờ đợi; vắng, ngượng ngùng |
| | `chop`, `khoi` | tin dữ; va chạm, thuyền đâm cọc |
| Hồi tưởng: chuyển cảnh vào và ra | `gon-song` | dễ hiểu nhất, dùng khi phân vân |
| | `lat-nam` | nhảy nhiều năm; `text: "938-934"` là lật từ năm 938 về 934 |
| | `chay-giay` | nhớ lại chiến tranh, chuyện đau |
| Hồi tưởng: hình quá khứ (tới hết cảnh) | `giay-o` | mặc định, vẫn thấy nét mặt |
| | `trang-album` | kỷ niệm, chuyện xưa kể cho vui |
| | `roi-bong` | truyền thuyết; mất nét mặt nên đừng dùng khi câu đùa nằm ở mặt |
| | `bang-gio` | bảng ghi mốc, chữ ở `text` |
| Đánh nhau (`who` đánh `foe`, `fall` là có ngã không) | `don-chem`, `don-dam` | trúng một người |
| | `don-do` | bị đỡ, ngang sức |
| | `don-huc`, `don-quet` | húc văng; quét ngã cả đám phía trước |
| Đồ vật tự chuyển động | `gay-doi` (`who` là đạo cụ) | vũ khí gãy, hai nửa văng ra |
| | `nho-len` (`who` là người, `foe` là đạo cụ) | nhổ cây, giật lấy đồ rồi cầm trên tay |
| | `mac-vao` (`who` là người, `foe` là áo, mũ, giáp) | món đồ bay vào người; ngay sau đó đổi người sang bản đã mặc |
| | `roi-xuong` (`who` là đạo cụ, `foe` là người làm rơi) | cởi giáp, tụt quần, đánh rơi |
| | `bay-len` (`who` là người hoặc đạo cụ) | bay về trời, người cưỡi và ngựa bay cùng nhau |
| | `chom-len` (`who` là con vật) | ngựa chồm hai chân trước |
| | `phun-lua` (`who` là con vật) | đặt cùng `chom-len` thì lửa bay trên đầu, không che người |
| Nhấn nhân vật | `cham-hoi`, `bong-den` | giật mình; nghĩ ra kế |
| | `mo-hoi` | đang nói dối, sắp bị lộ, bị hỏi đúng chỗ |
| | `toi-mat` | sốc, xấu hổ, vừa hiểu ra mình gây họa |
| | `xi-khoi` | tức mà không cãi được, trong lúc người kia nói tỉnh bơ |
| | `bang-gac` | vừa ăn đòn; dán lại ở **mọi** cảnh sau |
| | `tia-sang`, `sao-choang` | oai phong hoặc oai giả; thua đau |

- **Phần lớn các cảnh cắt thẳng.** Cả tập chọn một, hai kiểu chuyển cảnh: `lat-trang` cho đầu mỗi ý, `xe-giay` để dành cho cú bất ngờ lớn nhất.
- Mỗi ý một, hai dấu nhấn thôi. Đang có dấu trên đầu thì đừng thêm mưa hay khói. `mo-hoi`, `toi-mat` chỉ thấy rõ ở `can`: đặt cùng câu và cùng người với một chỗ `cuts`.
- Dấu đặt `at: "end"` để không giành chỗ với câu đang đọc. Sau câu cuối cảnh thì tăng `tail` lên khoảng 1 giây cho kịp thấy.
- Đoạn có người chết thật: chỉ dùng `mua`, `la-roi`, `lat-trang`, và nếu là hồi tưởng thì `chay-giay` với `giay-o`.

**Một đoạn hồi tưởng** gồm:
1. Cảnh đầu trong quá khứ: `gon-song` + `giay-o` + `{ "name": "bang-gio", "text": "3 năm trước" }`.
2. Mỗi cảnh quá khứ tiếp theo: vẫn đặt `giay-o`, cảnh nào thiếu là cảnh đó hiện màu như hiện tại. Giữ một kiểu hình cho cả đoạn.
3. Cảnh hiện tại đầu tiên sau đó: đặt lại đúng kiểu chuyển cảnh lúc vào, app tự cho nó chạy ngược.

Mốc thời gian là sự kiện lịch sử thì phải đúng tư liệu; mốc để đùa ("5 phút trước") thì thoải mái. Mỗi tập một, hai đoạn thôi.

- `fx` không tự có tiếng: thêm vào `sounds` nếu cần.

## 3. Đạo diễn tiếng
1. `list_sounds`, tìm bằng `text` hoặc `kind`. Bạn **không nghe được**: chỉ chọn theo tên và mô tả. Mô tả trống hoặc mơ hồ thì hỏi chủ kênh, đừng đoán theo tên file.
2. Đặt tiếng ngay khi chia cảnh, trong `sounds` của cảnh:

```json
{ "sounds": [
  { "sound": "<id tiếng sóng>" },
  { "sound": "<id tiếng kiếm va>", "lineId": "<id của câu>", "at": "end" }
] }
```

`lineId` là câu nó đi kèm, bỏ trống là đầu cảnh. `at`: `start` cùng lúc với câu, `end` ngay khi đọc xong. `volume` để trống thì tiếng động là 0,6 và tiếng nền dài hơn 6 giây là 0,2; giọng luôn là 1.

- **Mỗi tiếng phải có lý do:** cho biết đang ở đâu (sóng, gió), nhấn một hành động (kiếm va, cửa đóng), hoặc tự nó là câu đùa. Không trả lời được thì bỏ.
- **Nhạc nền** đặt sau khi dựng bằng `set_music`, chọn bài theo mô tả (`list_sounds` với `kind: "music"`, app có sẵn 18 bài). Bài CC BY thì nhắc chủ kênh dán `get_credits` vào mô tả video. Mỗi đoạn một không khí, 3-5 đoạn cả tập, đổi bài khi chuyện đổi hướng. Dừng nhạc trước câu chốt lớn nhất. Kho chưa có bài hợp thì nói cần bài thế nào, đừng tự tải.
- Khoảng 1-3 tiếng mỗi cảnh, nhiều cảnh không cần tiếng nào.
- Tiếng nhấn cho câu chốt đặt `at: "end"`, đừng để đè lên chữ quan trọng nhất.
- **Im lặng trước câu chốt:** cảnh ngay trước đó không đặt tiếng nền, tăng `tail` lên 0,6-1 giây.
- Một tiếng hài dùng tối đa hai, ba lần cả tập. Lần cuối nên đảo ngược kỳ vọng.
- Đoạn có người chết thật: không dùng tiếng hài.
- Cần tiếng mà kho không có: nói rõ cần tiếng gì, ở câu nào, để chủ kênh thêm ở tab **Kho**, phần Âm thanh. Đừng thay bằng tiếng không đúng nghĩa. Tìm giúp thì chỉ lấy loại CC0 và để chủ kênh nghe trước.

4. `build_timeline` tự đặt tiếng đúng câu, thu lại giọng thì tiếng đi theo. Chỗ chủ kênh đã kéo hoặc xóa thì giữ nguyên.

## 4. Xem lại trước khi mời chủ kênh
- Rà liền mạch bằng skill `paper-puppet-continuity` (`read_guide continuity`): từng cặp cảnh liền nhau có nối được không, nền có hợp chuyện không.
- Tắt tiếng trong đầu, chỉ nhìn hình qua `view_scenes`: có hiểu đại ý không?
- Chỉ đọc lời, không nhìn hình: có chỗ nào hình đang nói lại y hệt lời không? Hình nên thêm điều lời chưa nói.
- Bản short: câu đầu và hình đầu đứng một mình có gây tò mò không?
