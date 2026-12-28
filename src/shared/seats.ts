import { nameKey } from './names.ts'
import { matchPart } from './paper/match.ts'
import type { StanceName } from './paper/stance.ts'

/** Chỗ ngồi trên một đồ vật: `x` lệch khỏi giữa bao nhiêu bề ngang, `y` cao bao nhiêu phần chiều cao tính từ chân. `rim`: từ đây trở xuống đồ vật che phía trước người, như thành nôi, mạn thuyền. */
export interface Seat { x: number; y: number; rim?: number; pose: StanceName }
const SEATS: Record<string, Seat> = {
  'nôi|cũi|cradle|crib': { x: 0, y: 0.5, rim: 0.84, pose: 'nam' },
  '!ngựa|horse|chiến mã|ngựa sắt': { x: -0.06, y: 0.58, pose: 'cuoi' },
  '!voi|elephant': { x: 0.02, y: 0.86, pose: 'cuoi' },
  '!trâu|!bò|buffalo|cow': { x: -0.08, y: 0.74, pose: 'cuoi' },
  '!hổ|tiger': { x: -0.05, y: 0.66, pose: 'cuoi' }, '!rồng|dragon': { x: 0, y: 0.6, pose: 'cuoi' }, '!rùa|turtle': { x: -0.05, y: 0.82, pose: 'ngoi' },
  'xe máy|motorbike|scooter': { x: -0.12, y: 0.62, pose: 'cuoi' },
  'ngai|ghế|chair|throne|seat': { x: 0, y: 0.42, pose: 'ngoi' },
  'giường|chõng|sập|phản|bed': { x: 0, y: 0.58, pose: 'ngoi' },
  'thuyền|đò|bè|boat|raft': { x: 0, y: 0.2, rim: 0.3, pose: 'ngoi' },
  'thúng|chum|vại|thùng|chậu|nồi|basket|jar|barrel': { x: 0, y: 0.4, rim: 0.9, pose: 'dung' },
  'xe kéo|xe bò|xe gỗ|cart|wagon': { x: 0, y: 0.6, pose: 'ngoi' },
}
const TABLE = Object.fromEntries(Object.entries(SEATS).map(([words, seat]) => [words, { name: '', words, seat }]))
const UNKNOWN: Seat = { x: 0, y: 0.62, pose: 'ngoi' }
/** Chưa biết là gì thì ngồi ở khoảng hai phần ba chiều cao. */
export const seatOf = (prop: string): Seat => TABLE[matchPart(TABLE, prop) ?? '']?.seat ?? UNKNOWN
export const sameProp = (a: string | undefined, b: string | undefined) => nameKey(a ?? '') === nameKey(b ?? '')
