# Chia sẻ trọn một tập giữa các máy

Chủ kênh duyệt ngày 31/12/2026.

## Vì sao
Một tập đang nằm yên ở máy làm ra nó. App chỉ sao lưu được cả kho, và không có đường nhận một tập vào. Chủ kênh muốn đưa nguyên một tập (kịch bản, hình, âm thanh, tất cả) sang máy khác, dù cùng wifi hay khác wifi.

## Chủ kênh đã quyết
- Gửi được bằng **link** và xuất được ra **file**.
- Cùng wifi thì gửi trong mạng nhà; khác wifi thì qua Cloudflare hoặc ngrok.
- Gửi trọn tập, không tách lẻ từng phần.
- Máy nhận có nút **Dùng style này cho kênh**, để vẽ thêm vẫn đồng nét với tập nhận về.

Phần còn lại trong tài liệu là đề xuất của người thiết kế.

## Mục tiêu
- Máy nhận mở tập ra xem, sửa tiếp, xuất video được ngay, không thiếu hình hay tiếng.
- Nhận một tập không bao giờ làm đổi thứ đang có ở máy nhận.
- Link lộ ra ngoài thì người có link chỉ tải được đúng tập đó.

## Không làm
- Không đồng bộ hai chiều. Nhận xong là hai bản độc lập.
- Không gửi lên kho mây, không có tài khoản, không có danh sách máy.
- Không gửi hồ sơ kênh, cài đặt, khóa, nhật ký làm thay chủ kênh, hàng chờ vẽ.

## Cách làm đã cân nhắc
1. Chỉ gửi thẳng bằng link: tiện, nhưng hai máy phải cùng bật.
2. Chỉ xuất file: đơn giản, nhưng phải tự chuyển file.
3. **Cả hai** (chủ kênh chọn): link chỉ là một cách chuyển đúng cái file đó, nên phần đóng gói và nhận dùng chung.

## Người dùng thấy gì

Máy gửi, trong tập đang mở, nút **Chia sẻ tập**:

```
Chia sẻ tập "Bạch Đằng 938"                412 MB
[x] Kèm video đã xuất (3 bản, 280 MB)

( ) Máy cùng wifi
( ) Máy ở nơi khác, qua Cloudflare   không cần tài khoản
( ) Máy ở nơi khác, qua ngrok        cần tài khoản ngrok
( ) Lưu ra file                      [ D:\Gửi đi      ]

[ Bắt đầu ]
------------------------------------------------------
Đang chia sẻ. Giữ app mở tới khi bên kia nhận xong.
http://192.168.1.5:4320/t/k3J...            [ Chép link ]
Đã tải xong: 1 lần · đang tải: 62%          [ Dừng ]
```

Máy nhận, ở danh sách tập, nút **Nhận tập phim**:

```
Dán link, hoặc chọn file .paperpuppet
[ http://192.168.1.5:4320/t/k3J...  ]  [ Xem trước ]
------------------------------------------------------
Bạch Đằng 938 · 412 MB · 5 nhân vật, 8 nền, 12 đạo cụ, 9 âm thanh
Dùng lại hình đã có: Ngô Quyền, Thủy thủ
Khác với kho của bạn nên thêm bản mới: "Hoằng Tháo (2)", nền "Bến sông (2)"
[ Nhận tập này ]
```

## Gói tập
Một file zip, đuôi `.paperpuppet`, có `manifest.json` (số định dạng, phiên bản app, tên tập, danh sách file kèm cỡ và SHA-256; timeline và bản xuất nào còn mới ở máy gửi; nhân vật của kênh và khoảng nghỉ bên gửi) và cây file như trong `data/`.

**Có trong gói**
- Cả thư mục `episodes/<slug>/`: tư liệu, lời, cảnh, giọng, timeline (kể cả hoàn tác), `versions/`, short, góp ý, ghi chú, nhật ký sửa video, tiêu đề và ảnh bìa. Bản xuất đã xong là tùy chọn, mặc định có.
- Nhân vật, nền, đạo cụ mà tập nhắc tới, gom từ dàn nhân vật, cảnh (cả bản đề xuất), timeline (cả hoàn tác và `versions/`), ảnh bìa. Gửi cả các phương án chưa chọn.
- Âm thanh tập dùng, kể cả tiếng đã bỏ khỏi kho; kiểu quay và cử chỉ tự tạo tập dùng; các phiên bản style mà những hình đó thuộc về, kèm hình mẫu.

**Bỏ ra**
- Hình app tự vẽ lại được: `turned/`, `puppet/`, `sheets/`, `gait/`, `fire/`; file `.tmp`, `.part`; bản xuất dở hoặc hỏng.
- `folder`, `savedTo`, `saveError` của bản xuất, vì chứa đường dẫn ở máy gửi (có thể có tên người dùng Windows).
- `auto.json` và các câu `said` trong `changes.json`: đó là lời riêng của chủ kênh, đã gửi ra ngoài thì không lấy lại được. Nhật ký vẫn còn phần sửa gì, lúc nào.
- Món của tôi: công thức của hình đã giữ kèm bản vẽ nên không cần.

