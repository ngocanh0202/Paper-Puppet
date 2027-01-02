// Giả `assets/omnivoice/server.py`. Chạy thẳng thì là một tiến trình, đọc `mode.txt` trong thư mục đang chạy để biết phải làm gì.
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'

/** Nửa giây tiếng, hoặc dài hơn, 16 bit, 24 kHz. */
function wav(seconds) {
  const count = 24_000 * seconds
  const data = Buffer.alloc(count * 2)
  for (let i = 0; i < count; i++) data.writeInt16LE(Math.round(Math.sin(i / 10) * 12_000), i * 2)
  const head = Buffer.alloc(44)
  head.write('RIFF', 0); head.writeUInt32LE(36 + data.length, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(24_000, 24); head.writeUInt32LE(48_000, 28)
  head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(data.length, 40)
  return Buffer.concat([head, data])
}

/** `heard`: mọi lời gọi đọc. `answers`: mã lỗi cho các lượt kế tiếp. */
export async function startFakeOmni(port = 0, host = '127.0.0.1') {
  const heard = []
  const answers = []
  const server = createServer(async (req, res) => {
    res.setHeader('content-type', 'application/json')
    if (req.url === '/health') return res.end(JSON.stringify({ engine: 'omnivoice', device: 'cpu' }))
    let body = ''
    for await (const part of req) body += part
    const code = answers.shift()
    if (code) return res.writeHead(code).end(JSON.stringify({ error: { message: code === 429 ? 'busy' : 'hết bộ nhớ card' } }))
    const asked = JSON.parse(body)
    heard.push(asked)
    res.setHeader('content-type', 'audio/wav').end(wav(asked.instruct ? 5 : 0.5))
  })
  await new Promise((r) => server.listen(port, host, r))
  return {
    url: `http://127.0.0.1:${server.address().port}`, heard, answer: (...codes) => void answers.push(...codes),
    close: () => new Promise((r) => { server.closeAllConnections(); server.close(r) }),
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const mode = existsSync('mode.txt') ? readFileSync('mode.txt', 'utf8') : ''
  const { PORT, HOST, HF_HUB_OFFLINE, PYTHONUTF8 } = process.env
  appendFileSync('runs.txt', `${JSON.stringify({ PORT, HOST, HF_HUB_OFFLINE, PYTHONUTF8 })}\n`)
  const die = (text) => { console.error(text); process.exit(1) }
  if (mode === 'no-model' && HF_HUB_OFFLINE) die('huggingface_hub.errors.LocalEntryNotFoundError: outgoing traffic has been disabled.')
  if (mode === 'half-model' && HF_HUB_OFFLINE) die('OSError: Error no file named model.safetensors found in directory')
  if (mode === 'no-library') die("ModuleNotFoundError: No module named 'omnivoice'")
  await startFakeOmni(Number(PORT), HOST)
}
