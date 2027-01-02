---
name: paper-puppet-video
description: Dùng khi chủ kênh muốn dựng hoặc chỉnh timeline, thêm nhạc và tiếng động, xem thử, hay xuất MP4 video dài và short.
---

# Giọng và dựng video của Paper Puppet

Dùng công cụ MCP `paper-puppet` nếu có. Không có thì lệnh `npx tsx src/cli/main.ts` (viết tắt `pup`) làm được phần đọc giọng và xuất; phần chỉnh timeline chỉ có ở MCP và trên trang. Server phải đang chạy (`npm start`). Trang: http://127.0.0.1:4310, bước **5. Giọng** của tab Kịch bản và tab **Dựng video**.

Bạn dựng nháp và chỉnh. Chọn bản thu, đè lên chỗ chủ kênh đã tự chỉnh, hoàn tác và quyết định xuất video là việc của chủ kênh; chỉ làm thay khi họ đã bảo, kèm `ownerSaid` nguyên văn. Tập đang bật chế độ tự động thì theo `read_guide auto` (skill `paper-puppet-auto`): bạn tự chọn, tự duyệt.

## Hỏi trước khi sửa
Tập **đã dựng video** là việc chủ kênh đang giữ. Trước khi đổi bất cứ thứ gì trong đó (dựng lại, sửa khối, nhạc, giọng, cỡ nhân vật hay đạo cụ có mặt trong đó):
1. Nói sẽ sửa cảnh nào, đổi gì, vì sao. ✋ Chờ trả lời.
2. Họ đồng ý thì chép nguyên văn câu đó vào `asked` của công cụ. Một câu đồng ý chỉ dùng cho đúng việc đã nói. Không bịa câu, không coi im lặng là đồng ý. Họ vừa bảo thẳng "sửa cảnh 12 đi" thì câu đó là `asked`.
3. Sửa xong nói lại đã đổi gì. App ghi mọi lần ở mục **AI đã sửa** (`list_video_changes`); chủ kênh lấy lại bản trước đó bằng một nút, hoặc bảo bạn làm thay (`restore_video`).

**Tập dựng từ bản app cũ không tự có hình sống động** (chớp mắt, thở, bóng, ánh sáng), để video cũ giữ nguyên hình. Chủ kênh muốn thì hỏi rồi `set_lively`: cả video đổi hình, hoàn tác được.

Tập đang bật chế độ tự động thì không phải hỏi từng lần, nhưng vẫn được ghi lại. Dựng lần đầu, khi chưa có video, cũng không cần hỏi. **Không bao giờ sửa thẳng file trong `data/`**: app nhận ra và báo cho chủ kênh, mà không giữ được bản trước đó để lấy lại.

## 1. Giọng
1. `get_voice` với `missingOnly: true`: câu nào chưa có giọng hoặc giọng đã cũ.
2. Chủ kênh tự thu thì mời họ mở bước 5.
3. Đọc bằng giọng AI thì làm theo skill `paper-puppet-voice` (`read_guide voice`): bật giọng, chọn giọng cho từng vai bằng `set_cast_voices`, `speak_lines`, soát câu đáng ngờ.

Chỉ dùng giọng của chủ kênh hoặc giọng được phép. Giọng OmniVoice (tên bắt đầu bằng `omni:`) không dùng cho video kiếm tiền. Bản thu của chủ kênh luôn được ưu tiên.

## 2. Dựng nháp
`build_timeline`. Gọi lại được bất cứ lúc nào, chỗ đã chỉnh vẫn giữ. `unplaced` lớn hơn 0: có câu chưa nằm trong cảnh nào, quay lại skill `paper-puppet-script`. `overlaps`: sửa trước khi đi tiếp.

## 3. Đổi chỉ dẫn bằng chữ thành chuyển động
Bản nháp đã có sẵn: người mới vào cảnh thì trượt vào, người đang nói thì nhún, người và đạo cụ đúng cỡ thật (`size` trong kho), camera theo `shot` của cảnh, ai có `go` thì đi. Chỉ chỉnh cảnh mà `action` hoặc `motion` trong storyboard nói khác.

