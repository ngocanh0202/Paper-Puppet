import { dirname } from 'node:path'
import { DEFAULT_CHANNEL } from './channel.ts'
import { BackdropService } from './backdrops.ts'
import { VideoChanges } from './changes.ts'
import { AutoService } from './auto.ts'
import { AgentLinks, type AgentOptions } from './agents.ts'
import { ComfyClient } from './comfy/client.ts'
import { CopyService } from './copies.ts'
import { CharacterService } from './characters.ts'
import { EpisodeService } from './episodes.ts'
import { FillService } from './fill.ts'
import { FrameService } from './frames.ts'
import { JobQueue } from './jobs.ts'
import { MomentService } from './moments.ts'
import { VideoNoteService } from './notes.ts'
import { SceneReviewService } from './sceneReview.ts'
import { LibraryService } from './library.ts'
import { OwnerActions } from './ownerActions.ts'
import { OmniClient, OmniVoiceService } from './omniVoice.ts'
import { PartService } from './parts.ts'
import { ProfileService } from './profile.ts'
import type { OpenPage } from './quotes.ts'
import { PublishService } from './publish.ts'
import { RenderService } from './render.ts'
import { ResearchService } from './research.ts'
import { ScriptService } from './script.ts'
import { ShortService } from './shorts.ts'
import { SoundService } from './sounds.ts'
import { Store } from './store.ts'
import { StoryReviewService } from './storyReview.ts'
import { StoryboardService } from './storyboard.ts'
import { StudioService } from './studio.ts'
import { StyleService } from './styles.ts'
import { TimelineService } from './timeline.ts'
import { DrawLine } from './drawLine.ts'
import { TransferService, type TransferOptions } from './transfer/service.ts'
import { GestureService } from './gestures.ts'
import { TrashService } from './trash.ts'
import { TurnService } from './turns.ts'
import type { SettingsService } from './settings.ts'
import { TtsClient, TtsQueue } from './tts.ts'
import { UpdateService, type UpdateOptions } from './updates.ts'
import { VoiceService } from './voice.ts'
import { OMNIVOICE, VIENEU, VoiceHost } from './voiceHost.ts'

export { DEFAULT_CHANNEL }

/** `restart`: bật lại server, sau khi đổi thư mục dữ liệu. */
export function createServices(opts: { settings: SettingsService; restart?: () => void; agents?: AgentOptions; updates?: UpdateOptions; pollMs?: number; voiceCommand?: string[]; omniCommand?: string[]; transfer?: TransferOptions; openPage?: OpenPage }) {
  const { settings } = opts
  const store = new Store(settings.dataDir)
  const client = new ComfyClient(settings.get().comfyUrl, 'paper-puppet')
  const queue: JobQueue = new JobQueue(store, client, (job, image) =>
    job.target.kind === 'style' ? styles.receive(job, image) : job.target.kind === 'item' ? library.receive(job, image) : characters.receive(job, image), opts.pollMs)
  const parts = new PartService(store)
  const styles = new StyleService(store, queue)
  const characters = new CharacterService(store, queue, styles, parts)
  const library: LibraryService = new LibraryService(store, queue, styles, parts)
  const drawLine = new DrawLine()
  const turns = new TurnService(store, characters, parts, drawLine)
  const gestures = new GestureService(store, turns, drawLine)
  const backdrops = new BackdropService(store, drawLine)
  const profiles = new ProfileService(store)
  const episodes = new EpisodeService(store)
  const research = new ResearchService(store, episodes, profiles, opts.openPage)
  const script = new ScriptService(store, episodes, research, profiles)
  const review = new StoryReviewService(store, episodes, script)
  const sounds = new SoundService(store)
  const board = new StoryboardService(store, script, characters, library, sounds, turns, gestures)
  const fill = new FillService(board, characters, library, styles, queue, parts)
  const shorts = new ShortService(store, script)
  const voice = new VoiceService(store, script)
  const tts = new TtsClient(settings.get().voiceUrl)
  const voiceHost = new VoiceHost(VIENEU, settings, tts, opts.voiceCommand)
  const omniVoices = new OmniVoiceService(store, new OmniClient(settings.get().omniUrl))
  const omniHost = new VoiceHost(OMNIVOICE, settings, omniVoices, opts.omniCommand)
  const speech = new TtsQueue({ vieneu: { client: tts, power: voiceHost }, omnivoice: { client: omniVoices, power: omniHost } }, voice, episodes, profiles, opts.pollMs)
  const timeline = new TimelineService(store, script, board, voice, sounds, turns, gestures, characters, library)
  const frames = new FrameService(store, script, characters, library, voice, timeline, shorts, sounds, turns, gestures, backdrops)
  const renders = new RenderService(store, script, board, voice, timeline, shorts, frames, sounds)
  const moments = new MomentService(store, script, frames, renders, sounds, gestures, timeline)
  const sceneReview = new SceneReviewService(store, script, board, timeline, moments)
  const notes = new VideoNoteService(store, script, shorts, frames, moments)
  const publish = new PublishService(store, episodes, profiles, shorts, frames, renders)
  const auto = new AutoService(store, DEFAULT_CHANNEL.slug, episodes, research, script, board, review, shorts, characters, library, voice, timeline, renders, styles, publish)
  const changes = new VideoChanges(store, timeline, library)
  const ownerActions = new OwnerActions(store)
  const transfer = new TransferService(dirname(settings.file), { store, episodes, profiles, characters, library, styles, timeline, renders, turns, sounds }, opts.transfer)
  const trash = new TrashService(store, episodes, renders, speech, transfer)
  const copies = new CopyService(store, episodes, renders, speech)
  const studio = new StudioService(store, episodes, research, script, board, voice, timeline, shorts, publish, trash, frames)
  const start = async () => {
    await store.sweepTrash()
    await styles.ensureChannel(DEFAULT_CHANNEL.slug, DEFAULT_CHANNEL.name)
    await renders.recover()
    await transfer.tidy()
    await queue.start()
  }
  const applySettings = () => {
    client.connect(settings.get().comfyUrl)
    tts.connect(settings.get().voiceUrl)
    omniVoices.client.connect(settings.get().omniUrl)
    voiceHost.follow()
    omniHost.follow()
  }
  /** Dừng gọn: bản xuất dở được đánh dấu hủy, lượt vẽ dở được nhớ để lần sau vẽ tiếp. */
  const stop = async () => {
    updates.stop()
    await transfer.quit()
    speech.cancel()
    await Promise.all([voiceHost.stop(), omniHost.stop()])
    await renders.stop()
    await queue.stop()
  }
  const restart = opts.restart ?? (() => {})
  const agents = new AgentLinks(opts.agents)
  const updates = new UpdateService(dirname(settings.file), settings.inApp, opts.updates)
  return { settings, agents, updates, applySettings, restart, stop, store, client, queue, styles, characters, library, parts, turns, gestures, profiles, episodes, trash, copies, studio, research, script, review, board, fill, shorts, voice, tts, speech, voiceHost, omniVoices, omniHost, timeline, sounds, frames, renders, moments, sceneReview, notes, changes, ownerActions, auto, publish, transfer, start }
}
export type Services = ReturnType<typeof createServices>
