---
name: paper-puppet-voice
description: Dùng khi chủ kênh muốn lồng tiếng một tập bằng VieNeu hoặc OmniVoice, chọn giọng cho từng nhân vật, đổi giọng một vai, dùng giọng của chính mình làm giọng AI, đọc lại câu nghe hỏng, hay hỏi vì sao giọng AI không chạy.
---

# Lồng tiếng bằng giọng AI

Giọng AI đọc ngay trên máy này, mỗi lúc một câu. **VieNeu là mặc định.** OmniVoice là lựa chọn thêm, chỉ dùng khi chủ kênh muốn: mục 6. Làm bằng công cụ MCP `paper-puppet`; trên trang là bước **5. Giọng** của tab Kịch bản. Tập đang bật chế độ tự động thì theo `read_guide auto`: chỗ ✋ bạn tự chọn, bỏ trống `ownerSaid`. **Bạn không nghe được**: chỉ nói điều đo được, đừng khen chê giọng, và luôn nhắc chủ kênh nghe lại.

## 1. Bật giọng
`check_voice`. `service.state`:
- `on`: dùng được. `off`: `start_voice`, chờ chừng 15 giây. `failed`: đọc `error` rồi báo.
- `wrong`: địa chỉ trỏ nhầm chương trình khác, chủ kênh sửa trong Cài đặt.
- Chưa có thư mục VieNeu thì hỏi họ để ở đâu. **Không tự cài, không tự tải model.**
- Có vai dùng giọng `omni:` thì xem thêm `omni.state`, bật bằng `start_voice` với `engine: "omnivoice"`.

## 2. Chia vai
1. `get_voice`: `speakers` là ai có bao nhiêu câu, `voices` là giọng đã đặt. Vai đã có giọng thì giữ, đừng đổi khi chủ kênh không bảo.
2. `get_episode` với `part: "script"`: tuổi, tính cách, `manner` của từng người, ai đứng cạnh ai trong cảnh.
3. Chọn theo thứ tự này:
   - **Người dẫn chuyện trước**, vì đọc nhiều nhất. Lời kể xưng "tôi" và "tôi" là một người trong truyện (như nhân vật của kênh) thì **hai vai đó chung một giọng**.
   - Nhân vật của kênh: dùng lại giọng ở các tập trước (`get_voice` của tập cũ), để người xem quen.
   - Một người có nhiều hình (lúc bé, lúc lớn, mặc giáp) mà vẫn chừng ấy tuổi thì chung giọng. Lớn hẳn lên thì đổi được, và mọi hình lúc lớn chung một giọng.
   - **Hai người hay đối đáp phải khác nhau rõ**: nam với nữ, trầm với cao. Cùng là giọng nam vừa vừa thì nghe lẫn.
   - Trẻ con: VieNeu không có giọng trẻ con, dùng giọng nữ cao. Người già, vua: giọng trầm, chậm, kiểu kể chuyện.
   - Vai vài câu có thể dùng lại giọng của người không bao giờ đứng cùng cảnh.
   - Đừng cho cả một phe phản diện nói giọng của một vùng.
4. ✋ Đưa chủ kênh bảng vai, giọng, lý do. Họ muốn nghe thì `preview_voice`. Họ bảo "chọn giúp" thì khỏi chờ, nhưng vẫn kể lại bảng đó.
5. `set_cast_voices` ghi cả bảng một lần, `ownerSaid` chép nguyên văn câu họ chọn hoặc giao bạn chọn. Từ đó đọc câu nào cũng tự đúng giọng. Vai không ghi thì theo người dẫn chuyện của tập, rồi tới `narratorVoice` của kênh.

Cao độ đo được của câu nghe thử (Hz), để tránh chọn hai giọng gần nhau:

| Nhóm | Giọng |
|---|---|
| Nam trầm | Thiền Tâm Đức 103 (đọc chậm), Xuân Vĩnh 111, Thiện Minh 112, Thái Sơn 122 (Nam), Phạm Tuyên 122 |
| Nam vừa | Hải Đăng 150, Quang Sơn 158 (Trung), Thanh Bình 158, Minh Đức 160, Adam bựa 167 |
| Nữ vừa | Ngọc Linh 214, Mai Anh 214, Ngọc Huyền 218, Quỳnh Anh 222 |
| Nữ cao | Đoan Trang 235, Trúc Ly 261 |

Không ghi vùng là giọng Bắc. Giọng khác thì xem `description` trong `check_voice`.