| Storyboard viết | Đặt |
|---|---|
| đổi khung giữa cảnh, cắt sang mặt người nghe | `cuts` của cảnh, ghi lúc chia cảnh; dựng ra khối `camera` đi theo câu. Giữa câu thì `part` (0,5 là nửa câu). Lời kể từ 4,5 giây mà cảnh đứng yên thì app tự cắt; đặt chỗ cắt của mình vào cảnh thì app thôi |
| cùng một thứ sai ở nhiều cảnh | `edit_timeline` với `many`: `{"track": "prop", "ref": "Cây thị", "set": {"place": {"x": 0.12}}}`, ghi mỗi số cần đổi, `sceneIds` để giới hạn |
| người, đạo cụ đè nhau | lúc dựng app tự dời khối chưa ai chỉnh; vẽ hình sau đó hoặc `check_render` còn báo thì `tidy_timeline` |
| riêng cái đầu quay | tự quay theo người đang nói; đặt khác bằng `heads` lúc chia cảnh, hoặc `faces` có `head: true` trên khối `actor` |
| toát mồ hôi, tối sầm mặt, xì khói, băng gạc | `fx` `mo-hoi`, `toi-mat`, `xi-khoi`, `bang-gac`, `who` là người đó, ở khung `can` |
| trượt vào từ trái, phải, trồi lên | `slide-left`, `slide-right`, `slide-up`, `duration` 0.3-0.5, `start` đúng lúc cần vào |
| rung, run, giật mình | `shake`, 0.4-1 giây, ngay tại chữ gây giật mình; đừng rung cả cảnh |
| lắc lư, say, đu đưa | `tilt` |
| nghiêng người, ghé tai, ngó sang, né | `lean-left`, `lean-right` (theo người xem), `duration` 1-2 là ngả ra rồi đứng lại, 0 là giữ tới hết khối |
| quay sang, ngoảnh lại, quay phắt | `spin`, `duration` 0.2-0.4, `start` đúng chữ gây giật mình; từ đó người ấy nhìn phía ngược lại tới hết khối. Chỉ đổi hướng cả khối thì đặt `turn` (id ở `list_turns`, `thang` là nhìn thẳng) và `face` (`trai`, `phai`) |
| quay lưng, quay lại, đổi hướng nhiều lần | cả khối thì `turn: "quay-lung"`. Giữa chừng thì `faces`: `[{start, turn, face}]`, mỗi dòng là từ giây nào nhìn sang đâu; gửi lên là thay cả danh sách |
| chạy vào từ ngoài khung | `from` của khối nhân vật: `{x, start: 0, duration}`; `x` -0.25 là ngoài bên trái, 1.25 là ngoài bên phải. Tốt nhất là ghi `enter`, `run` từ lúc chia cảnh, app tự tính cả lúc quay người |
| vẫy, chỉ tay, chém, vuốt râu, vỗ trán... | thêm vào `gestures` của khối nhân vật: `{id, start, duration}`, id ở `list_gestures`, `start` đúng chữ cần nhấn, `duration` 0 là theo độ dài vốn có. Giữ lại các cử chỉ `noi` đang có, vì gửi lên là thay cả danh sách |
| zoom vào | đừng để hình từ từ phóng to (`day-vao`, `zoom-in`, `to` có `scale` lớn hơn): đổi `size` sang cỡ gần hơn, `move: "yen"`, hoặc thêm khối `camera` để cắt sang cỡ gần hơn giữa cảnh |
| lùi ra, lia, cận cảnh | sửa `shot` của khối `camera`: `{size, move}`, `who` là người được nhìn. Tốt nhất là ghi từ lúc chia cảnh |
| lia từ người sang thứ họ chỉ | `cuts` của cảnh có `move: "lia-sang"`, sửa bằng `edit_scenes` rồi `build_timeline`; cách chọn ở skill `paper-puppet-director` |
| đổi cỡ cảnh giữa chừng | thêm khối `{track: "camera", set: {start, duration, shot, who}}`; khối bắt đầu sau thì thắng |
| đi tới, bỏ chạy, ra khỏi khung | `path` của khối nhân vật: `{x, start, duration}`; `x` 0-1 là trong khung, 1.25 là ra khỏi bên phải |
| ngồi, quỳ, nằm, ngã, bò, xuống tấn, đá | `poses` của khối nhân vật: `[{start, pose}]`, mỗi dòng là từ giây nào ở dáng nào; gửi lên là thay cả danh sách. Đi và chạy thì chân tự bước |
| cưỡi ngựa, nằm nôi, ngồi thuyền | `on: {prop: "<tên đạo cụ trong cảnh>"}` ở khối nhân vật; đồ vật đi theo người. Ngồi lệch thì chỉnh `x`, `y`; `prop: ""` là thôi. Nằm nôi: dáng `ngoi`, `rotate: -35`, `face: "phai"`, `on` có `x: 0.08, y: 0.62`; dáng `nam` thì người vắt ngang lên thành nôi. Đừng đặt người đứng sau đồ vật để giả cưỡi |
| đánh, chém trúng, húc, quét ngã | khối `fx` `don-chem`, `don-dam`, `don-do`, `don-huc`, `don-quet` với `who`, `foe`, `fall`. Trúng ở giây 0.8 của khối (`don-huc` 1.1). Tiếng va, rung, văng ra tự có, đừng thêm. Người ngã nằm tới hết cảnh, nên để `tail` khoảng 1 giây |
| cầm, nhặt, đưa cho nhau | khối `fx` `cam-lay`, `who` là người, `foe` là đạo cụ; tay tự đưa ra, món đồ đi theo người. Người nhận thêm một khối `cam-lay` cùng món. Chọn lúc nào thì xem skill `paper-puppet-interaction` |
| gãy, nhổ lên, rơi ra, mọc lên, nhảy ra, bay lên trời | khối `fx` `gay-doi`, `nho-len`, `roi-xuong`, `moc-len`, `nhay-ra`, `bay-len`; `who`, `foe` là người hay đạo cụ nào thì xem bảng ở skill `paper-puppet-director`. Đừng giả bằng `slide-up`, `fade-out` |
| nước tóe ra | khối `fx` `nuoc-ban`, `who` là thứ bị nước đập vào, `start` đúng lúc chạm (giọt nước: cuối khối `roi-xuong`); lệch thì chỉnh `place` |
| ngựa chồm lên, phun lửa | khối `fx` `chom-len`, `phun-lua`, `who` là con vật. Chồm trước khoảng 0,6 giây rồi phun, hai khối hết cùng lúc |
| nhảy cẫng lên vì sợ, vì mừng | hiệu ứng `nhay-cang` ở khối nhân vật, 1-1,5 giây; chạy ra nấp sau lưng ai thì thêm `path` tới phía sau người đó và `layer` thấp hơn họ |
| nấp sau bụi tre, tảng đá | đạo cụ có `layer` cao hơn người (người giữa khoảng 10-20, đặt đạo cụ 30), người dáng `quy` cùng `x` |
| hết phim | khối `fx` `khep-man` bắt đầu ngay sau câu cuối, `duration` 0, `tail` 2-2,5 giây. `check_render` nhắc nếu thiếu |
| lửa cháy | lửa trong nền và đạo cụ của bộ khung (`lua-trai`, `noi-lau`, `gia-nen`) tự bập bùng. Lửa tự vẽ bằng `svg` thì thêm hiệu ứng `bap-bung`, `duration` 0 |
| chớp mắt | tập có `lively` thì người tự chớp, tự thở. Muốn chớp đúng một chữ thì `chop-mat` ở khối nhân vật: `duration` 0.3 là một cái, 1 giây là chớp mấy cái liền. Đừng làm mí mắt bằng đạo cụ, nó sẽ lệch khi người nhúc nhích |
| mặc áo, đội mũ | khối `fx` `mac-vao` (`who` là người, `foe` là đạo cụ áo); đúng giây khối hết thì cắt khối người, nửa sau đổi sang nhân vật đã mặc |
| chọc em bé, ú òa | cử chỉ `u-oa` |
| ngựa chạy | cho người cưỡi `on` con ngựa và có `path` hay `from`: chân ngựa tự bước. Muốn người luôn ở giữa màn hình thì camera `theo` |
| hiện dần, biến mất | `fade-in`, `fade-out` |
| đạo cụ xuất hiện giữa chừng | dời `start` của đạo cụ tới lúc câu nhắc tới nó |
| đổi sắc mặt ở câu chốt | cắt khối nhân vật làm hai, nửa sau đổi `expression` |

