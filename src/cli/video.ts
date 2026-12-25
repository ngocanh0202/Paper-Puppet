export const VIDEO_USAGE = `  voice status | cancel | show <tập>
  voice speak <tập> [--voice <tên giọng>]  đọc bằng giọng AI mọi câu còn thiếu`

interface Context {
  action: string
  target: string | undefined
  values: { voice?: string }
  send: (path: string, body?: object) => Promise<any>
  need: (value: string | undefined, label: string) => string
}

/** Trả về undefined khi không có lệnh này. */
export async function runVideo({ action, target, values, send, need }: Context): Promise<unknown> {
  const at = () => `/api/episodes/${encodeURIComponent(need(target, 'tên tập'))}`
  switch (action) {
    case 'status': return send('/api/tts')
    case 'cancel': return send('/api/tts/cancel', {})
    case 'show': return send(`${at()}/voice`)
    case 'speak': return send(`${at()}/voice/speak`, { voice: values.voice })
    default: return undefined
  }
}
