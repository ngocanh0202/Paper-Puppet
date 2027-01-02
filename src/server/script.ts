import { createHash, randomUUID } from 'node:crypto'
import {
  NARRATOR, ScriptSchema, lineSeconds,
  type Beat, type CastInput, type CastMember, type Line, type Research, type Script, type ScriptView, type StagingInput,
} from '../shared/episode.ts'
import { personOf } from '../shared/cast.ts'
import { mutate } from './assets.ts'
import type { EpisodeService } from './episodes.ts'
import { InvalidError, NotFoundError } from './errors.ts'
import type { ProfileService } from './profile.ts'
import { checkFactIds, type ResearchService } from './research.ts'
import { slugify } from './slug.ts'
import { ConflictError, type Store } from './store.ts'

const MAX_STAGINGS = 3
const MAX_LINES = 40
/** Video dài dưới mức này thì nhắc là đang ngắn. Không có mức tối đa. */
const SHORT_SECONDS = 10 * 60

export const newId = () => randomUUID().slice(0, 8)
export const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')

/** Mọi thứ chủ kênh đã xem khi duyệt một ý. Đổi bất cứ phần nào thì lần duyệt đó hết hiệu lực. */
export function beatBasis(beat: Beat, { facts }: Research): string {
  return hash([
    beat.idea,
    beat.factIds.map((id) => {
      const fact = facts.find((f) => f.id === id)
      return [id, fact?.text, fact?.disputed]
    }),
    beat.lines.map((l) => [l.kind, l.speaker, l.text, l.invented]),
  ])
}

/** Áp dụng nhận xét mới; chuỗi rỗng là xóa nhận xét. */
export function putNote(target: { note?: string }, note: string): void {
  if (note.trim()) target.note = note.trim()
  else delete target.note
}

/** Chỉ xóa đúng nhận xét mà agent đã đọc, để không mất nhận xét chủ kênh vừa viết thêm. */
export function clearAnswered(target: { note?: string }, answered?: string): void {
  if (target.note === answered?.trim()) delete target.note
}

function checkLines(lines: Omit<Line, 'id'>[], cast: CastMember[]): void {
  for (const { kind, speaker, text } of lines) {
    if (kind === 'narration' && speaker !== NARRATOR) throw new InvalidError(`Lời dẫn "${text}" phải do ${NARRATOR} nói`)
    const who = cast.find((c) => c.slug === speaker)
    if (!who) throw new InvalidError(`"${speaker}" chưa có trong danh sách nhân vật (cast) của tập`)
    if (who.of) throw new InvalidError(`"${speaker}" chỉ là một bản hình của "${who.of}". Lời ghi speaker là "${who.of}", còn bản nào đứng trong hình thì chọn ở cảnh`)
  }
}

function checkClaims(lines: Omit<Line, 'id'>[], beat: Beat): void {
  const claim = lines.find((l) => l.kind === 'narration' && !l.invented && l.text.trim())
  if (claim && !beat.factIds.length) {
    throw new InvalidError(`Câu "${claim.text}" ghi là sự thật nhưng ý này chưa gắn sự kiện nào. Hãy gắn sự kiện hoặc đánh dấu câu là hư cấu`)
  }
}

/** Slug đã gửi → slug dùng trong tập. Slug phải trùng với kho nhân vật, nên lệch tên thì đặt lại theo tên. */
function addCast({ cast, beats }: Pick<Script, 'cast' | 'beats'>, added: CastInput[], host?: string): (slug: string) => string {
  const names = new Map<string, string>()
  const versions: [string, string | null][] = []
  for (const { slug: sent, name: given, description, manner, of } of added) {
    const name = given.trim()
    if (!name) throw new InvalidError('Nhân vật cần có tên')
    const expected = slugify(name)
    const owner = cast.find((c) => c.slug === sent)
    if (owner && sent !== expected && slugify(owner.name) !== expected && sent!.replace(/-\d+$/, '') !== expected) throw new InvalidError(`Slug "${sent}" đang là của ${owner.name}. ${name} là người khác thì bỏ trống slug để app tự đặt; vẫn là ${owner.name} thì ghi đúng tên đó`)
    const slug = sent && (owner || sent.replace(/-\d+$/, '') === expected || sent === expected) ? sent : expected
    if (sent) names.set(sent, slug)
    if (of !== undefined) versions.push([slug, of])
    const known = cast.find((c) => c.slug === slug)
    if (!known) cast.push({ slug, name, ...(description && { description }), ...(manner && { manner }) })
    else {
      if (description) known.description ??= description
      if (manner) known.manner = manner
    }
  }
  const settled = (slug: string) => names.get(slug) ?? slug
  for (const [slug, of] of versions) setVersion(cast, beats, slug, of && settled(of), host)
  return settled
}

