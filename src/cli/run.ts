import { parseArgs } from 'node:util'
import { coreExpressions, request } from '../client/request.ts'
import { EPISODE_USAGE, readJson, runEpisode } from './episode.ts'
import { VIDEO_USAGE, runVideo } from './video.ts'

export const USAGE = `Cách dùng: pup <lệnh>
  doctor | jobs | retry <id> | cancel <id|all> | share
  style list | seed | generate <id|all> [--sample <nhân vật mẫu>]
  style add --name <tên> --prompt <mô tả tiếng Anh> [--ref <file>] [--ref <file>]
  style lock <id> [--palette <#màu,#màu>] [--line <độ dày nét>] [--ratio <tỉ lệ đầu:thân>]
  char list | show <slug>
  char create --name <tên> [--desc <mô tả tiếng Anh>]
  char options <slug> [--note <nhận xét tiếng Anh>] [--count <số>]
  char face-box <slug> x y w h
  char paper <slug> [--file <json>] [--from <id hình>]   lắp từ bộ khung giấy, có hình ngay
  style paper                                            style giấy xếp lớp, không cần ComfyUI
  paper parts                                            mọi món của bộ khung
  paper item <background|prop> <slug> [--file <json>]
  paper mine | paper add --file <json>                   Món của tôi: xem, thêm món {kind, name, words, svg}
  char express <slug> <biểu cảm|all> [--note <nhận xét tiếng Anh>]
${EPISODE_USAGE}
${VIDEO_USAGE}`

/** Chạy một lệnh và trả về dữ liệu của server. Việc duyệt không có ở đây: chỉ chủ kênh duyệt trên trang. */
export async function runCli(argv: string[], baseUrl: string, stdin: AsyncIterable<Uint8Array | string> = process.stdin): Promise<unknown> {
  const { positionals, values } = parseArgs({
    args: argv, allowPositionals: true,
    options: {
      name: { type: 'string' }, prompt: { type: 'string' }, ref: { type: 'string', multiple: true },
      palette: { type: 'string' }, line: { type: 'string' }, ratio: { type: 'string' },
      desc: { type: 'string' }, note: { type: 'string' }, count: { type: 'string' }, sample: { type: 'string' },
      topic: { type: 'string' }, file: { type: 'string' }, voice: { type: 'string' }, short: { type: 'string' }, source: { type: 'string' }, from: { type: 'string' }, draft: { type: 'boolean' }, folder: { type: 'string' }, asked: { type: 'string' },
    },
  })
  const [group = '', action = '', target, ...rest] = positionals
  const send = (path: string, body?: object, asked?: string) => request(baseUrl, path, body, undefined, undefined, asked)
  const need = (value: string | undefined, label: string): string => {
    if (!value) throw new Error(`Thiếu ${label}\n${USAGE}`)
    return value
  }
  const recipe = async () => (values.file ? readJson(values.file, stdin) : undefined)
  const id = () => encodeURIComponent(need(target, 'tên hoặc id'))
  const each = async (names: string[], path: (name: string) => string, body: object) => {
    const jobs: unknown[] = []
    for (const name of names) jobs.push(...(await send(path(name), body)))
    return jobs
  }

  switch (`${group} ${action}`.trim()) {
    case 'doctor': return send('/api/doctor')
    case 'jobs': return send('/api/jobs')
    case 'share': return send('/api/share', {})
    case 'style list': return send('/api/styles')
    case 'style seed': return send('/api/styles/seed', {})
    case 'style paper': return send('/api/styles/paper', {})
    case 'paper parts': return send('/api/paper/parts')
    case 'paper mine': return send('/api/parts')
    case 'paper add': {
      const { part } = await send('/api/parts', await readJson(need(values.file, '--file'), stdin))
      return part
    }
    case 'paper item': return send(`/api/library/${id()}/${encodeURIComponent(need(rest[0], 'tên món'))}/paper`, { recipe: await recipe(), from: values.from })
    case 'char paper': return send(`/api/characters/${id()}/paper`, { recipe: await recipe(), from: values.from })
    case 'style add': return send('/api/styles', { name: need(values.name, '--name'), prompt: need(values.prompt, '--prompt'), refs: values.ref ?? [] })
    case 'style generate': {
      const ids = id() === 'all' ? (await send('/api/styles')).candidates.map((s: { id: string }) => s.id) : [id()]
      return each(ids, (s) => `/api/styles/${s}/generate`, { sample: values.sample })
    }
    case 'style lock': return send(`/api/styles/${id()}/lock`, {
      palette: values.palette?.split(',').map((c) => c.trim()).filter(Boolean), lineWeight: values.line, headBodyRatio: values.ratio,
    })
    case 'char list': return send('/api/characters')
    case 'char show': return send(`/api/characters/${id()}`)
    case 'char create': return send('/api/characters', { name: need(values.name, '--name'), description: values.desc })
    case 'char options': return send(`/api/characters/${id()}/options`, { note: values.note, ...(values.count && { count: Number(values.count) }) })
    case 'char face-box': {
      const [x, y, w, h] = rest.map(Number)
      if (rest.length !== 4 || [x, y, w, h].some((n) => !Number.isFinite(n))) throw new Error(`Khung mặt cần 4 số: x y w h\n${USAGE}`)
      const { rev } = await send(`/api/characters/${id()}`)
      return send(`/api/characters/${id()}/face-box`, { box: { x, y, w, h }, rev })
    }
    case 'char express': {
      const wanted = need(rest[0], 'tên biểu cảm')
      const names = wanted === 'all' ? await coreExpressions(baseUrl) : [wanted]
      return each(names, (n) => `/api/characters/${id()}/expressions/${encodeURIComponent(n)}`, { note: values.note })
    }
    default:
      if (group === 'ep') {
        const result = await runEpisode({ action, target, item: rest[0], values, send, need, stdin })
        if (result !== undefined) return result
      }
      if (group === 'voice' || group === 'cut') {
        const result = await runVideo({ command: `${group} ${action}`, target, item: rest[0], values, send, need })
        if (result !== undefined) return result
      }
      if (group === 'cancel' && action) return send(action === 'all' ? '/api/jobs/cancel-all' : `/api/jobs/${encodeURIComponent(action)}/cancel`, {})
      if (group === 'retry' && action) return send(`/api/jobs/${encodeURIComponent(action)}/retry`, {})
      throw new Error(`Không có lệnh "${positionals.slice(0, 2).join(' ')}"\n${USAGE}`)
  }
}