- Hiệu ứng cắt giấy (lật trang, mưa, dấu "!?"...) là khối riêng ở `track: "fx"`, `ref` là tên, `who` là người được nhấn. Cái đặt trong cảnh đã tự vào timeline. Cách chọn ở skill `paper-puppet-director`.
- Số trong `place` tính theo toàn cảnh: người lớn cao 0.5, chân ở 0.95. Camera phóng lên sau, nên đừng sửa `scale` để ra cận cảnh. Ai to nhỏ sai thì sửa `size` bằng `set_size` rồi `build_timeline`, cả tập đúng theo.
- `effects` ghi đè cả danh sách: đọc khối bằng `get_timeline` có `sceneId`, chép lại hiệu ứng muốn giữ rồi mới thêm.
- Câu chốt cần khoảng lặng: tăng `tail` của cảnh lên 0.6-1 giây. Hài hay hỏng vì cắt quá sớm.
- Mỗi lúc tối đa hai thứ chuyển động, trừ khi cả đám cùng phản ứng với một việc lớn.
- Trường nằm trong `locked` là chủ kênh đã chỉnh, đừng đụng tới. Cả lô bị từ chối thì bỏ khối đó ra rồi gửi lại.

## 4. Xem lại
**Chủ kênh nhờ rà cả video, chép lời thoại, tìm cảnh lỗi:** `read_video`, đọc hết các trang, rồi `view_motion` từng đoạn tối đa 60 giây. Họ đang xem file đã xuất thì thêm `renderId`: câu đã sửa có ghi "nay là". Không rõ file nào thì lấy video dài xong mới nhất và nói rõ mình đang xem file nào. `outdated` chỉ nghĩa là timeline đã đổi từ lúc xuất, vẫn rà được; lỗi tìm thấy thì so lại với timeline bây giờ xem còn không. Đừng dừng lại đòi gửi video.

