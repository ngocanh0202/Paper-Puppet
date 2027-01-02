# Paper Puppet

Công cụ làm video YouTube hài kiểu cắt giấy: chủ đề → kịch bản → storyboard → nhân vật → dựng video. Agent làm, chủ kênh duyệt ở từng bước.

Trả lời chủ kênh bằng **tiếng Việt**, dễ hiểu, ít thuật ngữ.

## Đọc trước khi làm

| Việc | Đọc |
|---|---|
| Hiểu sản phẩm và lý do | `docs/superpowers/specs/2026-12-25-youtube-pipeline-design.md` |
| Viết code | kế hoạch của mốc tương ứng trong `docs/superpowers/plans/` |
| Chọn style, vẽ nhân vật | `.claude/skills/paper-puppet-characters/SKILL.md` |
| Tìm tư liệu, viết kịch bản, chia cảnh | `.claude/skills/paper-puppet-script/SKILL.md` |
| Cho nhân vật cầm, đưa, né, phản ứng với đồ vật và cảnh vật | `.claude/skills/paper-puppet-interaction/SKILL.md`, `docs/superpowers/specs/2027-01-02-tuong-tac-voi-canh-design.md` |
| Viết, sửa lời thoại cho tự nhiên | `.claude/skills/paper-puppet-dialogue/SKILL.md` |
| Xem lại cốt truyện, đạo diễn hình và tiếng | `.claude/skills/paper-puppet-director/SKILL.md` |
| Lồng tiếng bằng giọng AI, chọn giọng từng vai | `.claude/skills/paper-puppet-voice/SKILL.md` |
| Dựng và xuất video | `.claude/skills/paper-puppet-video/SKILL.md` |
| Rà cả tập xem có ăn khớp không | `.claude/skills/paper-puppet-continuity/SKILL.md` |
| Ảnh bìa, tiêu đề, mô tả, hashtag, chọn nơi lưu file xuất | `.claude/skills/paper-puppet-publish/SKILL.md`, `docs/superpowers/specs/2026-12-30-dang-video-design.md` |
| Cài đặt, chạy, MCP | `README.md` |
| Kho âm thanh, tiếng theo cảnh | `docs/superpowers/specs/2026-12-26-am-thanh-va-dao-dien-design.md` |
| Bộ khung giấy (vẽ không cần ComfyUI) | `docs/superpowers/specs/2026-12-26-bo-khung-giay-design.md` |
| Quay mặt sang bên | `docs/superpowers/specs/2026-12-26-quay-mat-design.md` |
| Quay lưng, chạy vào rồi chạy ra | `docs/superpowers/specs/2026-12-27-quay-lung-design.md` |
| Khớp tay, cử chỉ | `docs/superpowers/specs/2026-12-26-khop-tay-design.md` |
| Cỡ thật, cỡ cảnh, camera, chạy ngang | `docs/superpowers/specs/2026-12-27-ti-le-va-camera-design.md` |
| Nhân vật của kênh (chủ kênh trong truyện) | `docs/superpowers/specs/2026-12-27-nhan-vat-cua-kenh-design.md` |
| Làm tự động nguyên một tập | `.claude/skills/paper-puppet-auto/SKILL.md`, `docs/superpowers/specs/2026-12-27-che-do-tu-dong-design.md` |
| Tab Tập phim, Thùng rác | `docs/superpowers/specs/2026-12-31-quan-ly-tap-design.md` |
| Nhãn của tập, tìm tập, Lưới và Kanban | `docs/superpowers/specs/2027-01-01-danh-dau-tap-design.md` |
| Bản sao lưu của tập: chụp, so, lấy lại | `docs/superpowers/specs/2027-01-02-ban-sao-luu-tap-design.md` |
| Chia sẻ trọn một tập giữa các máy | `docs/superpowers/specs/2026-12-31-chia-se-tap-design.md` |
| Bật giọng AI | `docs/superpowers/specs/2026-12-27-giong-ai-design.md` |
| Giọng OmniVoice | `docs/superpowers/specs/2027-01-03-omnivoice-design.md` |
| Nhạc nền, khớp chân và dáng, đánh nhau, góc quay | `docs/superpowers/specs/2026-12-28-nhac-khop-chan-danh-nhau-goc-quay-design.md` |
| Lời tự nhiên, soát lời, cắt khung giữa cảnh, hỏi trước khi sửa video | `docs/superpowers/specs/2026-12-30-loi-thoai-va-bao-ve-video-design.md` |
| Hiệu ứng cắt giấy | `docs/superpowers/specs/2026-12-26-hieu-ung-design.md` |
| Khung dọc, tự tránh nhau, tự đổi khung, sửa nhiều cảnh | `docs/superpowers/specs/2026-12-31-dung-hinh-tu-dong-design.md` |
| Short: khung dọc, chỗ đặt lời, cỡ người, camera | `docs/superpowers/specs/2027-01-02-khung-doc-short-design.md`, mục "Short" ở `.claude/skills/paper-puppet-video/SKILL.md` |
| Nhiều bản hình một người, kiểm câu trích, thử cảnh, phác thảo, tự động theo mốc | `docs/superpowers/specs/2027-01-01-go-vuong-khi-lam-tap-design.md` |
| Ảnh bìa nổi bật: làm nổi chủ thể, bố cục sẵn | `docs/superpowers/specs/2027-01-02-anh-bia-noi-bat-design.md` |
| Chớp mắt, phản ứng trễ, luật của kênh, kéo ra để lộ, ánh sáng | `docs/superpowers/specs/2027-01-02-hinh-song-dong-design.md` |
| Việc chủ kênh bảo để lại sau (đừng tự làm) | `docs/de-lai-sau.md` |
| Vỏ app Windows, bộ cài | `docs/superpowers/specs/2026-12-25-desktop-app-design.md` |

