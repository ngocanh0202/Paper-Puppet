import { approvedNow, stillToRedo } from '../shared/takes.ts'
import type { ItemKind } from '../shared/schema.ts'
import { StoryboardSchema, type BeatView, type BoardBeat, type BoardView, type Needs, type Scene, type SceneInput, type ScriptView, type Storyboard } from '../shared/episode.ts'
import { FX_TEXT, actProblem, isAct, isStrike, isTransition } from '../shared/fx.ts'
import type { Sound } from '../shared/sound.ts'
import { checkStaging, type StagingIssue } from '../shared/staging.ts'
import { mutate } from './assets.ts'
import type { CharacterService } from './characters.ts'
import { personOf, standIn } from '../shared/cast.ts'
import { sameName } from '../shared/names.ts'
import { isWider, moveProblem } from '../shared/shot.ts'
import { sameProp } from '../shared/seats.ts'
import { InvalidError, NotFoundError } from './errors.ts'
import type { LibraryService } from './library.ts'
import { EXPRESSIONS } from './prompts.ts'
import { clearAnswered, hash, newId, putNote, type ScriptService } from './script.ts'
import type { SoundService } from './sounds.ts'
import { ConflictError, type Store } from './store.ts'
import { checkGesture, type GestureService, type NamedGestures } from './gestures.ts'
import { checkTurn, type NamedTurns, type TurnService } from './turns.ts'

const MAX_SCENES = 40
/** Đủ cho một đám lính hay hội làng; đông hơn thì hình bé quá, không nhìn ra ai. */
const MAX_ACTORS = 8
const MAX_SOUNDS = 6
const MAX_FX = 4
const MAX_CUTS = 12
export const linesBasis = (beat: Pick<BeatView, 'lines'>) => hash(beat.lines)
export const approvalBasis = ({ basis, current }: BoardBeat) => hash([basis, current?.scenes])
interface Moves { turns: NamedTurns; gestures: NamedGestures }
const movesOf = (scenes: SceneInput[]) => new Set(scenes.flatMap((s) => s.actors.flatMap((a) => [a.turn, a.gesture])))
const empty = (): Storyboard => ({ rev: 0, beats: {} })

/** Lỗi mà một phép kiểm ném ra, đổi thành chữ. */
function* complaint(check: () => void): Generator<string> {
  try { check() } catch (e) {
    if (!(e instanceof InvalidError)) throw e
    yield e.message
  }
}

interface Rules { beat: BeatView; script: ScriptView; sounds: { id: string }[]; moves: Moves; inUse?: Set<string | undefined>
  /** Chủ kênh tự sửa thì không giới hạn số tiếng và hiệu ứng, vì dồn câu hay bỏ cảnh có thể làm chúng nhiều lên. */
  free?: boolean }

