import { NARRATOR, type Scene, type SceneActor, type SceneCut } from '../shared/episode.ts'
import { isAct, isStrike } from '../shared/fx.ts'

/** Lời kể từ bấy nhiêu giây trở lên mà hình đứng nguyên thì chùng. */
const LONG = 4.5
/** Mỗi khung giữ chừng bấy nhiêu giây. */
const HOLD = 3.2
interface Line { lineId: string; speaker: string; seconds: number }

/** Chỗ tự đổi khung giữa lời kể dài: xen khung gần của từng người với khung đang dùng, hết câu thì trả khung cũ. Có gì đang chuyển động, hay đã có người đặt chỗ cắt trong câu, thì thôi. */
export function autoCuts({ actors, shot, cuts = [], fx = [] }: Scene, lines: Line[]): SceneCut[] {
  if ((shot?.move ?? 'yen') !== 'yen' || actors.some((a) => a.go || a.enter) || fx.some((f) => isStrike(f.name) || isAct(f.name))) return []
  // Cùng một chỗ thì người gần ống kính hơn, hoặc xếp sau trong danh sách, đứng trước và che người kia.
  const here = actors.filter((a) => a.depth !== 'xa')
  const near = (a: SceneActor) => (a.depth === 'gan' ? 100 : 0) + (a.look === 'lung' ? 10 : 0) + here.indexOf(a)
  const covered = (a: SceneActor) => here.some((b) => b.position === a.position && near(b) > near(a))
  const seen = here.filter((a) => a.look !== 'lung' && !covered(a)).map((a) => a.character)
  if (!seen.length) return []
  const faces = shot?.who && seen.includes(shot.who) ? [shot.who, ...seen.filter((x) => x !== shot.who)] : seen
  const at = (lineId: string, when: 'start' | 'end') => cuts.find((c) => c.lineId === lineId && c.part === undefined && (c.at ?? 'start') === when)
  const last = (lineId: string) => cuts.filter((c) => c.lineId === lineId && c.part !== undefined).sort((a, b) => b.part! - a.part!)[0]
  let now: Pick<SceneCut, 'size' | 'who'> = { size: shot?.size ?? (actors.length <= 2 ? 'trung' : 'toan'), ...(shot?.who && { who: shot.who }) }
  let turn = 0
  return lines.flatMap(({ lineId, speaker, seconds }, i): SceneCut[] => {
    now = at(lineId, 'start') ?? now
    const [base, inner, next] = [{ size: now.size, ...(now.who && { who: now.who }) }, last(lineId), lines[i + 1]]
    now = at(lineId, 'end') ?? inner ?? now
    if (speaker !== NARRATOR || seconds < LONG || inner) return []
    const count = Math.max(2, Math.round(seconds / HOLD))
    const close = base.size === 'toan' || base.size === 'trung'
    const out = Array.from({ length: count - 1 }, (_, k): SceneCut => ({
      lineId, part: Math.round((100 * (k + 1)) / count) / 100,
      ...(k % 2 ? base : close ? { size: 'can', who: faces[turn++ % faces.length]! } : { size: 'trung' }),
    }))
    if (count % 2 === 0 && next && !at(lineId, 'end') && !at(next.lineId, 'start')) out.push({ lineId, at: 'end', ...base })
    return out
  })
}