**Tiến độ:** mốc 1 (style, nhân vật) đã có code, đang chờ chạy thử trên ComfyUI thật. Mốc 2 (kịch bản, storyboard, short) đã có code, tập đầu Bạch Đằng 938 đã có lời, cảnh và short chờ chủ kênh duyệt. Mốc 3 (giọng, dựng video) đã có code; chưa nghe giọng VieNeu thật, chưa chạy OmniVoice thật và chưa xuất với hình thật. App Windows (WinUI 3) và bộ cài đã có. Mốc 4-5: ghim cho AI, hoàn thiện tập đầu.

## Lệnh

```
npm test                       # toàn bộ; npm test -- tests/jobs.test.ts cho một file
npm run typecheck
npm run build
npm start                      # build + server, http://127.0.0.1:4310
npm run dev:fake               # ComfyUI giả ở cổng 8000
npm run test:app               # test phần C# (cần .NET SDK 10)
npm run app                    # đóng gói app vào .out/app; npm run app:smoke để chạy thử bản đó
npx tsx src/cli/main.ts <lệnh> # điều khiển tool; trên Windows dùng .\pup <lệnh>
```

Thử giao diện thì đặt biến `PAPER_PUPPET_DATA` tới thư mục tạm, đừng dùng `data/` thật của chủ kênh. Chủ kênh thường đang mở app ở cổng 4310: thử thì đặt thêm `PAPER_PUPPET_PORT`. Chạy vỏ mà không đóng gói: `dotnet build desktop/PaperPuppet -c Release -p:Platform=x64`, rồi mở file `.exe` với `PAPER_PUPPET_SERVER` trỏ tới repo và `PAPER_PUPPET_HOME` trỏ tới thư mục tạm.

## Cấu trúc

