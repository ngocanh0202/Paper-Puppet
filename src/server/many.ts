import { nameKey } from '../shared/names.ts'
import type { ClipPatch, ManyPatch, Place, Timeline } from '../shared/timeline.ts'
import { InvalidError } from './errors.ts'

const WHOLE: Place = { x: 0.5, y: 0.5, scale: 1, rotate: 0, flip: false }

/** Tách một lần sửa cho nhiều cảnh thành từng khối. `place` và `tall` ghi thiếu thì phần kia lấy của chính khối đó. */
export function expandMany({ scenes }: Timeline, many: ManyPatch[]): ClipPatch[] {
  // Hai mục cùng trúng một khối thì mục sau tính trên kết quả của mục trước.
  const seen = new Map<string, { place?: Place; tall?: Partial<Place> }>()
  return many.flatMap(({ track, ref, sceneIds, set, remove }): ClipPatch[] => {
    if (!remove && !Object.keys(set ?? {}).length) throw new InvalidError(`Mục many cho "${ref}" chưa có gì để sửa: cần set hoặc remove`)
    const strange = sceneIds?.find((id) => !scenes.some((s) => s.id === id))
    if (strange) throw new InvalidError(`Không có cảnh "${strange}" trong timeline`)
    const found = scenes.filter((s) => !sceneIds || sceneIds.includes(s.id)).flatMap((s) => s.clips.filter((c) => c.track === track && nameKey(c.ref ?? '') === nameKey(ref)).map((c): ClipPatch => {
      if (remove) return { sceneId: s.id, id: c.id, remove: true }
      const now = seen.get(c.id) ?? { place: c.place, tall: c.tall }
      const { place, tall, ...rest } = set!
      const next = { place: place ? { ...(now.place ?? WHOLE), ...place } : now.place, tall: tall ? { ...now.tall, ...tall } : now.tall }
      seen.set(c.id, next)
      return { sceneId: s.id, id: c.id, set: { ...rest, ...(place && { place: next.place }), ...(tall && { tall: next.tall }) } }
    }))
    if (!found.length) throw new InvalidError(`Không có khối ${track} "${ref}" nào trong ${sceneIds ? 'những cảnh này' : 'timeline'}. Xem tên đúng ở get_timeline`)
    return found
  })
}