Đọc JSON qua `Store`, đọc JSON trước rồi mới liệt kê hình và tiếng, như `backup.ts`. Gói xong mới mở link, nên sửa tập trong lúc gửi không ảnh hưởng gói. Gói tạm nằm ngoài `data/` và bị xóa khi dừng chia sẻ; lần mở app sau dọn gói sót lại.

## Nhận tập
1. **Tải về** thư mục tạm ngoài `data/`. Đứt mạng thì tải tiếp từ chỗ dở (HTTP Range).
2. **Kiểm tra hết rồi mới ghi**: cỡ và SHA-256 từng file, mọi JSON qua schema Zod, đường dẫn không ra ngoài các thư mục cho phép, chỉ nhận đuôi file app dùng, hình và tiếng mở được, bản vẽ SVG trong công thức qua `cleanArt`, đủ chỗ trống trên đĩa, có trần cho tổng cỡ sau giải nén. Định dạng mới hơn app thì báo cập nhật app.
3. **Xem trước**: có gì, cái nào dùng lại, cái nào thành bản mới.
4. **Ghi**: style, âm thanh, kiểu quay, cử chỉ, nhân vật, nền, đạo cụ, rồi tới các file của tập; `episode.json` ghi cuối cùng, vì tập chỉ hiện ra khi có file này. Hỏng giữa chừng thì gỡ đúng những file lượt này vừa tạo. Mỗi lúc chỉ nhận một tập.

Mọi việc ghi nằm ở server. `Store` cần thêm cách tạo file mới **giữ nguyên `rev`** và đóng dấu niêm: `versions/timeline-<rev>.json` và nhật ký sửa trỏ theo `rev`, đặt lại về 1 thì lần lấy lại bản cũ sau này sẽ ra nhầm bản.

### Khi trùng
| Thứ | Coi là giống khi | Khác thì |
|---|---|---|
| Tập | không bao giờ | tập mới, tên thêm " (2)" |
| Nhân vật | cùng tên gốc, và những gì **tập này dùng** giống nhau: hình gốc, các biểu cảm tập cần, khung mặt, cỡ, style | nhân vật mới, slug và tên thêm số |
| Nền, đạo cụ | cùng tên gốc, cùng hình đã duyệt, cỡ, style | mục mới, tên thêm số |
| Âm thanh, kiểu quay, cử chỉ | cùng id, cùng nội dung | id mới |
| Style | cùng nội dung, không tính `rev`, số phiên bản, giờ khóa | số phiên bản kế tiếp |

So hình bằng SHA-256 của file. So với **cả kho**, kể cả những bản đã thêm số từ lần nhận trước, nên nhận tập sau của cùng bộ nhân vật không đẻ ra "(3)", "(4)". Máy nhận có thừa biểu cảm vẫn là giống; thiếu một biểu cảm tập cần thì thêm bản mới, không sửa nhân vật đang có.

Đổi tên thì đổi ở **mọi** chỗ trong tập: lời, cách diễn, cảnh, đề xuất, `fx`, timeline, hoàn tác, `versions/`, ảnh bìa, ghi chú, và đường dẫn `file` trong hình. Tên hiện trong video không đổi vì `cast` của tập được ưu tiên.

- Đổi tên làm lệch giá trị băm lúc duyệt. Mục nào **trước khi đổi tên** còn khớp thì tính lại sau khi đổi, để phần đã duyệt vẫn là đã duyệt. Mục đã cũ thì để là cũ. Timeline và bản xuất phụ thuộc cả đường dẫn file và số liệu ngoài tập, nên theo dấu trong manifest: bên gửi còn mới thì tính lại `basis` ở máy nhận, sau khi đã ghi xong mọi thứ.
- `size.ts` và `seats.ts` đoán theo tên đồ vật: phải có test là thêm " (2)" không làm đổi cỡ hay chỗ ngồi.

### Giữ nguyên ở máy nhận
- Hồ sơ kênh và style đang chốt, cho tới khi chủ kênh bấm nút ở mục dưới.
- Nhân vật của kênh bên gửi vào như một nhân vật thường.
- Chế độ tự động của tập luôn **tắt**, vì lời cho phép là ở máy khác.
- **Tập mang theo nhân vật của kênh và khoảng nghỉ của bên gửi**, lưu trong `episode.json` (trường tùy chọn; tập làm tại máy thì không có và theo hồ sơ kênh như cũ). Lời, giọng, timeline đọc từ đó trước. Không làm vậy thì hoàn tác, làm lại hay lấy lại bản cũ sẽ dựng theo hồ sơ của máy nhận và đổi cả video.