- `src/server/`: Fastify và toàn bộ logic. `services.ts` ghép các phần; `app.ts` chỉ có đường dẫn API.
- Tập phim: `episodes.ts`, `research.ts` (nguồn, sự kiện, góc kể), `script.ts` (ý, cách diễn, lời), `storyboard.ts` (cảnh), `storyReview.ts` (góp ý cho cả tập, chủ kênh chọn sửa điểm nào), `shorts.ts` (bản dọc cắt từ video dài), `profile.ts` (hồ sơ kênh; `host` là nhân vật cố định đại diện chủ kênh: lời kể do chính họ nói khi có mặt trong cảnh, xem `teller` trong `timeline.ts`), `auto.ts` (chế độ tự động: phần nào của ai, còn thiếu gì, báo cáo), `src/shared/rules.ts` là luật của kênh rút ra từ lời chủ kênh chê (nằm trong hồ sơ; `src/mcp/rules.ts` gắn luật vào kết quả của công cụ đúng bước, nên công cụ đọc mới của bước nào thì gọi `rulesFor` ở đó), `storyPrompt.ts` (lời nhờ ChatGPT, Gemini viết kịch bản để chủ kênh chép đi), `actor.ts` (nhận ra agent và lời chủ kênh), `episodeRoutes.ts` (API). Mỗi nhân vật có `manner` (cách nói); `src/shared/dialogue.ts` đếm dấu hiệu lời nghe như máy viết, chỉ nhắc chứ không chặn. Mỗi cách diễn có `acts` (ai làm gì, cảnh vật đổi ra sao), công cụ `propose_stagings` bắt buộc ghi; cảnh không diễn đúng thì `staging.ts` nhắc `promised`. Một người nhiều bản hình: `CastMember.of` là người gốc, lời và giọng luôn của người gốc; so người nói với người trong hình thì qua `personOf`, `standIn` ở `src/shared/cast.ts`, đừng so thẳng slug. `quotes.ts` mở trang nguồn và tìm câu trích (chặn địa chỉ trong máy và mạng nhà, giữ chỗ chặn này). `src/shared/staging.ts` là các lời nhắc dàn cảnh, không chặn; chủ kênh bắt được kiểu lỗi nào máy đếm được thì thêm vào đây, kèm test dựng lại đúng lỗi đó. `sceneReview.ts` là bảng rà từng cảnh (`scene-review.json`, không theo gói chia sẻ, không tính vào giờ sửa tập): app tự ghi agent đã xem khung nào (`saw...` gọi ở các đường dẫn xem hình), agent khai bằng `review_scenes`, và `mustBeDone` chặn **agent** duyệt cảnh, xuất video khi còn cảnh chưa rà; chủ kênh trên trang không bị chặn. Thêm công cụ xem hình mới thì gọi `saw...` ở đó. Cảnh có `settled` là chủ kênh đã đụng tới, bản mới phải chờ nhận; chưa có thì thay thẳng. Phác thảo một ý (`TimelineService.sketch`) dựng timeline tạm, không lưu. Chế độ tự động có mốc `until` (`src/shared/auto.ts`): bước mới gắn `AUTO` thì nói nó thuộc mốc nào. Trạng thái "đã cũ" được tính bằng cách so giá trị băm lúc duyệt với hiện tại, không lưu cờ.
- Giọng và video: `voice.ts` (bản thu, và `voices` là giọng AI của từng vai trong tập; vai chưa đặt thì theo `voiceOf` ở `src/shared/voice.ts`, rồi tới `narratorVoice` của kênh), `tts.ts` (hàng chờ đọc, gọi VieNeu hoặc OmniVoice theo tên giọng: `omni:<tên>` là OmniVoice, xem `isOmni`), `omniVoice.ts` (kho giọng mẫu ở `library/voices/`, gọi `assets/omnivoice/server.py`; công cụ ở `src/mcp/omniTools.ts`, trang là `src/web/voice/OmniVoices.tsx`), `voiceHost.ts` (bật và tắt bên đọc đã cài, mỗi bên một `VoiceEngine`, không tự tải model), `sounds.ts` (nhạc, tiếng động; bộ có sẵn ở `assets/sounds/`, tiếng động chỉ nhận CC0, nhạc nhận cả CC BY nếu có `credit`, đều phải do chủ kênh chọn; nhạc trong bộ này giữ dạng nén), `library.ts` (nền, đạo cụ), `timeline.ts` (dựng, chỉnh, hoàn tác), `frames.ts` (hình và giọng để vẽ một khung), `render.ts` + `renderWorker.ts` (MP4; chỉ xuất bản để đăng, xem thử là ở tab Dựng video, không thêm lại chỗ xuất nháp; bản nháp của app cũ còn `draft` để nhận ra mà xóa; hàng chờ chung của mọi tập, trang hiện ở mọi tab bằng `src/web/video/Exporting.tsx`), `moments.ts` (một phút giây đang có gì, kể cả trong file đã xuất: mỗi bản xuất lưu `marks`, `src/shared/moment.ts` đổi giờ cũ sang giờ mới; `src/shared/watch.ts` tìm chỗ hình đứng yên, người bỗng biến mất và hai cảnh không nối được với nhau; `src/shared/crowd.ts` tìm chỗ người đè lên đồ vật hay che mặt nhau, theo khung mà camera thấy), `notes.ts` (ghi chú chủ kênh đánh dấu trên video cho AI sửa, đi theo câu nhờ `marks`; trang là `src/web/video/Notes.tsx`), `changes.ts` (nhật ký AI sửa video và lấy lại bản trước đó; trang là `src/web/video/Changes.tsx`), `videoRoutes.ts` (API). Đăng video: `publish.ts` (tiêu đề, mô tả, hashtag, mẫu ảnh bìa; mỗi mẫu giữ bản chụp của cảnh nên không dính tới timeline), `publishRoutes.ts` (API), `saveTo.ts` (lưu ra thư mục chủ kênh chọn, không đè file), `src/shared/publish.ts` và `src/shared/cover.ts` (luật và cách vẽ chữ), `src/shared/coverLayout.ts` (bố cục sẵn, áp một lần), `coverLight.ts` (làm nổi: vẽ người và nền thành hai tờ nhờ `only` của `drawFrame`), trang là `src/web/video/Publish.tsx`, `Cover.tsx`, `SaveTo.tsx`. `Store` đóng dấu `seal` vào file lời, cảnh, giọng, timeline để nhận ra ai sửa thẳng file.
- Tab Tập phim: `studio.ts` gom số liệu cho thẻ của mọi tập (nhớ theo giờ sửa file; thẻ của tập hỏng vẫn hiện để xóa được), trang là `src/web/studio/` (`Details.tsx` là bảng Thông tin chi tiết, ghép từ API đăng video và danh sách bản xuất). Nhãn của tập (`mark.json`) là của chủ kênh: không gắn `AUTO`, không tính vào giờ sửa tập, không đi theo gói chia sẻ. Xóa tập: `trash.ts` dời cả thư mục sang `trash/<slug>` rồi mới xóa hẳn khi chủ kênh bảo; hai việc này không bao giờ gắn `AUTO`. `Store` từ chối mọi lần ghi vào tập đã xóa (nếu không, việc chạy nền sẽ dựng lại thư mục), và giữ chỗ tên trong Thùng rác: kiểm tra trùng tên thì dùng `store.episodeNames()`, đừng đọc thư mục `episodes/`. Việc nền mới nào ghi vào tập thì thêm `busyWith(slug)` và khai ở `trash.ts`. Tab mới thì thêm ở `TABS` của `shell.ts`, `PageMessage.cs` và `MainWindow.xaml.cs`, đúng một thứ tự.
- Bản sao lưu của tập: `copies.ts` chụp nguyên văn các tài liệu vào `copies/` của tập, `copyRoutes.ts` (API), phép so ở `src/shared/copies.ts`, `src/mcp/copyTools.ts`, trang là `src/web/studio/Copies.tsx`. `app.ts` tự chụp trước khi agent gọi POST vào `/api/episodes/:slug/...`; đường dẫn ghi vào tập mà nằm ngoài chỗ đó thì tự gọi `beforeAgent`. Thêm loại tài liệu mới của tập thì khai ở `COPY_PARTS`, `SCHEMAS` và `ROWS`. `Store.replace` chỉ dành cho việc lấy lại.
- Chia sẻ tập: `src/server/transfer/`. `names.ts` là nơi **duy nhất** liệt kê mọi chỗ một tập nhắc tới kho dùng chung (thêm trường nhắc tên người, đồ vật, tiếng, kiểu quay, cử chỉ thì thêm ở đây, nếu không gói sẽ thiếu món và đổi tên sót), `pack.ts` gom và gói, `format.ts` là file nào được nằm trong gói (thêm loại tài liệu mới của tập thì khai ở đây và ở `pack.ts`), `unpack.ts` kiểm tra gói lạ, `match.ts` so với kho (giống thì dùng lại, khác thì thêm bản "(2)"), `receive.ts` ghi vào kho và gỡ ra nếu hỏng, `host.ts` là server gửi, `fetch.ts` tải về, `tunnel.ts` và `tools.ts` lo Cloudflare và ngrok, `service.ts` ghép lại; `transferRoutes.ts` (API), `src/mcp/transferTools.ts`, trang là `src/web/script/Share.tsx`, `Receive.tsx`. Tập nhận về giữ `made` trong `episode.json` (nhân vật của kênh và nhịp đọc nơi làm ra nó): đọc hồ sơ cho một tập thì dùng `profiles.of(episode)`, đừng dùng `profiles.get`.
- App: `settings.ts` (cấu hình, nơi để dữ liệu), `backup.ts`, `agents.ts` (nối MCP với agent khác), `guides.ts` (đưa SKILL.md qua MCP), `updates.ts` (tìm và tải bản mới), `secret.ts` (mã hóa token GitHub), `settingsRoutes.ts` (API). Mã thoát 75, 76, 77 trong `main.ts` là lời nhắn cho vỏ.
- Bộ khung giấy: `src/shared/paper/` tạo SVG từ công thức (`person.ts`, `scene.ts`, `prop.ts`; món nằm ở `head.ts`, `body.ts`, `held.ts`, `things.ts`), `art.ts` lọc SVG do AI vẽ. `src/server/paper.ts` đổi sang PNG và tách nền, `grain.ts` rắc hạt giấy, `fill.ts` vẽ hết những thứ còn thiếu và đổi cả tập sang style khác (`previous` của nhân vật là bản cũ video còn dùng; đọc biểu cảm đã duyệt luôn qua `src/shared/takes.ts`). Thêm món mới: thêm vào đúng danh sách, kèm `words` để tìm theo mô tả; từ nào bỏ dấu dễ nhầm thì viết có dấu (`match.ts`). Món của tôi (món chủ kênh hoặc AI tự vẽ, duyệt rồi dùng chung danh sách): `own.ts` là loại món, khung vẽ và cách gộp vào danh sách, `src/server/parts.ts` lưu và đo, `src/web/paper/Pad.tsx` là bảng cắt giấy, `warp.ts` uốn áo tự vẽ theo dáng người. Công thức giữ kèm bản vẽ ở `own`, nên bỏ món khỏi kho không làm hỏng hình cũ. Quay mặt: `turn.ts` là các kiểu quay, `turned.ts` uốn người theo góc, `src/server/turns.ts` lưu kiểu tự tạo và vẽ hình quay khi video cần (cất ở `turned/` của nhân vật; đổi cách uốn thì tăng `ENGINE`). Quay riêng cái đầu: mục có `head` trong `faces`, `headsFor` ở `timeline.ts` tự đặt theo người đang nói (khối có `attends`), `drawPuppet` ở `src/shared/puppet.ts` dán đầu của hướng kia lên cổ. Quay lưng: `behind.ts` vẽ người từ phía sau, là kiểu quay `quay-lung`; thêm áo hay món đeo lệch bên thì xem nó có cần khai trong `AROUND`, `LOOSE`. Khớp tay: `gesture.ts` là các cử chỉ và cách tính góc tay, `src/shared/puppet.ts` ráp con rối từ các mảnh, `src/server/gestures.ts` lưu cử chỉ tự tạo và vẽ tờ mảnh khi video cần (cất ở `puppet/` của nhân vật; đổi cách cắt mảnh thì tăng `RIG`); đồ cầm tay uốn theo độ mềm ở `FLEX` trong `held.ts`, thêm món dài thì khai ở đó, `src/web/paper/Gestures.tsx` là chỗ kéo khớp. Khớp chân: `legs.ts` cắt chân, `stance.ts` là các dáng và bước chân; chỉ người nào cần tới chân mới dùng tờ mảnh có chân (`needsLegs` trong `layout.ts`; đổi cách cắt chân thì tăng `LEGS`). Lửa: mọi ngọn lửa vẽ qua `flame()` trong `things.ts` được đánh dấu, `flame.ts` đổi dáng và chọn tờ theo giây, tờ thêm cất cùng `sheets/` và ở `fire/` (đổi cách vẽ thì tăng `ENGINE`, `FIRE`). Chân ngựa: `gait.ts` ráp con vật từ các mảnh trong `GAITS` (`things.ts`), `src/server/backdrops.ts` vẽ và cất ở `gait/` (đổi cách cắt thì tăng `GAIT`). Đừng dùng `shadowBlur` của canvas khi vẽ từng khung: ở Full HD mất nửa giây một người.
- `src/server/comfy/`: gọi ComfyUI, điền tham số vào `workflows/*.api.json` theo `workflows/manifest.json`.
- `src/shared/`: schema Zod dùng chung cho server và web. `draw.ts` vẽ một khung hình, `fx.ts` là danh sách hiệu ứng cắt giấy và `drawFx.ts`, `drawPast.ts` (hồi tưởng) vẽ chúng bằng các hàm ở `cut.ts`, `mix.ts` xếp tiếng: trang xem thử và bản xuất dùng chung, nên đừng viết cách vẽ riêng cho bên nào.
- Hình sống động: `alive.ts` (chớp mắt, thở, lấy đà khi dừng, phản ứng trễ `reactions` do `arrange` tính từ `reacts` của cảnh), `light.ts` (ánh sáng theo `recipe` của nền, bóng dưới chân, lớp sương giữa tờ xa và gần). Chỉ chạy khi timeline có `lively`; bản dựng cũ không có nên giữ nguyên từng pixel, và ảnh bìa bỏ cờ này. Thêm chuyển động hay lớp vẽ mới thì cũng đặt sau cờ đó. `lo-ra` (kéo ra để lộ) và `lia-sang` (lia từ khung trước sang) là `move` của một chỗ `cuts`, tính ở `camera.ts`; `moveProblem` trong `shot.ts` nói chỗ nào không đặt được.
- Cỡ và camera: `src/shared/size.ts` đoán chiều cao so với người lớn (bảng ở `paper/sizes.ts`), `shot.ts` là danh sách cỡ cảnh và cách di chuyển, `layout.ts` là chỗ đứng trong tọa độ của toàn cảnh (người lớn cao 0,5), `camera.ts` tính khung nhìn và đường chạy (`from` là vào, `path` là đi tiếp) ở giây `t`, `cuts` của cảnh là chỗ đổi khung theo câu, dựng ra các khối camera (`part` là giữa câu; `src/server/autoCuts.ts` tự cắt lời kể dài, id có `tu-cat`), `facingAt` trong `layout.ts` là hướng của người ở giây `t`; `drawScene` mới áp camera. Cảnh có `framed` là theo cách này; không có là cảnh dựng từ bản cũ, vẽ như trước cho tới khi dựng lại (`reframe` trong `src/server/timeline.ts` đổi số liệu của hình đã kéo tay). `src/server/backdrops.ts` vẽ lại nền giấy thành tờ xa, gần (cất ở `sheets/`; đổi cách tách thì tăng `ENGINE`).
- Ở trên đồ vật: `src/shared/seats.ts` là bảng chỗ ngồi theo tên đồ vật (`rim` là thành che phía trước), khối người có `on`, đồ vật đi theo người. Đánh nhau: `fight.ts`, một đòn là một khối `fx` và mọi chuyển động tính ra từ nó. Đồ vật tự chuyển động (cầm lấy và trao tay, mọc lên, nhảy ra, gãy, nhổ, rơi, bay, ngựa chồm, phun lửa): `acts.ts`, cũng là khối `fx`; món đang trong tay ai thì `topLayer` vẽ nó trước người đó. Cảnh cuối của video dài phải có `khep-man`, thiếu thì `check_render` nhắc. SKILL.md dài quá một trang (`LIMIT` trong `pages.ts`) thì agent chỉ đọc nửa đầu, nên thêm chỗ này phải gọt chỗ khác. Tiếng chân (`isSteps` trong `sound.ts`) dừng khi người dừng nhờ `anchor.steps`. Nhạc nền: `music.ts`, đoạn nhạc gắn theo cảnh. Đè nhau: `FrameService.tidy` dời theo `crowd.ts` sau khi dựng, ghi ở `nudge` chứ không khóa. Một lần sửa nhiều cảnh: `src/server/many.ts`. Đạo cụ khung dọc: `tallProp` trong `layout.ts`. `posing`, `fighting`, `shoulder` trên khối là do `arrange` trong `timeline.ts` tính, đừng sửa tay.
- `src/web/`: trang duyệt (React). `video/edits.ts` là các phép chỉnh timeline, thuần và có test. `theme.css` giữ mọi màu, `motion.css` giữ mọi chuyển động, `shell.ts` là tin nhắn giữa trang và vỏ. `Loading.tsx` là dấu đang tải (`Loading`) và hình server vẽ lúc cần (`SlowImage`): chỗ nào đợi dữ liệu thì hiện nó, đừng trả về `null`, và thêm vào `tests/loading.test.ts`. `src/cli/`: lệnh `pup`. `src/mcp/`: MCP server cho Codex, opencode, Strata; `pages.ts` tự chia trang kết quả dài của mọi công cụ đọc; `ownerTools.ts` là các việc làm thay chủ kênh, `prompts.ts` là các lệnh gọi sẵn (kèm SKILL.md của từng phần).
- `desktop/`: `PaperPuppet/` là vỏ WinUI 3 (cửa sổ, cột trái, WebView2, thông báo, icon dưới khay ở `Tray.cs`), `Core/` là phần không dính giao diện và có test (`ServerHost` bật và dừng server), `installer.iss` là bộ cài. `scripts/pack.mjs` đóng gói, `.github/workflows/` kiểm tra và phát hành.
- `tests/kit.ts`: dựng cả hệ thống thật trên thư mục tạm, chỉ giả ComfyUI (`tests/fakeComfy.ts`).