/** Mọi lỗi của một cảnh. */
function* wrongIn(scene: SceneInput, { beat: { lines }, script: { cast }, sounds, moves: { turns, gestures }, inUse = new Set(), free = false }: Rules): Generator<string> {
  const { background, props, actors, lineIds, sounds: cues = [], fx = [], shot, cuts = [] } = scene
  if (!background.trim()) yield ('Mỗi cảnh cần mô tả nền')
  if (actors.length > MAX_ACTORS) yield (`Mỗi cảnh có tối đa ${MAX_ACTORS} nhân vật`)
  if (!free && cues.length > MAX_SOUNDS) yield (`Mỗi cảnh có tối đa ${MAX_SOUNDS} tiếng động`)
  for (const { sound, lineId } of cues) {
    if (!sounds.some((s) => s.id === sound)) yield (`Kho không có âm thanh "${sound}". Lấy id ở list_sounds`)
    if (lineId !== undefined && !lineIds.includes(lineId)) yield (`Tiếng động gắn vào câu "${lineId}" không thuộc cảnh đó`)
  }
  if (!free && fx.length > MAX_FX) yield (`Mỗi cảnh có tối đa ${MAX_FX} hiệu ứng`)
  if (fx.filter((f) => isTransition(f.name)).length > 1) yield ('Mỗi cảnh chỉ có một hiệu ứng chuyển cảnh')
  for (const { name, lineId, who, foe, fall, text } of fx) {
    if (isAct(name)) {
      const wrong = actProblem(name, { who, foe }, (x) => actors.some((a) => a.character === x), (x) => props.some((p) => sameProp(p, x)))
      if (wrong) yield (wrong)
      if (fall !== undefined) yield (`"${name}" không phải đòn đánh nên không có fall`)
    }
    if (!isStrike(name) && !isAct(name) && (foe !== undefined || fall !== undefined)) yield (`"${name}" không phải đòn đánh nên không có foe, fall`)
    if (isStrike(name) && who === undefined) yield (`Đòn "${name}" cần who là người ra đòn`)
    if (isStrike(name) && name !== 'don-quet' && foe === undefined) yield (`Đòn "${name}" cần foe là người bị đánh`)
    if (!isAct(name) && foe !== undefined && (foe === who || !actors.some((a) => a.character === foe))) yield (`foe "${foe}" phải là một người khác đang có trong cảnh`)
    if (text !== undefined && !FX_TEXT[name]) yield (`Hiệu ứng "${name}" không có chữ. Chỉ ${Object.keys(FX_TEXT).join(', ')} mới dùng text`)
    if (lineId !== undefined && isTransition(name)) yield (`"${name}" là chuyển cảnh nên luôn ở đầu cảnh, đừng gắn vào câu`)
    if (lineId !== undefined && !lineIds.includes(lineId)) yield (`Hiệu ứng gắn vào câu "${lineId}" không thuộc cảnh đó`)
    if (name === 'nuoc-ban' && who === undefined) yield ('Hiệu ứng "nuoc-ban" cần who là người hoặc đạo cụ bị nước đập vào')
    if (!isAct(name) && who !== undefined && !actors.some((a) => a.character === who) && !(name === 'nuoc-ban' && props.some((p) => sameProp(p, who)))) yield (`Hiệu ứng nhắm vào "${who}" nhưng ${name === 'nuoc-ban' ? 'người hay đồ vật' : 'người'} này không có trong cảnh`)
  }
  if (!free && cuts.length > MAX_CUTS) yield (`Mỗi cảnh cắt khung tối đa ${MAX_CUTS} lần`)
  if (cuts.length && shot?.move === 'theo') yield ('Camera đang chạy theo người thì không cắt giữa cảnh được. Tách ra hai cảnh')
  if (new Set(cuts.map((c) => `${c.lineId}.${c.part ?? c.at ?? 'start'}`)).size < cuts.length) yield ('Có chỗ bị cắt khung hai lần cùng một lúc')
  for (const cut of cuts) { const wrong = moveProblem(scene, cut); if (wrong) yield (`Câu "${cut.lineId}": ${wrong}`) }
  if (shot?.move === 'lia-sang') yield ('Lia sang (lia-sang) chỉ đặt ở cuts, vì phải có khung ở trước để lia đi')
  if (shot?.move === 'lo-ra' && (!isWider(shot.size, 'can') || !actors.length)) yield ('Kéo ra để lộ ở đầu cảnh bắt đầu từ cận mặt một người, nên size phải rộng hơn: trung hoặc toan, và cảnh phải có người')
  for (const { lineId, at, part, size, who } of cuts) {
    if (part !== undefined && at !== undefined) yield ('Chỗ cắt khung chỉ dùng một trong hai: at là đầu hoặc cuối câu, part là giữa câu')
    if (!lineIds.includes(lineId)) yield (`Chỗ cắt khung gắn vào câu "${lineId}" không thuộc cảnh đó`)
    if (at === 'end' && lineId === lineIds.at(-1)) yield ('Cắt khung sau câu cuối thì hình chỉ kịp chớp một cái. Muốn thêm một hình sau câu cuối thì làm cảnh mới')
    const target = who ?? standIn(cast, actors)(lines.find((l) => l.id === lineId)?.speaker ?? '')
    if (size === 'qua-vai' && (actors.length < 2 || !actors.some((a) => a.character === target))) yield ('Qua vai cần ít nhất hai người trong cảnh, và who là người được nhìn')
    const near = size === 'can' || size === 'dac-ta' ? props : []
    if (who !== undefined && !actors.some((a) => a.character === who) && !near.some((p) => sameProp(p, who))) yield (`Chỗ cắt khung nhìn vào "${who}" nhưng người này không có trong cảnh`)
  }
  if (shot?.size === 'qua-vai' && (actors.length < 2 || !actors.some((a) => a.character === shot.who))) yield ('Qua vai cần ít nhất hai người trong cảnh, và who là người được nhìn. Người kia tự quay lưng ở mép khung')
  const things = shot?.size === 'can' || shot?.size === 'dac-ta' ? props : []
  if (shot?.who !== undefined && !actors.some((a) => a.character === shot.who) && !things.some((p) => sameProp(p, shot.who))) yield (`Camera nhìn vào "${shot.who}" nhưng người này không có trong cảnh`)
  if (shot?.move === 'theo' && !actors.length) yield ('Camera "theo" cần có người trong cảnh để chạy theo')
  for (const { character, go, goAt } of actors) {
    if (goAt === undefined) continue
    if (!go) yield (`"${character}" có goAt nhưng chưa có go. go là chỗ người đó đi tới`)
    if (!lineIds.includes(goAt)) yield (`"${character}" bắt đầu đi ở câu "${goAt}" không thuộc cảnh đó`)
  }
  for (const { character, gesture, gestureAt } of actors) {
    if (gestureAt === undefined) continue
    if (!gesture) yield (`"${character}" có gestureAt nhưng chưa có gesture. Lấy id ở list_gestures`)
    if (!lineIds.includes(gestureAt)) yield (`"${character}" làm cử chỉ ở câu "${gestureAt}" không thuộc cảnh đó`)
  }
  for (const { character, reacts = [] } of actors) for (const { lineId } of reacts) if (!lineIds.includes(lineId)) yield (`"${character}" phản ứng với câu "${lineId}" không thuộc cảnh đó`)
  for (const { character, heads = [] } of actors) for (const { lineId } of heads) if (!lineIds.includes(lineId)) yield (`"${character}" quay đầu ở câu "${lineId}" không thuộc cảnh đó`)
  for (const { character, on } of actors) if (on !== undefined && !props.some((p) => sameProp(p, on))) yield (`"${character}" ngồi trên "${on}" nhưng cảnh không có đạo cụ này. Thêm vào props, viết đúng cùng một tên`)
  for (const { character, expression, turn, gesture } of actors) {
    yield* complaint(() => checkTurn(turn, turns, inUse))
    yield* complaint(() => checkGesture(gesture, gestures, inUse, true))
    if (!cast.some((c) => c.slug === character)) yield (`"${character}" chưa có trong danh sách nhân vật (cast) của tập`)
    if (!Object.hasOwn(EXPRESSIONS, expression)) yield (`Không có biểu cảm "${expression}". Chọn một trong: ${Object.keys(EXPRESSIONS).join(', ')}`)
  }
}