## 3. Đọc
- Cả tập: `speak_lines` với `start: true`, **bỏ trống `voice`** để mỗi người một giọng. Tập đã có video thì kèm `asked`.
- Chỉ đọc câu chưa có tiếng hoặc lời vừa đổi. Câu chủ kênh tự thu thì để yên.
- Khoảng 4-8 giây một câu, tập 270 câu chừng nửa giờ. Nói trước cho chủ kênh, và dặn để app mở.
- Xong là khi `check_voice` có `waiting` bằng 0 và `failed` trống.

## 4. Soát
`get_voice` rồi tìm những câu đáng ngờ và **chép nguyên văn** cho chủ kênh nghe lại:
- Nhanh hơn 6 từ một giây, hay chậm hơn 2,2 từ một giây với câu trên 3 từ.
- Câu một hai từ mà dưới 0,35 giây (dễ bị cụt) hoặc trên 2 giây.
- Câu có chữ số, tên nước ngoài, viết tắt, hay cụm từ bịa không ai nói ngoài đời ("chim chín ngà").

Tiếng mới dài ngắn khác tiếng cũ, nên tập đã dựng thì **`build_timeline` lại** (kèm `asked`; chỗ đã chỉnh vẫn giữ) cho hình khớp tiếng. Rồi xem `overlaps` có thêm không, và xem lại cảnh đánh nhau, hiệu ứng đặt tay bằng `view_motion`.

## 5. Sửa
- **Câu đọc hỏng:** `speak_lines` với `lineIds` của câu đó; mỗi lần đọc ra hơi khác nhau. Vẫn hỏng thì viết chữ số thành chữ, thêm dấu phẩy, hoặc gộp với câu kề bên. Đó là sửa lời, nên phải hỏi, và làm theo mục "Sửa lời của tập đã có" ở skill `paper-puppet-dialogue` để không mất cảnh.
- **Đổi giọng một vai:** `set_cast_voices` vai đó, rồi `speak_lines` với `speakers`, soát và dựng lại như mục 4. Bản cũ vẫn còn, chọn lại được.
- **Thêm người vào tập đã có giọng:** so `speakers` với `voices` trong `get_voice`. Ai có lời mà chưa có giọng thì app lặng lẽ đọc bằng giọng người dẫn chuyện, nên chọn giọng cho họ như mục 2 **trước khi** `speak_lines`.
- Video đã xuất không tự đổi: sửa xong thì hỏi có xuất lại không.

## 6. OmniVoice: giọng của riêng kênh
OmniVoice đọc theo một đoạn mẫu ngắn, nên dùng được giọng của chính chủ kênh.

**Model này cấm dùng cho video kiếm tiền** (giấy phép CC-BY-NC), kể cả khi giọng mẫu là của chủ kênh. Nói rõ điều này và hỏi trước khi dùng, **cả ở tập tự động**: app từ chối khi thiếu `ownerSaid`. Kênh bật kiếm tiền thì dùng VieNeu hoặc chủ kênh tự thu.

1. `list_omni_voices`: kho đang có giọng nào.
2. Thêm giọng, chọn một cách:
   - **Từ file** (ổn định hơn): đoạn 3-20 giây, tốt nhất 5-10 giây, một người nói, không nhạc. Hỏi chủ kênh lời trong đoạn, chép đúng từng chữ, và hỏi đó là giọng của ai. `add_omni_voice` với `source: "file"`. Chỉ nhận giọng của chủ kênh hoặc của người đã cho phép; không dùng giọng người nổi tiếng, giọng cắt từ video người khác.
   - **Tả bằng chữ:** `design_omni_voice` (nam hay nữ, tuổi, cao độ) tạo file nghe thử. Chủ kênh nghe rồi ưng mới `add_omni_voice` với file đó và `source: "design"`. Với tiếng Việt cách này có thể không ổn định, nói trước.
3. `set_cast_voices` với tên `omni:<tên giọng>`. Một tập trộn được cả hai bên. Đọc, soát, sửa như mục 3 tới 5.
4. `check_render` nhắc video có câu đọc bằng OmniVoice: chuyển lời nhắc đó cho chủ kênh trước khi xuất. Muốn kiếm tiền từ tập này thì đổi các vai đó sang VieNeu rồi đọc lại hết các câu của vai.
5. `remove_omni_voice` xóa hẳn đoạn mẫu, không lấy lại được: chỉ làm khi chủ kênh bảo đúng giọng đó.

Chỉ dùng giọng của chủ kênh hoặc giọng được phép. Xong phần giọng thì dựng tiếp theo skill `paper-puppet-video`.
