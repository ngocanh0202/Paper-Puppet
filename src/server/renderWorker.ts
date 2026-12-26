import { parentPort, workerData } from 'node:worker_threads'
import { drawFrame, imageKeys, scenesNear, type FrameInput } from '../shared/draw.ts'
import type { Sprite } from '../shared/sprite.ts'
import { FPS } from '../shared/timeline.ts'
import { feedFfmpeg } from './audio.ts'
import { contextOf, layers, loadSprites, newCanvas } from './canvas.ts'

export interface WorkerInput extends Omit<FrameInput, 'images' | 'layer'> { files: Record<string, string> }
/** Đoạn khung hình [from, to) ghi ra `file`. */
export interface Chunk { from: number; to: number; file: string }
export type WorkerReply = { frames: number } | { done: true } | { error: string }

const input = workerData as WorkerInput
const { width, height, timeline } = input
const canvas = newCanvas(width, height)
const ctx = contextOf(canvas)
const layer = layers()
let images = new Map<string, Sprite>()

async function* frames({ from, to }: Chunk) {
  for (let i = from; i < to; i++) {
    drawFrame(ctx, { ...input, images, layer }, i / FPS)
    // data() trả về một bản riêng, nên vẽ khung kế tiếp không làm hỏng khung đang gửi.
    yield canvas.data()
    parentPort!.postMessage({ frames: 1 } satisfies WorkerReply)
  }
}

const abort = new AbortController()
let busy: Promise<void> = Promise.resolve()
parentPort!.on('message', async (message: Chunk | 'stop') => {
  if (message === 'stop') {
    abort.abort()
    await busy
    process.exit()
  }
  busy = draw(message)
})

async function draw(chunk: Chunk): Promise<void> {
  try {
    images = await loadSprites(input.files, imageKeys({ scenes: scenesNear(timeline, chunk.from / FPS, chunk.to / FPS) }), images)
    await feedFfmpeg([
      '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${width}x${height}`, '-r', String(FPS), '-i', '-',
      '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-threads', '2', chunk.file,
    ], frames(chunk), abort.signal, true)
    parentPort!.postMessage({ done: true } satisfies WorkerReply)
  } catch (e) {
    parentPort!.postMessage({ error: (e as Error).message } satisfies WorkerReply)
  }
}