/** Khai `slug` chỉ là một bản hình khác của `of`. */
function setVersion(cast: CastMember[], beats: Beat[], slug: string, of: string | null, host?: string): void {
  const version = cast.find((c) => c.slug === slug)!
  if (!of) return void delete version.of
  const base = cast.find((c) => c.slug === of)
  if (!base) throw new InvalidError(`Không có "${of}" trong danh sách nhân vật (cast) của tập để "${slug}" làm bản khác`)
  if (of === slug) throw new InvalidError(`"${slug}" không thể là bản khác của chính họ`)
  if ([of, slug].includes(NARRATOR)) throw new InvalidError('Giọng người dẫn chuyện không có bản khác')
  if (slug === host) throw new InvalidError(`"${slug}" là nhân vật của kênh nên phải là người gốc`)
  if (base.of) throw new InvalidError(`"${of}" cũng chỉ là một bản của "${base.of}". Hãy đặt of là "${base.of}"`)
  if (cast.some((c) => c.of === slug)) throw new InvalidError(`"${slug}" đang có bản khác của riêng mình nên phải giữ là người gốc`)
  if (beats.some((b) => b.lines.some((l) => l.speaker === slug))) throw new InvalidError(`"${slug}" đang có lời ghi tên mình. Đổi người nói của các câu đó sang "${of}" trước`)
  version.of = of
}

/** Lời ghi tên một bản hình thì đổi về người gốc. */
const spokenBy = <T extends { speaker: string }>(lines: T[], cast: CastMember[], settled = (slug: string) => slug): T[] => lines.map((l) => ({ ...l, speaker: personOf(cast)(settled(l.speaker)) }))

/** Nhân vật của kênh luôn có trong tập, kể cả tập viết từ trước khi có nhân vật đó. */
const withHost = (cast: CastMember[], host?: CastMember): CastMember[] => (!host || cast.some((c) => c.slug === host.slug) ? cast : [...cast, host])

/** Lời thoại của nhân vật luôn là hư cấu. */
const settle = <T extends Omit<Line, 'id'>>(line: T): T => ({ ...line, invented: line.invented || line.kind === 'dialogue' })
const withNewIds = (lines: Omit<Line, 'id'>[]): Line[] => lines.map((l) => ({ ...l, id: newId() }))
/** Câu y hệt câu đang dùng thì giữ id cũ: giọng đã thu, cảnh và short bám theo id. */
function keepIds(lines: Omit<Line, 'id'>[], current: Line[]): Line[] {
  const left = [...current]
  return lines.map((l) => {
    const i = left.findIndex((c) => c.kind === l.kind && c.speaker === l.speaker && c.text === l.text)
    return { ...l, id: i < 0 ? newId() : left.splice(i, 1)[0]!.id }
  })
}

export class ScriptService {
  constructor(
    private readonly store: Store, private readonly episodes: EpisodeService,
    private readonly research: ResearchService, private readonly profiles: ProfileService,
  ) {}

  async start(slug: string, angleId: string, { replace }: { replace?: boolean }, researchRev: number): Promise<ScriptView> {
    const old = await this.read(slug)
    if (old && !replace) throw new InvalidError('Tập này đã có kịch bản. Đổi góc kể sẽ bắt đầu kịch bản mới, bản hiện tại được cất lại.')
    const { angles } = await this.research.chooseAngle(slug, angleId, researchRev)
    if (old) await this.archive(slug, old)
    const host = await this.host(slug)
    const { outline } = angles.find((a) => a.id === angleId)!
    await this.store.write<Script>(this.path(slug), {
      rev: 0, angleId, cast: withHost(old?.cast ?? [{ slug: NARRATOR, name: 'Người dẫn chuyện' }], host),
      // Cảnh bám theo id của ý, nên kịch bản mới phải có id khác bản cũ.
      beats: outline.map(({ id, idea, factIds }) => this.newBeat(idea, factIds, old ? `${id}-${old.rev + 1}` : id)),
    }, old?.rev ?? 0)
    return this.view(slug)
  }

  async get(slug: string): Promise<ScriptView | null> {
    return (await this.read(slug)) && this.view(slug)
  }