/** Mọi lỗi của các cảnh trong một ý, để sửa một lần cho hết. */
function sceneProblems(scenes: SceneInput[], rules: Rules): string[] {
  const { lines } = rules.beat
  if (!scenes.length || scenes.length > MAX_SCENES) return [`Mỗi ý cần từ 1 đến ${MAX_SCENES} cảnh`]
  const problems = scenes.flatMap((s, i) => [...new Set(wrongIn(s, rules))].map((p) => `Cảnh ${i + 1}: ${p}`))
  const wanted = lines.map((l) => l.id)
  const given = scenes.flatMap((s) => s.lineIds)
  const extra = given.filter((id, i) => !wanted.includes(id) || given.indexOf(id) !== i)
  const missing = lines.filter((l) => !given.includes(l.id))
  problems.push(...new Set(extra.map((id) => `Câu "${id}" bị lặp hoặc không có trong lời của ý này`)), ...missing.map((l) => `Chưa cảnh nào chứa câu "${l.id}": ${l.text}`))
  if (!extra.length && !missing.length && given.some((id, i) => id !== wanted[i])) problems.push('Các câu trong cảnh phải theo đúng thứ tự của lời')
  return problems
}

function checkScenes(scenes: SceneInput[], rules: Rules): void {
  const problems = sceneProblems(scenes, rules)
  if (problems.length) throw new InvalidError(problems.length === 1 ? problems[0]! : `Có ${problems.length} lỗi, chưa lưu gì:\n${problems.map((p) => `- ${p}`).join('\n')}`)
}

