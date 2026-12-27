# App Paper Puppet cho Windows: bản thiết kế

Trạng thái: chủ kênh đã duyệt ngày 25/12/2026, icon mẫu A. Đã làm.

## Mục đích

Chủ kênh muốn dùng Paper Puppet như một app Windows thật: bấm icon là mở, không cần cửa sổ lệnh, đủ mọi chức năng đang có, agent vẫn điều khiển được qua MCP. Chủ kênh yêu cầu:

- Dựng bằng WinUI 3, đổi được giao diện sáng hoặc tối.
- Đầy đủ tool và MCP.
- GitHub Actions tự build app.
- README có hướng dẫn cho bản app.
- Có icon riêng.
- Nội dung bên trong vẫn là trang hiện tại, nhưng UI/UX và chuyển động phải hợp với app desktop.

**Không làm trong bản này:** đưa lên Microsoft Store, bản macOS hoặc Linux, tự cài ComfyUI hay VieNeu, viết lại màn dựng video bằng C#.

**Coi là hỏng nếu:** app làm mất hoặc tự dời dữ liệu của chủ kênh; bản trình duyệt (`npm start`) không còn chạy; chuyển động làm chậm thao tác duyệt.

## Các cách đã cân nhắc

1. **Vỏ WinUI 3, ruột là trang hiện tại (chủ kênh đã chọn).** Giữ nguyên phần dựng video, xem thử và 301 bài kiểm tra. Hai lớp phải khớp màu và nói chuyện được với nhau.
2. Viết lại toàn bộ bằng WinUI 3. Thuần Windows hơn, nhưng phải làm lại timeline và bộ vẽ khung, và bản xem thử dễ lệch với bản xuất.
3. Electron hoặc Tauri. Dễ đóng gói hơn, nhưng không phải WinUI 3.

## Hình phác thảo

Trong [desktop-app/](desktop-app/): `phac-thao.html` (bấm được, có chuyển động), `cua-so-sang.png`, `cua-so-toi.png`, `cai-dat.png`, `icon.png`. Đây là hình để chốt hướng, không phải code để dùng lại.

## Bố cục

**Vỏ (WinUI 3)** chỉ gồm: thanh tiêu đề, cột chuyển màn bên trái, hộp thoại đóng app, thông báo Windows, hộp chọn thư mục và màn chờ lúc khởi động. **Mọi thứ còn lại nằm trong trang**, kể cả màn Cài đặt, nên bản trình duyệt cũng có.

- Cột trái: Kịch bản, Style, Nhân vật, Kho hình (tên mới của "Nền, đạo cụ"), Dựng video; Cài đặt nằm dưới cùng. Khi chạy trong app, trang ẩn thanh menu của nó.
- Thanh tiêu đề cho biết đang nối ComfyUI, đang vẽ mấy hình, hay đang xuất bao nhiêu phần trăm.
- Cửa sổ nhỏ nhất 1100 × 700. App nhớ kích thước, vị trí và màn đang mở. Đổi màn không mất chỗ đang làm.

**Trang được sắp lại cho desktop.** Khung ngoài không cuộn; từng vùng bên trong cuộn riêng, nên các nút chính luôn nằm trong tầm mắt.

| Màn | Bây giờ | Trong app |
|---|---|---|
| Lời | 7 ý xếp thành một trang rất dài | Danh sách ý bên trái có dấu đã duyệt, ý đang đọc ở giữa, nút duyệt cố định ở dưới |
| Cảnh, Short | Như trên | Cùng kiểu: danh sách bên trái, các cảnh của ý đó bên phải |
| Giọng | Hai nút ở mỗi câu, 242 câu | Danh sách câu, một vùng thu cố định cho câu đang chọn |
| Góc kể, Style | Cuộn cả trang | Giữ cách xếp, tận dụng bề ngang |
| Nhân vật, Kho hình | Đã có danh sách bên trái | Giữ, cột trái cuộn riêng |
| Dựng video | Timeline dưới cùng | Lấp đầy cửa sổ; kéo được vạch ngăn giữa hình và timeline |
| Báo lỗi ComfyUI | Bảo sửa `config.local.json` | Một dòng ngắn kèm nút *Sửa địa chỉ*, mở Cài đặt |

Cửa sổ rộng dưới 900 px (chỉ xảy ra ở trình duyệt) thì danh sách bên trái chuyển lên trên, và trang cuộn như cũ.

**Thao tác kiểu desktop**

