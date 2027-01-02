import type { FastifyInstance } from 'fastify'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { z } from 'zod'
import { AGENTS, type AgentName } from '../shared/agents.ts'
import { ThemeSchema, type StatusView } from '../shared/settings.ts'
import { backup } from './backup.ts'
import { OWNER_ONLY } from './episodeRoutes.ts'
import { InvalidError } from './errors.ts'
import { guide } from './guides.ts'
import type { Services } from './services.ts'
import { VERSION } from './settings.ts'

const Rev = z.number().int()
const Bodies = {
  change: z.object({ theme: ThemeSchema.optional(), tray: z.boolean().optional(), startup: z.boolean().optional(), comfyUrl: z.string().optional(), voiceUrl: z.string().optional(), voiceDir: z.string().optional(), omniUrl: z.string().optional(), omniDir: z.string().optional(), resultsDir: z.string().optional(), rev: Rev }),
  backup: z.object({ folder: z.string().min(1).optional() }),
  agent: z.object({ connected: z.boolean() }),
  token: z.object({ token: z.string().max(500).nullable() }),
  dataDir: z.object({ dataDir: z.string().min(1), rev: Rev }),
}

/** `comfy`: tên card lần kiểm tra gần nhất, để không phải hỏi ComfyUI mỗi lần xem trạng thái. */
export function settingsRoutes(app: FastifyInstance, services: Omit<Services, 'start'>, comfy: () => string | null): void {
  const { settings, agents, store, queue, speech, renders, applySettings, restart, updates, transfer } = services

  app.get('/api/settings', () => settings.view())
  app.post('/api/settings', OWNER_ONLY, async (req) => {
    const { rev, ...patch } = Bodies.change.parse(req.body)
    await settings.change(patch, rev)
    applySettings()
    return settings.view()
  })
  let saving: Promise<unknown> | null = null
  /** Việc không tự chạy lại nếu dừng giữa chừng. */
  const lost = () => [speech.waiting && 'đang đọc giọng AI', renders.current() && 'đang xuất video', saving && 'đang sao lưu', transfer.busy()].filter((x) => typeof x === 'string')
  app.post('/api/settings/data-dir', OWNER_ONLY, async (req, reply) => {
    const { dataDir, rev } = Bodies.dataDir.parse(req.body)
    const busy = [...(queue.active() ? ['đang vẽ'] : []), ...lost()]
    if (settings.inApp && busy.length) throw new InvalidError(`Chưa đổi được vì ${busy.join(', ')}. Đợi xong hoặc dừng việc đó trước`)
    await settings.moveData(dataDir, rev)
    // Trả lời xong mới bật lại, để trang biết là đã nhận.
    reply.raw.once('finish', restart)
    return settings.view()
  })

  app.post('/api/backup', OWNER_ONLY, async (req) => {
    const { folder } = Bodies.backup.parse(req.body ?? {})
    if (saving) throw new InvalidError('Đang sao lưu dở. Đợi xong rồi hãy làm lại')
    if (folder && !isAbsolute(folder)) throw new InvalidError('Nơi sao lưu: cần đường dẫn đầy đủ')
    const to = folder ?? settings.get().backupDir ?? join(homedir(), 'Paper Puppet', 'Sao lưu')
    const work = backup(store, settings.dataDir, to)
    saving = work
    try {
      const made = await work
      await settings.remember({ backupDir: to, lastBackup: new Date().toISOString() })
      return made
    } finally {
      saving = null
    }
  })

  app.get('/api/update', () => updates.view())
  app.post('/api/update/check', () => updates.check())
  app.post('/api/update/token', OWNER_ONLY, (req) => updates.setToken(Bodies.token.parse(req.body).token))
  app.post('/api/update/install', OWNER_ONLY, () => updates.install(lost))

  app.get('/api/agents', () => agents.list())
  app.post<{ Params: { name: string } }>('/api/agents/:name', OWNER_ONLY, (req) => {
    const name = z.enum(Object.keys(AGENTS) as [AgentName]).parse(req.params.name)
    return agents.set(name, Bodies.agent.parse(req.body).connected)
  })
  app.get<{ Params: { name: string } }>('/api/guides/:name', (req) => guide(req.params.name))

  app.get('/api/status', (): StatusView => ({
    app: 'paper-puppet', version: VERSION, dataDir: settings.dataDir, theme: settings.get().theme, tray: settings.get().tray, startup: settings.get().startup, comfy: comfy(),
    drawing: queue.active(), failed: queue.list().filter((j) => j.state === 'failed').length, speaking: speech.waiting, render: renders.current(), backingUp: saving !== null, update: updates.brief(), lastRender: renders.last,
  }))
}
