import { personOf } from '../shared/cast.ts'
import { NARRATOR, type Line } from '../shared/episode.ts'
import { VoiceSchema, chosenTake, plainText, type Take, type VoiceDoc, type VoiceView } from '../shared/voice.ts'
import { mutate } from './assets.ts'
import { toWav } from './audio.ts'
import { InvalidError, NotFoundError } from './errors.ts'
import { newId, type ScriptService } from './script.ts'
import { ConflictError, type Store } from './store.ts'

export interface TakeInput extends Pick<Take, 'source' | 'voice' | 'nonCommercial'> {
  /** Ai đưa bản này vào. Giọng AI luôn tính là agent. */
  by: 'owner' | 'agent'
  /** Lời lúc bắt đầu đọc; bỏ trống là lời hiện tại. */
  text?: string
}
const empty = (): VoiceDoc => ({ rev: 0, lines: {} })
const isAi = ({ source }: Take) => source === 'vieneu' || source === 'omnivoice'

/** Bản thu của từng câu. Bản cũ không bao giờ bị xóa hay ghi đè. */
export class VoiceService {
  constructor(private readonly store: Store, private readonly script: ScriptService) {}

  async get(slug: string): Promise<VoiceView> {
    const [script, doc] = await Promise.all([this.script.get(slug), this.read(slug)])
    const pauseSeconds = script?.pauseSeconds ?? 0
    const lines = (script?.beats ?? []).flatMap((beat) => beat.lines.map(({ id, speaker, text }) => {
      const entry = doc.lines[id] ?? { takes: [] }
      const take = chosenTake(entry)
      return {
        lineId: id, beatId: beat.id, speaker, text, takes: entry.takes, chosen: entry.chosen,
        stale: Boolean(take) && plainText(take!.text) !== plainText(text),
        // Ước tính đã gồm khoảng nghỉ, bản thu thì không.
        seconds: take?.seconds ?? Math.max(0, (beat.lineSeconds[id] ?? 0) - pauseSeconds),
      }
    }))
    return {
      rev: doc.rev, pauseSeconds, voices: doc.voices ?? {}, recorded: lines.filter((l) => l.chosen).length,
      seconds: lines.reduce((sum, l) => sum + (l.seconds && l.seconds + pauseSeconds), 0), lines,
    }
  }

  async add(slug: string, lineId: string, audio: Buffer, { by, text, ...from }: TakeInput): Promise<VoiceView> {
    const line = await this.line(slug, lineId)
    const { wav, ...info } = await toWav(audio)
    const id = newId()
    const take: Take = { id, file: `episodes/${slug}/voice/${id}.wav`, ...info, ...from, text: text ?? line.text, createdAt: new Date().toISOString() }
    await this.store.saveMedia(take.file, wav)
    await mutate(this.store, this.path(slug), VoiceSchema, ({ lines }) => {
      const entry = (lines[lineId] ??= { takes: [] })
      const current = chosenTake(entry)
      entry.takes.push(take)
      const mine = by === 'owner' && !isAi(take)
      const stale = current && plainText(current.text) !== plainText(line.text)
      if (mine || !current || (isAi(current) && (stale || !entry.chosenByOwner))) {
        entry.chosen = id
        delete entry.chosenByOwner
      }
    }, empty())
    return this.get(slug)
  }

  async choose(slug: string, lineId: string, takeId: string, rev: number): Promise<VoiceView> {
    const doc = await this.read(slug)
    if (doc.rev !== rev) throw new ConflictError()
    const entry = doc.lines[lineId]
    if (!entry?.takes.some((t) => t.id === takeId)) throw new NotFoundError('Không có bản thu này')
    Object.assign(entry, { chosen: takeId, chosenByOwner: true })
    await this.store.write(this.path(slug), doc, rev)
    return this.get(slug)
  }

  /** Đặt giọng AI cho từng người nói; `null` là bỏ giọng riêng. Người không nhắc tới thì giữ nguyên. */
  async assign(slug: string, voices: Record<string, string | null>, rev: number): Promise<VoiceView> {
    const [doc, person] = await Promise.all([this.read(slug), this.speaker(slug)])
    if (doc.rev !== rev) throw new ConflictError()
    const next = { ...doc.voices }
    for (const [who, voice] of Object.entries(voices)) {
      if (voice === null) delete next[person(who)]
      else next[person(who)] = voice
    }
    await this.store.write(this.path(slug), { ...doc, voices: next }, rev)
    return this.get(slug)
  }

  /** Từ slug ra người đứng tên lời và giọng; không có trong tập thì báo lỗi. */
  async speaker(slug: string): Promise<(who: string) => string> {
    const cast = (await this.script.get(slug))?.cast ?? []
    return (who) => {
      if (who !== NARRATOR && !cast.some((c) => c.slug === who)) throw new InvalidError(`Tập này không có nhân vật "${who}"`)
      return personOf(cast)(who)
    }
  }

  async line(slug: string, lineId: string): Promise<Line> {
    const line = (await this.script.get(slug))?.beats.flatMap((b) => b.lines).find((l) => l.id === lineId)
    if (!line) throw new NotFoundError(`Câu "${lineId}" không có trong kịch bản`)
    return line
  }

  private read = async (slug: string): Promise<VoiceDoc> => (await this.store.read(this.path(slug), VoiceSchema)) ?? empty()
  private path = (slug: string) => `episodes/${slug}/voice.json`
}