const unapproved = ({ idea }: BeatView) => `Lời của ý "${idea}" chưa được duyệt, hoặc đã đổi sau khi duyệt`
export interface SceneDraft { beat: string; scenes: SceneInput[] }
export interface SceneCheck { beats: { beatId: string; idea: string; problems: string[] }[]; hints: StagingIssue[] }

export class StoryboardService {
  constructor(private readonly store: Store, private readonly script: ScriptService, private readonly characters: CharacterService, private readonly library: LibraryService, private readonly sounds: SoundService, private readonly turns: TurnService, private readonly gestures: GestureService) {}

  /** Chỉ hiện các ý đang có trong kịch bản; cảnh của ý đã bỏ vẫn nằm trong file. */
  async get(slug: string): Promise<BoardView> {
    const script = await this.script.get(slug)
    const board = await this.read(slug)
    return {
      rev: board.rev,
      beats: (script?.beats ?? []).map((beat) => {
        const entry = board.beats[beat.id] ?? { edited: false }
        const stale = Boolean(entry.current) && (beat.stale || entry.basis !== linesBasis(beat))
        return { ...entry, beatId: beat.id, stale, approved: !stale && beat.approved && entry.approvedBasis === approvalBasis(entry) }
      }),
    }
  }

  /** Ý chưa có cảnh, hoặc cảnh mới chỉ có AI đụng tới, thì dùng luôn; còn lại thì chờ chủ kênh nhận. */
  async propose(slug: string, beatId: string, scenes: SceneInput[], answeredNote?: string): Promise<BoardView> {
    const { script, beat } = await this.find(slug, beatId)
    if (!beat.approved) throw new InvalidError(unapproved(beat))
    checkScenes(scenes, { beat, script, sounds: await this.sounds.list(), moves: await this.moves() })
    await mutate(this.store, this.path(slug), StoryboardSchema, (board) => {
      const entry = (board.beats[beatId] ??= { edited: false })
      if (entry.note && !answeredNote?.trim()) throw new InvalidError(`Chủ kênh có nhận xét: "${entry.note}". Hãy sửa theo và gửi kèm answeredNote`)
      // Tập làm từ bản cũ không ghi settled: không biết ai đã đụng vào thì coi như của chủ kênh.
      const free = entry.settled === false && !entry.edited && !entry.approvedBasis && !entry.proposal && !entry.note
      clearAnswered(entry, answeredNote)
      const left = entry.current && free ? [...entry.current.scenes] : []
      // Cảnh giữ đúng các câu cũ thì giữ id, vì timeline bám theo id.
      const idOf = ({ lineIds }: SceneInput) => { const i = left.findIndex((s) => s.lineIds.join() === lineIds.join()); return i < 0 ? newId() : left.splice(i, 1)[0]!.id }
      const set = { id: newId(), scenes: scenes.map((s) => ({ ...s, id: idOf(s) })) }
      if (entry.current && !free) entry.proposal = set
      else Object.assign(entry, { current: set, basis: linesBasis(beat), settled: false })
    }, empty())
    return this.get(slug)
  }