## Luật không được phá

1. **Chỉ server ghi vào `data/`.** CLI, MCP và web đều đi qua API. Không sửa file trong `data/` bằng tay.
2. **Chủ kênh quyết, agent làm thay khi được bảo.** Chọn, sửa, duyệt là việc của chủ kênh; đường dẫn đó gắn `OWNER_ONLY`. Agent chỉ làm qua công cụ MCP có `ownerSaid`, khi chủ kênh đã bảo đúng việc đó, và chép nguyên văn câu họ nói. Không bịa câu, không suy từ im lặng, không gọi thẳng API. Phần chủ kênh chưa chọn thì hỏi. Mỗi lần làm thay được ghi vào `data/owner-actions.json`. Ngoại lệ duy nhất là chế độ tự động: chủ kênh bật cho **từng tập**, khi đó agent làm các bước của riêng tập đó không cần `ownerSaid` (đường dẫn gắn `AUTO(...)`), và `src/server/auto.ts` chặn mọi chỗ đè lên phần chủ kênh đã làm. Đừng gắn `AUTO` cho hồ sơ kênh, style, cài đặt hay việc xóa. CLI không có các việc này. **Tập đã có video** thì agent phải hỏi trước khi sửa và gửi câu cho phép trong `asked`; đường dẫn nào làm đổi video thì khai `video` trong `config` để `changes.ts` chặn và ghi lại.
3. **Không ghi đè việc của chủ kênh.** Tài liệu JSON có `rev`: thao tác của người gửi kèm `rev` và nhận 409 nếu cũ; thao tác của hệ thống dùng `mutate()` để đọc lại rồi thử lại.
4. **Không ghi đè hay xóa hình.** Vẽ lại là thêm hình mới. Style đã khóa thì chỉ tạo phiên bản mới.
5. **Thân nhân vật giống từng pixel giữa các biểu cảm.** Chỉ vùng trong khung mặt được thay. Màu `#FF00FF` dành riêng cho nền.
6. Server chỉ nghe ở `127.0.0.1` và chặn Host/Origin lạ. Không nới lỏng. Ngoại lệ duy nhất là `transfer/host.ts`: một server riêng, chỉ chạy khi chủ kênh đang chia sẻ, chỉ có hai đường đọc nằm sau mã ngẫu nhiên. Đừng thêm đường nào vào đó, và đừng để nó chạm tới `data/` hay API.
7. Không dùng node hoặc model chỉ chạy CUDA: máy vẽ là Intel Arc B580 12 GB, chạy XPU.
8. Kiểm tra giấy phép thương mại của mọi model. OmniVoice là CC-BY-NC, không dùng cho video kiếm tiền: VieNeu luôn là mặc định, bản đọc bằng OmniVoice mang `nonCommercial`, và agent chỉ đặt giọng này khi có `ownerSaid`, kể cả ở tập tự động.
9. Không tải model hay cài node khi chủ kênh chưa đồng ý.
10. **MCP làm được mọi việc của tool.** Xem mục dưới.
11. **Mọi chức năng nằm trong trang và server, không nằm trong vỏ.** Vỏ chỉ lo việc của cửa sổ, để bản trình duyệt và MCP luôn có đủ.
12. **Không tự phát hành.** Đẩy tag `v*` là phát hành bộ cài: chỉ làm khi chủ kênh bảo. Lời ghi trong tag (`git tag -a`) là phần "Có gì mới" app hiện cho người dùng, nên viết cho người dùng đọc. Trước khi gắn tag thì `npm run app` rồi `npm run app:smoke`: bài này đóng vai agent đi hết đường từ chủ đề tới MP4, nên luật mới chặn agent thì phải sửa cả `scripts/smoke.mjs`. Thử bộ cài mà không phát hành: `gh workflow run release.yml --ref <nhánh>`.

