import { SoundsSchema, type Sound } from '../shared/sound.ts'
import { mutate } from './assets.ts'
import { toSound } from './audio.ts'
import { InvalidError } from './errors.ts'
import { newId } from './script.ts'
import type { Store } from './store.ts'

const PATH = 'library/sounds.json'
const FORBIDS_MONEY = /\bnc\b|non-?\s?commercial|phi thương mại/i

/** Kho nhạc và tiếng động, dùng chung cho mọi tập. */
export class SoundService {
  constructor(private readonly store: Store) {}

  async list(): Promise<Sound[]> {
    return (await this.store.read(PATH, SoundsSchema))?.sounds ?? []
  }

  async add(audio: Buffer, input: { name: string; source: string; license: string }): Promise<Sound[]> {
    const [name, source, license] = [input.name, input.source, input.license].map((s) => s.trim()) as [string, string, string]
    if (!name || !source || !license) throw new InvalidError('Cần ghi tên, nguồn và giấy phép của âm thanh')
    const { wav, seconds } = await toSound(audio)
    const id = newId()
    const sound: Sound = { id, name, file: `library/sounds/${id}.wav`, seconds, source, license, nonCommercial: FORBIDS_MONEY.test(license), createdAt: new Date().toISOString() }
    await this.store.saveMedia(sound.file, wav)
    await mutate(this.store, PATH, SoundsSchema, ({ sounds }) => void sounds.push(sound), { rev: 0, sounds: [] })
    return this.list()
  }
}