- Phím tắt: `Ctrl+1` đến `Ctrl+5` đổi màn, `Ctrl+,` mở Cài đặt, `Ctrl+↑/↓` đổi ý hoặc cảnh, `Ctrl+Enter` duyệt rồi sang mục chưa duyệt kế tiếp. Phím tắt hiện trong chú thích của nút. Phím của màn dựng video giữ nguyên.
- `Ctrl+Enter` chỉ duyệt mục đang hiện trên màn hình. Không có phím duyệt tất cả. Mục chưa đủ điều kiện duyệt, hoặc cảnh vừa được xếp lại vì lời đổi, thì phím này không duyệt và không sang mục khác: nó làm đúng như nút trên màn hình.
- Bấm chuột phải lên clip: cắt đôi, nhân bản, xóa, lên trên, xuống dưới.
- Kéo file từ Explorer vào câu đang chọn (bản thu), Kho hình (hình), timeline (nhạc, tiếng động).
- Trong app, tắt menu chuột phải của trình duyệt, phóng to bằng `Ctrl+lăn chuột` và tải lại bằng `F5`.

## Chuyển động

Nguyên tắc: chuyển động phải cho biết **việc gì vừa xảy ra**, và không bao giờ bắt người dùng chờ. Nút bấm có tác dụng ngay, hình chạy theo sau.

| Lúc | Chuyển động | Thời gian |
|---|---|---|
| Đổi màn, đổi ý | Nội dung mới hiện lên và nhích 12 px; vạch ở cột trái trượt tới mục mới | 180-200 ms |
| Duyệt | Con dấu "Đã duyệt" đóng xuống, dấu tick hiện trong danh sách | 260 ms |
| Hình vẽ xong | Tờ giấy rơi nhẹ vào ô đang chờ | 320 ms |
| Mở bảng, menu | Hiện lên nhanh, đóng nhanh hơn | 150 / 100 ms |
| Hoàn tác, làm lại | Clip vừa đổi sáng viền một lần | 400 ms |
| Đổi sáng, tối | Màu nền và chữ chuyển mờ | 200 ms |
| Mở app, đang xuất | Con rối trong icon mấp máy miệng | lặp, dừng khi xong |

**Không có chuyển động** ở chỗ cần chính xác: kéo clip, cuộn và phóng timeline, xem thử video, gõ chữ. Hình đã có sẵn khi mở màn thì đứng yên, chỉ hình vừa vẽ xong mới rơi. Khi nhiều hình xong cùng lúc, chúng rơi cùng nhau.

Chỉ chuyển động bằng `transform` và `opacity`, một đường cong chung cho cả app. Windows tắt *Animation effects* thì tất cả đổi thành hiện ngay.

## Sáng và tối

- Ba lựa chọn: Theo Windows (mặc định), Sáng, Tối. Vỏ và trang đổi cùng lúc.
- Toàn bộ màu trong CSS và TSX chuyển thành biến; hai bảng màu nằm trong một file. Màu gốc như trong phác thảo.
- Chữ đạt tương phản ít nhất 4,5:1, viền điều khiển và màu trạng thái 3:1, có test tính trên cả hai bảng.
- Khung hình video không đổi màu theo giao diện: hình xem thử phải giống bản xuất.

## Icon

Đề nghị **mẫu A**: đầu rối giấy với hàm rời, nền đỏ gạch. Nó còn rõ ở cỡ 16 px, và cái hàm rời dùng được cho chuyển động lúc mở app và lúc xuất. Mẫu B là nút phát thành rối que; mẫu C là chữ P gấp giấy. Từ một file SVG xuất ra `.ico` (16, 20, 24, 32, 48, 64, 256) và favicon của trang.

## Vỏ và server

- App mang theo Node riêng, và chạy cùng mã server với bản trình duyệt, ở `127.0.0.1:4310`. Cách chặn Host và Origin giữ nguyên.
- Mở app: hiện cửa sổ và màn chờ ngay, bật server, khi server trả lời thì mở trang. Quá 90 giây (lần đầu sau khi cài, Windows quét virus nên mở lâu) hoặc server chết thì hiện lý do, nút *Thử lại* và *Mở nhật ký*.
- Mở lần hai thì đưa cửa sổ cũ lên trước. Nếu cổng 4310 đã bị `npm start` hoặc chương trình khác giữ, app nói rõ và cho thử lại; không tự tắt chương trình đó, không tự đổi cổng.
- Bấm X (từ 27/12/2026): cửa sổ ẩn, app và server chạy tiếp, icon nằm dưới khay. Bấm icon để mở lại, chuột phải → *Thoát* để tắt. `tray` trong cấu hình, mặc định bật; tắt đi thì X là thoát. Đang báo lỗi hoặc chưa chọn nơi để dữ liệu thì X luôn là thoát. Lúc ẩn, vỏ gửi trang tin `hidden` để lưu chữ, dừng tiếng và nhả micro.
- Mở cùng Windows: `startup` trong cấu hình, mặc định tắt. Vỏ đọc nó ở `/api/status` rồi ghi khóa `Run` của tài khoản đang dùng, kèm cờ `--tray` để mở mà không hiện cửa sổ; trang chỉ nạp khi cửa sổ hiện lần đầu. Bản chạy thử (có `PAPER_PUPPET_HOME` hoặc `PAPER_PUPPET_SERVER`) ghi vào khóa riêng `Software\Paper Puppet thử`. Bộ gỡ xóa khóa này.
- Thoát app: nếu đang xuất video hoặc đang đọc giọng AI thì hỏi *Làm tiếp* hay *Dừng và đóng*, vì hai việc này không tự chạy lại. Việc vẽ được lưu và chạy tiếp lần sau nên không cần hỏi. Sau đó báo server dừng hẳn. App bị tắt đột ngột thì server và các tiến trình con cũng dừng theo.
- Server chết giữa chừng: tự bật lại một lần; chết tiếp thì hiện lỗi.
- Vỏ và trang nhắn nhau vài việc: đổi màn, giao diện sáng tối, trạng thái, chọn thư mục, mở thư mục. Vỏ chỉ nhận tin từ đúng địa chỉ của server. Trang ngoài mở bằng trình duyệt mặc định. Chỉ trang của Paper Puppet được xin micro.
- Thông báo Windows khi vẽ xong cả đợt hoặc xuất xong, chỉ khi cửa sổ không ở phía trước. Bấm vào thì mở đúng màn.

