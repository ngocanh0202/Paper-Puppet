# Paper Puppet

Công cụ làm video YouTube lịch sử hài theo kiểu cắt giấy: từ chủ đề tới kịch bản, nhân vật, giọng đọc và file MP4, gồm video dài và short dọc.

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

1. Tab **Style**: bấm *Tạo 5 style mẫu*, rồi *Vẽ thử* từng style. Hình nào chưa ưng thì *Vẽ lại hình này*, rồi chọn lượt đẹp nhất.
2. Bấm *Chọn style này* rồi *Chốt*. Bảng màu được tự đọc từ hình.
3. Tab **Nhân vật**: thêm 3 nhân vật mẫu, chọn hình gốc, khoanh vùng mặt, vẽ rồi duyệt biểu cảm.
4. Xem hàng **Soi cạnh nhau**: ba nhân vật có giống như cùng một người vẽ không?

## Làm một tập (mốc 2)

Không cần ComfyUI, và không cần chốt style trước.

1. Nhắn agent: *làm tập về trận Bạch Đằng*. Agent tìm tư liệu, ghi nguồn và đưa 3 góc kể. Bạn chọn ở tab **Kịch bản**, bước 1.
2. Nhắn: *viết cách diễn*. Mỗi ý có 2-3 cách; bạn bấm để chọn, sửa chữ ngay tại chỗ (tự lưu), hoặc ghi nhận xét rồi nhắn *sửa theo nhận xét*.
   Bấm *Duyệt ý này* khi ưng.
3. Nhắn: *chia cảnh*. Xem khung hình nháp, tự sửa bằng *Sửa cảnh*, rồi *Duyệt cảnh*. Cuối trang có danh sách những gì còn phải vẽ.

4. Nhắn: *cắt short*. Agent chọn đoạn hay từ video dài làm bản dọc cho Shorts và TikTok. Xem ở bước 4, thêm bớt câu nếu muốn, rồi duyệt.

Video dài dưới 10 phút thì trang nhắc là đang ngắn. Không có mức tối đa.

Nhãn **Đã cũ** nghĩa là lời hoặc sự kiện đã đổi sau khi bạn duyệt: xem lại rồi bấm *Duyệt lại*. Nút *Hồ sơ kênh* giữ giọng kể, kiểu hài và
điều cần tránh; muốn đổi thể loại kênh thì sửa ở đó. `.\pup ep read <tập>` in cả kịch bản để đọc một mạch.

## Dựng video (mốc 3)

Làm được cả khi chưa vẽ hình: chỗ thiếu có khung thế chỗ.

1. **Giọng**, ở tab Kịch bản, bước 5: bấm *Thu* rồi đọc từng câu, hoặc cho máy đọc (xem *Giọng AI* bên dưới). Mọi bản thu đều được giữ, chọn bản nào cũng được.
2. Tab **Dựng video**: bấm *Dựng bản nháp*. Phím cách để phát và dừng, ← → đi từng khung hình.
3. **Tự chỉnh:** bấm vào hình để dời, kéo góc để phóng, kéo núm trên để xoay. Ở hàng dưới, kéo khối để đổi thời điểm, kéo mép để đổi độ dài.
   `S` cắt đôi, `Delete` xóa, `Ctrl+D` nhân bản, `Ctrl+Z` hoàn tác. Chỗ bạn đã chỉnh có dấu *Đã chỉnh*: agent không đổi được, và thu lại giọng cũng không làm mất.
4. **Khung dọc:** chọn một short ở đầu trang. Dời hình lúc này chỉ đổi khung dọc, video dài giữ nguyên.
5. **Nhạc và tiếng động:** bấm ra ngoài mọi khối để thấy *Kho âm thanh*. Mỗi file phải ghi nguồn và giấy phép.
6. **Xuất video:** *Xuất nháp* lúc nào cũng được. *Xuất thật* cần đủ hình đã duyệt. File nằm trong `data/episodes/<tập>/renders/`.

Nhờ agent thì nhắn: *dựng video tập Bạch Đằng*, *cảnh 3 cho rung lúc hô xung phong*, *xuất nháp cả tập và các short*.

## Gửi kết quả lên GitHub

```
.\pup share
git add results
git commit -m "results: style tests on B580"
git push
```

`results/` có kịch bản của từng tập (file `.md`), hình thu nhỏ, mô tả nhân vật, nhận xét của bạn, thời gian vẽ và lời báo lỗi. Hình gốc không nằm trong đó.

