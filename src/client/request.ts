export const DEFAULT_URL = 'http://127.0.0.1:4310'

async function send(url: string, init?: RequestInit): Promise<Response> {
  let res: Response
  try {
    res = await fetch(url, init)
  } catch {
    throw new Error('Chưa bật Paper Puppet. Chạy: npm start')
  }
  if (!res.ok) {
    const { error } = (await res.json().catch(() => ({}))) as { error?: string }
    throw new Error(error ?? `Paper Puppet trả lỗi HTTP ${res.status}`)
  }
  return res
}

/** Có `body` thì là POST, không thì là GET. */
export async function request(baseUrl: string, path: string, body?: object): Promise<any> {
  const res = await send(baseUrl + path, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  return res.json()
}

/** Các biểu cảm mà "all" vẽ. */
export async function coreExpressions(baseUrl: string): Promise<string[]> {
  const { expressions } = await request(baseUrl, '/api/meta')
  return Object.keys(expressions).filter((id) => expressions[id].core)
}

export async function requestImage(baseUrl: string, file: string): Promise<Buffer> {
  const res = await send(`${baseUrl}/media/${file.split('/').map(encodeURIComponent).join('/')}`)
  return Buffer.from(await res.arrayBuffer())
}