**Chủ kênh nói một phút giây** ("khúc 1:48 nhanh quá"): `get_moment` với `at: 108` trước khi sửa. Họ xem file đã xuất thì đưa `renderId` của file đó (`list_renders`; không rõ file nào thì lấy bản xong mới nhất), vì timeline có thể đã đổi từ lúc xuất. `found` là `line` hay `same` thì đúng đoạn; `scene`, `guess`, `gone` thì đọc `note`, mở hình trong file bằng `view_frame` có `renderId` và nói lại câu đang đọc ở đó để chủ kênh xác nhận. Trong kết quả có `clipId` để đưa vào `edit_timeline`, và `wordsPerSecond`: giọng thường khoảng 4-5, trên 5,5 là nghe vội.

Rà hết hình: `view_scenes`, mỗi lần cắt khung một tấm, gọi tiếp tới khung cuối. Mỗi cảnh vừa chỉnh: `view_frame` ở đầu, giữa và cuối. Có người đi, cử chỉ hay camera chạy thì `view_motion` cả đoạn: một khung không cho thấy hình đang đứng yên hay đang động. Soi: người có che nhau không, chữ có đè mặt không, đạo cụ có bị che không, biểu cảm có hợp câu không, tay có chạm đúng món đồ không. Có short thì làm theo mục "Short" bên dưới.

Tiếng động của cảnh đã tự vào timeline đúng câu. Thêm nhạc và tiếng khác: `list_sounds`, `add_sound` kèm mô tả. Nhịp cắt, cỡ cảnh, khoảng lặng: skill `paper-puppet-director`. Chỉ dùng file được phép dùng cho video kiếm tiền, ghi đúng nguồn và giấy phép. Nhạc nền chạy qua nhiều cảnh thì `set_music` (tự lặp, tự nhỏ lại khi có người nói), đừng thêm khối `sound` dài. Chủ kênh sắp đăng thì đưa họ `get_credits`.

**Sửa theo ghi chú trên video.** Chủ kênh đánh dấu từng khoảng và viết ghi chú ở tab Dựng video. Khi họ bảo sửa theo ghi chú:
1. `get_video_notes`: mỗi ghi chú có khoảng giờ theo timeline bây giờ và mọi thứ đang có ở từng cảnh trong đó. Đọc hết trước khi sửa, vì hai ghi chú có thể đụng cùng một cảnh. Nhiều ghi chú cùng một kiểu ("không thấy...", "thêm animation") là lỗi của cả tập: kể ra những cảnh khác cũng bị và xin phép một lần để sửa cả loạt.
2. Sửa đúng điều ghi chú nói, đừng tiện tay đổi chỗ khác. Đổi lời, đổi giọng hay việc nào khác của chủ kênh thì vẫn theo luật `ownerSaid`: ghi chú là lời họ viết, nên chép nguyên văn ghi chú đó.
3. `replies` có sẵn nghĩa là lần trước họ chưa ưng: làm khác đi. Ghi chú mơ hồ thì hỏi, đừng đoán.
4. Một kiểu chê lặp lại, hoặc đúng cho mọi tập ("cận mặt quá"), thì đề nghị một câu luật ngắn rồi hỏi; họ đồng ý mới `add_channel_rule`. Từ đó công cụ tự nhắc ở `rules`, và luật thắng skill.
5. Xem lại bằng `view_motion`, rồi `answer_video_note` nói đã đổi gì. Không làm được cũng trả lời và nói vì sao. Chủ kênh bấm *Được rồi* hay *Chưa được*; đừng tự đóng ghi chú.

