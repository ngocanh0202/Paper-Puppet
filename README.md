# Paper Puppet

Công cụ làm video YouTube lịch sử hài theo kiểu cắt giấy. Mốc 1: chọn style và thiết kế nhân vật đồng nhất.

Chạy trên **máy có ComfyUI**. Bạn duyệt trên trang web, còn Claude Code điều khiển bằng lệnh `pup`.

## Cài lần đầu

Cần có [Node.js](https://nodejs.org) 22.12 trở lên, Git và ComfyUI.

```
git clone https://github.com/ngocanh0202/Paper-Puppet.git
cd Paper-Puppet
npm install
```

## Chạy

1. Mở ComfyUI.
2. `npm start`, rồi mở http://127.0.0.1:4310
3. Nếu trang báo thiếu model, tải về đúng thư mục trong `models` của ComfyUI rồi khởi động lại ComfyUI:

| File | Thư mục | Dung lượng |
|---|---|---|
| [flux-2-klein-4b-fp8.safetensors](https://huggingface.co/black-forest-labs/FLUX.2-klein-4b-fp8/resolve/main/flux-2-klein-4b-fp8.safetensors) | `diffusion_models` | 4,1 GB |
| [qwen_3_4b.safetensors](https://huggingface.co/Comfy-Org/flux2-klein/resolve/main/split_files/text_encoders/qwen_3_4b.safetensors) | `text_encoders` | 8,0 GB |
| [flux2-vae.safetensors](https://huggingface.co/Comfy-Org/flux2-dev/resolve/main/split_files/vae/flux2-vae.safetensors) | `vae` | 0,3 GB |

ComfyUI Desktop dùng cổng 8000 và tool nối sẵn vào đó. Nếu ComfyUI của bạn dùng cổng khác (bản portable là 8188), tạo file
`config.local.json` trong thư mục này:

```json
{ "comfyUrl": "http://127.0.0.1:8188" }
```

## Làm mốc 1

1. Tab **Style**: bấm *Tạo 5 style mẫu*, rồi *Vẽ thử* từng style.
2. Chọn style ưng ý, rồi nhắn Claude Code `chốt style <tên>`. Không mở Claude Code trên máy này thì chạy:
   `npm run pup -- style lock <id> --palette "#a8463a,#4f7480" --line "dày" --ratio "1:2"`
   (`<id>` xem bằng `npm run pup -- style list`)
3. Tab **Nhân vật**: thêm 3 nhân vật mẫu, chọn hình gốc, khoanh vùng mặt, vẽ rồi duyệt biểu cảm.
4. Xem hàng **Soi cạnh nhau**: ba nhân vật có giống như cùng một người vẽ không?

## Gửi kết quả lên GitHub

```
npm run pup -- share
git add results
git commit -m "results: thử style trên B580"
git push
```

`results/` chỉ có hình thu nhỏ, thời gian vẽ và lỗi nếu có.

## Card Intel Arc

- Trang phải hiện tên card Arc ở góc phải. Nếu báo ComfyUI chạy bằng CPU thì ComfyUI chưa nhận card. Arc B-Series chạy qua PyTorch XPU:
  làm theo mục Intel trong [hướng dẫn cài tay của ComfyUI](https://docs.comfy.org/installation/manual_install), và cập nhật driver Intel.
- Hết bộ nhớ khi vẽ: khởi động ComfyUI với `--lowvram`, chưa đủ thì đổi thành `--novram` (chậm hơn).

## Nghe thử giọng OmniVoice (không bắt buộc)

Trong ComfyUI Manager, cài `ComfyUI-OmniVoice-TTS`. Nối node *OmniVoice Longform TTS* vào *Save Audio*, chọn `device: xpu`, `dtype: bf16`,
rồi đọc câu: *Năm 938, quân Nam Hán kéo thuyền sang, và họ rất tự tin.*

Model OmniVoice có giấy phép **CC-BY-NC, không cho dùng thương mại**. Đừng dùng giọng này cho video bật kiếm tiền.

## Sao lưu

Hình gốc và mọi lựa chọn của bạn nằm trong `data/`, **không** được đưa lên GitHub. Hãy tự sao chép thư mục này định kỳ.

## Cho người viết code

`npm test`, `npm run typecheck`, `npm run build`. Không có ComfyUI thì chạy `npm run dev:fake` để giả lập.
Thiết kế và kế hoạch: `docs/superpowers/`.
