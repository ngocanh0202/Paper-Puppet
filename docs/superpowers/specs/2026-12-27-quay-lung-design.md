# Quay lưng, chạy vào rồi chạy ra

Chủ kênh yêu cầu (2026-12-27): nhân vật quay lưng lại được, "như lính chạy tới báo cho tướng quân, sau đó quay lại mặt chạy ra ngoài", kèm bộ skill và MCP.

## Hình quay lưng
- Đã cân nhắc: vẽ riêng mặt sau cho hơn trăm món (đẹp nhất, nhưng món tự vẽ thì không có); lật hình trước rồi xóa mặt (cổ áo, cúc áo vẫn nằm sau lưng). Chọn cách thứ ba: **xếp lại các lớp giấy từ phía sau** (`src/shared/paper/behind.ts`).
- Áo là thân áo trơn, có sống lưng, cổ sau và đai. Tóc phủ kín gáy, búi và bím nằm ngoài. Mũ giữ nguyên. Đồ đeo lưng nằm ngoài áo. Hai tay ở phía xa nên khuất sau thân, đồ cầm đổi bên. Đồ trước ngực (tạp dề, huy chương, chuỗi hạt) không vẽ.
- Nó là kiểu quay có sẵn `quay-lung`, nên bộ nhớ hình, cử chỉ, short và bản xuất dùng lại đường của quay mặt.
- Nhân vật ComfyUI không có hình phía sau: vẫn hiện hình thường.

## Diễn trong cảnh
- Người trong cảnh có thêm `look: "lung"`, `enter` (`left`, `right`: vào từ ngoài khung) và `run`. Cùng `go`, `goAt` thành ba chặng: vào, đứng, ra.
- Khối nhân vật có thêm `from` (từ đâu vào chỗ đứng) và `faces` (đổi hướng ở giây nào). App tự tính: vào thì nhìn theo hướng đi, tới nơi thì theo `look`, lúc đi thì quay theo hướng đi. Chỉnh tay trường nào thì trường đó không bị dựng lại đè.
- Mỗi lần đổi hướng là một cú lật giấy 0,24 giây.
- Cảnh chỉ có `go`, không có `enter` hay `look`, thì giữ cách cũ: quay sẵn về hướng sẽ đi.
- Camera không chạy theo thì đợi sẵn ở chỗ người đó sẽ đứng.

## Chưa làm
Chân bước, cúi chào, quỳ. Áo dài tay rộng có hoa văn sau lưng.
