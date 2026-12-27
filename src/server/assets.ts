import type { ZodType } from 'zod'
import type { ImageAsset } from '../shared/schema.ts'
import { SIZE_LIMIT } from '../shared/size.ts'
import { InvalidError, NotFoundError } from './errors.ts'
import { BadBackgroundError, cutout } from './images.ts'
import type { Job } from './jobs.ts'
import { ConflictError, type Store } from './store.ts'

/** Đặt cỡ so với người lớn; `null` là trả về cho app đoán. */
export function applySize(x: { size?: number; sizeBy?: 'owner' | 'agent' }, size: number | null, by: 'owner' | 'agent'): void {
  if (by === 'agent' && x.sizeBy === 'owner') throw new InvalidError('Chủ kênh đã tự đặt cỡ này. Chỉ đổi khi chủ kênh bảo, và gửi kèm ownerSaid')
  if (size !== null && !(size >= SIZE_LIMIT.min && size <= SIZE_LIMIT.max)) throw new InvalidError(`Cỡ phải từ ${SIZE_LIMIT.min} đến ${SIZE_LIMIT.max} lần người lớn`)
  delete x.size
  delete x.sizeBy
  if (size !== null) Object.assign(x, { size, sizeBy: by })
}

/** Lưu hình của một job. Dùng `job.id` làm tên nên nhận lại cùng job không tạo hình thứ hai. */
export async function saveAsset(store: Store, dir: string, job: Job, image: Buffer, extra: Pick<ImageAsset, 'styleVersion' | 'warning'>, cut = true): Promise<ImageAsset> {
  const asset: ImageAsset = {
    id: job.id, file: `${dir}/${job.id}.png`, status: 'pending', seed: job.params.seed,
    prompt: job.params.prompt, workflow: job.workflow, createdAt: new Date().toISOString(), ...extra,
  }
  await saveOnce(store, asset.file, image)
  if (cut) await cutInto(store, asset, `${dir}/${job.id}.cut.png`, image)
  return asset
}

/** Tách nền vào `file`. Không tách được thì ghi lý do vào hình. */
export async function cutInto(store: Store, asset: ImageAsset, file: string, image: Buffer): Promise<void> {
  try {
    const cutImage = await cutout(image)
    asset.cutoutFile = file
    await saveOnce(store, file, cutImage)
  } catch (e) {
    if (!(e instanceof BadBackgroundError)) throw e
    asset.warning = e.message
  }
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
