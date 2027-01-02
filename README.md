# Paper Puppet

App Windows làm video YouTube lịch sử hài theo kiểu cắt giấy: từ chủ đề tới kịch bản, nhân vật, giọng đọc và file MP4, gồm video dài và short dọc.
Bạn duyệt và chỉnh trong app; agent (Claude Code, Codex, opencode, Strata) làm phần còn lại qua MCP.

![Màn dựng video, giao diện sáng](docs/images/dung-video.png)

*Hình trong ảnh là hình giữ chỗ, chưa phải nhân vật vẽ thật.*

- [Cài app](#cài-app) · [Lần mở đầu tiên](#lần-mở-đầu-tiên) · [Nối ComfyUI](#nối-comfyui) · [Vẽ bằng bộ khung giấy](#vẽ-bằng-bộ-khung-giấy) · [Nối agent](#nối-agent-mcp)
- [Chọn style và nhân vật](#chọn-style-và-nhân-vật) · [Làm một tập](#làm-một-tập) · [Để AI tự làm nguyên tập](#để-ai-tự-làm-nguyên-tập) · [Dựng video](#dựng-video) · [Giọng AI](#giọng-ai-không-bắt-buộc)
- [Gửi tập sang máy khác](#gửi-trọn-một-tập-sang-máy-khác) · [Cài đặt, sao lưu, cập nhật](#cài-đặt-sao-lưu-cập-nhật) · [Khi gặp lỗi](#khi-gặp-lỗi) · [Cho người viết code](#cho-người-viết-code)

## Cài app

Cần Windows 10 (bản 2004) hoặc 11, 64 bit. Không cần cài Node.js.

1. Vào trang [Releases](https://github.com/ngocanh0202/Paper-Puppet/releases), tải `Paper-Puppet-Setup-<phiên bản>.exe`. Repo đang riêng tư nên phải đăng nhập GitHub.
2. Mở file vừa tải và bấm theo hướng dẫn. App cài cho riêng bạn, không cần quyền quản trị.

App chưa có chữ ký số, nên Windows có thể hiện *Windows protected your PC*. Nếu file đúng là tải từ trang trên thì bấm *More info* → *Run anyway*.
Muốn chắc hơn thì so mã trong file `.sha256` với kết quả của lệnh `Get-FileHash <file vừa tải>` trong PowerShell.

## Lần mở đầu tiên

App hỏi dữ liệu để ở đâu:

- **Bắt đầu mới:** tạo thư mục `Paper Puppet\data` trong thư mục người dùng của bạn.
- **Chọn thư mục:** trỏ tới thư mục `data` đã có, ví dụ `data` trong bản mã nguồn bạn từng chạy, hoặc một thư mục trống. App dùng ngay tại chỗ, không chép đi đâu.

Đừng mở app cùng lúc với `npm start`: cả hai dùng chung cổng 4310, và chỉ một bên được giữ dữ liệu.

## Nối ComfyUI

Chỉ cần khi muốn vẽ bằng model ảnh. App có sẵn **bộ khung giấy** để vẽ nhân vật, nền và đạo cụ mà không cần ComfyUI, xem [Vẽ bằng bộ khung giấy](#vẽ-bằng-bộ-khung-giấy).

1. Mở ComfyUI. App nối sẵn vào cổng 8000 của ComfyUI Desktop. Dùng cổng khác (bản portable là 8188) thì vào *Cài đặt* → *ComfyUI* → *Sửa*.
2. Nếu app báo thiếu model, tải về đúng thư mục trong `models` của ComfyUI rồi khởi động lại ComfyUI:

| File | Thư mục | Dung lượng |
|---|---|---|
| [flux-2-klein-4b-fp8.safetensors](https://huggingface.co/black-forest-labs/FLUX.2-klein-4b-fp8/resolve/main/flux-2-klein-4b-fp8.safetensors) | `diffusion_models` | 4,1 GB |
| [qwen_3_4b.safetensors](https://huggingface.co/Comfy-Org/flux2-klein/resolve/main/split_files/text_encoders/qwen_3_4b.safetensors) | `text_encoders` | 8,0 GB |
| [flux2-vae.safetensors](https://huggingface.co/Comfy-Org/flux2-dev/resolve/main/split_files/vae/flux2-vae.safetensors) | `vae` | 0,3 GB |

**Card Intel Arc**

- Phía trên cửa sổ phải hiện tên card Arc. Nếu báo ComfyUI chạy bằng CPU thì ComfyUI chưa nhận card. Arc B-Series chạy qua PyTorch XPU:
  làm theo mục Intel trong [hướng dẫn cài tay của ComfyUI](https://docs.comfy.org/installation/manual_install), và cập nhật driver Intel.
- Hết bộ nhớ khi vẽ: khởi động ComfyUI với `--lowvram`, chưa đủ thì đổi thành `--novram` (chậm hơn).
- Vẽ nhầm nhiều hình thì bấm *Dừng hết* trên trang.


## Vẽ bằng bộ khung giấy

App giữ sẵn hàng trăm món cắt giấy: dáng người, khuôn mặt, tóc, mũ, áo giáp, đồ cầm, cảnh nền, đạo cụ. Lắp là có hình ngay, không cần card đồ họa.

1. Tab **Style** → *Tạo style giấy xếp lớp*, xem 3 nhân vật mẫu rồi chốt.
2. Tab **Kịch bản** → *Cảnh* → *Cần vẽ* → **Vẽ hết bằng bộ khung giấy**. App lắp mọi nhân vật, nền và đạo cụ mà storyboard đang cần. Món nào chưa có sẵn thì app liệt kê ra.
3. Tab **Nhân vật** và **Kho**: chọn, duyệt, hoặc bấm *Sửa từng món* để tự đổi mũ, áo, màu, đồ bày trong cảnh.
4. Chọn hình gốc xong, bấm *Vẽ 8 biểu cảm còn thiếu*. Không phải khoanh khung mặt.

Agent cũng làm được các việc này, kể cả model chỉ trả ra chữ như Qwen: nó chọn món, tự vẽ thêm món còn thiếu, rồi xem lại hình. Nhắn chẳng hạn *vẽ hết những thứ còn thiếu của tập Bạch Đằng bằng bộ khung giấy, món nào chưa có thì tự vẽ*.

### Món của tôi

Bộ khung thiếu món nào thì thêm món đó, rồi dùng lại cho mọi nhân vật, nền và đạo cụ ở mọi tập.

- **Tự vẽ:** tab **Kho** → *Món của tôi* → *Vẽ món mới*. Chọn loại món, rê chuột một vòng là được một mảnh giấy, ngay trên người mẫu. Bật *Đối xứng* thì chỉ cần vẽ một nửa.
- **Nhờ agent:** *vẽ cho tôi cái mũ da sói rồi cất vào Món của tôi*. Món agent vẽ nằm chờ, bạn bấm *Duyệt* rồi mới dùng được.
- **Cất món AI đã vẽ:** mở *Sửa từng món* ở một phương án, bấm *Cất ... AI vẽ vào Món của tôi*.

Món đã duyệt nằm đầu danh sách ở mỗi ô chọn. App cũng tự lấy món khi mô tả nhân vật, nền hoặc đạo cụ có tên hay từ khóa của nó. Bỏ món khỏi kho thì hình đã vẽ vẫn còn nguyên và sửa tiếp được. Có tám loại: tóc, áo, mũ khăn, đồ đeo mặt, mặc thêm, đồ sau lưng, đồ cầm tay, và đồ vật.

- **Áo:** chỉ cần vẽ cổ áo, hoa văn, đai, tà. App lót vải, vẽ tay áo theo kiểu bạn chọn (gọn, rộng, ngắn, không tay) và nới áo cho từng dáng người. Hình xem thử mặc lên ba dáng để bạn thấy trước.
- **Tóc:** vẽ trên đầu trọc, có *lớp trước mặt* và *lớp sau đầu* cho tóc xõa hay đuôi tóc. Đội mũ kín thì lớp trước tự ẩn.

### Quay mặt sang bên

Nhân vật lắp từ bộ khung giấy quay mặt được mà không phải vẽ thêm. Trong cảnh có từ hai người, họ tự nhìn vào nhau; người dẫn chuyện và người đứng một mình thì nhìn thẳng ra khán giả. Khi có người cất lời, riêng cái đầu của những người còn lại lật về phía đó, thân đứng yên; ở bước Cảnh chọn được "Đầu: đứng yên", còn ở tab Video thì đánh dấu "Chỉ đầu" cho từng lần đổi hướng.

- **Đổi hướng:** ở bước *Cảnh* (*Sửa cảnh*) hoặc bấm vào nhân vật ở tab **Dựng video**, chọn hướng mặt trái, thẳng hay phải, và kiểu quay.
- **Quay sang người khác giữa cảnh:** thêm hiệu ứng *Quay phắt* cho nhân vật. Hình lật như một tờ giấy rồi giữ phía mới.
- **Quay lưng:** chọn hướng *Quay lưng*. Tóc, gùi, áo choàng, ống tên hiện ra ở phía sau, không phải vẽ thêm. Đổi hướng nhiều lần trong một cảnh thì dùng mục *Đổi hướng giữa chừng* ở tab **Dựng video**.
- **Nghiêng người:** thêm hiệu ứng *Nghiêng người sang trái* hoặc *sang phải*. Nhân vật ngả người, giữ dáng, rồi đứng thẳng lại. Đặt độ dài 0 thì giữ tới hết khối.
- **Tạo kiểu quay của bạn:** tab **Kho** → *Kiểu quay*. Kéo góc quay, dời riêng mắt, mũi, miệng, tai, tóc, mũ, áo, tay, xem ngay trên nhân vật của bạn, rồi đặt tên và lưu. Một kiểu dùng được cho mọi nhân vật ở mọi tập. Agent cũng tạo được, bạn duyệt rồi mới dùng.
- **Món của tôi:** app tự uốn món theo hướng quay. Muốn đẹp hơn thì vẽ thêm hình *Nhìn từ bên* cho món đó.

Nhân vật vẽ bằng ComfyUI vốn đã hơi quay sang phải nên chỉ lật trái phải. Tập đã dựng từ trước thì bấm cập nhật timeline để mọi người nhìn vào nhau; chỗ bạn đã chỉnh vẫn giữ.

### Cử động tay

Nhân vật lắp từ bộ khung giấy có tay bẻ được ở vai, khuỷu và cổ tay. Người đang nói tự khua tay nhẹ, không phải làm gì.

- **Chọn cử chỉ cho một người trong cảnh:** ở bước *Cảnh* (*Sửa cảnh*), ô *Cử chỉ*: vẫy chào, chỉ tay, chém, vuốt râu, vỗ tay... hoặc *Đứng yên tay*.
- **Chỉnh giờ:** bấm vào nhân vật ở tab **Dựng video**, phần *Cử chỉ của tay*. Thêm bao nhiêu cử chỉ cũng được; đặt lúc bắt đầu và độ dài.
- **Tạo cử chỉ của bạn:** tab **Kho** → *Cử chỉ*. Chọn một mốc, kéo bàn tay hoặc khuỷu tới dáng muốn có, thêm mốc sau rồi bấm *Diễn thử*. Muốn nhanh thì bấm *Tạo cử chỉ mới từ đây* ở một cử chỉ có sẵn. Một cử chỉ dùng được cho mọi nhân vật ở mọi tập. Agent cũng tạo được, bạn duyệt rồi mới dùng.

**Chân và dáng:** nhân vật bộ khung giấy tự bước khi đi, sải chân khi chạy. Ở *Sửa cảnh* hoặc khi bấm vào nhân vật trong **Dựng video**, bạn chọn được ngồi, cưỡi, nằm, quỳ, ngã, xuống tấn, đá, và cho họ ở trên một đồ vật: cưỡi ngựa, nằm nôi, ngồi thuyền. Kéo người thì đồ vật đi theo.

**Đánh nhau:** thêm hiệu ứng *Đánh nhau* (chém, đấm, bị đỡ, húc, quét ngã cả đám), chọn ai đánh ai và có ngã không. App tự lo lấy đà, trúng đòn, văng ra và tiếng va.

Nhân vật vẽ bằng ComfyUI có tay chân dính liền trong ảnh nên không làm được những việc này. Tập đã dựng từ trước thì bấm cập nhật timeline để người nói bắt đầu khua tay; chỗ bạn đã chỉnh vẫn giữ.

### Cỡ thật, cỡ cảnh và camera

- **Cỡ thật:** người lớn, trẻ em, con gà, con ngựa đứng cạnh nhau đúng tỉ lệ. App tự đoán; thấy sai thì kéo thanh ở mục *Cỡ thật* trong tab **Nhân vật** hoặc tab **Kho**, một lần cho mọi cảnh.
- **Cỡ cảnh:** ở bước *Cảnh* (*Sửa cảnh*), chọn *Toàn cảnh*, *Trung cảnh* hay *Cận cảnh*, và camera đứng yên, đẩy vào, lùi ra, lia hay chạy theo người.
- **Cho người chạy:** cũng ở *Sửa cảnh*, chọn nơi người đó đi tới. Chân chưa bước, người lướt đi như con rối trên que.
- **Chạy vào báo tin rồi chạy ra:** ở *Sửa cảnh*, chọn *Vào từ ngoài bên trái*, hướng *Quay lưng*, *Đi: ra khỏi khung*, câu bắt đầu đi, và đánh dấu *Chạy*. App tự quay người đúng lúc.
- **Chỉnh tay:** tab **Dựng video**, hàng *Camera*. Bấm vào khối rồi kéo khung đầu và khung cuối ngay trên hình.

Tập đã dựng từ trước vẫn giữ nguyên hình cũ. Bấm cập nhật timeline để dùng cỡ và camera mới; chỗ bạn đã chỉnh vẫn giữ.

### Làm nháp rồi đổi sang ComfyUI

Dựng cả tập bằng bộ khung giấy cho nhanh, ưng nội dung rồi mới vẽ bản đẹp:

1. Tab **Style** → *Thêm 5 style mẫu*, vẽ thử bằng ComfyUI rồi chốt style bạn thích.
2. Tab **Kịch bản** → *Cảnh* → *Cần vẽ* → **Đổi cả tập sang ComfyUI**. App xếp hàng vẽ lại mọi nhân vật, nền và đạo cụ của tập. Hình bạn tự thêm thì giữ nguyên.
3. Tab **Kho**: duyệt hình mới, video thay ngay.
4. Tab **Nhân vật**: chọn hình gốc mới và khoanh mặt, rồi quay lại *Cần vẽ* bấm *Vẽ hết bằng ComfyUI* để vẽ biểu cảm. Duyệt đủ những biểu cảm đang dùng thì video thay cả bộ.

Trong lúc đó video vẫn dùng hình nháp; lời, cảnh và timeline giữ nguyên. Đổi ý thì bấm *Thôi đổi, giữ hình cũ*. Nhân vật, nền dùng chung với tập khác cũng đổi theo.

## Nối agent (MCP)

Vào *Cài đặt* → *Agent điều khiển qua MCP*:

- **Claude Code, Codex, opencode:** bấm *Kết nối*, rồi mở lại agent đó. Bấm *Ngắt* để bỏ.
- **Strata:** bấm *Chép lệnh*, dán vào cửa sổ lệnh và chạy một lần.

Agent chỉ điều khiển được khi app đang mở. Nối xong, thử nhắn: *Paper Puppet đang có gì?*

**Lệnh gọi sẵn:** gõ `/` trong agent rồi chọn, agent nhận luôn hướng dẫn của phần đó, bạn không phải nhắc.

| Lệnh trong opencode | Để làm gì |
|---|---|
| `/paper-puppet:kich-ban` | Tìm tư liệu, viết lời, chia cảnh, cắt short |
| `/paper-puppet:nhan-vat` | Chọn style, vẽ nhân vật, tạo cử chỉ |
| `/paper-puppet:dao-dien` | Xem lại cốt truyện, nhịp cắt, tiếng động |
| `/paper-puppet:long-tieng` | Chọn giọng cho từng nhân vật, đọc cả tập bằng giọng AI |
| `/paper-puppet:dung-video` | Dựng và xuất video |
| `/paper-puppet:dang-video` | Làm ảnh bìa, đặt tiêu đề, viết mô tả và hashtag |
| `/paper-puppet:loi-thoai` | Viết hoặc sửa lời cho tự nhiên, hết giọng AI |
| `/paper-puppet:lien-mach` | Rà cả tập: nền, đạo cụ, nhân vật, lời có khớp nhau không |
| `/paper-puppet:tu-dong` | Làm nguyên một tập, không chờ duyệt từng bước |

Muốn giao việc ngay thì viết thêm phía sau, trong dấu ngoặc kép: `/paper-puppet:kich-ban "viết tập trận Chi Lăng"`. Để trống thì agent hỏi bạn muốn làm gì. Trong Claude Code, tên lệnh là `/mcp__paper-puppet__kich-ban`. Agent nào không hiện các lệnh này thì nhắn: *đọc read_guide script rồi viết kịch bản tập mới*.

Qua MCP, agent làm được mọi việc của app: vẽ, tìm tư liệu, viết, và cả chọn, sửa, duyệt thay bạn. Với những việc vốn là của bạn, agent phải ghi lại
đúng câu bạn đã nói, ví dụ *"duyệt cảnh ý 1 tới ý 3"*. Muốn xem agent đã làm thay những gì, nhắn: *liệt kê các việc đã làm thay tôi*. Lưu ý: app không tự
kiểm chứng được câu đó có thật hay không, nên hãy chỉ nối những agent bạn tin.

## Chọn style và nhân vật

1. Tab **Style**: bấm *Tạo 5 style mẫu*, rồi *Vẽ thử* từng style. Hình nào chưa ưng thì *Vẽ lại hình này*, rồi chọn lượt đẹp nhất.
2. Bấm *Chọn style này* rồi *Chốt*. Bảng màu được tự đọc từ hình.
3. Tab **Nhân vật**: thêm 3 nhân vật mẫu, chọn hình gốc, khoanh vùng mặt, vẽ rồi duyệt biểu cảm.
4. Xem hàng **Soi cạnh nhau**: ba nhân vật có giống như cùng một người vẽ không?

## Làm một tập

Không cần ComfyUI, và không cần chốt style trước.

Tab **Tập phim** cho thấy mọi tập: ảnh bìa, tên, độ dài, đang ở bước nào. Bấm *Mở* để làm tiếp; nút *⋯* để đổi tên, chia sẻ hoặc xóa. Tập đã xóa nằm ở *Thùng rác* cuối trang và lấy lại được, cho tới khi bạn bấm *Xóa hẳn*. Mỗi tập có một nhãn bạn tự đặt: *Đang làm*, *Tạm dừng*, *Hoàn thành*, *Đã đăng* (đã lên YouTube). Xem dạng *Lưới* thì lọc theo nhãn, xem dạng *Kanban* thì kéo tập sang cột khác để đổi nhãn. Ô *Tìm tập* tìm theo tên, gõ không dấu cũng được.

1. Nhắn agent: *làm tập về trận Bạch Đằng*. Agent tìm tư liệu, ghi nguồn và đưa 3 góc kể. Bạn chọn ở tab **Kịch bản**, bước *Góc kể*. Nút *Kiểm câu trích với trang nguồn* ở đó tìm câu trích không có thật.
2. Nhắn: *viết cách diễn*. Mỗi ý có 2-3 cách; bạn bấm để chọn, sửa chữ ngay tại chỗ (tự lưu), hoặc ghi nhận xét rồi nhắn *sửa theo nhận xét*.
   Bấm *Duyệt ý này* (hoặc `Ctrl+Enter`) khi ưng.
3. Nhắn: *chia cảnh*. Bấm *Phác thảo* để xem trước từng lần cắt khung, kể cả khi chưa vẽ hình; mục *App soát cảnh* nhắc chỗ nên xem lại. Tự sửa bằng *Sửa cảnh*, rồi *Duyệt cảnh*. Mục *Cần vẽ* ở cuối danh sách cho biết còn phải vẽ gì, và là nơi thêm **bản hình khác** của một người (tay không, mặc giáp) mà vẫn chung lời và giọng.
4. Nhắn: *cắt short*. Agent chọn đoạn hay từ video dài làm bản dọc cho Shorts và TikTok. Xem ở bước *Short*, thêm bớt câu nếu muốn, rồi duyệt.

**Xem lại cốt truyện:** khi mọi ý đã có lời, nhắn agent *xem lại cốt truyện tập này*. Agent đọc cả tập rồi góp ý chỗ mở đầu chậm, chỗ chùng, chỗ lặp, chỗ sai sử. Bạn chọn *Sửa* hoặc *Bỏ qua* từng điểm ở bước *Lời*, mục *Góp ý cả tập*; agent chỉ sửa điểm bạn chọn.

Video dài dưới 10 phút thì trang nhắc là đang ngắn. Không có mức tối đa.

Nhãn **Đã cũ** nghĩa là lời hoặc sự kiện đã đổi sau khi bạn duyệt: xem lại rồi bấm *Duyệt lại*. Nút *Hồ sơ kênh* giữ giọng kể, kiểu hài và
điều cần tránh; muốn đổi thể loại kênh thì sửa ở đó.

**Nhân vật của tôi:** một vai phụ đại diện bạn, thêm vào truyện cho vui dù truyện gốc không có. Mỗi tập AI hỏi bạn muốn đứng phe nào, làm vai gì (lính gác, dân làng, hay do thám cho phe địch). Mặc định là *Lính Quèn*, mang khuôn mặt của icon app, đội nón dấu, quàng khăn đỏ. Đổi tên, ngoại hình, tính cách hoặc tắt đi ở *Hồ sơ kênh*. Tập đã viết xong thì nhắn: *đưa Lính Quèn vào tập này*. AI gửi trước những chỗ định chen để bạn chọn; câu cũ giữ nguyên thì giọng đã thu vẫn dùng được. Trang nhắc khi một tập có quá nhiều lời kể.

## Để AI tự làm nguyên tập

1. Làm một lần cho cả kênh: chốt style và chọn giọng đọc.
2. Mở tập ở tab **Kịch bản**, bấm **Tự động**, chọn *Làm tới* đâu (xong lời, xong cảnh, hay xuất xong video) → *Bật cho tập này*, chép câu có sẵn và nhắn cho agent. Hoặc nhắn thẳng: *làm tự động tập về trận Chi Lăng*.
3. Để app và agent mở. Agent đi từ tư liệu tới video dài và short, tự xem lại từng bước và ghi nhật ký trong khung *Tự động*.
4. Xong thì có báo cáo: đã tự quyết gì, chưa chắc gì, chỗ nào nên xem lại. Chế độ này tự tắt.

- Bạn sửa hay tự duyệt phần nào thì agent giữ nguyên phần đó. Muốn agent sửa lại thì viết nhận xét vào đó.
- Agent vẫn hỏi bạn trước khi tải model, xóa, đổi style, hồ sơ kênh hay cài đặt.
- App không đăng video. Xem hết trước khi đăng, nhất là câu đùa và giọng đọc: agent không nghe được.
- App không có AI bên trong. Một tập dài tốn nhiều lượt dùng của agent; agent dừng giữa chừng thì nhắn lại câu cũ, nó làm tiếp phần còn thiếu.

## Dựng video

Làm được cả khi chưa vẽ hình: chỗ thiếu có khung thế chỗ.

1. **Giọng**, ở tab Kịch bản, bước *Giọng*: bấm *Thu* rồi đọc từng câu, hoặc cho máy đọc (xem *Giọng AI* bên dưới). Mọi bản thu đều được giữ, chọn bản nào cũng được.
2. Tab **Dựng video**: bấm *Dựng bản nháp*. Phím cách để phát và dừng, ← → đi từng khung hình.
3. **Tự chỉnh:** bấm vào hình để dời, kéo góc để phóng, kéo núm trên để xoay. Ở hàng dưới, kéo khối để đổi thời điểm, kéo mép để đổi độ dài.
   `S` cắt đôi, `Delete` xóa, `Ctrl+D` nhân bản, `Ctrl+Z` hoàn tác; bấm chuột phải lên khối cũng có các việc này. Chỗ bạn đã chỉnh có dấu *Đã chỉnh*: agent không đổi được, và thu lại giọng cũng không làm mất.
4. **Khung dọc:** chọn một short ở đầu trang. Dời hình lúc này chỉ đổi khung dọc, video dài giữ nguyên.
5. **Nhạc và tiếng động:** kho nằm ở tab **Kho**, phần *Âm thanh*. Kéo file vào đó để thêm, ghi tên, nguồn, giấy phép và **mô tả**: nghe thấy gì, hợp lúc nào. AI không nghe được nên nó chọn tiếng theo mô tả. App có sẵn 41 tiếng CC0 (bước chân, quân đội, kiếm, sấm, mưa, sóng, tiếng gây cười…), dùng được cho video kiếm tiền.
   - **Nhạc nền:** app có sẵn 18 bài (lén lút, vui, đánh nhau, buồn), hoặc tự thêm bài vào kho (nhóm nhạc). Bấm *Nhạc nền* ở **Dựng video** và chọn chạy từ cảnh nào tới cảnh nào. Bài ngắn thì tự lặp, có người nói thì tự nhỏ lại. Bài nào bắt ghi nguồn thì app soạn sẵn đoạn chữ để bạn dán vào mô tả video. Trong 18 bài có sẵn, 14 bài của Kevin MacLeod (incompetech.com, CC BY 4.0) phải ghi nguồn, 4 bài còn lại thì không.
   - Agent đặt tiếng ngay khi chia cảnh. Bạn đổi ở bước *Cảnh* → *Sửa cảnh* → *+ Tiếng động*. Dựng video thì tiếng tự vào đúng câu, nhỏ hơn giọng.
6. **Hiệu ứng cắt giấy:** gần 30 cái, gồm chuyển cảnh (lật trang, xé giấy, màn giấy, khép lỗ tròn), phủ lên cảnh (mưa, chớp, khói, lá rơi), hồi tưởng (vào bằng gợn sóng, lật ngược năm hoặc cháy giấy; hình giấy ố, ảnh trong album hoặc rối bóng; bảng thời gian tự gõ chữ) và nhấn nhân vật ("!?", tia giấy, sao choáng, ý tưởng, toát mồ hôi, tối mặt). Thêm ở bước *Cảnh* → *Sửa cảnh* → *+ Hiệu ứng*, hoặc ở tab Dựng video → *Thêm vào đầu phát*. Thêm ở tab Dựng video thì có luôn tiếng hợp với nó. Hồi tưởng dài nhiều cảnh thì đặt kiểu hình quá khứ ở từng cảnh; cảnh đầu tiên về lại hiện tại đặt một chuyển cảnh hồi tưởng thì nó tự chạy ngược.
   - Muốn chỉnh kỹ hơn thì kéo, đổi độ to hay xóa khối tiếng trong *Dựng video*. Dựng lại không đụng tới chỗ bạn đã chỉnh.
   - **Cắt khung giữa cảnh:** bước *Cảnh* → *Sửa cảnh* → *+ Cắt khung*: tới câu nào thì đổi sang cỡ nào, nhìn ai. Đối thoại dài nên có, nhất là cắt sang mặt người nghe. Đổi sang cỡ rộng hơn thì bật được *Kéo ra để lộ*: đang cận mặt, khung vọt ra cho thấy thứ bất ngờ phía sau.
   - **Hình sống động:** người tự chớp mắt, thở nhẹ, có bóng dưới chân, và cảnh có ánh sáng theo giờ (chiều, đêm, bão, lửa). Video dựng mới thì có sẵn; video đã dựng từ trước giữ nguyên hình, muốn có thì bấm *Hình sống động* ở **Dựng video**, không ưng thì *Hoàn tác*. Ở *Sửa cảnh* chọn được ánh sáng khác, cho người nghe phản ứng sau một câu (gật, lắc, giật mình, liếc, sững), hoặc *Đứng im* cho tượng, người giả chết.
6. **Xuất video:** xem thử thì xem ngay trong tab này, không cần xuất. Ưng rồi thì *Xuất video*, cần đủ hình đã duyệt. Bấm xuất thì app hỏi lưu vào đâu, điền sẵn thư mục mặc định; đổi sang thư mục khác thì app chép thêm một bản sang đó. Xong thì bấm *Mở thư mục* để lấy file.
7. **Đăng video:** bấm *Đăng video* để làm ảnh bìa từ một khoảnh khắc trong video (bốn bố cục bấm một lần, làm nổi người trên nền tối, tô riêng một từ, đổi biểu cảm, kéo người; xem thử cỡ điện thoại cạnh bìa các tập gần nhất), chọn tiêu đề, viết mô tả và hashtag. *Chép mô tả* đã kèm hashtag và phần ghi nguồn nhạc. Nhờ agent thì nhắn: *làm 3 mẫu ảnh bìa và gợi ý tiêu đề cho tập Bạch Đằng*. App không tự đăng lên YouTube.

**AI không tự ý sửa video của bạn.** Tập đã dựng rồi thì agent phải hỏi, bạn đồng ý mới sửa được, trừ tập đang bật *Tự động*. Bấm *AI đã sửa* ở tab **Dựng video** để xem từng lần sửa: lúc nào, đổi gì, ở cảnh nào, theo câu nào của bạn. *Lấy lại bản trước đó* trả đúng những cảnh ấy về như cũ, và *Hoàn tác* được. Phần mềm nào sửa thẳng file của tập thì app không chặn được, nhưng sẽ báo cho bạn.

**Ghi chú cho AI:** đang xem mà thấy chỗ chưa ưng thì bấm *Ghi chú* (hoặc phím N), hay kéo một khoảng ở hàng *Ghi chú* trên timeline, rồi viết muốn đổi gì. Lỗi nào không muốn gặp lại ở tập khác thì bấm *Ghi thành luật của kênh*: AI nhận luật đó ngay lúc làm đúng phần ấy, ở mọi tập sau; xem và sửa luật trong *Hồ sơ kênh*. Ghi xong bảo agent *sửa theo ghi chú của tập Bạch Đằng*. Sửa xong agent trả lời ngay dưới ghi chú, bạn bấm *Được rồi* hoặc *Chưa được*. Video có thay đổi thì ghi chú vẫn đi theo đúng câu nó nói tới.

Muốn nhắn nhanh một chỗ: dừng ở đó, bấm *Chép mốc này* rồi dán vào khung chat kèm điều muốn đổi. Đang xem file đã xuất thì chỉ cần nói phút giây và tên file, agent tự tìm ra đúng cảnh dù timeline đã đổi. Trước khi xuất, mục *điều nên xem lại* chỉ ra chỗ hình đứng yên lâu, người bỗng biến mất và con vật trong nền quá to.

Nhờ agent thì nhắn: *dựng video tập Bạch Đằng*, *cảnh 3 cho rung lúc hô xung phong*, *xuất cả tập và các short*.

## Gửi trọn một tập sang máy khác

Gửi cả tập trong một lần: lời, cảnh, hình, giọng, nhạc, timeline, ảnh bìa. Cài đặt, khóa, hồ sơ kênh và các tập khác không đi theo.

**Máy gửi:** mở tập ở tab **Kịch bản**, bấm *Chia sẻ tập*, chọn một cách:

| Cách | Dùng khi | Cần gì |
|---|---|---|
| Máy cùng wifi | hai máy chung một mạng | Lần đầu Windows hỏi tường lửa thì bấm cho phép ở mạng riêng |
| Qua Cloudflare | hai máy ở nơi khác nhau | Chương trình `cloudflared`; chưa có thì app xin phép rồi tải (55 MB) |
| Qua ngrok | như trên | Tài khoản ngrok. Bản miễn phí chỉ gửi được 1 GB mỗi tháng, và Windows Security có thể chặn ngrok |
| Lưu ra file | hai máy không mở cùng lúc | Tự chuyển file `.paperpuppet` qua USB, Drive, Zalo |

Chép link gửi cho bên kia, giữ app mở tới khi họ tải xong, rồi bấm *Dừng chia sẻ*. Ai có link đều tải được tập, nhưng không vào được phần nào khác của app.

**Máy nhận:** bấm *Nhận tập phim*, dán link hoặc chọn file, xem trước rồi bấm *Nhận tập này*. Tập vào kho thành một tập mới và không đè thứ gì đang có: hình y hệt thì dùng lại, cùng tên mà khác thì thêm bản "(2)". Tập vẽ theo style khác thì có nút *Dùng style này cho kênh*; các style đã khóa đều nằm ở tab **Style** để đổi qua lại.

Hai máy nên dùng cùng phiên bản app. Gói làm từ bản mới hơn thì app cũ báo cần cập nhật.

## Phím tắt

| Phím | Việc |
|---|---|
| `Ctrl+1` tới `Ctrl+6`, `Ctrl+,` | Đổi màn, mở Cài đặt |
| `Ctrl+↑`, `Ctrl+↓` | Ý hoặc cảnh trước, sau |
| `Ctrl+Enter` | Duyệt mục đang hiện, rồi sang mục chưa duyệt kế tiếp |
| `Phím cách`, `←`, `→` | Phát, dừng; đi từng khung hình |
| `S`, `Ctrl+D`, `Delete` | Cắt đôi, nhân bản, xóa khối đang chọn |
| `Ctrl+Z`, `Ctrl+Shift+Z` | Hoàn tác, làm lại |

## Giọng AI (không bắt buộc)

Bạn có thể tự thu từng câu trên trang mà không cài gì. Muốn máy đọc thì chạy [VieNeu-TTS](https://github.com/pnnbao97/VieNeu-TTS)
ngay trên máy, bằng CPU, không cần card đồ họa. Giấy phép Apache 2.0, giọng mẫu dùng được cho video kiếm tiền.

### Cài một lần

Cần [Git](https://git-scm.com) và [uv](https://docs.astral.sh/uv/). Lần chạy đầu tải model khoảng 0,5 GB, chưa kể thư viện Python.

```
git clone https://github.com/pnnbao97/VieNeu-TTS.git
cd VieNeu-TTS
uv sync
```

Rồi vào **Cài đặt** của Paper Puppet, bấm *Chọn thư mục VieNeu* và chọn thư mục `VieNeu-TTS` vừa có. App hỏi trước khi tải model.

### Mỗi lần dùng

Ở bước *Giọng*, bấm **Đọc hết bằng AI**: app tự bật VieNeu (chừng 15 giây) rồi đọc mọi câu chưa có tiếng. Câu bạn đã thu hay tải lên thì giữ nguyên. Lần đầu app sẽ nhờ bạn chọn giọng và *Nghe thử* trước. Muốn mỗi nhân vật một giọng thì mở *Giọng từng vai* và chọn: app nhớ cho cả tập, đổi giọng vai nào thì bấm *Đọc lại* riêng vai đó. Muốn bật tắt riêng thì có nút ở bước *Giọng* và trong *Cài đặt*. Thoát app thì giọng tắt theo.

- **App VieNeu cài bằng file .exe** và **trang dùng thử ở cổng 7860** là hai thứ khác, Paper Puppet không nối vào được.
- **Báo "đang là chương trình khác":** bấm *Dùng cổng 8100*. Đừng dùng cổng 8000 vì trùng với ComfyUI Desktop.
- **Chạy ở máy khác trong nhà:** tự bật ở máy đó bằng lệnh dưới, rồi sửa *Địa chỉ giọng AI* trong Cài đặt. Lệnh này mở cổng cho cả mạng nhà.

```
$env:HOST = "0.0.0.0"; $env:PORT = "8100"; $env:VIENEU_BACKEND = "onnx"; uv run python -m apps.openai_speech
```

Lời kịch bản không bao giờ được gửi ra ngoài mạng nhà bạn.

Chỉ nhân bản giọng của chính bạn hoặc giọng bạn được phép dùng.

### OmniVoice: giọng của riêng bạn

[OmniVoice](https://github.com/k2-fsa/OmniVoice) là lựa chọn thêm cạnh VieNeu: đưa một đoạn ghi âm 3-20 giây là có giọng đó, hoặc tả giọng bằng vài lựa chọn (nam hay nữ, tuổi, cao độ).

> **Không dùng cho video bật kiếm tiền.** Model OmniVoice có giấy phép CC-BY-NC, kể cả khi giọng mẫu là của bạn. App gắn nhãn những câu này và nhắc lại trước khi xuất.

1. Cài một lần: ở bước *Giọng*, mở **Giọng OmniVoice** rồi làm theo *Chưa cài OmniVoice?*. App đưa sẵn lệnh cho card Intel Arc, NVIDIA hoặc máy không có card. Model khoảng 3,3 GB, app hỏi trước khi tải.
2. Bấm *Bật OmniVoice*, rồi *Thêm từ file* hoặc *Tả giọng bằng chữ*.
3. Mở *Giọng từng vai* và chọn giọng vừa thêm. Một tập trộn được cả giọng VieNeu lẫn OmniVoice.

Với tiếng Việt, thêm từ file thường ổn định hơn tả bằng chữ. Đoạn mẫu nằm trên máy bạn và không đi theo khi chia sẻ tập; bấm *Xóa* là mất hẳn.

## Cài đặt, sao lưu, cập nhật

- **Sáng, tối:** *Cài đặt* → *Giao diện*. *Theo Windows* thì app đổi cùng Windows.
- **Đóng cửa sổ:** bấm X thì app ẩn xuống góc đồng hồ và vẫn làm tiếp việc đang dở (vẽ, đọc giọng, xuất video, nghe agent). Bấm vào icon để mở lại; chuột phải → *Thoát* để tắt hẳn. Không thích thì bỏ dấu ở *Cài đặt* → *Cửa sổ*, khi đó bấm X là tắt.
- **Mở cùng Windows:** đánh dấu ở *Cài đặt* → *Cửa sổ*. App chạy sẵn dưới góc đồng hồ, không hiện cửa sổ.
- **Đổi thư mục dữ liệu:** app chuyển sang *dùng* thư mục khác, dữ liệu cũ vẫn nằm ở chỗ cũ. Muốn dời hẳn thì thoát app, tự chép thư mục, rồi chọn thư mục mới.
- **Sao lưu:** bấm *Sao lưu ngay*. App gói mọi thứ vào một file zip và đọc lại để kiểm tra; video đã xuất không nằm trong đó vì xuất lại được.
  Nên lưu sang ổ khác. **Khôi phục:** giải nén, rồi chọn thư mục `data` bên trong ở *Thư mục dữ liệu* → *Đổi*.
- **Cập nhật:** app tự kiểm tra khi mở. Có bản mới thì cột trái hiện nút *Có bản …*; bấm vào rồi chọn *Tải và cài*. App so mã SHA-256, tự đóng, cài và mở lại. Dữ liệu và cài đặt giữ nguyên. Các agent đang nối bị ngắt, nên cài xong thì mở lại chúng.
- **Token GitHub:** cần khi repo còn riêng tư, mỗi máy dán một lần.
  1. Vào *Cài đặt* → *Cập nhật* → *Dán token* → *Tạo token trên GitHub*.
  2. Ở *Repository access* chọn *Only select repositories* → *Paper-Puppet*. Ở *Permissions* chọn *Contents: Read-only*. Đừng cấp thêm quyền nào.
  3. Bấm *Generate token*, chép rồi dán vào app. Windows mã hóa token theo tài khoản của bạn; token không vào bản sao lưu và không gửi cho agent nào.

  Repo chuyển sang công khai thì bấm *Xóa*, app vẫn tự kiểm tra được.
- **Cài tay:** thoát hẳn app (chuột phải vào icon ở góc đồng hồ → *Thoát*), tải bộ cài ở trang Releases rồi cài đè. Bản 0.1.0 chưa có nút cập nhật nên phải làm cách này một lần.
- **Gỡ:** bấm *Ngắt* ở các agent đang nối, rồi gỡ trong *Settings* của Windows, mục *Apps*. Dữ liệu ở lại; cài đặt và nhật ký cũng ở lại trong `%LOCALAPPDATA%\Paper Puppet`.

## Khi gặp lỗi

| App báo | Làm gì |
|---|---|
| Paper Puppet đang chạy ở chỗ khác | Đóng cửa sổ lệnh đang chạy `npm start`, rồi bấm *Thử lại* |
| Không mở được thư mục dữ liệu | Cắm lại ổ rời, hoặc bấm *Chọn thư mục khác* |
| Không mở được trang | Cài [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/), có sẵn trong Windows 11 |
| Chưa nối ComfyUI | Mở ComfyUI, xem lại địa chỉ trong *Cài đặt* |
| Paper Puppet gặp lỗi | Bấm *Mở nhật ký*, gửi file `server.log` cho agent |

Agent báo *Paper Puppet chưa mở*: mở app lên rồi bảo agent làm lại.

## Cho người viết code

Cần Node.js 22.12 trở lên. Làm phần app Windows thì cần thêm .NET SDK 10, không cần Visual Studio. Luật và cấu trúc mã: [AGENTS.md](AGENTS.md). Thiết kế và kế hoạch: `docs/superpowers/`.

```
git clone https://github.com/ngocanh0202/Paper-Puppet.git
cd Paper-Puppet
npm install
npm start                  # chạy trên trình duyệt, http://127.0.0.1:4310
```

Bản này để dữ liệu ở `data/`, còn địa chỉ ComfyUI và giọng AI ở `config.local.json`; sửa được trong *Cài đặt* của trang. Nối agent cũng ở đó.

| Lệnh | Việc |
|---|---|
| `npm test`, `npm run typecheck`, `npm run build` | Kiểm tra server và trang |
| `npm run test:app` | Kiểm tra phần C# |
| `npm run dev:fake` | ComfyUI giả, cho máy không có card |
| `npm run app` | Đóng gói app vào `.out/app` |
| `npm run app:smoke` | Chạy thử bản vừa đóng gói, trên dữ liệu tạm |
| `.\pup <lệnh>` | Điều khiển bằng dòng lệnh, ví dụ `.\pup ep read <tập>` |

**Bộ cài** do GitHub Actions tạo. Mỗi lần push, *Kiểm tra* chạy toàn bộ test. Muốn thử bộ cài mà chưa phát hành: tab *Actions* → *Phát hành* → *Run workflow*, rồi tải file ở cuối trang của lần chạy đó.

**Ra phiên bản mới:** đổi số phiên bản, đẩy tag; GitHub tự test, tạo bộ cài, cài thử rồi đưa lên Releases.

```
npm version minor          # sửa package.json, tạo commit và tag
git push --follow-tags
```

**Gửi kết quả từ máy có ComfyUI lên GitHub:** nhắn agent *gửi kết quả*, hoặc:

```
.\pup share
git add results
git commit -m "results: style tests on B580"
git push
```

`results/` có kịch bản của từng tập, hình thu nhỏ, mô tả nhân vật, nhận xét của bạn, thời gian vẽ và lời báo lỗi; không có hình gốc. Dùng app thì đặt
*Thư mục gửi kết quả* trong Cài đặt trỏ tới `results/` của bản clone.

Phần mềm của bên thứ ba và giấy phép: [desktop/THIRD-PARTY.md](desktop/THIRD-PARTY.md).
