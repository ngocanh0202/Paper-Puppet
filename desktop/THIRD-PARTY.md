# Phần mềm của bên thứ ba trong Paper Puppet

Bộ cài Paper Puppet kèm các phần mềm dưới đây. Bản quyền thuộc về tác giả của chúng.

| Phần mềm | Giấy phép | Dùng để | Toàn văn |
|---|---|---|---|
| [Node.js](https://nodejs.org) | MIT và các giấy phép kèm theo | Chạy phần lõi | https://github.com/nodejs/node/blob/main/LICENSE |
| [FFmpeg](https://ffmpeg.org) 6.1.1, bản dựng của gyan.dev | **GPL phiên bản 3** | Đọc tiếng, xuất MP4 | `server/node_modules/ffmpeg-static/ffmpeg.exe.LICENSE` |
| [Windows App SDK, WinUI 3](https://github.com/microsoft/WindowsAppSDK) | Điều khoản phần mềm của Microsoft | Cửa sổ app | https://github.com/microsoft/WindowsAppSDK/blob/main/LICENSE |
| [WebView2 SDK](https://developer.microsoft.com/microsoft-edge/webview2/) | BSD 3-Clause | Hiện trang duyệt | https://www.nuget.org/packages/Microsoft.Web.WebView2 |
| [.NET](https://github.com/dotnet/runtime) | MIT | Chạy cửa sổ app | https://github.com/dotnet/runtime/blob/main/LICENSE.TXT |
| [Be Vietnam Pro](https://github.com/bettergui/BeVietnamPro) | SIL Open Font License 1.1 | Chữ trong video | `server/assets/fonts/OFL.txt` |
| [libvips](https://github.com/libvips/libvips), đi cùng sharp | LGPL phiên bản 3 | Xử lý hình | `server/node_modules/@img/` |
| React và các thư viện npm | Chủ yếu là MIT, Apache 2.0, ISC, BSD | Trang duyệt và phần lõi | File LICENSE trong từng thư mục của `server/node_modules/`; React: https://github.com/facebook/react/blob/main/LICENSE |

## Mã nguồn của FFmpeg

FFmpeg chạy như một chương trình riêng, không sửa đổi. Mã nguồn đúng bản này: https://github.com/FFmpeg/FFmpeg/commit/e38092ef93. Bản dựng lấy từ https://www.gyan.dev/ffmpeg/builds/ qua gói `ffmpeg-static`.

Paper Puppet hiện chỉ dùng nội bộ. Trước khi phát công khai phải rà lại nghĩa vụ của GPL, nhất là việc cung cấp mã nguồn của FFmpeg và các thư viện trong bản dựng đó.
