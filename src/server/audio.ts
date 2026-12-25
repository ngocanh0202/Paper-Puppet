import { spawn } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import ffmpegPath from 'ffmpeg-static'
import { MOUTH_FPS } from '../shared/voice.ts'
import { InvalidError } from './errors.ts'

export const RATE = 48_000
const MAX_SECONDS = 60
const SILENCE_DB = -50
/** Chừa lại ở mỗi đầu sau khi cắt im lặng, để không mất phụ âm đầu và cuối. */
const KEEP_SECONDS = 0.04
/** Miệng mở liền tối đa bấy nhiêu khung rồi phải khép, để không há miệng suốt một câu đọc đều. */
const MAX_OPEN = 3

const db = (level: number) => (level > 0 ? 20 * Math.log10(level) : -Infinity)

/** Chạy ffmpeg, trả về stdout. Lỗi thì ném kèm vài dòng cuối của ffmpeg. */
export function ffmpeg(args: string[], input?: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath as unknown as string, ['-hide_banner', '-nostdin', '-loglevel', 'error', ...args], { windowsHide: true })
    const out: Buffer[] = []
    let log = ''
    child.stdout.on('data', (d: Buffer) => out.push(d))
    child.stderr.on('data', (d: Buffer) => (log = (log + d).slice(-2000)))
    // ffmpeg có thể đóng đầu vào sớm; kết quả nằm ở mã thoát.
    child.stdin.on('error', () => {})
    child.stdin.end(input)
    child.on('error', reject)
    child.on('close', (code) => (code === 0 ? resolve(Buffer.concat(out)) : reject(new Error(`ffmpeg lỗi: ${log.trim()}`))))
  })
}

export function wavFile(pcm: Buffer, channels = 1): Buffer {
  const head = Buffer.alloc(44)
  head.write('RIFF', 0)
  head.writeUInt32LE(36 + pcm.length, 4)
  head.write('WAVEfmt ', 8)
  head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20)
  head.writeUInt16LE(channels, 22)
  head.writeUInt32LE(RATE, 24)
  head.writeUInt32LE(RATE * channels * 2, 28)
  head.writeUInt16LE(channels * 2, 32)
  head.writeUInt16LE(16, 34)
  head.write('data', 36)
  head.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([head, pcm])
}

/** Độ to (RMS, 0-1) của từng đoạn dài `size` mẫu. */
function levels(pcm: Int16Array, size: number): number[] {
  return Array.from({ length: Math.ceil(pcm.length / size) }, (_, i) => {
    const part = pcm.subarray(i * size, (i + 1) * size)
    let sum = 0
    for (const v of part) sum += v * v
    return Math.sqrt(sum / part.length) / 32768
  })
}

function mouthOf(pcm: Int16Array): string {
  const loud = levels(pcm, RATE / MOUTH_FPS)
  const open = [...loud].sort((a, b) => a - b)[Math.floor(loud.length * 0.9)]! * 0.35
  let run = 0
  return loud.map((level) => {
    run = level > open && run < MAX_OPEN ? run + 1 : 0
    return run ? '1' : '0'
  }).join('')
}

/** Đổi file tiếng bất kỳ sang mono 48 kHz. Không có tiếng thì ném InvalidError. */
async function decode(input: Buffer, maxSeconds: number): Promise<Int16Array> {
  // Ghi ra file tạm: m4a và mp4 cần nhảy tới lui nên không đọc qua pipe được.
  const dir = await mkdtemp(join(tmpdir(), 'pup-audio-'))
  try {
    const file = join(dir, 'in')
    await writeFile(file, input)
    const raw = await ffmpeg(['-i', file, '-vn', '-t', String(maxSeconds), '-ac', '1', '-ar', String(RATE), '-f', 's16le', '-']).catch((e: Error) => {
      if (!e.message.startsWith('ffmpeg lỗi')) throw e
      return Buffer.alloc(0)
    })
    if (raw.length < 2) throw new InvalidError('Không đọc được file tiếng này. Hãy dùng wav, mp3, m4a, webm hoặc ogg')
    return new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length - (raw.length % 2)))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

export async function toWav(input: Buffer): Promise<{ wav: Buffer; seconds: number; peakDb: number; mouth: string }> {
  const pcm = await decode(input, MAX_SECONDS * 2)
  let peak = 0
  for (const v of pcm) peak = Math.max(peak, Math.abs(v))
  const peakDb = db(peak / 32768)
  if (peakDb < SILENCE_DB) throw new InvalidError('Không nghe thấy tiếng nào. Hãy kiểm tra micro')
  const size = RATE / 100
  const loud = levels(pcm, size).map((level) => db(level) > Math.max(SILENCE_DB, peakDb - 40))
  const start = Math.max(0, loud.indexOf(true) * size - KEEP_SECONDS * RATE)
  const end = Math.min(pcm.length, (loud.lastIndexOf(true) + 1) * size + KEEP_SECONDS * RATE)
  const cut = pcm.subarray(start, end)
  if (cut.length > MAX_SECONDS * RATE) throw new InvalidError(`Mỗi câu dài tối đa ${MAX_SECONDS} giây. Hãy thu từng câu một`)
  return {
    wav: wavFile(Buffer.from(cut.buffer, cut.byteOffset, cut.byteLength)),
    seconds: cut.length / RATE, peakDb, mouth: mouthOf(cut),
  }
}
