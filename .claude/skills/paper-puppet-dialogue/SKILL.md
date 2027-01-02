---
name: paper-puppet-dialogue
description: Dùng khi viết hoặc sửa lời thoại cho một tập, hay khi chủ kênh chê lời gượng, giống AI viết, chưa đủ hài, nhân vật nói giống nhau.
---

# Lời thoại cho ra tiếng người

Dùng cùng skill `paper-puppet-script` (cách gửi lời lên app). Ở đây chỉ nói chuyện viết. Bạn đề xuất, chủ kênh chọn; làm thay họ thì dùng công cụ có `ownerSaid`, chép nguyên văn câu họ nói.

Người xem cười vì **tình huống**, không vì câu nào cũng khéo. Lời nghe như máy khi cứ hai câu là một cặp mở - chốt, ai cũng dí dỏm như ai, và người dẫn chuyện bình luận hộ.

**Nếp của kênh đứng trước.** Đọc `get_channel_profile`: người dẫn chuyện tỉnh bơ, kể như buôn chuyện, thỉnh thoảng cà khịa nhân vật. Giữ giọng đó: mỗi ý một hai câu cà khịa đúng chỗ, xen giữa các màn đối thoại dài. Mẹo học từ kênh khác chỉ là gia vị, chỗ nào chọi với hồ sơ kênh thì theo hồ sơ kênh. `rules` trong đó là lời chủ kênh từng chê: theo trước hết.

**Đặt cách nói cho từng người trước**, ở `manner` trong `cast`: `address` là gọi mình, gọi người kia thế nào; `habit` là thói quen khi nói (hay hỏi lại, nói vòng, nói nửa câu rồi thôi); `hides` là điều họ đang giấu hoặc sợ bị lộ. Hai người có cùng cách nói thì đổi một người.

**Nghĩ việc trước, viết câu sau: `acts`.** Kênh này là hình, không phải truyện đọc. Trước khi viết câu nào của một ý, ghi 1-3 việc thấy được:
- `who`, `does`: ai làm gì **bằng tay chân**. "Lo lắng", "giải thích", "cãi nhau" không phải là việc.
- `changes`: vì thế **đồ vật hay cảnh vật đổi khác** ra sao. Mỗi ý ít nhất một: núi mọc lên, nước dâng tới sân, bát vỡ, con gà đổi chủ. Truyện có phép thuật thì phép phải làm đổi cảnh ngay trước mắt, không để lời kể nói hộ.
- Lời bám vào việc đó: người ta vừa làm vừa nói, cãi nhau về thứ đang cầm, hoảng vì thứ vừa đổ. Xóa hết `acts` mà lời vẫn y nguyên nghĩa thì ý đó chỉ có nói, nghĩ lại.
- Chủ kênh sửa lời, hoặc bạn viết lại theo góp ý, mà việc đổi theo thì gửi cách diễn mới kèm `acts` mới. Cảnh không diễn đúng `acts` thì `check_scenes` nhắc `promised`.

**Dựng tình huống trước, viết câu sau**
- Mỗi ý **một** rắc rối cụ thể: thiếu một cây cọc, lỡ hứa với hai người. Mọi người trong cảnh coi nó là chuyện nghiêm túc và cãi nhau về nó từ 8 lượt trở lên, chưa giải quyết xong thì chưa đổi chuyện.
- Cách cười bền nhất: **có người đang giấu một điều và nó sắp lộ**. Cho khán giả biết trước, rồi để người giấu chống đỡ từng câu, càng gỡ càng rối.
- Mỗi cách chữa cháy phải đẻ ra rắc rối to hơn. Hết ý thì tình hình tệ hơn lúc đầu.

**Rồi để họ nói với nhau**
- Người ta ít khi trả lời thẳng: hỏi lại, lảng sang chuyện khác, hiểu nhầm, nói dối, im, cãi một chi tiết không quan trọng, ngắt lời.
- **Người xem phải biết ngay câu này nói với ai, về chuyện gì.** Vừa nói với con gái xong mà quay sang hỏi quan thì gọi tên quan ở **đầu** câu ("Lạc hầu, khanh có biết bơi không?"). Câu lửng, câu nhắc thứ chưa ai thấy trong hình thì viết lại cho rõ rồi mới tính chuyện hài.
- Câu sau phải bám vào một chữ của câu trước. Đổi chỗ hai câu mà vẫn xuôi là chưa ai nghe ai.
- Dài ngắn lộn xộn: có câu một chữ, có câu kể lể hơn 15 chữ. Khoảng một phần ba là câu hỏi thì cuộc nói chuyện tự chạy.
- Chỉ một người trong cảnh được hài. Người kia nghiêm túc, bực, hoặc lo thật.
- Chọn chữ người Việt nói hằng ngày, có "à", "thì", "chứ", "đấy", "ơ" đúng chỗ. Rắc đều vào mọi câu thì lại giả.
- Che tên người nói đi mà vẫn đoán được ai nói thì `manner` đã vào lời.

