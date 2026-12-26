import { readFile } from 'node:fs/promises'

export const EPISODE_USAGE = `  ep list | show <tập> | read <tập> | needs <tập> | profile
  ep fill <tập> --source <paper|comfy>     vẽ hết những thứ còn thiếu
  ep new --name <tên> --topic <chủ đề> [--min <phút>] [--max <phút>]
  ep research <tập> --file <json>          nguồn, sự kiện, góc kể
  ep fact <tập> <sự kiện> --file <json>    sửa một sự kiện
  ep stage <tập> <ý> --file <json>         đề xuất cách diễn
  ep board <tập> <ý> --file <json>         đề xuất cảnh
  ep short <tập> --file <json>             đề xuất bản short dọc cắt từ video dài
  ep review <tập> --file <json>            góp ý cho cả tập, chủ kênh chọn sửa điểm nào
  ep done <tập> <góp ý> --file <json>      báo đã sửa xong: {"reply": "..."}
  (--file - để đọc từ stdin)`

interface Context {
  action: string
  target: string | undefined
  item: string | undefined
  values: { name?: string; topic?: string; min?: string; max?: string; file?: string; source?: string }
  send: (path: string, body?: object) => Promise<any>
  need: (value: string | undefined, label: string) => string
  stdin: AsyncIterable<Uint8Array | string>
}

export async function readJson(file: string, stdin: Context['stdin']): Promise<object> {
  let text: string
  if (file === '-') {
    const parts: Buffer[] = []
    for await (const part of stdin) parts.push(Buffer.from(part))
    text = Buffer.concat(parts).toString('utf8')
  } else {
    text = await readFile(file, 'utf8').catch(() => { throw new Error(`Không đọc được file ${file}`) })
  }
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch (e) {
    throw new Error(`JSON trong ${file === '-' ? 'stdin' : file} bị hỏng: ${(e as Error).message}`)
  }
}

/** Trả về undefined khi không có lệnh này. */
export async function runEpisode({ action, target, item, values, send, need, stdin }: Context): Promise<unknown> {
  const at = () => `/api/episodes/${encodeURIComponent(need(target, 'tên tập'))}`
  const id = (label: string) => encodeURIComponent(need(item, label))
  const body = () => readJson(need(values.file, '--file'), stdin)
  switch (action) {
    case 'list': return send('/api/episodes')
    case 'profile': return send('/api/profile')
    case 'show': return send(at())
    case 'read': return (await send(`${at()}/markdown`)).markdown
    case 'needs': return (await send(at())).needs
    case 'fill': return send(`${at()}/draw-missing`, { source: need(values.source, '--source') })
    case 'new': return send('/api/episodes', {
      title: need(values.name, '--name'), topic: need(values.topic, '--topic'),
    })
    case 'short': return send(`${at()}/shorts`, await body())
    case 'research': return send(`${at()}/research`, await body())
    case 'fact': return send(`${at()}/facts/${id('id sự kiện')}`, await body())
    case 'stage': return send(`${at()}/beats/${id('id của ý')}/stagings`, await body())
    case 'board': return send(`${at()}/beats/${id('id của ý')}/scenes`, await body())
    case 'review': return send(`${at()}/review`, await body())
    case 'done': return send(`${at()}/review/${id('id của góp ý')}/finish`, await body())
    default: return undefined
  }
}
