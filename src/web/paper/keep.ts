import type { OwnPart, OwnPartsView } from '../../shared/paper/own.ts'
import type { OwnGesture, OwnGesturesView } from '../../shared/paper/gesture.ts'
import type { OwnTurn, OwnTurnsView } from '../../shared/paper/turn.ts'

interface PartApi<Input> {
  addPart: (part: Input) => Promise<{ part: OwnPart }>
  parts: () => Promise<OwnPartsView>
  reviewPart: (id: string, status: 'approved', rev: number) => Promise<OwnPartsView>
}
interface TurnApi<Input> {
  addTurn: (turn: Input) => Promise<{ turn: OwnTurn }>
  turns: () => Promise<OwnTurnsView>
  reviewTurn: (id: string, status: 'approved', rev: number) => Promise<OwnTurnsView>
}
interface GestureApi<Input> {
  addGesture: (gesture: Input) => Promise<{ gesture: OwnGesture }>
  gestures: () => Promise<OwnGesturesView>
  reviewGesture: (id: string, status: 'approved', rev: number) => Promise<OwnGesturesView>
}
const TRIES = 4

/** Thứ vừa cất đã lưu ở bước đầu, nên bước duyệt vấp thì thử lại chứ không bắt cất lần nữa. */
async function approveNew<View extends { rev: number }>(id: string, view: () => Promise<View>, review: (id: string, status: 'approved', rev: number) => Promise<View>, failed: string): Promise<View> {
  for (let left = TRIES; ; left--) {
    try {
      return await review(id, 'approved', (await view()).rev)
    } catch (error) {
      if (left <= 1) throw new Error(failed, { cause: error })
    }
  }
}

/** Chủ kênh tự bấm cất thì coi như đã duyệt. */
export async function keepPart<Input>(part: Input, api: PartApi<Input>): Promise<OwnPartsView> {
  const { part: made } = await api.addPart(part)
  return approveNew(made.id, api.parts, api.reviewPart, `Món "${made.name}" đã cất nhưng chưa duyệt xong. Đừng cất lại, vào tab Kho, phần Món của tôi, bấm Duyệt ở thẻ của món`)
}
export async function keepTurn<Input>(turn: Input, api: TurnApi<Input>): Promise<OwnTurnsView> {
  const { turn: made } = await api.addTurn(turn)
  return approveNew(made.id, api.turns, api.reviewTurn, `Kiểu quay "${made.name}" đã lưu nhưng chưa duyệt xong. Đừng lưu lại, vào tab Kho, phần Kiểu quay, bấm Duyệt ở thẻ của nó`)
}
export async function keepGesture<Input>(gesture: Input, api: GestureApi<Input>): Promise<OwnGesturesView> {
  const { gesture: made } = await api.addGesture(gesture)
  return approveNew(made.id, api.gestures, api.reviewGesture, `Cử chỉ "${made.name}" đã lưu nhưng chưa duyệt xong. Đừng lưu lại, vào tab Kho, phần Cử chỉ, bấm Duyệt ở thẻ của nó`)
}

/** Lưu bản sửa của một thứ trong danh sách chung. Chỗ khác của danh sách đổi thì không sao; chính nó đổi từ lúc mở (`opened`) thì báo một lần, lưu lần nữa là ghi đè. */
export async function saveOver<Opened extends object, View extends { rev: number }>(opened: Opened, { view, find, send }: { view: () => Promise<View>; find: (view: View) => Partial<Opened> | undefined; send: (rev: number) => Promise<View> }): Promise<View> {
  const now = await view()
  const kept = find(now)
  const fields = Object.keys(opened) as (keyof Opened)[]
  if (kept && fields.some((k) => JSON.stringify(kept[k]) !== JSON.stringify(opened[k]))) {
    for (const k of fields) opened[k] = kept[k] as Opened[typeof k]
    throw new Error('Mục này vừa được sửa ở chỗ khác. Bấm lưu lần nữa để ghi đè, hoặc bấm Thôi rồi mở lại để xem bản mới')
  }
  return send(now.rev)
}
