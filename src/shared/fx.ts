import { z } from 'zod'

export const FX_GROUPS = { transition: 'Chuyển cảnh', overlay: 'Phủ lên cảnh', mark: 'Nhấn nhân vật' } as const
export type FxGroup = keyof typeof FX_GROUPS
interface Fx {
  name: string
  group: FxGroup
  /** Độ dài mặc định; 0 là kéo tới hết cảnh. */
  seconds: number
  /** Hợp lúc nào, để chủ kênh và AI chọn. */
  when: string
  /** Tiếng hợp với nó, id trong bộ tiếng có sẵn. */
  sound: string
}
const fx = (group: FxGroup, name: string, seconds: number, sound: string, when: string): Fx => ({ group, name, seconds, sound: `pack-${sound}`, when })
export const FX = {
  'lat-trang': fx('transition', 'Lật trang giấy', 0.9, 'mo-thu', 'sang ý mới, kể tiếp chuyện'),
  'xe-giay': fx('transition', 'Xé giấy', 0.9, 'mo-thu', 'bất ngờ, kế hoạch đổ bể'),
  'man-giay': fx('transition', 'Màn giấy khép mở', 1.1, 'dong-cua', 'mở màn, hết một hồi'),
  'lo-tron': fx('transition', 'Khép lỗ tròn', 1.2, 'plop', 'kết một câu đùa, hết phần'),
  mua: fx('overlay', 'Mưa giấy', 0, 'mua', 'cảnh buồn, chờ đợi'),
  chop: fx('overlay', 'Tia chớp', 1.2, 'sam-1', 'tin dữ, câu nói quá đà'),
  khoi: fx('overlay', 'Khói bụi', 2.2, 'go-gay', 'va chạm, thuyền đâm vào cọc'),
  'la-roi': fx('overlay', 'Lá rơi', 0, 'gio', 'cảnh vắng, khoảng lặng ngượng ngùng'),
  'cham-hoi': fx('mark', 'Dấu "!?" bật ra', 1.8, 'boing', 'nghe tin khó tin, giật mình'),
  'tia-sang': fx('mark', 'Tia giấy sau lưng', 3, 'cong-1', 'oai phong, hoặc oai giả'),
  'sao-choang': fx('mark', 'Sao quay choáng váng', 2.8, 'xoong-noi', 'bị đánh, tính sai, thua đau'),
  'bong-den': fx('mark', 'Nảy ra ý tưởng', 2.4, 'chuong', 'nghĩ ra kế hay, hoặc kế dở'),
} satisfies Record<string, Fx>
export type FxName = keyof typeof FX
export const FX_NAMES = Object.keys(FX) as [FxName, ...FxName[]]
export const isFx = (name: string | undefined): name is FxName => name !== undefined && Object.hasOwn(FX, name)
export const isTransition = (name: string | undefined) => isFx(name) && FX[name].group === 'transition'
/** Kéo tới hết cảnh khi chưa ai đặt độ dài. */
export const lastsScene = (name: string | undefined) => isFx(name) && FX[name].seconds === 0
/** Những hiệu ứng có chỗ đứng riêng nên dời và phóng to được. */
export const isPlaced = (name: string | undefined) => isFx(name) && (FX[name].group === 'mark' || name === 'khoi')

/** Hiệu ứng của cảnh. Không có `lineId` là đầu cảnh; `at: 'end'` là ngay khi đọc xong câu; `who` là người được nhấn. */
export const SceneFxSchema = z.object({ name: z.enum(FX_NAMES), lineId: z.string().optional(), at: z.enum(['start', 'end']).optional(), who: z.string().optional() })
export type SceneFx = z.infer<typeof SceneFxSchema>
