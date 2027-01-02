import { NARRATOR, type Profile, type Research, type Script } from '../shared/episode.ts'

interface Ask {
  topic: string
  /** Chủ kênh muốn thêm gì: phe và vai của nhân vật kênh, độ dài, kiểu chế... */
  wish?: string
  profile: Profile
  research?: Research
  /** Có thì nhờ viết lại cho hay hơn, thay vì viết từ đầu. */
  script?: Script | null
}

const bullets = (list: string[]) => list.map((x) => `- ${x}`).join('\n')

/** Lời nhờ đưa cho một AI bên ngoài (ChatGPT, Gemini...), không cần nối với app. */
export function storyPrompt({ topic, wish, profile, research, script }: Ask): string {
  const { host } = profile
  const wordsAMinute = Math.round(60 / (profile.secondsPerWord * 1.25) / 10) * 10
  const nameOf = (slug: string) => (slug === NARRATOR ? 'Người dẫn chuyện' : script?.cast.find((c) => c.slug === slug)?.name ?? slug)
  const old = (script?.beats ?? []).filter((b) => b.lines.length)
  const parts = [
    `Bạn là người tìm tư liệu kiêm biên kịch hài cho một kênh YouTube tiếng Việt. Video làm kiểu con rối cắt giấy, nằm ngang, dài từ 10 phút.
Hãy tìm hiểu kỹ rồi viết kịch bản cho truyện: "${topic.trim()}".${wish?.trim() ? `\n\nTôi muốn thêm: ${wish.trim()}` : ''}`,
    `# Kênh của tôi
Giọng kể: ${profile.voice}
Kiểu hài: ${profile.humor}
Điều phải tránh:
${bullets([...profile.avoid, ...(profile.rules ?? []).filter((r) => r.about === 'loi').map((r) => r.text)])}`,
    host && `# Nhân vật của kênh: ${host.name}
${host.personality}
Đây là vai phụ do kênh thêm vào cho vui, không có trong truyện gốc. Có một chuyện nhỏ riêng, có đầu có đuôi. Không giành công của nhân vật chính, và im lặng ở đoạn mất mát hay hào hùng. Nếu tôi chưa nói ${host.name} đứng phe nào, làm vai gì, hãy gợi ý 3 vai (có cả phe địch) rồi viết theo vai bạn thấy vui nhất.`,
    old.length > 0 && `# Kịch bản tôi đang có
Viết lại cho hay và vui hơn. Giữ những câu đang hay, nói rõ câu nào bạn đổi và vì sao.
${old.map((b, i) => `\n## Ý ${i + 1}: ${b.idea}\n${b.lines.map((l) => `${nameOf(l.speaker)}: ${l.text}`).join('\n')}`).join('\n')}`,
    research?.facts.length && `# Sự kiện tôi đã có
Kiểm tra lại, bổ sung chỗ thiếu:
${bullets(research.facts.map((f) => f.text + (f.disputed ? ' (còn tranh cãi)' : '')))}`,
    `# Bước 1. Tìm tư liệu
Dùng công cụ tìm kiếm trên mạng, mở từng trang ra đọc. Không ghi theo trí nhớ.
${bullets(profile.research)}
- Tìm đủ các bản kể khác nhau của truyện, và nói rõ chúng khác nhau chỗ nào.
- Trang không mở được thì không dùng. Không tìm ra thì ghi "không tìm ra". Tuyệt đối không bịa tên sách, đường link hay câu trích.
- Nếu bạn không tìm kiếm trên mạng được, nói ngay ở dòng đầu và ghi "cần kiểm tra" sau mọi sự kiện.`,
    `# Bước 2. Chọn cách kể
Đưa 3 góc kể khác nhau thật sự: khác người kể, khác câu hỏi, hoặc khác mâu thuẫn. Mỗi góc có tên, một câu mở gây tò mò và tóm tắt 2-3 câu. Rồi chọn góc hay nhất để viết tiếp, nói vì sao.`,
    `# Bước 3. Viết lời thoại
- Ít nhất ${wordsAMinute * 10} chữ lời đọc (khoảng 10 phút), chia thành 8-15 ý. Viết đủ, đừng tóm tắt, đừng ghi "vân vân". Dài quá một lần trả lời thì dừng ở cuối một ý và chờ tôi nhắn "tiếp".
- 15 giây đầu phải có chuyện lạ, một người gặp rắc rối, hoặc một câu hỏi. Đừng mở bằng lời chào hay năm sinh.
- Trước lời của mỗi ý, ghi một dòng "Việc thấy được": ai làm gì bằng tay chân, và vì thế đồ vật hay cảnh vật đổi khác ra sao (núi mọc lên, nước dâng, bát vỡ). Lời bám vào việc đó, đừng để mấy người chỉ đứng nói.
- Diễn chứ đừng thuật: ít nhất 80% là nhân vật nói qua lại. Người dẫn chuyện không bình luận sau đối thoại.
- Mỗi ý là một rắc rối cụ thể. Mọi người trong cảnh coi nó là nghiêm túc và cãi nhau về nó từ 8 lượt trở lên. Tình huống vui nhất là có người đang giấu một điều và nó sắp lộ; càng chữa càng hỏng.
- Người ta ít trả lời thẳng: hỏi lại, lảng đi, hiểu nhầm, nói dối, ngắt lời. Câu sau bám vào chữ của câu trước. Câu một chữ xen với câu hơn 15 chữ.
- Mỗi người một cách nói, che tên đi vẫn đoán được ai. Đừng để ai cũng dí dỏm, đừng viết cứ hai câu là một câu chốt.
- Tránh giọng máy: "không phải X mà là Y", câu cụt bắt đầu bằng "Và...", ba vế đều nhau, câu triết lý để kết. Không chép câu đùa của kênh khác.
- Cứ 20-30 giây chuyện phải đổi: thêm người vào, lộ ra một điều, cách chữa cháy vừa hỏng.
- Viết xong đọc to từng ý. Câu nào ngoài đời không ai nói thế thì viết lại.
- Câu nào nhắc tới "bản khác", "sách chép khác" thì nói luôn khác ở chỗ nào.`,
    `# Bước 4. Chế cho vui
- Được bịa thoải mái: tình huống đời thường, lời cãi nhau, suy nghĩ của nhân vật phụ, so sánh với chuyện ngày nay.
- Không được đổi: ai thắng, vì sao thắng, công của ai, và sự kính trọng với người anh hùng.
- Mọi câu bịa thêm phải ghi [chế] ở cuối câu, để tôi phân biệt với sự thật.`,
    `# Trả lời theo đúng mẫu này, bằng tiếng Việt
## 1. Nguồn
[N1] Tên trang hoặc sách, đường link đầy đủ
## 2. Sự kiện
[S1] Sự kiện. Nguồn: N1. Trích nguyên văn: "..." (thêm "còn tranh cãi" nếu các nguồn nói khác nhau)
## 3. Ba góc kể và góc được chọn
## 4. Nhân vật
Tên: ngoại hình, quần áo, tính cách. Cách nói: xưng hô, thói quen khi nói, điều đang giấu
## 5. Kịch bản
### Ý 1. Tên ý (dựa trên S1, S3)
Bối cảnh: ở đâu, lúc nào, ai có mặt, đồ vật cần có
Người dẫn chuyện: ...
Tên nhân vật (vẻ mặt, hành động): ... [chế]
## 6. Tự kiểm tra
Ba chỗ bạn thấy hay nhất, ba chỗ còn yếu, và những điều tôi nên tự kiểm tra lại.`,
  ]
  return parts.filter(Boolean).join('\n\n')
}
