import { openAsBlob } from 'node:fs'

/** Cổng khác chỉ để thử, vì trang, CLI và MCP phải cùng nói chuyện với một server. */
export const DEFAULT_URL = `http://127.0.0.1:${process.env.PAPER_PUPPET_PORT || 4310}`

/** CLI và MCP luôn xưng là agent. Việc dành riêng cho chủ kênh chỉ qua được khi kèm lời chủ kênh đã nói. */
const AGENT = { 'x-paper-puppet-actor': 'agent' }

/** `ownerSaid`: lời chủ kênh giao làm thay. `auto`: tập đang chạy tự động mà việc này làm cho. `asked`: lời chủ kênh cho phép sửa video đã dựng. */
interface Words { ownerSaid?: string; auto?: string; asked?: string }

async function send(url: string, body?: object, { ownerSaid, auto, asked }: Words = {}): Promise<Response> {
  const file = body instanceof Blob
  const binary = Buffer.isBuffer(body)
  const headers = { ...AGENT, ...(ownerSaid && { 'x-paper-puppet-owner-said': encodeURIComponent(ownerSaid) }), ...(auto && { 'x-paper-puppet-auto': encodeURIComponent(auto) }), ...(asked && { 'x-paper-puppet-asked': encodeURIComponent(asked) }) }
  let res: Response
  try {
    res = await fetch(url, body
      ? { method: 'POST', headers: { ...headers, 'content-type': file ? 'application/x-paper-puppet' : binary ? 'application/octet-stream' : 'application/json' }, body: file ? body : binary ? new Uint8Array(body) : JSON.stringify(body) }
      : { headers })
  } catch {
    throw new Error('Paper Puppet chưa mở. Hãy mở app Paper Puppet, hoặc chạy npm start nếu dùng bản mã nguồn')
  }
  if (!res.ok) {
    const { error } = (await res.json().catch(() => ({}))) as { error?: string }
    throw new Error(error ?? `Paper Puppet trả lỗi HTTP ${res.status}`)
  }
  return res
}

/** Có `body` thì là POST, không thì là GET. Buffer được gửi nguyên dạng nhị phân. */
export async function request(baseUrl: string, path: string, body?: object, ownerSaid?: string, auto?: string, asked?: string): Promise<any> {
  const res = await send(baseUrl + path, body, { ownerSaid, auto, asked })
  return res.json()
}

/** Các biểu cảm mà "all" vẽ. */
export async function coreExpressions(baseUrl: string): Promise<string[]> {
  const { expressions } = await request(baseUrl, '/api/meta')
  return Object.keys(expressions).filter((id) => expressions[id].core)
}

export async function requestBinary(url: string): Promise<Buffer> {
  return Buffer.from(await (await send(url)).arrayBuffer())
}

export const requestImage = (baseUrl: string, file: string): Promise<Buffer> =>
  requestBinary(`${baseUrl}/media/${file.split('/').map(encodeURIComponent).join('/')}`)

/** Gửi một file theo dòng, không đọc cả file vào bộ nhớ. */
export async function requestFile(baseUrl: string, path: string, file: string, ownerSaid?: string): Promise<any> {
  const blob = await openAsBlob(file).catch(() => { throw new Error(`Không đọc được file ${file}`) })
  return (await send(baseUrl + path, blob, { ownerSaid })).json()
}
