# Thiết kế: Paper Puppet, pipeline làm video YouTube lịch sử hài

Ngày: 2026-12-25. Trạng thái: chủ kênh đã duyệt. Tên Paper Puppet là [Đề xuất], tên tiếng Anh theo yêu cầu [Bạn].

Ký hiệu: **[Bạn]** = chủ kênh đã quyết. **[Đề xuất]** = người thiết kế tự chọn, chủ kênh có thể đổi.

## 1. Mục đích

Chủ kênh muốn mở kênh YouTube lịch sử kể hài hước, phong cách tham khảo: [Thế Chiến 2 (P2) của Thanh Pahm](https://www.youtube.com/watch?v=x3uzysRcHdc). Họ đang vướng ba khâu: thiết kế nhân vật, nội dung, và diễn đạt nội dung cho thú vị. Công cụ phải giúp ba khâu này trước tiên; dựng video là bước cuối.

## 2. Mục tiêu và giới hạn

**Mục tiêu**
- Đi từ một chủ đề tới file MP4, có điểm dừng để chủ kênh duyệt ở từng bước. [Bạn]
- Nhân vật đồng nhất, không lệch style, trong một tập và giữa các tập. [Bạn]
- Xem trước cách cắt ghép và chuyển động trên timeline kiểu CapCut. [Bạn]
- Tự chỉnh tự do trong trang, không cần AI; hoặc ghim nhãn để AI chỉnh. [Bạn]
- Giọng kể là bản tự thu hoặc giọng AI (OmniVoice). [Bạn]
- Đổi được thể loại kênh về sau. [Bạn]

**Không làm ở bản đầu** [Đề xuất]
- Gen clip video bằng AI, tay chân có khớp xương, khớp khẩu hình chính xác.
- Tự đăng lên YouTube, nhiều người dùng, chạy trên cloud.
- Hồ sơ thể loại thứ hai. Chỉ cần cấu trúc cho phép thêm vào.

**Coi là thất bại nếu**
- Nhân vật đổi mặt hoặc lệch style giữa các cảnh.
- AI ghi đè lên chỗ chủ kênh đã tự chỉnh.
- Video xuất ra khác với bản xem trước.
- Kịch bản đúng sử nhưng khô, hoặc hài nhưng bịa sự kiện.

## 3. Ràng buộc

- Máy làm việc: Windows 11, GPU Intel tích hợp, 16 GB RAM, có Node và Python, chưa có ffmpeg.
- ComfyUI Desktop chạy trên máy khác, nối qua mạng nội bộ. Máy đó dùng Intel Arc B580 12 GB VRAM, 32 GB RAM. [Bạn] Chưa biết model và node đã cài. Cổng mặc định của bản Desktop là 8000, bản portable là 8188.
- Card Intel chạy qua PyTorch XPU, không có CUDA: model và node chỉ hỗ trợ CUDA thì loại. Chưa tìm được số đo tốc độ của các model sửa ảnh trên B580, nên phải đo thật ở mốc 1.
- Chưa có xác nhận chính thức rằng bản Desktop hỗ trợ sẵn B580. Nếu bản đang cài không nhận card, dùng bản cài tay với PyTorch XPU trên cùng máy; công cụ không đổi vì chỉ gọi API.
- Agent đưa danh sách model và node cần cài kèm dung lượng để chủ kênh đồng ý trước khi cài. [Đề xuất]
- API của ComfyUI không có mật khẩu: chỉ mở trong mạng tin cậy, không mở ra internet.
- Model gốc OmniVoice có giấy phép CC-BY-NC (phi thương mại). README của OmniVoice ghi có hỗ trợ Intel Arc, nhưng node ComfyUI của nó trên B580 cần thử; nếu node không chạy thì gọi OmniVoice bằng một dịch vụ nhỏ trên cùng máy. Giọng AI phải là phần thay được. Khi xuất video có giọng này, hiện cảnh báo giấy phép.
- Mọi model vẽ được chọn cần được kiểm tra giấy phép thương mại.

## 4. Các hướng đã cân nhắc

| Hướng | Được | Mất |
|---|---|---|
| **A. Claude Code làm agent + trang duyệt cục bộ (đã chọn)** | Ít phải xây nhất, không cần API key riêng, hình dùng lại nên đồng nhất | Cần mở Claude Code khi muốn AI làm việc |
| B. Ứng dụng web có agent riêng | Gọn trong một nơi, người khác dùng được | Lâu hơn, tốn phí API, trong khi quy trình chưa được kiểm chứng |
| C. AI gen từng clip | Chuyển động phong phú | Nhân vật dễ đổi mặt, nặng máy, khó canh nhịp hài |

Chủ kênh chọn A vì muốn review được, bảo AI chỉnh lại, và xem trước cắt ghép.

## 5. Các thành phần

```
Claude Code (agent) ──lệnh CLI──┐
                                ├─> Server cục bộ ─> File dự án
Trang duyệt (trình duyệt) ──────┘        │
                                         ├─> ComfyUI máy khác: hình
                                         ├─> VieNeu-TTS: giọng AI
                                         └─> Bộ dựng: xem trước và MP4
```

- **Server cục bộ** là nơi duy nhất ghi file dự án. Trang duyệt và agent đều đi qua nó.
- **Trang duyệt** có các tab: Kịch bản (gồm bước thu giọng), Style, Nhân vật, Nền và đạo cụ, Dựng video. Tự chỉnh, xem và xuất video được cả khi Claude Code tắt.
- **Agent** là Claude Code cùng các skill của dự án (nghiên cứu, viết kịch bản, nhân vật, dựng cảnh, xử lý ghim), thao tác qua lệnh CLI.
- **MCP** điều khiển được toàn bộ công cụ như người ngồi trước trang duyệt, và được phát triển song song với từng chức năng. Agent chọn, sửa, duyệt thay khi chủ kênh đã bảo, kèm nguyên văn câu họ nói. [Bạn, 2026-12-25]
- **Công nghệ:** TypeScript, React, tự vẽ bằng canvas và ffmpeg, không dùng Remotion. Cùng một đoạn code vẽ khung hình cho cả xem trước và xuất file, nên hai bên khớp nhau. [Bạn duyệt 2026-12-25, theo kế hoạch mốc 3]

## 6. Quy trình

1. **Chủ đề → ý chính.** Agent tìm tư liệu, ghi nguồn cho từng sự kiện, đưa ra 3 góc kể. ✋ Chọn góc kể và ý chính.
2. **Kịch bản.** Mỗi ý có 2-3 cách diễn, theo khung: sự kiện → tình huống có nhân vật và mâu thuẫn → câu chốt. Phần bịa để gây cười được đánh dấu tách khỏi sự kiện thật. ✋ Chọn, tự sửa chữ, hoặc nhờ viết lại.
3. **Storyboard.** Chia cảnh; mỗi cảnh có nền, nhân vật, biểu cảm, câu thoại, lời dẫn. ✋ Duyệt ngay trong tab Kịch bản. [Đề xuất]
4. **Nhân vật và hình.** Xem mục 7. ✋
5. **Giọng.** Xem mục 8.
6. **Dựng nháp.** Agent xếp timeline theo storyboard và độ dài giọng thật.
7. **Tinh chỉnh.** Xem mục 9. ✋
8. **Xuất** MP4 1920x1080 cho video dài và 1080x1920 cho từng bản short, 30 fps. [Đề xuất]

Sửa một bước trước thì các phần phụ thuộc được đánh dấu "đã cũ", không tự xóa hay tự làm lại.

Video dài nằm ngang. Không đặt mức tối thiểu hay tối đa, chỉ nhắc khi dưới 10 phút. Mỗi tập có thêm vài bản short dọc 9:16, cắt từ chính video dài: dùng lại lời, giọng và hình, chỉ chọn câu và xếp lại khung. [Bạn, 2026-12-25; thay cho mức 3-5 phút ban đầu] Kênh có một nhân vật dẫn chuyện cố định. [Đề xuất, đã nêu và chưa bị phản đối]

## 7. Nhân vật và style

**Bộ style của kênh** được duyệt một lần trước nhân vật đầu tiên: model, workflow, mô tả style, hình mẫu, bảng màu, độ dày nét, tỉ lệ đầu/thân. Bộ này có số phiên bản và bị khóa. Agent chỉ đổi được mô tả nhân vật, biểu cảm, tư thế.

**Chọn style** [Bạn: vẽ thử vài style để chọn]
1. Agent vẽ cùng ba nhân vật (người dẫn chuyện, một tướng, một lính) theo 4-6 style. Tất cả là hoạt hình 2D, dễ tách nền, hợp chuyển động cắt giấy; nét, màu và tỉ lệ khác nhau rõ rệt.
2. ✋ Chủ kênh chọn một, hoặc trộn ("nét của 2, màu của 4") và vẽ thêm vòng nữa.
3. Hình của style được chọn trở thành hình mẫu. Video Thanh Pahm là tham khảo về nhịp hài và cách dựng, không phải nét vẽ phải chép.

**Tạo nhân vật**
1. Kiểm tra kho; đã có nhân vật thì dùng lại.
2. Vẽ 4 phương án. ✋ Chọn, hoặc nhận xét để vẽ lại.
3. Từ bản đã chọn làm hình tham chiếu, vẽ các biểu cảm và tư thế mà storyboard cần.
4. ✋ Duyệt từng hình, đặt cạnh các nhân vật đã duyệt.
5. Tách nền, lưu kho kèm seed, prompt và phiên bản style.

**Cấu tạo hình nhân vật** [Đề xuất]
- Mỗi tư thế là một hình nguyên người. Biểu cảm khác được tạo bằng cách chỉ vẽ lại vùng mặt trên đúng hình đó, nên thân và trang phục giữ nguyên.
- Mỗi biểu cảm có một cặp hình miệng đóng và miệng mở, duyệt chung một lần. Khi nhân vật nói, bộ dựng luân phiên hai hình; không khớp khẩu hình chính xác.
- Biểu cảm chưa có trong kho vẫn hiện trong danh sách nhưng ghi "chưa vẽ", kèm nút yêu cầu vẽ.

**Quy tắc cứng**
- Chỉ hình đã duyệt mới vào được timeline. Các cảnh dùng lại đúng file đó, không gen lại.
- Nền và đạo cụ cũng dùng bộ style này và cũng phải duyệt. [Đề xuất]
- Nhân vật lịch sử được vẽ hoàn toàn, không ghép ảnh mặt người thật. [Đề xuất]
- Nếu mốc 1 không giữ được style: đơn giản hóa nét vẽ rồi thử lại; vẫn không được thì đưa việc train LoRA từ hình đã duyệt vào mốc 1. Không đi tiếp khi chủ kênh chưa duyệt là đồng nhất. [Đề xuất]

**Kết nối ComfyUI:** cấu hình địa chỉ và cổng; có lệnh kiểm tra kết nối, model và node còn thiếu. Workflow lưu dạng API JSON kèm bảng ánh xạ tham số, nên thay workflow không phải sửa code. Ứng viên đầu tiên: FLUX.2 klein 4B (Apache 2.0, sửa ảnh theo nhiều hình tham chiếu). Hãng ghi cần khoảng 13 GB VRAM, hơn mức 12 GB của B580, nên phải thử bản nén hoặc đẩy bớt sang RAM.

## 8. Giọng kể

Một người dẫn chuyện đọc hết, gồm lời dẫn và lời thoại của nhân vật. [Bạn] Mỗi câu vẫn ghi rõ nhân vật nào đang nói, để hiện chữ và cho đúng nhân vật mấp máy miệng.

Mỗi câu chọn một trong hai nguồn:
- **Tự thu:** thu ngay trên trang hoặc tải file lên theo từng câu. [Đề xuất: theo từng câu, để sửa một câu không phải thu lại cả tập]
- **AI:** VieNeu-TTS chạy trên máy (Apache 2.0, dùng được cho video kiếm tiền), nghe thử trước khi dùng. OmniVoice là CC-BY-NC nên không dùng cho video kiếm tiền. [Bạn duyệt 2026-12-25] Chỉ nhân bản giọng của chính chủ kênh hoặc giọng được cho phép.

Đổi giọng hoặc lời thì câu đó tính lại độ dài và dời các câu sau trong tập. Khối đã tự chỉnh thời điểm giữ vị trí so với đầu cảnh; nếu bị chồng thì báo để chủ kênh xử lý.

## 9. Trang dựng video

Bố cục theo bản phác thảo đã được chấp nhận: danh sách cảnh bên trái, khung xem ở giữa, bảng chỉnh bên phải, timeline ở dưới. Các hàng: Ghim cho AI, Cảnh nền, Nhân vật, Chữ thoại, Giọng kể, Tiếng động và nhạc.

**Tự chỉnh, không qua AI**
- Dời, đổi độ dài, cắt đôi, xóa, nhân bản, thêm khối từ kho.
- Kéo, phóng to, xoay, lật nhân vật ngay trên khung xem.
- Đổi biểu cảm, câu thoại, cỡ chữ, âm lượng, và hiệu ứng từ danh sách có sẵn (trượt vào, nhún, rung, zoom, mờ dần).
- Hoàn tác, làm lại, tự lưu.

**Ghim cho AI**
- Ghim gắn vào một thời điểm, và có thể gắn vào một khối.
- Trạng thái: nháp → đã gửi → đang sửa → chờ xem lại → nhận hoặc trả lại.
- Chủ kênh gửi cả loạt rồi nhắn "sửa các ghim" trong Claude Code.
- Kết quả là bản đề xuất có xem trước/sau; chỉ áp dụng khi được nhận.
- Thuộc tính đã tự chỉnh thì AI không được đổi, trừ khi ghim gắn đúng khối đó và yêu cầu đúng điều đó.
- Mỗi lần nhận tạo một phiên bản quay lại được.

## 10. Dữ liệu

```
channels/<hồ sơ>/        giọng kể, kiểu hài, luật tư liệu, bộ style
library/                 nhân vật, nền, đạo cụ, âm thanh dùng chung
episodes/<tập>/          nguồn, kịch bản, storyboard, giọng, timeline, ghim, phiên bản, bản xuất
```

Hồ sơ kênh là phần duy nhất phụ thuộc thể loại. Dữ liệu là file JSON và media. Mỗi lần ghi kèm số phiên bản; nếu người và AI sửa cùng lúc, bản ghi dựa trên phiên bản cũ bị từ chối thay vì đè lên. Nhạc và tiếng động do chủ kênh tự thêm, kèm ghi chú nguồn và giấy phép. [Đề xuất]

## 11. Khi có lỗi

- ComfyUI tắt hoặc mất mạng: báo rõ, giữ hàng đợi, vẫn dựng và xuất được với hình đã có.
- Thiếu model hoặc node: nêu đúng tên thứ còn thiếu.
- Một hình lỗi không làm hỏng cả loạt.
- Xuất video khi còn hình chưa duyệt, giọng thiếu hoặc phần "đã cũ": hiện danh sách; hình chưa duyệt thì chặn hẳn.

## 12. Thứ tự làm và cách kiểm tra

1. **Chứng minh style:** nối ComfyUI, đo model trên B580, thử OmniVoice một câu tiếng Việt, vẽ thử để chọn style, rồi ra 3 nhân vật, mỗi nhân vật 4 biểu cảm, được chủ kênh duyệt là đồng nhất. Làm trước vì rủi ro cao nhất.
2. **Kịch bản và storyboard:** nghiên cứu, chọn cách diễn, duyệt trên trang. Làm trước phần dựng vì đây là chỗ chủ kênh đang vướng.
3. **Giọng và dựng video:** thu giọng, giọng AI, timeline, tự chỉnh, xuất MP4.
4. **Ghim và vòng sửa của AI.**
5. **Tập đầu trên 10 phút kèm các bản short**, từ chủ đề tới MP4.

Kiểm tra tự động: quy tắc không ghi đè, xung đột phiên bản, dời thời gian, chặn hình chưa duyệt, ComfyUI giả lập, và so khung hình xem trước với khung hình xuất ra.

Mỗi mốc có kế hoạch triển khai riêng.

## 13. Để người xây tự quyết

Thư viện timeline, cấu trúc lệnh CLI, chi tiết JSON, cách tách nền, model vẽ cụ thể (trong giới hạn VRAM và giấy phép), giao diện chi tiết trong bố cục đã chốt.
