import type { FastifyInstance } from 'fastify'

/**
 * Giữ cổng trước rồi mới khởi động. Khởi động có dọn các bản xuất dở từ lần chạy trước,
 * nên mở server lần thứ hai phải dừng ở cổng bận, không được dọn nhầm bản đang xuất.
 */
export async function serve(app: FastifyInstance, start: () => Promise<void>, port = 4310): Promise<string> {
  let ready = () => {}
  const started = new Promise<void>((resolve) => { ready = resolve })
  app.addHook('onRequest', () => started)
  const url = await app.listen({ port, host: '127.0.0.1' })
  await start()
  ready()
  return url
}