  /** Kiểm thử cảnh mà không lưu gì: cảnh gửi kèm, hoặc mọi cảnh đang có. Lời nhắc xét cả tập, cảnh gửi kèm thế chỗ cảnh đang có. */
  async check(slug: string, drafts?: SceneDraft[]): Promise<SceneCheck> {
    const script = await this.script.get(slug)
    if (!script) throw new InvalidError('Tập này chưa có kịch bản')
    const lost = drafts?.find((d) => !script.beats.some((b) => b.id === d.beat))
    if (lost) throw new NotFoundError(`Không có ý "${lost.beat}" trong kịch bản`)
    const [board, sounds, moves] = await Promise.all([this.read(slug), this.sounds.list(), this.moves()])
    const beats: SceneCheck['beats'] = []
    const shown = script.beats.flatMap((beat) => {
      const sent = drafts?.find((d) => d.beat === beat.id)?.scenes
      const saved = board.beats[beat.id]?.current?.scenes
      const scenes = sent ?? saved
      if (!scenes) return []
      if (sent || !drafts) beats.push({ beatId: beat.id, idea: beat.idea, problems: [...(beat.approved ? [] : [unapproved(beat)]), ...sceneProblems(scenes, { beat, script, sounds: sent ? sounds : [...sounds, ...scenes.flatMap((s) => (s.sounds ?? []).map((c) => ({ id: c.sound })))], moves, inUse: movesOf(saved ?? []), free: !sent })] })
      return [{ beatId: beat.id, scenes: scenes.map((s, i) => ({ id: `${beat.id}.${i + 1}`, ...s })) }]
    })
    return { beats, hints: checkStaging(script, shown) }
  }

  /** `seen`: id của đề xuất chủ kênh đang xem, vì agent có thể vừa thay nó. */
  acceptProposal(slug: string, beatId: string, rev: number, seen?: string): Promise<BoardView> {
    return this.change(slug, beatId, rev, (entry, beat, script, sounds, moves) => {
      const { proposal } = entry
      if (!proposal) throw new InvalidError('Ý này không có đề xuất đang chờ')
      if (seen && proposal.id !== seen) throw new ConflictError()
      checkScenes(proposal.scenes, { beat, script, sounds, moves, inUse: movesOf(proposal.scenes) })
      Object.assign(entry, { current: proposal, basis: linesBasis(beat), edited: false, settled: true })
      delete entry.proposal
    })
  }

  declineProposal(slug: string, beatId: string, note: string | undefined, rev: number, seen?: string): Promise<BoardView> {
    return this.change(slug, beatId, rev, (entry) => {
      if (seen && entry.proposal?.id !== seen) throw new ConflictError()
      delete entry.proposal
      entry.settled = true
      if (note?.trim()) putNote(entry, note)
    })
  }

  editScenes(slug: string, beatId: string, scenes: Scene[], rev: number): Promise<BoardView> {
    return this.change(slug, beatId, rev, (entry, beat, script, sounds, moves) => {
      if (new Set(scenes.map((s) => s.id)).size !== scenes.length) throw new InvalidError('Có hai cảnh trùng id')
      checkScenes(scenes, { beat, script, sounds, moves, inUse: movesOf(entry.current?.scenes ?? []), free: true })
      entry.edited ||= hash(scenes) !== hash(entry.current?.scenes)
      entry.current = { id: entry.current?.id ?? newId(), scenes }
      entry.basis = linesBasis(beat)
    })
  }

  setNote(slug: string, beatId: string, note: string, rev: number): Promise<BoardView> {
    return this.change(slug, beatId, rev, (entry) => {
      putNote(entry, note)
      if (entry.note && entry.current) entry.settled = true
    })
  }

  approve(slug: string, beatId: string, approved: boolean, rev: number): Promise<BoardView> {
    return this.change(slug, beatId, rev, (entry, beat) => {
      if (!approved) return void delete entry.approvedBasis
      if (!entry.current) throw new InvalidError('Ý này chưa có cảnh để duyệt')
      if (entry.proposal) throw new InvalidError('Còn một đề xuất chưa xem. Hãy nhận hoặc từ chối trước')
      if (!beat.approved) throw new InvalidError('Hãy duyệt lời của ý này trước')
      if (entry.basis !== linesBasis(beat)) throw new InvalidError('Lời đã đổi sau khi chia cảnh. Hãy xem lại và lưu cảnh trước')
      entry.approvedBasis = approvalBasis(entry)
      entry.settled = true
    })
  }

