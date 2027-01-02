# Hiệu ứng cắt giấy

Chủ kênh đã xem phác thảo và chọn cả 12 (2026-12-26).

## Mục tiêu
Chuyển cảnh, thời tiết và dấu nhấn kiểu cắt giấy, dùng được cho mọi tập, chỉnh tay được và AI đặt được. Không cần file hình, không cần ComfyUI.

## Cách làm
- Đã cân nhắc: video phủ có sẵn (nặng, lệch style, vướng giấy phép), hình PNG theo khung (phải vẽ và duyệt), vẽ bằng nét trong code. Chọn cách cuối: nét nào cũng đúng kiểu giấy, chạy giống nhau ở trang xem thử và bản xuất.
- `src/shared/fx.ts`: danh sách, tên tiếng Việt, độ dài mặc định, tiếng hợp với nó. `src/shared/drawFx.ts`: cách vẽ, chỉ phụ thuộc giờ và cỡ khung.
- Timeline có thêm track `fx`; `ref` là tên hiệu ứng, `who` là người được nhấn. Cảnh có thêm `fx`, cách gắn vào câu giống `sounds`.
- **Chuyển cảnh** luôn ở đầu cảnh, vẽ khung cuối của cảnh trước đè lên cảnh mới. Không làm video dài thêm, giọng không bị dời. Cảnh đầu tiên thì chuyển từ giấy trắng. Cảnh mở đầu short bỏ chuyển cảnh.
- **Phủ lên cảnh:** mưa và lá kéo tới hết cảnh; chớp và khói diễn một lần. Chớp chỉ sáng một lần, không nháy.
- **Nhấn nhân vật** tự tìm chỗ theo người được nhấn và luôn nằm trong khung; chủ kênh kéo đi được. Khung dọc có chỗ riêng.
- Thêm trên timeline thì kèm tiếng hợp với nó nếu kho có. AI đặt trong cảnh thì tự chọn tiếng, để không bị hai tiếng.

## Chưa làm
Chỉnh màu, và tự thêm hiệu ứng mới từ app.

## Hồi tưởng (thêm 2026-12-26)
Chủ kênh đã xem phác thảo và chọn cả 6 kiểu cùng bảng thời gian.
- Ba chuyển cảnh `gon-song`, `lat-nam`, `chay-giay`; ba kiểu hình `giay-o`, `trang-album`, `roi-bong`; bảng `bang-gio`. Vẽ ở `src/shared/drawPast.ts`.
- Cảnh trước có kiểu hình quá khứ mà cảnh này không có thì chuyển cảnh chạy ngược. Không có cờ nào phải đặt.
- `text` của hiệu ứng là chữ trên bảng hoặc hai năm của `lat-nam`. Trở về mà không ghi năm thì lấy lại của lần vào.
- Kiểu hình quá khứ đổi cả cảnh, kể cả mưa và dấu nhấn; bảng và chữ phụ đề nằm trên nên không bị ố.
- Hiệu ứng cần ghép lớp thì mượn tờ phụ qua `layer` của `FrameInput`.

## Đồ vật tự chuyển động (thêm 2026-12-28)

Từ ghi chú của chủ kênh trên tập Thánh Gióng: roi gãy, nhổ tre, tụt quần, bay lên trời. Trước đó đồ vật chỉ đứng yên hoặc trượt.

| `name` | Làm gì | `who` | `foe` |
|---|---|---|---|
| `gay-doi` | rung rồi gãy làm hai nửa rơi xuống đất | đồ vật | |
| `gay-tren-tay` (thêm 2026-12-31) | món đang cầm gãy đúng lúc đòn trúng: gốc còn trong tay, ngọn văng ra rồi nằm dưới đất | người cầm | |
| `nho-len` | rung, bật lên rồi về tay người nhổ | người nhổ | đồ vật bị nhổ |
| `roi-xuong` | hiện ra đúng lúc rơi, rơi từ người xuống đất rồi nảy nhẹ | đồ vật | người làm rơi |
| `bay-len` | bay lên khỏi khung, người và vật cưỡi đi cùng nhau | người hoặc đồ vật | |

- Vẫn là khối `fx` đặt trong cảnh, tính ở `src/shared/acts.ts`; hình gốc không bị sửa.
- Cầm, nhổ một món lúc đang ngồi, quỳ thì món đó hạ theo người, không che mặt (sửa 2027-01-02).
- Đồ vật phải có trong cảnh, không thì server báo lỗi và nói rõ thiếu gì.
- Đạo cụ có `path` thì đi thật theo đường đó, giống người.
- Tiếng bước chân dừng khi người của cảnh dừng, và không lấn sang cảnh sau.
- Một ý được tới 40 cảnh, một cảnh tới 8 người, để đủ chỗ cho trận đánh và cảnh đông người.

## Nước bắn tung (thêm 2027-01-02)

Từ ghi chú của chủ kênh trên tập Sơn Tinh Thủy Tinh: giọt nước rơi trúng bát mà nước không vỡ ra xung quanh.
- `nuoc-ban` là hiệu ứng phủ, dài 1,1 giây, diễn một lần: vòng sóng, hai lớp vương miện nước, các giọt văng ra. Vẽ trong `drawMark`.
- `who` là thứ bị nước đập vào, người hay đạo cụ, bắt buộc có. Đạo cụ thấp thì nước tóe từ miệng, người và vật cao thì từ chân. Không chạy theo khi người đi tiếp; chủ kênh kéo đi và phóng to được.
- `check_scenes` nhắc `splash` khi nước rơi xuống, hoặc nước và vật rắn cùng dâng lên, mà cảnh không có `nuoc-ban`.