## Dữ liệu và cài đặt

- App cài cho riêng người dùng, không cần quyền quản trị. Thư mục cài đặt chỉ để đọc: cấu hình, dữ liệu, nhật ký và `results/` đều nằm ngoài.
- Cấu hình ở `%LOCALAPPDATA%\Paper Puppet\`. Bản chạy từ mã nguồn vẫn dùng `config.local.json` và `data/` trong repo.
- **Lần mở đầu tiên app hỏi dữ liệu nằm ở đâu:** *Bắt đầu mới* (mặc định `%USERPROFILE%\Paper Puppet\data`) hoặc *Dùng thư mục có sẵn*, để trỏ thẳng tới `data/` đang có. App không tự chép hay dời.
- Đổi thư mục trong Cài đặt nghĩa là **dùng thư mục khác**, dữ liệu cũ vẫn nằm chỗ cũ. Thư mục được chọn phải trống hoặc là dữ liệu Paper Puppet. Không đổi được khi đang vẽ, đang đọc giọng AI hoặc đang xuất. Đổi xong server khởi động lại.
- **Server giữ và ghi cấu hình**, trang và MCP đều đi qua API. Vỏ chỉ đọc nơi để dữ liệu lúc khởi động, và bật lại server khi được yêu cầu.
- Bản trình duyệt (`npm start`) đổi được giao diện, địa chỉ ComfyUI và giọng AI, sao lưu, kết nối agent. Riêng thư mục dữ liệu chỉ hiện để xem, vì ở đó nó do `PAPER_PUPPET_DATA` quyết định; công cụ MCP cũng trả lời như vậy.
- **Thư mục gửi kết quả** (`results/`) chọn được trong Cài đặt, mặc định `%USERPROFILE%\Paper Puppet\results`. Muốn gửi qua GitHub như hiện nay thì trỏ nó tới `results/` trong bản clone của repo rồi commit như cũ.
- Sao lưu tạo một file zip có ngày giờ, ở nơi chủ kênh chọn. Kiểm tra đọc lại được rồi mới báo xong; video đã xuất không nằm trong đó vì xuất lại được. Khôi phục là giải nén rồi chọn *Dùng thư mục có sẵn*.
- Gỡ app không xóa dữ liệu.

## MCP

- Giữ đủ 68 công cụ hiện có, qua `mcp.mjs` chạy bằng Node đi kèm app. MCP dùng được khi app đang mở; app đang đóng thì công cụ trả lời *"Hãy mở app Paper Puppet"*.
- Lời báo lỗi dùng chung nói cả hai cách mở: app, hoặc `npm start` với bản mã nguồn.
- Bộ cài kèm ba bản hướng dẫn trong `.claude/skills/` (chọn style, viết kịch bản, dựng video) và một công cụ MCP chỉ đọc để agent lấy chúng, vì chất lượng kịch bản nằm ở đó. Chỗ nào nhắc lệnh `pup` thì ghi thêm công cụ MCP tương đương. Lệnh `pup` không có trong bộ cài, vẫn dùng từ mã nguồn.
- Cài đặt có nút *Kết nối* và *Ngắt* cho Claude Code, Codex và opencode. Trước khi sửa file cấu hình của chúng, app lưu một bản sao; chỉ thêm hoặc bỏ mục `paper-puppet`, và đọc lại để kiểm tra. File không đọc hiểu được thì không đụng vào, chỉ đưa lệnh để chép. Strata luôn dùng lệnh để chép.
- Theo luật số 10 trong `AGENTS.md`, các việc mới cũng có công cụ MCP trong cùng commit: xem và đổi giao diện, địa chỉ ComfyUI và giọng AI, thư mục dữ liệu và kết quả, sao lưu, kết nối agent. Đây là việc của chủ kênh nên cần `ownerSaid`.

## Build và phát hành trên GitHub

- **Mỗi lần push hoặc mở PR:** kiểm tra kiểu, chạy toàn bộ test, build trang, build và test vỏ. Chỉ sửa tài liệu thì bỏ qua. Lần chạy cũ của cùng nhánh bị hủy.
- **Khi đẩy tag `v*`:** chạy lại các bước trên, tạo `Paper-Puppet-Setup-<phiên bản>.exe` cho Windows x64, mở thử app đã cài và kiểm tra server trả lời, rồi đưa file cùng mã SHA-256 lên GitHub Releases. Tag phải khớp phiên bản trong `package.json`. Bước nào hỏng thì không phát hành.
- Build được bằng lệnh `dotnet`, không bắt buộc Visual Studio. Bộ cài dùng Inno Setup.
- Cập nhật app: tải bản mới, cài đè; dữ liệu và cài đặt giữ nguyên.
- App chưa có chứng thư ký số nên Windows có thể cảnh báo lúc cài. README nói rõ điều này.
- Bộ cài kèm giấy phép của Node, FFmpeg (GPL), font và các thư viện. Repo đang riêng tư; trước khi phát công khai phải rà lại nghĩa vụ GPL của FFmpeg.

## README

Viết lại phần đầu theo người dùng app: tải và cài, lần mở đầu, nối ComfyUI, nối agent, đổi sáng tối, sao lưu, cập nhật, gỡ, các lỗi thường gặp; có hình. Cách chạy từ mã nguồn và cách ra phiên bản mới chuyển xuống phần cho người viết code. `AGENTS.md` cập nhật cấu trúc và lệnh.

## Kiểm tra

- Toàn bộ test cũ vẫn đạt. Test mới cho cài đặt, sao lưu, sửa cấu hình agent, tương phản màu, và phần C# quản lý server.
- Mở app thật: khởi động, cổng bị chiếm, server chết, đóng khi đang xuất, đổi sáng tối, thu micro, tải và mở video, kéo file, thông báo, tắt chuyển động.
- Mọi màn ở cả hai giao diện, ở 1100 × 700, 1360 × 850 và màn hình phóng 150%.
- Chưa kiểm tra được ở máy này: ComfyUI thật trên Arc B580. Phần đó thử trên máy kia, bằng bộ cài từ Releases.

## Rủi ro

- Server hiện tìm cấu hình, `dist/`, `results/` theo vị trí mã nguồn, và cần `tsx` lúc chạy trong khi nó đang là gói chỉ cho người viết code. Cả hai phải sửa trước khi đóng gói.
- **Chưa thử build WinUI 3 trên máy này.** Máy có .NET SDK 10, không có Visual Studio. Việc đầu tiên trong kế hoạch là dựng một cửa sổ trống mở được trang; không được thì dừng lại báo, chưa làm phần khác.
- Repo riêng tư có giới hạn phút GitHub Actions mỗi tháng, và máy Windows tốn hơn Linux.

## Người làm tự quyết

Phiên bản cụ thể của Windows App SDK và Node, cách nén để bộ cài nhỏ, tên lớp và file, dạng tin nhắn giữa vỏ và trang, cách dừng server.

## Cập nhật app (thêm ngày 26/12/2026, chủ kênh đã duyệt)

Repo còn riêng tư, sau này sẽ công khai. Đã cân nhắc: repo công khai riêng cho bộ cài; mở repo ngay; dùng đăng nhập của `gh`. Chủ kênh chọn **token GitHub chỉ có quyền đọc**, và cùng đoạn code đó chạy không cần token khi repo công khai.

- `updates.ts` hỏi Releases khi mở app và mỗi 6 giờ, tải bộ cài vào `updates` trong thư mục cấu hình, so SHA-256 với file `.sha256` và mã của GitHub. Sai thì xóa, không cài.
- `secret.ts` mã hóa token bằng DPAPI trong `github-token.dat`, tách khỏi `settings.json`. Không API nào trả token về. Qua MCP thì token đi bằng đường dẫn file, không qua khung chat.
- Token chỉ gửi tới `api.github.com`. Địa chỉ file lấy từ mã số của file, không lấy từ câu trả lời.
- Vỏ thấy `update.install` trong `/api/status` thì thoát app như khi chọn Thoát (lưu chữ đang gõ, hỏi nếu đang bận), chạy bộ cài với `/SILENT /RELAUNCH=1`, và bộ cài mở lại app. Vỏ chỉ chạy đúng file nằm trong thư mục `updates`.
- Không cài khi đang xuất video, đọc giọng hay sao lưu. Bản mã nguồn cập nhật bằng `git pull`.