  /** Mọi nhân vật (slug), nền và đạo cụ (tên) có mặt trong các cảnh đang dùng. */
  async used(slug: string): Promise<{ characters: Set<string> } & Record<ItemKind, string[]>> {
    const [script, board] = await Promise.all([this.script.get(slug), this.read(slug)])
    const scenes = (script?.beats ?? []).flatMap(({ id }) => board.beats[id]?.current?.scenes ?? [])
    return { characters: new Set(scenes.flatMap((s) => s.actors.map((a) => a.character))), background: scenes.map((s) => s.background), prop: scenes.flatMap((s) => s.props) }
  }

  async needs(slug: string): Promise<Needs> {
    const script = await this.script.get(slug)
    const [board, known, backgrounds, props] = await Promise.all([
      this.read(slug), this.characters.list(), this.library.approvedNames('background'), this.library.approvedNames('prop'),
    ])
    const used = await this.used(slug)
    const needs: Needs = { characters: [], expressions: [], backgrounds: [], props: [] }
    const gather = (list: Needs['props'], text: string, beatId: string, have: string[]) => {
      const description = text.trim().replace(/\s+/g, ' ')
      if (!description || have.some((name) => sameName(name, description))) return
      const same = list.find((x) => sameName(x.description, description))
      if (!same) list.push({ description, beatIds: [beatId] })
      else if (!same.beatIds.includes(beatId)) same.beatIds.push(beatId)
    }
    for (const { id } of script?.beats ?? []) {
      for (const { background, props: wanted, actors } of board.beats[id]?.current?.scenes ?? []) {
        gather(needs.backgrounds, background, id, backgrounds)
        for (const prop of wanted) gather(needs.props, prop, id, props)
        for (const { character, expression } of actors) {
          const drawn = known.find((c) => c.slug === character)
          if (!drawn) {
            if (!needs.characters.some((c) => c.slug === character)) needs.characters.push(script!.cast.find((c) => c.slug === character)!)
          } else if (!approvedNow(drawn)[expression]
            && !needs.expressions.some((e) => e.character === character && e.expression === expression)) {
            needs.expressions.push({ character, expression })
          }
        }
      }
    }
    // Đang đổi style thì còn phải vẽ lại cả những biểu cảm video đang dùng.
    for (const c of known.filter((k) => used.characters.has(k.slug))) {
      for (const expression of stillToRedo(c)) {
        if (!needs.expressions.some((e) => e.character === c.slug && e.expression === expression)) needs.expressions.push({ character: c.slug, expression })
      }
    }
    return needs
  }

  private async find(slug: string, beatId: string): Promise<{ script: ScriptView; beat: BeatView }> {
    const script = await this.script.get(slug)
    const beat = script?.beats.find((b) => b.id === beatId)
    if (!script || !beat) throw new NotFoundError(`Không có ý "${beatId}" trong kịch bản`)
    return { script, beat }
  }

  private async moves(): Promise<Moves> {
    const [turns, gestures] = await Promise.all([this.turns.usable(), this.gestures.usable()])
    return { turns, gestures }
  }

  private async change(slug: string, beatId: string, rev: number, edit: (entry: BoardBeat, beat: BeatView, script: ScriptView, sounds: Sound[], moves: Moves) => void): Promise<BoardView> {
    const { script, beat } = await this.find(slug, beatId)
    // Kể cả tiếng đã bỏ khỏi kho: cảnh đang dùng nó vẫn phải sửa được.
    const [board, sounds, moves] = await Promise.all([this.read(slug), this.sounds.all(), this.moves()])
    if (board.rev !== rev) throw new ConflictError()
    edit((board.beats[beatId] ??= { edited: false }), beat, script, sounds, moves)
    await this.store.write(this.path(slug), board, rev)
    return this.get(slug)
  }

  private read = async (slug: string): Promise<Storyboard> => (await this.store.read(this.path(slug), StoryboardSchema)) ?? empty()
  private path = (slug: string) => `episodes/${slug}/storyboard.json`
}