  /** Chỉ thêm cách diễn, không đụng tới lời đang dùng. */
  async propose(slug: string, beatId: string, batch: { stagings: StagingInput[]; cast?: CastInput[]; answeredNote?: string }): Promise<ScriptView> {
    const { stagings, cast = [], answeredNote } = batch
    if (!stagings.length || stagings.length > MAX_STAGINGS) throw new InvalidError(`Mỗi lần gửi từ 1 đến ${MAX_STAGINGS} cách diễn`)
    await this.existing(slug)
    const host = await this.host(slug)
    await mutate(this.store, this.path(slug), ScriptSchema, (s) => {
      const beat = this.beat(s, beatId)
      s.cast = withHost(s.cast, host)
      const settled = addCast(s, cast, host?.slug)
      for (const { lines: sent, reply, acts, ...staging } of stagings) {
        const lines = spokenBy(sent, s.cast, settled)
        if (!lines.length || lines.length > MAX_LINES) throw new InvalidError(`Mỗi cách diễn cần từ 1 đến ${MAX_LINES} câu`)
        if (lines.some((l) => !l.text.trim())) throw new InvalidError('Có câu chưa có chữ')
        if (beat.note && !reply?.trim()) throw new InvalidError(`Chủ kênh có nhận xét: "${beat.note}". Hãy sửa theo và ghi reply cho từng cách diễn`)
        checkLines(lines, s.cast)
        checkClaims(lines, beat)
        const does = acts?.map((a) => ({ ...a, who: settled(a.who) }))
        const stranger = does?.find((a) => !s.cast.some((c) => c.slug === a.who))
        if (stranger) throw new InvalidError(`"${stranger.who}" có việc phải làm (acts) nhưng chưa có trong danh sách nhân vật (cast) của tập`)
        beat.stagings.push({ ...staging, ...(does && { acts: does }), id: newId(), lines: withNewIds(lines.map(settle)), ...(reply && { reply }) })
      }
      clearAnswered(beat, answeredNote)
    })
    return this.view(slug)
  }

  /** Thêm người vào danh sách nhân vật của tập, để cho họ vào cảnh dù không có câu nào. Không đụng tới lời. */
  async addCast(slug: string, cast: CastInput[]): Promise<ScriptView> {
    await this.existing(slug)
    const host = await this.host(slug)
    await mutate(this.store, this.path(slug), ScriptSchema, (s) => void addCast(s, cast, host?.slug))
    return this.view(slug)
  }

  choose(slug: string, beatId: string, stagingId: string, { discardEdits }: { discardEdits?: boolean }, rev: number): Promise<ScriptView> {
    return this.changeBeat(slug, beatId, rev, (beat, { cast }) => {
      const staging = beat.stagings.find((x) => x.id === stagingId)
      if (!staging) throw new NotFoundError('Không có cách diễn này')
      if (beat.chosen === stagingId && !beat.edited) return
      if (beat.edited) {
        if (!discardEdits) throw new InvalidError('Bạn đã sửa lời của ý này. Đổi cách diễn sẽ thay bản đã sửa.')
        beat.previousLines = beat.lines
      }
      beat.lines = keepIds(spokenBy(staging.lines, cast), beat.lines)
      beat.chosen = stagingId
      beat.edited = false
    })
  }

  editLines(slug: string, beatId: string, lines: Line[], rev: number): Promise<ScriptView> {
    return this.changeBeat(slug, beatId, rev, (beat, { cast }) => {
      if (new Set(lines.map((l) => l.id)).size !== lines.length) throw new InvalidError('Có hai câu trùng id')
      checkLines(lines, cast)
      beat.lines = lines.map(settle)
      beat.edited = true
    })
  }

  undoLines(slug: string, beatId: string, rev: number): Promise<ScriptView> {
    return this.changeBeat(slug, beatId, rev, (beat, { cast }) => {
      const { lines, edited, previousLines } = beat
      if (!previousLines) throw new InvalidError('Ý này không có bản cũ để lấy lại')
      beat.lines = spokenBy(previousLines, cast)
      beat.edited = true
      delete beat.chosen
      if (edited) beat.previousLines = lines
      else delete beat.previousLines
    })
  }

  setNote(slug: string, beatId: string, note: string, rev: number): Promise<ScriptView> {
    return this.changeBeat(slug, beatId, rev, (beat) => putNote(beat, note))
  }

