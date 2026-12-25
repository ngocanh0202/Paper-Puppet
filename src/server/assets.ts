import type { ZodType } from 'zod'
import type { ImageAsset } from '../shared/schema.ts'
import { NotFoundError } from './errors.ts'
import { BadBackgroundError, cutout } from './images.ts'
import type { Job } from './jobs.ts'
import { ConflictError, type Store } from './store.ts'

/** Lưu hình của một job. Dùng `job.id` làm tên nên nhận lại cùng job không tạo hình thứ hai. */
export async function saveAsset(store: Store, dir: string, job: Job, image: Buffer, extra: Pick<ImageAsset, 'styleVersion' | 'warning'>, cut = true): Promise<ImageAsset> {
  const asset: ImageAsset = {
    id: job.id, file: `${dir}/${job.id}.png`, status: 'pending', seed: job.params.seed,
    prompt: job.params.prompt, workflow: job.workflow, createdAt: new Date().toISOString(), ...extra,
  }
  await saveOnce(store, asset.file, image)
  if (!cut) return asset
  try {
    const cutImage = await cutout(image)
    asset.cutoutFile = `${dir}/${job.id}.cut.png`
    await saveOnce(store, asset.cutoutFile, cutImage)
  } catch (e) {
    if (!(e instanceof BadBackgroundError)) throw e
    asset.warning = e.message
  }
  return asset
}

async function saveOnce(store: Store, rel: string, data: Buffer): Promise<void> {
  await store.saveMedia(rel, data).catch((e) => {
    if (e.code !== 'EEXIST') throw e
  })
}

/** Sửa tài liệu từ phía hệ thống: gặp xung đột thì đọc bản mới nhất rồi làm lại, để không đè thao tác của chủ kênh. Có `initial` thì tài liệu chưa có sẽ được tạo từ đó. */
export async function mutate<T extends { rev: number }>(store: Store, rel: string, schema: ZodType<T>, change: (doc: T) => void, initial?: T): Promise<T> {
  for (;;) {
    const doc = (await store.read(rel, schema)) ?? structuredClone(initial)
    if (!doc) throw new NotFoundError(`Không tìm thấy ${rel}`)
    change(doc)
    try {
      return await store.write(rel, doc, doc.rev)
    } catch (e) {
      if (!(e instanceof ConflictError)) throw e
    }
  }
}
