import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { constants, setPriority, tmpdir } from 'node:os'
import { join } from 'node:path'
import ffmpegPath from 'ffmpeg-static'
import type { SoundPart } from '../shared/mix.ts'
import { MOUTH_FPS } from '../shared/voice.ts'
import { InvalidError } from './errors.ts'

export const RATE = 48_000
const MAX_SECONDS = 60
const MAX_SOUND_SECONDS = 600
const SILENCE_DB = -50
/** Chừa lại ở mỗi đầu sau khi cắt im lặng, để không mất phụ âm đầu và cuối. */
const KEEP_SECONDS = 0.04
/** Miệng mở liền tối đa bấy nhiêu khung rồi phải khép, để không há miệng suốt một câu đọc đều. */
const MAX_OPEN = 3

const db = (level: number) => (level > 0 ? 20 * Math.log10(level) : -Infinity)

const spawnFfmpeg = (args: string[], level = 'error') =>
  spawn(ffmpegPath as unknown as string, ['-hide_banner', '-nostdin', '-loglevel', level, ...args], { windowsHide: true })

/** Đợi ffmpeg xong. Lỗi thì ném kèm vài dòng cuối của ffmpeg. */
function finished(child: ChildProcess): Promise<string> {
  let log = ''
  child.stderr!.on('data', (d: Buffer) => (log = (log + d).slice(-8000)))
  // ffmpeg có thể đóng đầu vào sớm; kết quả nằm ở mã thoát.
  child.stdin!.on('error', () => {})
  return new Promise((resolve, reject) => {
    child.on('error', reject)
    child.on('close', (code) => (code === 0 ? resolve(log) : reject(new Error(`ffmpeg lỗi: ${log.trim() || 'bị dừng'}`))))
  })
}

/** Chạy ffmpeg, trả về stdout. */
export async function ffmpeg(args: string[], input?: Buffer): Promise<Buffer> {
  const child = spawnFfmpeg(args)
  const out: Buffer[] = []
  child.stdout.on('data', (d: Buffer) => out.push(d))
  const done = finished(child)
  child.stdin.end(input)
  await done
  return Buffer.concat(out)
}

/** Đổ dần từng khối dữ liệu vào ffmpeg; `signal` dừng giữa chừng. `yieldCpu`: nhường CPU cho trang duyệt. */
export async function feedFfmpeg(args: string[], blocks: Iterable<Buffer> | AsyncIterable<Buffer>, signal?: AbortSignal, yieldCpu = false): Promise<void> {
  const child = spawnFfmpeg(args)
  if (yieldCpu && child.pid) try { setPriority(child.pid, constants.priority.PRIORITY_BELOW_NORMAL) } catch { /* ffmpeg đã thoát */ }
  const stop = () => child.kill('SIGKILL')
  signal?.addEventListener('abort', stop)
  const done = finished(child)
  // Lỗi được ném ở `await done` bên dưới; dòng này chỉ để Node không báo lỗi chưa bắt.
  done.catch(() => {})
  const closed = once(child, 'close')
  try {
    for await (const block of blocks) {
      if (signal?.aborted || child.exitCode !== null) break
      if (!child.stdin.write(block)) await Promise.race([once(child.stdin, 'drain').catch(() => {}), closed])
    }
    child.stdin.end()
    await done
    signal?.throwIfAborted()
  } catch (e) {
    stop()
    await closed
    throw e
  } finally {
    signal?.removeEventListener('abort', stop)
  }
}