  setBeats(slug: string, beats: { id?: string; idea: string; factIds: string[] }[], rev: number): Promise<ScriptView> {
    return this.change(slug, rev, async (s, research) => {
      if (!beats.length) throw new InvalidError('Kịch bản cần ít nhất một ý')
      const next = beats.map(({ id, idea, factIds }) => {
        if (!idea.trim()) throw new InvalidError('Có ý chưa có nội dung')
        checkFactIds(`Ý "${idea}"`, factIds, research)
        return id ? { ...this.beat(s, id), idea, factIds } : this.newBeat(idea, factIds)
      })
      const kept = new Set(next.map((b) => b.id))
      if (kept.size !== next.length) throw new InvalidError('Có ý bị lặp trong danh sách')
      if (s.beats.some((b) => !kept.has(b.id) && (b.lines.length || b.stagings.length))) await this.archive(slug, s)
      s.beats = next
    })
  }

  /** `researchRev`: bản tư liệu chủ kênh đang thấy. Sự kiện đổi sau đó thì phải xem lại trước khi duyệt. */
  approve(slug: string, beatId: string, approved: boolean, rev: number, researchRev?: number): Promise<ScriptView> {
    return this.changeBeat(slug, beatId, rev, (beat, _script, research) => {
      if (!approved) return void delete beat.approvedBasis
      if (!beat.lines.some((l) => l.text.trim())) throw new InvalidError('Ý này chưa có lời để duyệt')
      if (researchRev !== undefined && researchRev !== research.rev) throw new ConflictError()
      checkClaims(beat.lines, beat)
      beat.approvedBasis = beatBasis(beat, research)
    })
  }

  private async view(slug: string): Promise<ScriptView> {
    const episode = await this.episodes.get(slug)
    const [script, research, profile] = await Promise.all([this.existing(slug), this.research.get(slug), this.profiles.of(episode)])
    const beats = script.beats.map((beat) => {
      const approved = beat.approvedBasis === beatBasis(beat, research)
      const times = beat.lines.map((l) => [l.id, lineSeconds(l.text, profile)] as const)
      return {
        ...beat, approved, stale: !approved && beat.approvedBasis !== undefined,
        seconds: times.reduce((sum, [, t]) => sum + t, 0), lineSeconds: Object.fromEntries(times),
      }
    })
    const seconds = beats.reduce((sum, b) => sum + b.seconds, 0)
    const told = script.beats.flatMap((b) => b.lines).reduce((sum, l) => sum + (l.kind === 'narration' ? lineSeconds(l.text, profile) : 0), 0)
    const host = profile.host?.slug
    return { ...script, beats, seconds, narrated: seconds ? told / seconds : 0, ...(host && script.cast.some((c) => c.slug === host) && { host }), pauseSeconds: profile.pauseSeconds, tooShort: seconds < SHORT_SECONDS }
  }

  private changeBeat(slug: string, beatId: string, rev: number, edit: (beat: Beat, script: Script, research: Research) => void): Promise<ScriptView> {
    return this.change(slug, rev, (s, research) => edit(this.beat(s, beatId), s, research))
  }

  private async change(slug: string, rev: number, edit: (script: Script, research: Research) => void | Promise<void>): Promise<ScriptView> {
    const [script, research] = await Promise.all([this.existing(slug), this.research.get(slug)])
    if (script.rev !== rev) throw new ConflictError()
    await edit(script, research)
    await this.store.write(this.path(slug), script, rev)
    return this.view(slug)
  }

  private beat({ beats }: Script, id: string): Beat {
    const beat = beats.find((b) => b.id === id)
    if (!beat) throw new NotFoundError(`Không có ý "${id}" trong kịch bản`)
    return beat
  }

  private async host(slug: string): Promise<CastMember | undefined> {
    const { host } = await this.profiles.of(await this.episodes.get(slug))
    return host ? { slug: host.slug ?? slugify(host.name), name: host.name, description: host.description } : undefined
  }

  private newBeat = (idea: string, factIds: string[], id = newId()): Beat => ({ id, idea, factIds, stagings: [], lines: [], edited: false })

  private async read(slug: string): Promise<Script | null> {
    await this.episodes.get(slug)
    return this.store.read(this.path(slug), ScriptSchema)
  }

  private async existing(slug: string): Promise<Script> {
    const script = await this.read(slug)
    if (!script) throw new InvalidError('Tập này chưa có kịch bản. Chủ kênh cần chọn góc kể trên trang trước.')
    return script
  }

  private async archive(slug: string, script: Script): Promise<void> {
    await this.store.write(`episodes/${slug}/versions/script-${script.rev}.json`, script, 0).catch((e) => {
      if (!(e instanceof ConflictError)) throw e // bản này đã được cất ở lần thử trước
    })
  }

  private path = (slug: string) => `episodes/${slug}/script.json`
}