**Bỏ hẳn**
- Người dẫn chuyện giải thích câu đùa, hoặc nói lại điều vừa thấy.
- "Không phải X, mà là Y"; câu cụt bắt đầu bằng "Và…"; so sánh văn vẻ; ba vế đều nhau; câu triết lý để kết.
- Nhân vật nói ra điều cả hai đều đã biết chỉ để khán giả nghe.
- Một câu ví von với văn phòng, sếp, tan ca ở mỗi ý. Cả tập một hai lần là hết duyên.
- Chép câu đùa của kênh khác. Học cách dựng tình huống thì được.

**Đọc lại một lượt chỉ để tìm mùi máy:** đọc to từng ý, hai người hai giọng. Câu nào miệng vấp, hoặc ngoài đời không ai nói thế, thì viết lại theo đúng cách nói của người đó. Xóa thử câu chốt: đoạn đó vẫn vui thì tình huống tốt; hết vui thì sửa tình huống, đừng gọt câu chốt.

**Lời sẽ được máy đọc thành tiếng.** Số, đơn vị, chữ viết tắt thì viết thành chữ như miệng nói ("ba trăm cân", không phải "300kg"); tên nước ngoài viết theo cách đọc. Câu một hai từ, cụm từ bịa ("chim chín ngà") dễ bị đọc cụt, đọc lạ: đúng nhịp thì cứ giữ, nhưng ghi lại để nhờ chủ kênh nghe. Sửa từ bây giờ thì khỏi phải duyệt và đọc lại về sau.

## Một màn mẫu
Rắc rối: đếm cọc trước giờ nước rút thì thiếu một cây. Lính Quèn lấy nó chống mái bếp. Khán giả đã thấy cái bếp ở cảnh trước.

> **Lính Canh:** Chú đếm lại hộ anh hàng thứ ba cái.
> **Lính Quèn:** Đủ mà anh.
> **Lính Canh:** Chú đã đếm đâu.
> **Lính Quèn:** Em đếm lúc sáng rồi. Từ sáng tới giờ có ai xuống đấy đâu mà thiếu được.
> **Lính Canh:** Anh có bảo thiếu đâu?
> **Lính Quèn:** À. Thì… em nói phòng xa thế.
> **Lính Canh:** Thế cái bếp nhà mình hôm nọ sập, chú lấy gì chống lên?
> **Lính Quèn:** Gỗ.
> **Lính Canh:** Gỗ gì?
> **Lính Quèn:** Gỗ nó… nhọn một đầu.
> **Lính Canh:** Chú chạy về rút nó ra cho anh, ngay bây giờ.
> **Lính Quèn:** Vâng. Nhưng mà cơm đang nấu dở, rút ra là nó sập vào nồi đấy anh ạ.

Không câu nào là câu đùa. Vui vì một người biết, một người đang lần ra, và cách sửa lại đẻ ra chuyện mới. Học cách dựng, đừng chép màn này vào tập.

## Soát trước khi mời chủ kênh
1. `read_episode`, đọc cả tập một mạch, đọc to.
2. `check_dialogue`: app chỉ ra lời kể quá nhiều, câu cụt đều, đối đáp quá ngắn, hỏi một câu đáp một câu chốt, người dẫn chuyện bình luận sau thoại, khuôn câu quen của AI, người nói nhiều mà chưa có `manner`, câu nhắc lại chuyện chưa ai cài trước ("như đã hứa", "cái hôm ấy"). Nó chấm lời đang dùng. Sửa chỗ không cố ý; hết cảnh báo chưa phải là hay.
3. Nói với chủ kênh ba câu bạn còn ngờ để họ đọc thử.

## Sửa lời của tập đã có
- Chủ kênh chưa bảo viết lại thì chỉ góp ý (`propose_story_review`), đừng gửi lời mới. Tập đã dựng video thì nói trước: câu nào đổi là phải đọc lại giọng và dựng lại. Thêm người mới có lời thì chọn giọng cho họ: mục 5 của skill `paper-puppet-voice` (`read_guide voice`).
- Thường phải dựng lại **tình huống** của cả ý. Thay vài chữ hay rắc thêm "à", "nhé" không chữa được.
- **Tập đã có cảnh thì liệt kê trước các câu và cảnh sẽ mất** khi thay lời cả ý, nhất là cảnh chủ kênh từng khen hay từng yêu cầu trong ghi chú, rồi hỏi họ giữ cảnh nào. Cảnh hay mất theo lời là lỗi của người viết lại. Lỡ mất thì gửi lại câu cũ đúng `id` cũ để dùng lại giọng đã thu.
- Câu đang hay thì chép y nguyên để giữ giọng và cảnh.