## Tạo hay sửa skill thì rà lại toàn bộ bộ skill

Các skill trong `.claude/skills/paper-puppet-*` dựa vào nhau, nên sửa một cái mà không đọc những cái còn lại là để lại chỗ chọi nhau hoặc chỗ không ai trỏ tới. Mỗi lần thêm, sửa, bỏ một skill, hay đổi một chức năng mà skill có nhắc tới, làm **đủ** các bước này trong cùng một lần sửa:

1. **Đọc hết mọi SKILL.md**, từ đầu tới cuối, không chỉ cái sắp sửa.
2. Tìm và sửa: chỗ hai skill nói ngược nhau; chỗ dạy trùng nhau (giữ một nơi, nơi kia trỏ tới); tên hiệu ứng, cử chỉ, công cụ, số liệu không còn đúng với code; việc đáng có mà không skill nào dạy.
3. Ghi chú của chủ kênh trên video (`get_video_notes`) lặp lại cùng một kiểu thì sửa vào skill, để tập sau không mắc lại.
4. Mỗi skill dài không quá một trang của `read_guide` (`LIMIT` trong `pages.ts`, tính cả phần đầu mà `guides.ts` thêm vào; `tests/skills.test.ts` kiểm việc này). Thêm vào thì phải gọt chỗ khác.
5. Skill mới thì khai ở `guides.ts`, `read_guide` trong `settingsTools.ts`, `prompts.ts`, bảng ở đầu file này, mục "Bắt đầu" của skill `paper-puppet-auto`, và cho các skill liên quan trỏ tới nó đúng ở bước cần dùng.
6. Báo cho chủ kênh: đã đọc những skill nào, sửa gì ở từng cái, cái nào để nguyên.

