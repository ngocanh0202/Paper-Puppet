import { NARRATOR, MAX_NARRATED, type CastMember, type Line, type Staging } from './episode.ts'

/** Dưới mức này thì đếm chưa nói lên điều gì. */
const ENOUGH = 8
/** Câu thoại ngắn hơn mức này, tính trung bình, là đang cụt. */
const CHOPPY_WORDS = 7
/** Một ý cần ít nhất một câu thoại dài cỡ này để nghe có nhịp dài ngắn. */
const LONG_WORDS = 12
/** Một màn cãi qua cãi lại cần ít nhất bấy nhiêu câu liền nhau. */
const TALK_LINES = 8
const QUIP_WORDS = 7
/** Phần câu hỏi được đáp ngay bằng một câu chốt cụt. */
const QUIP_SHARE = 0.6
const MANNER_LINES = 5
/** Người kể cà khịa là nếp của kênh; quá bấy nhiêu lần một ý mới là nói hộ. */
const ASIDES = 2
/** Người thật cũng nói những khuôn này, chỉ là thưa hơn. */
const PATTERN_SHARE = 0.015

/** Khuôn câu quen tay của AI. */
const PATTERNS: [RegExp, string][] = [
  [/không phải (là )?[^.?!]{2,60}?,? mà là /iu, '"không phải... mà là..."'],
  [/không chỉ [^.?!]{2,60}?,? mà còn /iu, '"không chỉ... mà còn..."'],
  [/[.!?]\s+(Và|Mà|Nhưng|Chỉ là) [^.?!]{1,30}\.$/u, 'câu cụt bỏ lửng ở cuối để làm duyên'],
]

export const DIALOGUE_KINDS = { told: 'Kể nhiều', choppy: 'Câu cụt', short: 'Đối đáp ngắn', quip: 'Đáp chốt', comment: 'Bình phẩm', pattern: 'Khuôn câu', manner: 'Chưa có cách nói', setup: 'Chưa cài trước', talk: 'Chỉ có nói' } as const
export type DialogueKind = keyof typeof DIALOGUE_KINDS
export interface DialogueIssue { kind: DialogueKind; message: string; beatId?: string; lineIds?: string[] }

const wordsOf = (text: string) => text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0
const sentences = (text: string) => text.split(/(?<=[.?!…])\s+/u).filter((s) => wordsOf(s))
const percent = (n: number) => `${Math.round(n * 100)}%`

/** Những đoạn thoại liền nhau, không có lời kể chen vào. */
function runsOf(lines: Line[]): Line[][] {
  const runs: Line[][] = [[]]
  for (const l of lines) if (l.kind === 'dialogue') runs.at(-1)!.push(l); else runs.push([])
  return runs.filter((r) => r.length)
}

function inBeat(id: string, lines: Line[], name: string): DialogueIssue[] {
  const found: DialogueIssue[] = []
  const add = (kind: DialogueKind, message: string, at: Line[] = []) => found.push({ kind, message: `${name}: ${message}`, beatId: id, ...(at.length && { lineIds: at.map((l) => l.id) }) })
  const talk = lines.filter((l) => l.kind === 'dialogue')
  if (talk.length >= ENOUGH) {
    const lengths = talk.flatMap((l) => sentences(l.text)).map(wordsOf)
    const mean = lengths.reduce((a, b) => a + b, 0) / lengths.length
    if (mean < CHOPPY_WORDS && Math.max(...lengths) < LONG_WORDS) add('choppy', `câu thoại nào cũng cụt, trung bình ${mean.toFixed(1).replace('.', ',')} chữ. Cho người đang nóng ruột hay chống chế nói một câu dài, vòng vo`)
    if (Math.max(...runsOf(lines).map((r) => r.length)) < TALK_LINES) add('short', `chưa có màn đối đáp nào đủ ${TALK_LINES} câu liền nhau. Bỏ bớt lời kể chen ngang để hai người cãi cho tới cùng`)
    const asked = runsOf(lines).flatMap((r) => r.slice(1).flatMap((l, i) => (r[i]!.speaker !== l.speaker && r[i]!.text.trim().endsWith('?') ? [l] : [])))
    const quips = asked.filter((l) => wordsOf(l.text) <= QUIP_WORDS && !/[?…]|\.\.\./u.test(l.text))
    if (asked.length >= 4 && quips.length / asked.length > QUIP_SHARE) add('quip', `${quips.length}/${asked.length} câu hỏi được đáp ngay bằng một câu chốt cụt. Cho vài người lảng đi, hỏi ngược, hiểu nhầm hoặc nói dối`, quips)
  }
  const comments = lines.filter((l, i) => l.kind === 'narration' && l.invented && lines[i - 1]?.kind === 'dialogue' && wordsOf(l.text) <= 14)
  if (comments.length > ASIDES) add('comment', `${comments.length} lần người kể chen vào bình phẩm ngay sau câu thoại. Giữ một hai câu cà khịa đắt nhất, còn lại để mặt người nghe trả lời thay`, comments)
  return found
}

