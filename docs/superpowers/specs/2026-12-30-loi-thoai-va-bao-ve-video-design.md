# Lời thoại tự nhiên, nhịp cắt nhanh, và không ai sửa video mà chủ kênh không biết

Chủ kênh duyệt ngày 30/12/2026 ("ok"), và giao agent tự rà, tự trả lời các câu hỏi còn lại.

## Vì sao

Chủ kênh thấy video chưa đủ hài, lời thoại quá mùi AI, và muốn agent không được đụng vào video mà không báo.

Đã xem video mẫu "Sơn Lương - Tập 11" (youtube mciAVDRI7s8): đọc phụ đề tự động cả tập, chạy rea-video trên ba đoạn (10:31, 6:49, 37:50), xem khung hình. Chưa nghe được giọng diễn. Số đo so với tập Thánh Gióng:

| | Video mẫu | Thánh Gióng |
|---|---|---|
| Một khung hình dài | khoảng 2 giây | 5,6 giây (cảnh) |
| Câu thoại | trung bình 9,5 chữ, từ 1 tới hơn 17 chữ | 5,9 chữ, câu nào cũng cụt |
| Từ đệm trên 100 chữ | 7,6 | 13,2 |
| Lời kể | gần như không có | 38% thời lượng |

Kết luận: thêm từ đệm không chữa được mùi AI. Bệnh là cứ hai câu một câu chốt, ai cũng dí dỏm như nhau, và người kể chen vào bình phẩm. Video mẫu cho người trong cuộc cãi nhau nghiêm túc về một rắc rối; tiếng cười là hệ quả. Đoạn được tua lại nhiều nhất là cảnh có người đang giấu chuyện và sắp bị lộ.

## Cách đã cân nhắc

- **Chỉ sửa hướng dẫn cho AI:** rẻ, nhưng AI quên thì không ai biết. Bỏ.
- **Sửa hướng dẫn và cho app tự đếm, tự chặn (chọn):** thứ gì đo được thì app nhắc; thứ không đo được nằm ở hướng dẫn.
- **Để app gọi thêm một AI chấm lời:** cần tài khoản, tốn tiền, và AI chấm AI dễ khen nhau. Bỏ.
- Khi agent sửa video đã dựng: **hỏi trước (chọn)** hoặc sửa rồi báo.

## Làm gì

1. **Cách nói của từng người** (`manner` trong `cast`): xưng hô, tật nói, điều đang giấu.
2. **Soát lời** (`src/shared/dialogue.ts`): lời kể trên 35%, câu cụt đều, đối đáp quá ngắn, hỏi một câu đáp một câu chốt, người kể bình phẩm sau thoại, khuôn câu quen của AI, người nói nhiều mà chưa có cách nói. Chỉ nhắc, không chặn. Hiện ở bước Lời và qua MCP.
3. **Cắt trong cảnh** (`cuts` của cảnh): đổi cỡ khung đúng lúc một câu bắt đầu hay kết thúc. `check_render` nhắc khi một khung hình đứng quá lâu trong lúc có đối thoại.
4. **Dấu nhấn mới:** `mo-hoi` (giọt mồ hôi), `toi-mat` (mặt tối sầm).
5. **Hỏi trước khi sửa video:** tập đã có timeline thì agent dựng lại, chỉnh khối, đặt nhạc, đọc lại giọng, đổi cỡ nhân vật hay đạo cụ có trong đó đều phải kèm nguyên văn câu chủ kênh cho phép (`asked`), trừ tập đang bật chế độ tự động. `asked` chỉ là cho phép: vẫn là agent sửa, chỗ chủ kênh đã khóa vẫn khóa.
6. **Nhật ký video** (`changes.json` của tập): mỗi đợt sửa có lúc nào, câu đã cho phép, sửa gì, và bản trước đó để lấy lại. Lấy lại chỉ đụng tới những cảnh đợt đó đã sửa, và hoàn tác được. File của tập bị sửa thẳng ngoài app thì ghi vào nhật ký.

## Đợt hai: cái đầu và trò phụ

Xem thêm bốn video của cùng kênh. Thân người gần như đứng yên; sức sống đến từ cắt khung và **cái đầu lật như tờ giấy** trong khoảng 0,1 giây, rồi từ người đứng nghe. Người bị đánh thì đeo băng gạc suốt các cảnh sau, tức thì xì khói trắng, cả đám cúi chào cùng lúc, và có chuyện phụ diễn ra phía sau trong khi hai người trước nói tỉnh bơ.

1. **Quay riêng cái đầu.** Người nghe tự ngoảnh về phía người vừa cất lời, mỗi người chậm hơn người trước 0,07 giây. Cắt sang khung khác trong cùng cuộc nói chuyện thì đầu đã quay sẵn. Nhân vật của kênh nhìn người đang nói, tới lời kể thì quay ra khán giả. Đánh nhau, đi lại, nằm, bò, cúi, quay lưng thì không tự quay. `heads` của người trong cảnh đặt lại theo câu. Nhân vật vẽ bằng ComfyUI có đầu dính liền ảnh nên không quay riêng được.
2. **Dáng `cui`**, dấu **`bang-gac`** và **`xi-khoi`**. Dấu dán trên mặt nghiêng theo đầu khi người đó cúi hay ngã.
3. Video dựng từ trước không đổi; dựng lại mới có đầu tự quay.

**Nếp của kênh đứng trước.** Chủ kênh dặn: kết hợp với cách làm sẵn có, không bắt chước y hệt. Vì vậy số đo của video mẫu (gần như không có lời kể, khung 2 giây) không thành luật: lời kể khoảng 15-35%, người dẫn chuyện vẫn cà khịa một hai câu mỗi ý, đoạn kể và đoạn lắng được để yên khung lâu hơn.

## Không làm

- Không viết lại lời tập Thánh Gióng, không dựng lại video đang có.
- Không chép câu đùa của video mẫu.
- Không đổi quyết định "một người dẫn chuyện đọc hết". Video mẫu mỗi người một giọng, nên đây là việc nên hỏi chủ kênh sau.
- Không phải bảo mật: agent cố tình sửa file, gỡ dấu niêm hay giả làm trang thì app không chặn được.
