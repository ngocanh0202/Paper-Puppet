import { readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { PackSchema, SoundsSchema, type Sound, type SoundAbout, type SoundsView } from '../shared/sound.ts'
import { mutate } from './assets.ts'
import { toSound } from './audio.ts'
import { InvalidError, NotFoundError } from './errors.ts'
import { newId } from './script.ts'
import { ConflictError, type Store } from './store.ts'

const PATH = 'library/sounds.json'
const FORBIDS_MONEY = /\bnc\b|non-?\s?commercial|phi thương mại/i

/** Kho nhạc và tiếng động, dùng chung cho mọi tập. */
export class SoundService {
  constructor(private readonly store: Store) {}

  /** Những tiếng đang có trong kho. */
  list = async (): Promise<Sound[]> => (await this.view()).sounds
  /** Kể cả tiếng đã bỏ khỏi kho, cho những video còn dùng nó. */
  all = async (): Promise<Sound[]> => (await this.read()).sounds
  async view(): Promise<SoundsView> {
    const { rev, sounds } = await this.read()
    return { rev, sounds: sounds.filter((s) => !s.removed) }
  }

  async add(audio: Buffer, about: SoundAbout): Promise<Sound[]> {
    await this.save(newId(), audio, check(about))
    return this.list()
  }

  /** Chép những tiếng đi kèm app mà kho chưa từng có. Tiếng chủ kênh đã sửa hoặc đã bỏ thì để yên. */
  async installPack(folder: string): Promise<void> {
    const pack = PackSchema.parse(JSON.parse(await readFile(join(folder, 'pack.json'), 'utf8')))
    const known = new Set((await this.all()).map((s) => s.id))
    const failed: string[] = []
    for (const { slug, file, ...about } of pack) {
      const id = `pack-${slug}`
      if (known.has(id)) continue
      await readFile(join(folder, file)).then((audio) => this.save(id, audio, check(about), about.kind === 'music' ? extname(file) : undefined)).catch((e: Error) => failed.push(`${slug}: ${e.message}`))
    }
    if (failed.length) throw new Error(failed.join('; '))
  }

  edit(id: string, change: Partial<SoundAbout>, rev: number): Promise<SoundsView> {
    return this.change(id, rev, (sound) => {
      const { name, source, license, description, kind, credit } = sound
      const given = Object.fromEntries(Object.entries(change).filter(([, v]) => v !== undefined))
      Object.assign(sound, check({ name, source, license, description, kind, credit, ...given }))
    })
  }

  remove(id: string, rev: number): Promise<SoundsView> {
    return this.change(id, rev, (sound) => { sound.removed = true })
  }

  /** `packed`: đuôi file, khi giữ nguyên bản nén. Mười tám bài nhạc dài mà đổi hết sang WAV thì mất nửa GB. */
  private async save(id: string, audio: Buffer, about: ReturnType<typeof check>, packed?: string): Promise<void> {
    const { wav, seconds, loudness } = await toSound(audio)
    const sound: Sound = { id, ...about, file: `library/sounds/${id}${packed ?? '.wav'}`, seconds, loudness, createdAt: new Date().toISOString() }
    await this.store.saveMedia(sound.file, packed ? audio : wav).catch((e) => {
      if (e.code !== 'EEXIST') throw e // lần chép trước bị ngắt ngay sau khi ghi file này
    })
    await mutate(this.store, PATH, SoundsSchema, ({ sounds }) => { if (!sounds.some((s) => s.id === id)) sounds.push(sound) }, { rev: 0, sounds: [] })
  }

  private async change(id: string, rev: number, edit: (sound: Sound) => void): Promise<SoundsView> {
    const doc = await this.read()
    if (doc.rev !== rev) throw new ConflictError()
    const sound = doc.sounds.find((s) => s.id === id && !s.removed)
    if (!sound) throw new NotFoundError('Không có âm thanh này trong kho')
    edit(sound)
    await this.store.write(PATH, doc, rev)
    return this.view()
  }

  private read = async (): Promise<SoundsView> => (await this.store.read(PATH, SoundsSchema)) ?? { rev: 0, sounds: [] }
}

function check(about: SoundAbout) {
  const [name, source, license] = [about.name, about.source, about.license].map((s) => s.trim()) as [string, string, string]
  if (!name || !source || !license) throw new InvalidError('Cần ghi tên, nguồn và giấy phép của âm thanh')
  return { name, source, license, description: about.description?.trim() ?? '', kind: about.kind ?? 'other' as const, nonCommercial: FORBIDS_MONEY.test(license), credit: about.credit?.trim() || undefined }
}
