export const VIDEO_USAGE = `  voice status | cancel | show <tập>
  voice speak <tập> [--voice <tên giọng>]  đọc bằng giọng AI mọi câu còn thiếu
  cut build | show | renders <tập>         dựng timeline, xem timeline, xem các bản xuất
  cut check <tập> [--short <id>]           còn thiếu gì trước khi xuất
  cut render <tập> [--short <id>] [--draft] [--folder <thư mục>]
                                           xuất MP4; --folder là chép thêm một bản sang đó
  cut cancel <tập> <id bản xuất>
  cut changes <tập>                        AI đã sửa video những lần nào
Tập đã có video thì voice speak và cut build cần --asked "<câu chủ kênh cho phép>"`

interface Context {
  command: string
  target: string | undefined
  item: string | undefined
  values: { voice?: string; short?: string; draft?: boolean; asked?: string; folder?: string }
  send: (path: string, body?: object, asked?: string) => Promise<any>
  need: (value: string | undefined, label: string) => string
}

/** Trả về undefined khi không có lệnh này. */
export async function runVideo({ command, target, item, values, send, need }: Context): Promise<unknown> {
  const at = () => `/api/episodes/${encodeURIComponent(need(target, 'tên tập'))}`
  switch (command) {
    case 'voice status': return send('/api/tts')
    case 'voice cancel': return send('/api/tts/cancel', {})
    case 'voice show': return send(`${at()}/voice`)
    case 'voice speak': return send(`${at()}/voice/speak`, { voice: values.voice }, values.asked)
    case 'cut build': return send(`${at()}/timeline/build`, {}, values.asked)
    case 'cut show': return send(`${at()}/timeline`)
    case 'cut changes': return send(`${at()}/changes`)
    case 'cut renders': return send(`${at()}/renders`)
    case 'cut check': return send(`${at()}/render-check${values.short ? `?short=${encodeURIComponent(values.short)}` : ''}`)
    case 'cut render': return send(`${at()}/renders`, { shortId: values.short, draft: Boolean(values.draft), folder: values.folder })
    case 'cut cancel': return send(`${at()}/renders/${encodeURIComponent(need(item, 'id bản xuất'))}/cancel`, {})
    default: return undefined
  }
}