## MCP đi song song với tool

Người dùng MCP phải điều khiển được toàn bộ tool như đang ngồi trước trang duyệt. Thêm hay đổi chức năng nào thì làm MCP của nó **trong cùng một commit**:

1. Đường dẫn API mới thì có công cụ MCP gọi tới nó: việc của agent ở `server.ts` hoặc `episodeTools.ts`, việc của chủ kênh ở `ownerTools.ts` (dùng `owner(...)`, tự có `rev` và `ownerSaid`).
2. Gọi công cụ đó trong `tests/mcpOwner.test.ts`. Test này đối chiếu với mọi đường dẫn `/api/` và báo đỏ nếu còn thiếu. Không bỏ qua hay loại trừ đường dẫn nào để test xanh.
3. Việc chỉ có trên trang (kéo thả, xem thử, thu giọng) cũng cần đường tương đương: nhận số liệu hoặc file, và trả về thứ agent xem được, như hình chụp khung.
4. Công cụ chỉ đọc đánh dấu `readOnlyHint`. Kết quả gọn, không trả dữ liệu nội bộ. Cập nhật phần hướng dẫn trong `server.ts` khi quy trình đổi.

## Viết code

- Test trước: viết test, thấy nó thất bại đúng lý do, rồi mới viết code. Sửa lỗi cũng bắt đầu bằng một test tái hiện lỗi.
- Test chạy code thật. Chỉ giả ComfyUI, vì máy viết code không có.
- Tên trong code bằng tiếng Anh. Chữ hiện cho người dùng và thông báo lỗi bằng tiếng Việt, nói rõ phải làm gì tiếp.
- Lỗi do người dùng ném `InvalidError` (400), không tìm thấy ném `NotFoundError` (404).
- Màu chỉ viết trong `theme.css`, cho cả sáng và tối. Chuyển động chỉ dùng `transform` và `opacity`, và tắt được.
- Trước khi báo xong: `npm test`, `npm run typecheck`, `npm run build` đều đạt. Sửa giao diện thì mở trình duyệt xem thật.
- Chưa chạy với ComfyUI thật thì nói rõ là chưa, đừng nói là đã hoạt động.

