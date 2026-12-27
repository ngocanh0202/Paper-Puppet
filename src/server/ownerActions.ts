import { z } from 'zod'
import { mutate } from './assets.ts'
import type { Store } from './store.ts'

const OwnerActionsSchema = z.object({
  rev: z.number(),
  actions: z.array(z.object({ at: z.string(), action: z.string(), ownerSaid: z.string(), auto: z.string().optional() })),
})
const FILE = 'owner-actions.json'

/** Nhật ký các việc của chủ kênh mà agent làm thay, kèm lời chủ kênh đã nói, hoặc tập đang chạy tự động (`auto`). */
export class OwnerActions {
  constructor(private readonly store: Store) {}

  list = async () => (await this.store.read(FILE, OwnerActionsSchema)) ?? { rev: 0, actions: [] }

  async add(action: string, ownerSaid: string, auto?: string): Promise<void> {
    await mutate(this.store, FILE, OwnerActionsSchema, ({ actions }) => void actions.push({ at: new Date().toISOString(), action, ownerSaid: ownerSaid.replace(/\b(github_pat_|gh[pousr]_)\w+/g, '(token đã che)'), ...(auto && { auto }) }), { rev: 0, actions: [] })
  }
}