### Dùng style này cho kênh
Style của tập khác style kênh đang chốt, hoặc kênh chưa chốt style nào, thì sau khi nhận xong trang báo và hiện nút này. Không bấm cũng dùng tập được; nút vẫn còn ở tab Style để bấm sau.

- Bấm là đổi style đang chốt của kênh sang phiên bản đã nhận, không tạo phiên bản mới, không vẽ lại hay sửa hình nào. Chuyển lại style cũ cũng bằng nút đó, nên tab Style hiện mọi phiên bản đã khóa.
- Trước khi đổi, trang nói rõ: từ giờ hình mới của **mọi tập** trên máy này vẽ theo style đó.
- Hiện chỉ `StyleService.lock` đặt được `activeStyle`, từ một mẫu style. Cần thêm một việc riêng nhận số phiên bản, kèm `rev` của kênh, là `OWNER_ONLY`, và công cụ MCP của nó.

### Chọn file để nhận
Trên trang có nút chọn file và kéo thả, gửi lên theo dòng thẳng xuống đĩa, không giữ cả gói trong bộ nhớ, nên bản trình duyệt cũng dùng được. MCP nhận đường dẫn file.

## Đường gửi
Server chính vẫn chỉ nghe `127.0.0.1` và vẫn chặn Host, Origin lạ. Phần chia sẻ là **một server riêng**, chỉ chạy khi đang chia sẻ, chỉ có hai đường đọc: thông tin gói và nội dung gói. Không có đường ghi, không chạm tới `data/`.

- Link chứa mã ngẫu nhiên 128 bit; sai mã thì trả 404 như không có gì. Mỗi lần chia sẻ một mã mới, mỗi lúc một tập.
- Tắt khi bấm Dừng hoặc đóng app. Đang gửi thì tính là việc đang bận khi cập nhật app.
- **Cùng wifi:** nghe ở mạng nội bộ, cổng 4320, bận thì cổng kế tiếp. Có nhiều địa chỉ mạng thì hiện cái hợp lý nhất, cho đổi. Windows hỏi tường lửa lần đầu: trang nhắc bấm cho phép ở mạng riêng. Nội dung đi không mã hóa trong mạng nhà.
- **Cloudflare:** server chỉ nghe `127.0.0.1`, `cloudflared` mở Quick Tunnel. Không cần tài khoản, nhưng Cloudflare ghi là để thử nghiệm và không cam kết luôn chạy.
- **ngrok:** cũng chỉ nghe `127.0.0.1`. Cần authtoken, cất bằng `Secret`. Gói miễn phí chỉ cho gửi 1 GB mỗi tháng nên gói lớn thì nhắc trước. Máy nhận gửi kèm header `ngrok-skip-browser-warning`.
- Hai dịch vụ này đọc được dữ liệu đi qua; trang nói rõ trước khi mở.
- Không mở được đường thì báo lý do và gợi ý lưu ra file.

**Công cụ:** dùng bản có sẵn trong máy nếu tìm thấy. Chưa có thì trang nói tên, cỡ, nơi tải và chỉ tải khi chủ kênh bấm đồng ý. Tải từ nguồn chính thức, kiểm tra trước khi chạy: `cloudflared` so SHA-256 do GitHub Releases công bố, ngrok kiểm chữ ký số của Windows. Không kiểm được thì không chạy.

## Ai quyết, và MCP
Chia sẻ, dừng, nhận, tải công cụ, đặt authtoken là việc của chủ kênh: `OWNER_ONLY`, không gắn `AUTO`. Mỗi đường dẫn có công cụ MCP (`owner(...)`); xem trạng thái và xem trước là công cụ chỉ đọc. Authtoken không bao giờ trả ra ngoài. API dùng `/api/transfer/...`, vì `/api/share` đang là việc khác. Cập nhật luật 6 và bảng đọc trong `AGENTS.md`, cùng `README.md`.

## Kiểm tra
- Hai bộ `startKit` là hai máy: gửi tập có đủ mọi thứ, máy nhận chụp khung ra **giống từng pixel** và xuất được.
- Từng dòng của bảng "Khi trùng"; kho máy nhận trước và sau giống hệt, trừ phần thêm vào.
- Đổi style của kênh sang style nhận về: vẽ thêm được theo style đó, hình cũ không đổi, chuyển lại được.
- Đã duyệt vẫn là đã duyệt sau khi đổi tên; lấy lại bản timeline cũ vẫn đúng.
- Gói hỏng, thiếu file, đường dẫn `..`, quá cỡ, định dạng mới hơn; đứt giữa chừng khi tải và khi ghi.
- Server chia sẻ: sai mã, đường lạ, không chạm được API chính.
- Đường hầm dùng chương trình giả trong test. Chạy thật giữa hai máy, qua wifi, Cloudflare và ngrok, là bước thử tay; chưa thử thì ghi là chưa.

## Để người làm quyết
Chia file code, bố cục chi tiết của trang, câu chữ, các con số giới hạn, cách chọn địa chỉ mạng.