## Dễ vấp trên Windows

- Chạy test qua `npm test`, không gọi thẳng `vitest`: ổ `d:` viết thường làm vitest bị nạp hai lần.
- Windows không cho thay file đang được đọc, nên `Store` xếp hàng cả đọc lẫn ghi. Đọc JSON trong `data/` luôn qua `Store`.
- Tên người dùng Windows có thể có dấu cách và dấu tiếng Việt: luôn truyền đường dẫn dạng mảng tham số, đừng ghép chuỗi lệnh.
- Câu `Paper Puppet đang chạy tại <địa chỉ>` trong `main.ts` là tín hiệu để vỏ biết server đã sẵn sàng. Đổi câu này thì đổi cả `ServerHost.cs`.
- Bộ cài Inno Setup truyền RedirectionGuard cho app nó mở lên: app và mọi tiến trình con không đi qua được junction, nên không bật được Python cài bằng uv. `desktop/Core/Guard.cs` tự mở lại app qua Explorer để thoát khóa này; đừng bỏ.
- MCP dùng stdout làm kênh truyền: không `console.log` trong `src/mcp/`.

## Git

- Repo: https://github.com/ngocanh0202/Paper-Puppet (riêng tư). Luôn commit và push bằng tài khoản **`ngocanh0202`**, với địa chỉ noreply của GitHub, đặt trong cấu hình git của riêng repo. Máy có thể đang đăng nhập tài khoản khác: kiểm tra `gh auth status` trước khi push.
- Không commit `data/`, `config.local.json`, khóa hay mật khẩu.
- Máy viết code và máy chạy ComfyUI là hai máy khác nhau, trao đổi qua repo này. `pup share` ghi kết quả vào `results/` để máy kia xem.
