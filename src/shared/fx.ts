import { z } from 'zod'

export const FX_GROUPS = { transition: 'Chuyển cảnh', overlay: 'Phủ lên cảnh', past: 'Hồi tưởng', mark: 'Nhấn nhân vật', strike: 'Đánh nhau', act: 'Đồ vật' } as const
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
  'gon-song': fx('transition', 'Gợn sóng hồi tưởng', 1.3, 'chuong', 'vào hoặc ra khỏi hồi tưởng, giấc mơ'),
  'lat-nam': fx('transition', 'Lật ngược năm', 1.5, 'mo-thu', 'nhảy về nhiều năm trước, hoặc trở lại'),
  'chay-giay': fx('transition', 'Cháy thủng giấy', 1.3, 'gio', 'nhớ lại chuyện đau, chiến tranh, mất mát'),
  mua: fx('overlay', 'Mưa giấy', 0, 'mua', 'cảnh buồn, chờ đợi'),
  chop: fx('overlay', 'Tia chớp', 1.2, 'sam-1', 'tin dữ, câu nói quá đà'),
  khoi: fx('overlay', 'Khói bụi', 2.2, 'go-gay', 'va chạm, thuyền đâm vào cọc'),
  'nuoc-ban': fx('overlay', 'Nước bắn tung', 1.1, 'roi-xuong-nuoc', 'giọt nước rơi trúng bát, sóng đập vào núi, người giẫm hay ngã xuống nước; who là thứ bị nước đập vào'),
  'khep-man': fx('overlay', 'Khép màn, hết phim', 0, 'dong-cua', 'cảnh cuối cùng của video: hai cánh màn khép lại rồi đóng luôn; đặt ở cuối câu cuối, tail khoảng 2 giây'),
  'la-roi': fx('overlay', 'Lá rơi', 0, 'gio', 'cảnh vắng, khoảng lặng ngượng ngùng'),
  'giay-o': fx('past', 'Giấy ố vàng', 0, 'chuong', 'cảnh trong quá khứ, vẫn thấy rõ nét mặt'),
  'trang-album': fx('past', 'Ảnh trong album', 0, 'mo-thu', 'kỷ niệm, chuyện xưa kể lại cho vui'),
  'roi-bong': fx('past', 'Rối bóng', 0, 'gio', 'truyền thuyết, chuyện bí ẩn; không thấy nét mặt'),
  'bang-gio': fx('past', 'Bảng thời gian', 2.9, 'go-keu-cot-ket', 'ghi mốc thời gian, như "3 năm trước", "5 phút trước"'),
  'cham-hoi': fx('mark', 'Dấu "!?" bật ra', 1.8, 'boing', 'nghe tin khó tin, giật mình'),
  'tia-sang': fx('mark', 'Tia giấy sau lưng', 3, 'cong-1', 'oai phong, hoặc oai giả'),
  'sao-choang': fx('mark', 'Sao quay choáng váng', 2.8, 'xoong-noi', 'bị đánh, tính sai, thua đau'),
  'bong-den': fx('mark', 'Nảy ra ý tưởng', 2.4, 'chuong', 'nghĩ ra kế hay, hoặc kế dở'),
  'mo-hoi': fx('mark', 'Toát mồ hôi', 2, 'plop', 'chột dạ, nói dối sắp bị lộ, bị hỏi trúng chỗ hiểm; hợp với cận cảnh'),
  'toi-mat': fx('mark', 'Mặt tối sầm', 2.4, 'cong-1', 'đứng hình vì xấu hổ, nghe câu quá vô lý, hết đường chối'),
  'xi-khoi': fx('mark', 'Xì khói', 2.4, 'plop', 'tức không nói nên lời, bị chọc đúng chỗ; đặt lên người nghe trong lúc người kia vẫn nói tỉnh bơ'),
  'bang-gac': fx('mark', 'Dán băng gạc', 0, 'plop', 'vừa bị đánh, bị ngã; dán lại ở mọi cảnh sau đó để người xem nhớ là họ đang đau'),
  'don-chem': fx('strike', 'Chém', 1.9, 'kiem-va-2', 'một nhát chém, người kia loạng choạng'),
  'don-dam': fx('strike', 'Đấm', 1.9, 'boing', 'đấm một cú, người kia bật ra'),
  'don-do': fx('strike', 'Đánh bị đỡ', 1.9, 'kiem-va-1', 'đánh nhưng bị đỡ, hai bên ngang sức'),
  'don-huc': fx('strike', 'Húc văng', 0, 'dong-cua', 'cưỡi ngựa hoặc chạy lao vào, người kia bay đi'),
  'don-quet': fx('strike', 'Quét ngã cả đám', 0, 'go-gay', 'một nhát quét, mọi người phía trước ngã hết'),
  'gay-doi': fx('act', 'Gãy đôi', 0, 'go-gay', 'vũ khí gãy, đồ vật hỏng; hai nửa văng ra rồi nằm đó'),
  'gay-tren-tay': fx('act', 'Gãy trên tay', 0, 'go-gay', 'vũ khí đang cầm gãy đúng lúc trúng đòn: ngọn văng ra rồi nằm dưới đất, trên tay còn khúc gốc; đặt cùng câu với đòn đánh'),
  'nho-len': fx('act', 'Nhổ lên', 0, 'go-keu-cot-ket', 'nhổ cây, giật lấy một món đồ rồi cầm trên tay'),
  'mac-vao': fx('act', 'Mặc vào', 0.8, 'mo-thu', 'mặc áo, đội mũ, khoác giáp: món đồ bay vào người rồi biến mất; ngay sau đó đổi sang nhân vật đã mặc'),
  'cam-lay': fx('act', 'Cầm lấy', 0, 'vut-qua', 'cầm, nhặt, nhận một món rồi mang theo; người khác cầm cùng món ở câu sau là trao tay'),
  'moc-len': fx('act', 'Mọc lên', 1.2, 'go-keu-cot-ket', 'núi mọc, nước dâng, cây lớn vụt; món đồ chưa hiện trước lúc mọc'),
  'nhay-ra': fx('act', 'Nhảy ra', 1, 'boing', 'con cá nhảy khỏi giày, món đồ bật ra từ một người; chưa hiện trước lúc nhảy'),
  'roi-xuong': fx('act', 'Rơi xuống', 0.8, 'plop', 'cởi giáp, tụt mất đồ, đánh rơi; đồ vật chưa hiện trước lúc rơi'),
  'chom-len': fx('act', 'Chồm hai chân trước', 2.2, 'go-keu-cot-ket', 'ngựa hí, dọa, trước khi phun lửa hay lao tới; người đang cưỡi ngửa theo'),
  'phun-lua': fx('act', 'Phun lửa', 2.4, 'gio', 'ngựa sắt, rồng phun lửa từ miệng về phía trước; đặt cùng lúc với chồm lên thì lửa đi theo miệng'),
  'bay-len': fx('act', 'Bay lên trời', 0, 'gio', 'bay về trời, cả người lẫn vật đang cưỡi'),
} satisfies Record<string, Fx>
export type FxName = keyof typeof FX
export const FX_NAMES = Object.keys(FX) as [FxName, ...FxName[]]
export const isFx = (name: string | undefined): name is FxName => name !== undefined && Object.hasOwn(FX, name)
export const isTransition = (name: string | undefined) => isFx(name) && FX[name].group === 'transition'
export type StrikeName = Extract<FxName, `don-${string}`>
/** Đòn đánh: `who` đánh `foe`. */
export const isStrike = (name: string | undefined): name is StrikeName => isFx(name) && FX[name].group === 'strike'
export type ActName = Extract<FxName, 'gay-doi' | 'gay-tren-tay' | 'nho-len' | 'mac-vao' | 'cam-lay' | 'moc-len' | 'nhay-ra' | 'roi-xuong' | 'chom-len' | 'phun-lua' | 'bay-len'>
/** Đồ vật tự chuyển động. `who` là đồ vật (gãy, rơi, bay) hoặc người (nhổ, cầm, bay); `foe` là đồ vật bị lấy, hoặc người mà món đồ rơi, nhảy ra. */
export const isAct = (name: string | undefined): name is ActName => isFx(name) && FX[name].group === 'act'
/** Hiệu ứng mà `who` là người, `foe` là đạo cụ người đó lấy. */
export const isTaking = (name: string | undefined) => name === 'nho-len' || name === 'mac-vao' || name === 'cam-lay'
/** Món đồ (`who`) đi ra từ một người (`foe`), không có ai cũng được. */
export const comesFrom = (name: string | undefined) => name === 'roi-xuong' || name === 'nhay-ra'
/** Món đồ chưa hiện trước khi hiệu ứng bắt đầu. */
export const appears = (name: string | undefined) => comesFrom(name) || name === 'moc-len'
/** Sai chỗ nào thì nói cần gì, đúng thì trả về `undefined`. */
export function actProblem(name: ActName, { who, foe }: { who?: string; foe?: string }, isPerson: (x: string) => boolean, isThing: (x: string) => boolean): string | undefined {
  const label = `Hiệu ứng "${FX[name].name}"`
  if (isTaking(name)) {
    if (!who || !isPerson(who)) return `${label} cần who là người ${name === 'nho-len' ? 'nhổ' : name === 'mac-vao' ? 'mặc' : 'cầm'} đang có trong cảnh`
    return foe && isThing(foe) ? undefined : `${label} cần foe là tên một đạo cụ trong cảnh`
  }
  if (name === 'gay-tren-tay') {
    if (!who || !isPerson(who)) return `${label} cần who là người đang cầm món đồ, đang có trong cảnh`
    return foe === undefined ? undefined : `${label} không dùng foe`
  }
  if (name === 'bay-len') {
    if (!who || !(isPerson(who) || isThing(who))) return `${label} cần who là một người hoặc đạo cụ trong cảnh`
    return foe === undefined ? undefined : `${label} không dùng foe`
  }
  if (!who || !isThing(who)) return `${label} cần who là tên một đạo cụ trong cảnh`
  if (foe !== undefined && !comesFrom(name)) return `${label} không dùng foe`
  if (foe !== undefined && !isPerson(foe)) return `${label}: foe phải là người ${name === 'nhay-ra' ? 'mà món đồ nhảy ra' : 'làm rơi'}, đang có trong cảnh`
  return undefined
}
/** Đổi cả hình của cảnh sang kiểu quá khứ. */
export const isPast = (name: string | undefined): name is FxName => isFx(name) && FX[name].group === 'past' && name !== 'bang-gio'
/** Những hiệu ứng có chữ riêng, và chữ gợi ý. */
export const FX_TEXT: Partial<Record<FxName, string>> = { 'bang-gio': '3 năm trước', 'lat-nam': '938-934' }
export const SIGN_TEXT = 'Hồi đó'
/** Kéo tới hết cảnh khi chưa ai đặt độ dài. */
export const lastsScene = (name: string | undefined) => isFx(name) && FX[name].seconds === 0
/** Những hiệu ứng có chỗ đứng riêng nên dời và phóng to được. */
export const isPlaced = (name: string | undefined) => isFx(name) && (FX[name].group === 'mark' || name === 'khoi' || name === 'nuoc-ban')

/** Hiệu ứng của cảnh. Không có `lineId` là đầu cảnh; `at: 'end'` là ngay khi đọc xong câu; `who` là người được nhấn, hoặc người ra đòn; `foe` là người bị đánh, `fall` là có ngã hay không; `text` là chữ trên bảng thời gian, hoặc hai năm của "lat-nam" như "938-934". */
export const SceneFxSchema = z.object({ name: z.enum(FX_NAMES), lineId: z.string().optional(), at: z.enum(['start', 'end']).optional(), who: z.string().optional(), foe: z.string().optional(), fall: z.boolean().optional(), text: z.string().trim().min(1).max(40).optional() })
export type SceneFx = z.infer<typeof SceneFxSchema>
