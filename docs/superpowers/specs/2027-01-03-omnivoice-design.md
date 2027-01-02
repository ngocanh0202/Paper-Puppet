# Giọng OmniVoice: thêm một lựa chọn lồng tiếng

Trạng thái: chủ kênh đã duyệt ngày 03/01/2027, chọn "cả hai cách" cho nguồn giọng.

## Vì sao

VieNeu có chừng 25 giọng, không có giọng trẻ con và không nhân bản được giọng của chủ kênh trong app. OmniVoice nhân bản được giọng từ một đoạn mẫu ngắn và tạo được giọng theo mô tả.

**Giấy phép:** trang model chính thức (huggingface.co/k2-fsa/OmniVoice, xem ngày 03/01/2027) ghi model là CC-BY-NC vì dữ liệu huấn luyện. Không dùng cho video bật kiếm tiền. VieNeu vẫn là mặc định.

## Các cách đã cân nhắc

| Cách | Được | Mất |
|---|---|---|
| Node trong ComfyUI | Không thêm dịch vụ | ComfyUI phải bật, tranh bộ nhớ card với việc vẽ, workflow phải dựng tay |
| Gói `omnivoice-server` của bên thứ ba | Có sẵn | Ghi là chỉ chạy CPU và CUDA, máy vẽ dùng Intel Arc; giọng mẫu lưu ngoài dữ liệu của app |
| **File Python nhỏ đi kèm app (đã chọn)** | Dùng thẳng thư viện chính thức, có Intel Arc; app giữ giọng mẫu | Tự bảo trì một file |

## Chi tiết

- **Tên giọng** là `omni:<tên>`, nên nằm chung mọi chỗ đang giữ tên giọng VieNeu (`voices` của tập, `narratorVoice` của kênh) và nhìn tên là biết bên nào đọc. Một tập trộn được cả hai.
- **Mỗi giọng là một đoạn mẫu** 3-20 giây kèm đúng lời trong đoạn đó, ở `library/voices/`, danh sách ở `library/voices.json`. Câu nào cũng đọc theo đoạn mẫu, nên giọng không đổi giữa các câu.
  - *Từ file:* phải xác nhận là giọng của mình hoặc người đó đã cho phép.
  - *Tả giọng:* nam hay nữ, tuổi, cao độ. App đọc một câu mẫu cho nghe; ưng thì lưu chính đoạn đó làm mẫu. Phần tả giọng của OmniVoice chỉ được huấn luyện bằng tiếng Trung và tiếng Anh, nên nói trước là tiếng Việt có thể không ổn định.
  - Bỏ một giọng là xóa hẳn đoạn mẫu: đó có thể là giọng của người thật. Câu đã đọc vẫn còn.
- **Dịch vụ:** `assets/omnivoice/server.py`, chạy bằng Python trong `.venv` của thư mục OmniVoice, nghe ở `127.0.0.1:8101`. `VoiceHost` dùng chung cho cả hai bên, mỗi bên một bản mô tả (`VoiceEngine`). Nhận đoạn mẫu trong thân lời gọi chứ không nhận đường dẫn file.
- Tự chọn máy chạy: CUDA, XPU (Intel Arc), rồi CPU. Đọc thử một câu lúc bật; ra tiếng hỏng thì thử cách tính chính xác hơn, rồi tới CPU.
- **Không tự cài, không tự tải model** (khoảng 3,3 GB), như VieNeu.
- **Kiếm tiền:** câu đọc bằng OmniVoice có `nonCommercial`. Trang hiện nhãn, `check_render` cảnh báo. Agent không tự chọn giọng này: tập tự động cũng phải có `ownerSaid`.
- **Chia sẻ tập:** câu đã đọc đi theo, đoạn mẫu thì không.

## Không làm

Chặn hẳn việc xuất, đọc nhiều câu cùng lúc, chỉnh tốc độ và số bước, đoán lời trong đoạn mẫu bằng Whisper (phải tải thêm model).
