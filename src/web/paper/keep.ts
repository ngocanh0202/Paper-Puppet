import type { OwnPart, OwnPartsView } from '../../shared/paper/own.ts'

interface PartApi<Input> {
  addPart: (part: Input) => Promise<{ part: OwnPart }>
  parts: () => Promise<OwnPartsView>
  reviewPart: (id: string, status: 'approved', rev: number) => Promise<OwnPartsView>
}
const TRIES = 4

/** Chủ kênh tự bấm cất thì coi như đã duyệt. Món đã lưu ở bước đầu, nên bước duyệt vấp thì thử lại chứ không bắt cất lần nữa. */
export async function keepPart<Input>(part: Input, api: PartApi<Input>): Promise<OwnPartsView> {
  const { part: made } = await api.addPart(part)
  for (let left = TRIES; ; left--) {
    try {
      return await api.reviewPart(made.id, 'approved', (await api.parts()).rev)
    } catch (error) {
      if (left <= 1) throw new Error(`Món "${made.name}" đã cất nhưng chưa duyệt xong. Đừng cất lại, vào tab Kho, phần Món của tôi, bấm Duyệt ở thẻ của món`, { cause: error })
    }
  }
}