/** Người nói đang nhắc lại chuyện đã qua. */
const RECALL = /(?:hôm|lần|dạo|bữa|đợt|ngày) (?:ấy|đó|nọ|trước|xưa)|(?:lúc|hồi|ban) (?:nãy|ấy|đó|trước)/iu
/** Chữ đệm, xưng hô: có chung mấy chữ này không có nghĩa là nói cùng một chuyện. */
const FILLER = new Set('à ạ ai anh ấy bà bác bị bảo bao biết bây bên cả cái các cháu chả chẳng cho chỉ chính chú chứ chưa chị cô con còn có cũng cùng cứ của dạo dạ đã đang đâu đấy đây để đến đi đó được em gì giờ hả hay hắn hết họ hôm hồi khi không là lại làm lần lắm lên lúc mà mày mấy mẹ mình một mới mỗi này nãy nào nên ngày nghe ngài nhau nhà nhé nhỉ như nhưng những nó nói nọ nữa ông ở ơi phải qua quá ra rất rồi sao sau sẽ ta tao thấy thế thì thôi thật thú tôi tớ trước từ tại tới trong trên và vào vẫn vậy về vì với vừa xem xong xuống xưa nàng chàng người hai ba đều luôn nếu hơn cần muốn'.split(' '))
const contentOf = (text: string) => new Set((text.toLowerCase().normalize('NFC').match(/\p{L}+/gu) ?? []).filter((w) => !FILLER.has(w)))

/** Câu thoại nhắc chuyện cũ mà chưa câu nào trước đó có chung hai chữ với nó. Ý đầu thì chuyện trước phim là bình thường. */
function unplanted(beats: { lines: Line[] }[]): Line[] {
  const told: Set<string>[] = []
  return beats.flatMap(({ lines }, i) => lines.filter((l) => {
    const parts = i > 0 && l.kind === 'dialogue' && RECALL.test(l.text) ? l.text.split(/[,.?!;:…]/u).map(contentOf).filter((p) => p.size >= 2) : []
    const fresh = parts.some((p) => !told.some((t) => [...p].filter((w) => t.has(w)).length >= 2))
    told.push(contentOf(l.text))
    return fresh
  }))
}

/** Soát lời bằng những thứ đếm được. Chỉ là lời nhắc: hay dở vẫn phải đọc to lên mới biết. */
export function checkDialogue({ beats, cast, narrated }: { beats: { id: string; lines: Line[]; chosen?: string; stagings?: Pick<Staging, 'id' | 'acts'>[] }[]; cast: CastMember[]; narrated: number }): DialogueIssue[] {
  const all = beats.flatMap((b) => b.lines)
  const issues: DialogueIssue[] = []
  if (all.length >= ENOUGH && narrated > MAX_NARRATED) issues.push({ kind: 'told', message: `${percent(narrated)} thời lượng là lời kể, nên dưới ${percent(MAX_NARRATED)}. Chuyện nào diễn được thì cho người trong chuyện nói với nhau` })
  beats.forEach((b, i) => issues.push(...inBeat(b.id, b.lines.filter((l) => l.text.trim()), `Ý ${i + 1}`)))
  const plans = beats.flatMap(({ chosen, stagings = [] }, i) => { const plan = stagings.find((s) => s.id === chosen); return plan ? [{ name: `Ý ${i + 1}`, acts: plan.acts ?? [] }] : [] })
  const names = (list: typeof plans) => list.map((p) => p.name).join(', ')
  const bare = plans.filter((p) => !p.acts.length)
  const still = plans.filter((p) => p.acts.length && !p.acts.some((a) => a.changes))
  if (bare.length) issues.push({ kind: 'talk', message: `${names(bare)} chưa ghi ai làm gì bằng tay chân, nên dễ thành mấy người đứng nói. Nghĩ ra việc trước (acts), rồi viết lời bám vào việc đó` })
  if (still.length) issues.push({ kind: 'talk', message: `${names(still)} có người làm mà không đồ vật, cảnh vật nào đổi khác. Cho một thứ đổi chỗ, đổi chủ, hỏng đi, mọc lên` })
  for (const [pattern, name] of PATTERNS) {
    const lines = all.filter((l) => pattern.test(l.text.trim()))
    if (lines.length >= 2 && lines.length / all.length > PATTERN_SHARE) issues.push({ kind: 'pattern', message: `${lines.length} câu dùng khuôn ${name}, nghe ra ngay là AI viết`, lineIds: lines.map((l) => l.id) })
  }
  const fresh = unplanted(beats)
  if (fresh.length) issues.push({ kind: 'setup', message: `${fresh.length} câu nhắc chuyện cũ mà lời trước đó chưa nói tới. Chuyện quan trọng, như lời thú nhận, thì cài ở một ý trước để khán giả nhớ ra; câu đùa bịa thêm thì bỏ qua`, lineIds: fresh.map((l) => l.id) })
  const silent = cast.filter((c) => c.slug !== NARRATOR && !c.manner && all.filter((l) => l.kind === 'dialogue' && l.speaker === c.slug).length >= MANNER_LINES)
  if (silent.length) issues.push({ kind: 'manner', message: `${silent.map((c) => c.name).join(', ')} nói nhiều mà chưa có cách nói riêng, nên dễ giống giọng nhau` })
  return issues
}