export interface Probe { seconds: number; width: number; height: number; fps: number; frames: number; audio: boolean }
export async function probe(file: string): Promise<Probe> {
  // framecrc in ra mỗi khung một dòng mà không phải giải mã video.
  const child = spawnFfmpeg(['-i', file, '-map', '0:v:0', '-c', 'copy', '-f', 'framecrc', '-'], 'info')
  let lines = ''
  child.stdout.on('data', (d: Buffer) => (lines += d))
  const done = finished(child)
  child.stdin.end()
  const log = await done
  const [, h, m, s] = /Duration: (\d+):(\d+):([\d.]+)/.exec(log) ?? []
  const [, width, height] = /Video:.*?, (\d{2,5})x(\d{2,5})/.exec(log) ?? []
  return {
    seconds: Number(h) * 3600 + Number(m) * 60 + Number(s), width: Number(width), height: Number(height),
    fps: Number(/([\d.]+) fps/.exec(log)?.[1]), frames: lines.split('\n').filter((l) => l && !l.startsWith('#')).length, audio: /Audio:/.test(log),
  }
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

/** Đổi file tiếng bất kỳ sang mẫu 16-bit 48 kHz. Không có tiếng thì ném InvalidError. */
async function decode(input: Buffer, maxSeconds: number, channels = 1): Promise<Int16Array> {
  // Ghi ra file tạm: m4a và mp4 cần nhảy tới lui nên không đọc qua pipe được.
  const dir = await mkdtemp(join(tmpdir(), 'pup-audio-'))
  try {
    const file = join(dir, 'in')
    await writeFile(file, input)
    const raw = await ffmpeg(['-i', file, '-vn', '-t', String(maxSeconds), '-ac', String(channels), '-ar', String(RATE), '-f', 's16le', '-']).catch((e: Error) => {
      if (!e.message.startsWith('ffmpeg lỗi')) throw e
      return Buffer.alloc(0)
    })
    if (raw.length < 2) throw new InvalidError('Không đọc được file tiếng này. Hãy dùng wav, mp3, m4a, webm hoặc ogg')
    return new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length - (raw.length % (2 * channels))))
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

/** Nhạc và tiếng động: stereo, giữ nguyên độ dài và khoảng lặng. */
export async function toSound(input: Buffer): Promise<{ wav: Buffer; seconds: number; loudness: number }> {
  const pcm = await decode(input, MAX_SOUND_SECONDS + 1, 2)
  const seconds = pcm.length / 2 / RATE
  if (seconds > MAX_SOUND_SECONDS) throw new InvalidError('Âm thanh dài tối đa 10 phút')
  return { wav: wavFile(Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength), 2), seconds, loudness: loudnessOf(pcm, RATE * 2 * 0.4) }
}

/** Độ to trung bình tính bằng dB, bỏ qua những quãng im hoặc nhỏ hơn hẳn phần còn lại. */
function loudnessOf(pcm: Int16Array, block: number): number {
  const powers: number[] = []
  for (let i = 0; i < pcm.length; i += block) {
    const part = pcm.subarray(i, i + block)
    let sum = 0
    for (const v of part) sum += (v / 32768) ** 2
    powers.push(sum / part.length)
  }
  const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / Math.max(1, list.length)
  const heard = powers.filter((p) => p > 1e-7)
  const level = mean(heard.filter((p) => p >= mean(heard) / 10))
  return Math.round(10 * Math.log10(Math.max(level, 1e-7)) * 10) / 10
}

const HEADER = 44
/** Độ to đổi theo từng bước nhỏ 5 mili giây. */
const GAIN_STEP = RATE / 200

/** Đọc file WAV do chính tool ghi ra, hoặc nhạc đi kèm app còn ở dạng nén. */
async function readSound(file: string): Promise<{ pcm: Int16Array; channels: number }> {
  const data = await readFile(file)
  if (!file.endsWith('.wav')) return { channels: 2, pcm: await decode(data, MAX_SOUND_SECONDS, 2) }
  return { channels: data.readUInt16LE(22), pcm: new Int16Array(data.buffer.slice(data.byteOffset + HEADER, data.byteOffset + data.length)) }
}

/** Trộn mọi mẩu tiếng thành một file AAC dài đúng `seconds`, chuẩn hóa độ to -14 LUFS như YouTube. */
export async function mixAudio(parts: SoundPart[], seconds: number, out: string, signal?: AbortSignal): Promise<void> {
  const files = new Map(await Promise.all([...new Set(parts.map((p) => p.file))].map(async (f) => [f, await readSound(f)] as const)))
  const total = Math.round(seconds * RATE)
  const placed = parts.map((p) => ({ ...files.get(p.file)!, gain: p.gain, from: Math.round(p.at * RATE), skip: Math.round(p.offset * RATE), length: Math.round(p.duration * RATE) }))
  function* blocks() {
    for (let base = 0; base < total; base += RATE) {
      const size = Math.min(RATE, total - base)
      const mix = new Float32Array(size * 2)
      for (const { pcm, channels, gain, from, skip, length } of placed) {
        const end = Math.min(base + size, from + Math.min(length, pcm.length / channels - skip))
        let level = 0
        for (let i = Math.max(base, from); i < end; i++) {
          const t = i - from
          if (t % GAIN_STEP === 0 || i === Math.max(base, from)) level = gain(t / RATE) / 32768
          const at = (t + skip) * channels
          mix[(i - base) * 2]! += pcm[at]! * level
          mix[(i - base) * 2 + 1]! += pcm[at + channels - 1]! * level
        }
      }
      yield Buffer.from(mix.buffer)
    }
  }
  await feedFfmpeg(['-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-i', '-', '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-ar', String(RATE), '-c:a', 'aac', '-b:a', '192k', out], blocks(), signal)
}
