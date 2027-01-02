---
name: paper-puppet-auto
description: Dùng khi chủ kênh muốn làm tự động nguyên một tập, từ tư liệu tới video xuất xong, không phải chờ duyệt từng bước.
---

# Chế độ tự động: làm nguyên một tập không chờ duyệt

Chủ kênh bật cho **từng tập**. Khi đang bật, bạn tự chọn và tự duyệt các bước của tập đó, và tự kiểm tra thay cho chủ kênh. Làm qua MCP; lệnh `pup` không có các bước duyệt.

## Bắt đầu
1. Chưa có tập thì `create_episode`. Rồi `set_auto_mode` với `on: true` và `ownerSaid` là nguyên văn câu chủ kênh giao làm tự động. Chủ kênh đã bật trên trang thì bỏ qua bước này. Chủ kênh chưa nói muốn tự động thì đừng bật. Họ chỉ giao một phần thì đặt `until`: `script` (tới lời đã duyệt), `scenes` (tới cảnh đã duyệt); bỏ trống là tới video xuất xong. Quá mốc đó thì các bước lại là của chủ kênh: dừng, `finish_auto_mode` và hỏi.
2. `get_auto_mode`: xem `setup` (thứ chủ kênh phải chọn một lần cho cả kênh: style), `todo` (còn thiếu gì) và `notes` (đã làm gì ở lần trước). Đang làm dở thì làm tiếp từ `todo`, đừng làm lại.
3. Kênh có `host` (xem `get_channel_profile`) mà chủ kênh chưa nói tập này host đứng phe nào, làm vai gì, và góc kể đang dùng chưa có `role`, thì hỏi, kèm 2-3 gợi ý hợp truyện. Đừng tự chọn vai. Còn `setup` cũng hỏi luôn. Hỏi **ngay bây giờ, một lần**, rồi làm những phần không cần tới nó trong lúc chờ.
4. Đọc `read_guide` của chín phần `script`, `dialogue`, `style`, `interaction`, `director`, `voice`, `video`, `continuity`, `publish`. Chỗ nào ghi ✋ hay "mời chủ kênh" thì bạn tự kiểm theo bảng dưới rồi tự chọn, tự duyệt.

Các công cụ của chủ kênh trong những bước này bỏ trống `ownerSaid`. Duyệt hình (`choose_base`, `review_image`, `review_library_item`) thì điền `episode` là slug của tập. Đừng bịa câu cho `ownerSaid`.

## Các bước và cách tự kiểm

| Bước | Tự kiểm trước khi duyệt |
|---|---|
| Tư liệu, góc kể | Mở nguồn ra đọc thật, `quote` chép nguyên văn, `check_quotes` không còn câu `no`. Đưa 3 góc, chọn góc có mâu thuẫn rõ và đủ chuyện cho hơn 10 phút. Ghi lý do chọn |
| Lời | Host đúng phe, đúng vai chủ kênh đã chọn, có một tuyến phụ có đầu có đuôi, không lấn nhân vật chính; `narrated` khoảng 0,15-0,35, giữ giọng cà khịa của người dẫn chuyện. Ai có lời cũng có `manner`. Mỗi ý gửi 2-3 cách diễn, mỗi cách có `acts` với ít nhất một thứ đổi khác; đọc to rồi chọn cách có tình huống vui chứ không phải cách nhiều câu chốt; chạy `check_dialogue` và sửa hết chỗ không cố ý. Câu dẫn nào là sự thật phải khớp với sự kiện đã gắn; chi tiết đùa có `invented: true`. Xong hết các ý thì `read_episode` đọc một mạch, `propose_story_review`, chọn `fix` những điểm đáng sửa, sửa, rồi `finish_story_point`. Tập dưới 10 phút thì thêm ý, đừng kéo dài câu |
| Cảnh | `check_scenes` không còn `problems`, sửa hết `hints` không cố ý, nhìn từng ý bằng `view_sketch`, rồi `review_scenes` với `stage: board` cho từng cảnh (mục "Rà bắt buộc" ở `read_guide continuity`; thiếu thì app không cho duyệt). Theo `read_guide interaction`: cảnh nào cũng có một việc đang làm. Đổi cỡ cảnh, đừng ba cảnh liền giống nhau, cả cỡ lẫn chỗ đứng. Cảnh đối thoại có `cuts`, đổi khung khoảng 2-4 giây một lần, hay nhìn người nghe. Ngồi, cưỡi, nằm thì có `on` và `pose`; đánh nhau thì dùng đòn `don-...`. Tiếng và hiệu ứng ít mà đúng chỗ |
| Hình | `draw_missing` với `paper`, trừ khi kênh đang dùng ComfyUI. `view_image` từng hình rồi mới duyệt: đúng nhân vật, không lỗi, các nhân vật phân biệt được với nhau |
| Giọng | Theo `read_guide voice`: chọn giọng VieNeu cho từng vai bằng `set_cast_voices`, ghi `decided` bảng vai và giọng, rồi `speak_lines` với `start: true`, tự bật giọng AI nếu đang tắt. Xem `check_voice` tới khi xong, không còn câu lỗi. Bạn không nghe được, nên ghi `unsure` là cần nghe lại |
| Dựng | `build_timeline` (app tự dời chỗ đè nhau, tự đổi khung giữa lời kể dài), rồi `view_scenes` tới khung cuối: mỗi lần cắt một tấm, không sót cảnh nào. Tìm: người bị cắt mất mặt, đè lên nhau, đứng lơ lửng, sai cỡ, nhìn sai phía, chữ bị che. Cảnh có chuyển động thì xem bằng `view_motion`. Sửa bằng `edit_timeline`, lặp ở nhiều cảnh thì `many`; còn đè nhau thì `tidy_timeline`. Kho có nhạc thì `set_music`; không có thì ghi `ask`, đừng tự tải |
| Liền mạch | Lập bảng cả tập và so từng cặp cảnh theo `read_guide continuity`. Sửa hết chỗ người xem không hiểu hoặc thấy sai. Xong thì `review_scenes` với `stage: video` tới khi `left` bằng 0, không thì app không cho xuất |
| Short | 2-4 bản, mỗi bản tự đứng được. Xem hết khung dọc bằng `view_scenes` có `shortId` |
| Xuất | `check_render` không còn `blockers`, xử lý hết `warnings` sửa được (hình đứng yên, người bỗng biến mất, con vật quá to: xem từng chỗ, cố ý thì để), rồi `start_render` video dài và mọi short |
| Đăng | Theo `read_guide publish`: gợi ý tiêu đề, làm 3 mẫu ảnh bìa, xem từng mẫu ở cỡ nhỏ, rồi `choose_publish` cái tốt nhất và `export_cover`. Short cũng có tiêu đề và hashtag. Ghi `decided` vì sao chọn |