## Short: khung dọc là một màn hình khác
Người xem cầm điện thoại, lướt đi trong một, hai giây. App tự xếp lại khung dọc: lời ở dải **trên đầu người** (nút của Shorts che mép phải và đáy), chân ở 0,8; `trung` chỉ lấy người được nhìn và người đứng cạnh; `can` thì ai cũng to như nhau. Việc của bạn:
1. **Chọn đoạn theo hình, không chỉ theo lời:** 1-2 người, mặt đổi sắc rõ, có một việc nhìn thấy được. Đoạn bốn, năm người đứng xa thì nhường đoạn khác.
2. **Khung đầu:** có mặt người và có chữ ngay giây đầu, câu đầu đã là chuyện lạ. Mở bằng cảnh rộng, người bé xíu là hỏng: cho câu đầu của đoạn một chỗ `cuts` cỡ `can`.
3. **Camera:** cảnh nào có trong short thì dùng `trung`, `can`, đổi khung 2-4 giây một lần; `toan` nhiều nhất một lần để biết đang ở đâu. Sửa `cuts` là đổi cả video dài, nên hỏi trước khi tập đã dựng.
4. **Xem:** `view_scenes` rồi `view_motion` có `shortId`, hết mọi khung. Soi: mặt có to bằng một phần ba bề ngang không, lời có đè đầu ai không, người lùn cạnh người cao có còn đúng tỉ lệ không, đạo cụ cao có che chữ không. Chưa đẹp thì chỉnh `tall` của khối (`x`, `y`, `scale`), không đổi `place`.
5. **Khung cuối** là mặt người vừa thua hay vừa hố, dừng khoảng nửa giây rồi hết, đừng kéo thêm.
6. Short đăng rồi thì hỏi chủ kênh số "đã xem so với đã lướt qua" trong YouTube Studio: lướt nhiều là hỏng khung đầu, rớt giữa chừng là hỏng nhịp.

## 5. Xuất
0. Rà từng cảnh bằng skill `paper-puppet-continuity`, mục "Rà bắt buộc", tới khi `get_scene_review` với `stage: video` báo `left` bằng 0. Chưa xong thì `start_render` từ chối. Lách bằng cách khai cho có là đẩy việc tìm lỗi sang chủ kênh.
1. `check_render`. `blockers` là hình chưa duyệt, chặn xuất. `warnings` có ghi phút giây những chỗ hình đứng yên lâu, đối thoại giữ một khung quá 5 giây, người ở cảnh trước bỗng biến mất, đổi nền không có chuyển cảnh, đang nằm bỗng đứng, đạo cụ trùng với nền, người đè lên đồ vật hay che mặt nhau (có gợi ý `x` để dời), con vật trong nền quá to: xem từng chỗ bằng `view_motion`, sửa chỗ nào không cố ý.
2. ✋ Dừng. **Không có xuất nháp**: mời chủ kênh xem ngay trong tab **Dựng video**, nói rõ còn gì trong `warnings`. Sửa xong ghi chú cũng dừng ở đây, đừng tự xuất.
3. Họ bảo xuất thì `start_render` cho video dài (và từng short nếu họ muốn), xem `list_renders`. Video 12 phút mất khoảng 10-15 phút, chủ kênh vẫn dùng trang bình thường.
4. Họ bảo xóa các bản nháp cũ thì `remove_draft_renders`. `outdated: true` nghĩa là có gì đó đã đổi sau khi xuất: xuất lại trước khi họ đăng.
5. Họ muốn file nằm ở chỗ khác thì đưa thư mục đó vào `folder` của `start_render` (phải là thư mục có sẵn): app chép thêm một bản sang đó, xem `savedTo`. Không nói thì bỏ trống.
6. Ảnh bìa, tiêu đề, mô tả, hashtag: skill `paper-puppet-publish`.
