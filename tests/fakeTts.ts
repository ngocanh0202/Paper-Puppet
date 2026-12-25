import type { AddressInfo } from 'node:net'
import Fastify from 'fastify'
import { sound } from './sounds.ts'

/** Giả server `apps/openai_speech.py` của VieNeu-TTS: cùng đường dẫn, dạng lỗi và WAV không ghi độ dài. */
export async function startFakeTts() {
  const app = Fastify({ forceCloseConnections: true })
  const heard: { input: string; voice: string }[] = []
  const answers: (number | (() => Promise<void>))[] = []
  app.get('/v1/voices', () => ({ object: 'list', data: ['Mai Anh', 'Xuân Vĩnh'].map((name) => ({ id: name, name, description: 'Giọng miền Bắc', gender: 'female', featured: true, aliases: [] })) }))
  app.post('/v1/audio/speech', async (req, reply) => {
    const { input, voice, response_format } = req.body as { input: string; voice: string; response_format: string }
    const next = answers.shift()
    if (typeof next === 'number') return reply.code(next).send({ error: { message: 'server busy', type: 'invalid_request_error', code: next } })
    heard.push({ input, voice })
    await next?.()
    if (response_format !== 'wav') return reply.code(400).send({ error: { message: 'format' } })
    const wav = sound([0.5, 0.5])
    wav.writeUInt32LE(0xffffffff, 4)
    wav.writeUInt32LE(0xffffffff, 40)
    return reply.type('audio/wav').send(wav)
  })
  await app.listen({ port: 0, host: '127.0.0.1' })
  return {
    url: `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`,
    heard,
    /** Các lượt đọc kế tiếp: số là mã lỗi, hàm là việc làm trong lúc đang đọc. */
    answer: (...next: typeof answers) => void answers.push(...next),
    close: () => app.close(),
  }
}
export type FakeTts = Awaited<ReturnType<typeof startFakeTts>>
