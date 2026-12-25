import { ComfyClient } from './comfy/client.ts'
import { CharacterService } from './characters.ts'
import { EpisodeService } from './episodes.ts'
import { FrameService } from './frames.ts'
import { JobQueue } from './jobs.ts'
import { LibraryService } from './library.ts'
import { OwnerActions } from './ownerActions.ts'
import { ProfileService } from './profile.ts'
import { RenderService } from './render.ts'
import { ResearchService } from './research.ts'
import { ScriptService } from './script.ts'
import { ShortService } from './shorts.ts'
import { SoundService } from './sounds.ts'
import { Store } from './store.ts'
import { StoryboardService } from './storyboard.ts'
import { StyleService } from './styles.ts'
import { TimelineService } from './timeline.ts'
import { DEFAULT_VOICE_URL, TtsClient, TtsQueue } from './tts.ts'
import { VoiceService } from './voice.ts'

export const DEFAULT_CHANNEL = { slug: 'lich-su-hai', name: 'Lịch sử hài' }

export function createServices(opts: { dataDir: string; comfyUrl: string; voiceUrl?: string; pollMs?: number }) {
  const store = new Store(opts.dataDir)
  const client = new ComfyClient(opts.comfyUrl, 'paper-puppet')
  const queue: JobQueue = new JobQueue(store, client, (job, image) =>
    job.target.kind === 'style' ? styles.receive(job, image) : job.target.kind === 'item' ? library.receive(job, image) : characters.receive(job, image), opts.pollMs)
  const styles = new StyleService(store, queue)
  const characters = new CharacterService(store, queue, styles)
  const library: LibraryService = new LibraryService(store, queue, styles)
  const profiles = new ProfileService(store)
  const episodes = new EpisodeService(store)
  const research = new ResearchService(store, episodes)
  const script = new ScriptService(store, episodes, research, profiles)
  const board = new StoryboardService(store, script, characters, library)
  const shorts = new ShortService(store, script)
  const voice = new VoiceService(store, script)
  const speech = new TtsQueue(new TtsClient(opts.voiceUrl ?? DEFAULT_VOICE_URL), voice, episodes, profiles, opts.pollMs)
  const timeline = new TimelineService(store, script, board, voice)
  const sounds = new SoundService(store)
  const frames = new FrameService(store, script, characters, library, voice, timeline, shorts, sounds)
  const renders = new RenderService(store, script, board, voice, timeline, shorts, frames, sounds)
  const ownerActions = new OwnerActions(store)
  const start = async () => {
    await styles.ensureChannel(DEFAULT_CHANNEL.slug, DEFAULT_CHANNEL.name)
    await renders.recover()
    await queue.start()
  }
  return { store, client, queue, styles, characters, library, profiles, episodes, research, script, board, shorts, voice, speech, timeline, sounds, frames, renders, ownerActions, start }
}
export type Services = ReturnType<typeof createServices>
