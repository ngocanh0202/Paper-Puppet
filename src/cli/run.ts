import { parseArgs } from 'node:util'

export const USAGE = `Cách dùng: npm run pup -- <lệnh>
  doctor | jobs | retry <id> | share
  style list | seed | generate <id|all>
  style add --name <tên> --prompt <mô tả tiếng Anh> [--ref <file>] [--ref <file>]
  style lock <id> --palette <#màu,#màu> --line <độ dày nét> --ratio <tỉ lệ đầu:thân>
  char list | show <slug>
  char create --name <tên> [--desc <mô tả tiếng Anh>]
  char options <slug> [--note <nhận xét tiếng Anh>] [--count <số>]
  char face-box <slug> x y w h
  char express <slug> <biểu cảm|all> [--note <nhận xét tiếng Anh>]`

/** Chạy một lệnh và trả về dữ liệu của server. Việc duyệt không có ở đây: chỉ chủ kênh duyệt trên trang. */
export async function runCli(argv: string[], baseUrl: string): Promise<unknown> {
  const { positionals, values } = parseArgs({
    args: argv, allowPositionals: true,
    options: {
      name: { type: 'string' }, prompt: { type: 'string' }, ref: { type: 'string', multiple: true },
      palette: { type: 'string' }, line: { type: 'string' }, ratio: { type: 'string' },
      desc: { type: 'string' }, note: { type: 'string' }, count: { type: 'string' },
    },
  })
  const [group = '', action = '', target, ...rest] = positionals
  const send = async (path: string, body?: object): Promise<any> => {
    let res: Response
    try {
      res = await fetch(baseUrl + path, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    } catch {
      throw new Error('Chưa bật Paper Puppet. Chạy: npm start')
    }
    const data = (await res.json()) as any
    if (!res.ok) throw new Error(data.error)
    return data
  }
  const need = (value: string | undefined, label: string): string => {
    if (!value) throw new Error(`Thiếu ${label}\n${USAGE}`)
    return value
  }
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
    case 'style add': return send('/api/styles', { name: need(values.name, '--name'), prompt: need(values.prompt, '--prompt'), refs: values.ref ?? [] })
    case 'style generate': {
      const ids = id() === 'all' ? (await send('/api/styles')).candidates.map((s: { id: string }) => s.id) : [id()]
      return each(ids, (s) => `/api/styles/${s}/generate`, {})
    }
    case 'style lock': return send(`/api/styles/${id()}/lock`, {
      palette: need(values.palette, '--palette').split(',').map((c) => c.trim()).filter(Boolean),
      lineWeight: need(values.line, '--line'), headBodyRatio: need(values.ratio, '--ratio'),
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
      const names = wanted === 'all' ? Object.keys((await send('/api/meta')).expressions) : [wanted]
      return each(names, (n) => `/api/characters/${id()}/expressions/${encodeURIComponent(n)}`, { note: values.note })
    }
    default:
      if (group === 'retry' && action) return send(`/api/jobs/${encodeURIComponent(action)}/retry`, {})
      throw new Error(`Không có lệnh "${positionals.slice(0, 2).join(' ')}"\n${USAGE}`)
  }
}
