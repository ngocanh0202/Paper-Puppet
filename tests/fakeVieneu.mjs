// Giả tiến trình `python -m apps.openai_speech`: đọc `mode.txt` trong thư mục đang chạy để biết phải làm gì.
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'

const mode = existsSync('mode.txt') ? readFileSync('mode.txt', 'utf8') : ''
const { PORT, HOST, HF_HUB_OFFLINE, VIENEU_BACKEND, PYTHONUTF8 } = process.env
appendFileSync('runs.txt', `${JSON.stringify({ PORT, HOST, HF_HUB_OFFLINE, VIENEU_BACKEND, PYTHONUTF8 })}\n`)
const die = (text) => { console.error(text); process.exit(1) }
if (mode === 'no-model' && HF_HUB_OFFLINE) die('huggingface_hub.errors.LocalEntryNotFoundError: Cannot find the requested files in the disk cache and outgoing traffic has been disabled.')
if (mode === 'no-library') die("ModuleNotFoundError: No module named 'fastapi'")
if (mode === 'blocked') die('error: uv trampoline failed to spawn Python child process\n  Caused by: entity not found (os error 2)')
if (mode === 'broken') die('Traceback (most recent call last):\nRuntimeError: model hỏng rồi')
if (mode === 'slow') await new Promise((r) => setTimeout(r, 60_000))
/** Nửa giây tiếng, 16 bit, 24 kHz. */
function wav() {
  const data = Buffer.alloc(24_000)
  for (let i = 0; i < 12_000; i++) data.writeInt16LE(Math.round(Math.sin(i / 10) * 12_000), i * 2)
  const head = Buffer.alloc(44)
  head.write('RIFF', 0); head.writeUInt32LE(36 + data.length, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(24_000, 24); head.writeUInt32LE(48_000, 28)
  head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(data.length, 40)
  return Buffer.concat([head, data])
}
createServer((req, res) => req.url === '/v1/audio/speech' ? res.setHeader('content-type', 'audio/wav').end(wav()) : res.setHeader('content-type', 'application/json').end(JSON.stringify({ object: 'list', data: [{ id: 'Mai Anh', description: 'Nữ' }] }))).listen(Number(PORT), HOST)