## Card Intel Arc

- Trang phải hiện tên card Arc ở góc phải. Nếu báo ComfyUI chạy bằng CPU thì ComfyUI chưa nhận card. Arc B-Series chạy qua PyTorch XPU:
  làm theo mục Intel trong [hướng dẫn cài tay của ComfyUI](https://docs.comfy.org/installation/manual_install), và cập nhật driver Intel.
- Hết bộ nhớ khi vẽ: khởi động ComfyUI với `--lowvram`, chưa đủ thì đổi thành `--novram` (chậm hơn).

- Vẽ nhầm nhiều hình thì bấm *Dừng hết* trên trang, hoặc chạy `.\pup cancel all`.

## Điều khiển qua MCP (opencode, Codex, Strata)

Paper Puppet có MCP server chạy ngay trên máy. Hãy bật `npm start` trước. Trong các mẫu dưới đây, đổi `D:/Paper-Puppet` thành thư mục
bạn đã clone, và dùng dấu `/`.

**Codex**

```
codex mcp add paper-puppet -- node D:/Paper-Puppet/scripts/mcp.mjs
```

**Strata**

```
strata add --type stdio paper-puppet node D:/Paper-Puppet/scripts/mcp.mjs
```

**opencode**, trong `opencode.json`:

```json
{
  "mcp": {
    "servers": {
      "paper-puppet": { "type": "local", "command": ["node", "D:/Paper-Puppet/scripts/mcp.mjs"] }
    }
  }
}
```

Bản opencode cũ không có lớp `servers`: đặt `paper-puppet` ngay trong `mcp`.

Qua MCP, agent làm được mọi việc của trang: vẽ, tìm tư liệu, viết, và cả chọn, sửa, duyệt thay bạn. Với những việc vốn là của bạn, agent phải ghi lại
đúng câu bạn đã nói, ví dụ *"duyệt cảnh ý 1 tới ý 3"*. Muốn xem agent đã làm thay những gì, nhắn: *liệt kê các việc đã làm thay tôi*. Lưu ý: tool không tự
kiểm chứng được câu đó có thật hay không, nên hãy chỉ nối những agent bạn tin. Lệnh `pup` vẫn không duyệt thay được.

## Giọng AI (không bắt buộc)

Bạn có thể tự thu từng câu trên trang mà không cài gì. Muốn máy đọc thì chạy [VieNeu-TTS](https://github.com/pnnbao97/VieNeu-TTS)
ngay trên máy, bằng CPU, không cần card đồ họa. Giấy phép Apache 2.0, giọng mẫu dùng được cho video kiếm tiền.

Cần [Git](https://git-scm.com) và [uv](https://docs.astral.sh/uv/). Lần chạy đầu tải model khoảng 0,5 GB, chưa kể thư viện Python.

```
git clone https://github.com/pnnbao97/VieNeu-TTS.git
cd VieNeu-TTS
uv sync
$env:PORT = "8100"; $env:VIENEU_BACKEND = "onnx"; uv run python -m apps.openai_speech
```

Phải đổi cổng thành 8100 như trên, vì cổng mặc định 8000 trùng với ComfyUI Desktop. Chạy ở cổng hay máy khác trong nhà thì ghi thêm
`"voiceUrl": "http://192.168.1.20:8100"` vào `config.local.json`. Lời kịch bản không bao giờ được gửi ra ngoài mạng nhà bạn.

Chỉ nhân bản giọng của chính bạn hoặc giọng bạn được phép dùng.

## Nghe thử giọng OmniVoice (không bắt buộc)

Trong ComfyUI Manager, cài `ComfyUI-OmniVoice-TTS`. Nối node *OmniVoice Longform TTS* vào *Save Audio*, chọn `device: xpu`, `dtype: bf16`,
rồi đọc câu: *Năm 938, quân Nam Hán kéo thuyền sang, và họ rất tự tin.*

Model OmniVoice có giấy phép **CC-BY-NC, không cho dùng thương mại**. Đừng dùng giọng này cho video bật kiếm tiền.

## Sao lưu

Hình gốc và mọi lựa chọn của bạn nằm trong `data/`, **không** được đưa lên GitHub. Hãy tự sao chép thư mục này định kỳ.

## Cho người viết code

`npm test`, `npm run typecheck`, `npm run build`. Không có ComfyUI thì chạy `npm run dev:fake` để giả lập.
Thiết kế và kế hoạch: `docs/superpowers/`.
