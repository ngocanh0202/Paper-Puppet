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
createServer((_, res) => res.setHeader('content-type', 'application/json').end(JSON.stringify({ object: 'list', data: [{ id: 'Mai Anh', description: 'Nữ' }] }))).listen(Number(PORT), HOST)