**Mỗi bước sửa nhiều nhất 3 vòng.** Vẫn chưa vừa ý thì giữ bản tốt nhất và ghi `unsure`. App chặn khi một phần đổi quá 5 lần.

## Ghi lại trong lúc làm
`log_auto_step` để chủ kênh mở trang là thấy: `did` khi xong một bước, `decided` khi tự quyết điều đáng kể kèm lý do, `unsure` khi chưa chắc, `ask` khi cần chủ kênh. Mỗi dòng một câu, viết cho người không biết kỹ thuật.

## Phần của chủ kênh
Bạn không phải hỏi từng lần sửa video của tập này, nhưng app ghi lại mọi lần sửa ở mục "AI đã sửa" để chủ kênh xem và lấy lại bản cũ. Tập khác thì vẫn phải hỏi. Tắt tự động rồi thì cũng phải hỏi lại.

Bị từ chối vì phần đó là của chủ kênh thì giữ nguyên và làm phần khác, không tìm đường vòng. Phần nào có `note` thì chủ kênh đang nhờ sửa: sửa đúng theo note và gửi kèm `answeredNote`.

## Vẫn phải hỏi, dù đang tự động
- Phe và vai của host trong tập này, nếu chủ kênh chưa nói. Trong lúc chờ thì tìm nguồn và sự kiện, chưa viết góc kể.
- Tải model, cài phần mềm, hay dùng thứ chưa rõ giấy phép thương mại.
- Dùng giọng OmniVoice: model cấm dùng cho video kiếm tiền, nên chỉ chủ kênh mới chọn được.
- Xóa bất cứ thứ gì, đổi style đã khóa, hồ sơ kênh, cài đặt.
- Ghi luật của kênh (`add_channel_rule`): đề nghị câu luật trong báo cáo, chủ kênh gật mới ghi. Luật đã có thì phải theo, xem `rules` trong kết quả công cụ.
- Duyệt món, kiểu quay, cử chỉ tự tạo vào danh sách chung. Dùng món có sẵn, hoặc `extras`, `svg` cho riêng hình đó.

Ghi `ask`, nói với chủ kênh, và làm tiếp phần khác. Hết việc làm được thì dừng ở đó.

## Kết thúc
`finish_auto_mode` với `summary`: video và ảnh bìa ở đâu, đã tự quyết gì, chưa chắc gì. App từ chối và nói còn thiếu gì nếu chưa xong; làm nốt. Không làm được vì chờ chủ kênh thì ghi lý do vào `unfinished`. Xong là chế độ tự động tắt.

Rồi kể lại cho chủ kênh: file nằm ở đâu, những quyết định lớn, mục `check` trong báo cáo, và khuyên xem hết video trước khi đăng. Câu đùa là chỗ bạn dễ sai nhất, nên chỉ rõ những câu nên nghe lại. App không đăng video; đừng nói là đã đăng.
