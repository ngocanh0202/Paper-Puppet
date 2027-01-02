import type { EpisodeMark, Mark, StudioView } from '../shared/studio.ts'
import type { CopiesView, CopyCard, CopyDiff, CopyPart, CopyRestored } from '../shared/copies.ts'
import type { MusicInput } from '../shared/music.ts'
import type { VideoChangesView } from '../shared/changes.ts'
import type { Take } from '../server/moments.ts'
import type { CastInput, Look, BoardView, Episode, EpisodeDetail, Line, Profile, Research, Scene, ScriptView, ShortsView, StoryPoint, StoryReviewsView } from '../shared/episode.ts'
import type { AutoStatus, AutoStop } from '../shared/auto.ts'
import type { AssetStatus, Character, FaceBox, ImageAsset, ItemKind, LibraryItem, StyleCandidate, StyleSet } from '../shared/schema.ts'
import type { OwnGesture, OwnGesturesView } from '../shared/paper/gesture.ts'
import type { OwnTurn, OwnTurnsView } from '../shared/paper/turn.ts'
import type { OwnPart, OwnPartsView } from '../shared/paper/own.ts'
import type { QueuedRender, RenderCheck, RenderView } from '../shared/render.ts'
import type { RuleAbout } from '../shared/rules.ts'
import type { CoverLayout, CoverLight, CoverPart, CoverText, CoverView } from '../shared/cover.ts'
import type { PublishView } from '../shared/publish.ts'
import type { AgentName, AgentView } from '../shared/agents.ts'
import type { SettingsView, UpdateView } from '../shared/settings.ts'
import type { VideoNotesView } from '../shared/notes.ts'
import type { SoundAbout, SoundsView } from '../shared/sound.ts'
import type { ClipPatch, Moved, TimelineView } from '../shared/timeline.ts'
import type { EpisodeWeight, ShareWay, TransferView, TunnelKind } from '../shared/transfer.ts'
import type { OmniVoice, OmniVoicesView, TtsEngine, TtsView, VoiceDesign, VoiceHostView, VideoAssets, VoiceView } from '../shared/voice.ts'
import type { Filled, DrawSource } from '../server/fill.ts'
import type { Job } from '../server/jobs.ts'

export type { Job }
export interface Meta { samples: Record<string, { name: string }>; expressions: Record<string, { name: string; core: boolean }> }
export interface Doctor { ok: boolean; device: string; vramTotalGb: number; problems: string[] }
/** Một phiên bản style đã khóa. `file` là hình đại diện. */
export interface StyleVersion { version: number; name: string; lockedAt: string; file?: string }
export type ReviewTarget = { assetId: string } | { expression: string; index: number }

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

async function sound(path: string): Promise<Blob> {
  const res = await fetch(path)
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? 'Chưa nghe thử được. Thử lại')
  return res.blob()
}

async function call<T>(path: string, body?: object | Blob, type = 'application/octet-stream'): Promise<T> {
  const binary = body instanceof Blob
  let res: Response
  try {
    res = await fetch(path, body && { method: 'POST', headers: { 'content-type': binary ? type : 'application/json' }, body: binary ? body : JSON.stringify(body) })
  } catch {
    throw new ApiError(0, 'Mất kết nối với Paper Puppet. Hãy mở lại app, hoặc chạy npm start nếu dùng bản mã nguồn')
  }
  const data = await res.json().catch(() => ({ error: 'Mất kết nối với Paper Puppet. Hãy mở lại app, hoặc chạy npm start nếu dùng bản mã nguồn' }))
  if (!res.ok) throw new ApiError(res.status, data.error)
  return data
}

const character = (slug: string) => `/api/characters/${encodeURIComponent(slug)}`
const item = (x: LibraryItem) => `/api/library/${x.kind}/${encodeURIComponent(x.slug)}`
const episode = (slug: string, rest = '') => `/api/episodes/${encodeURIComponent(slug)}${rest}`
/** Các thao tác trên lời và cảnh luôn gửi kèm rev của bản đang xem. */
const onBeat = (d: EpisodeDetail, id: string, action: string, body: object = {}) =>
  call<ScriptView>(episode(d.episode.slug, `/beats/${id}/${action}`), { ...body, rev: d.script!.rev })
const onScenes = (d: EpisodeDetail, id: string, action: string, body: object = {}) =>
  call<BoardView>(episode(d.episode.slug, `/board/${id}/${action}`), { ...body, rev: d.board.rev })

export interface CoverChange { at?: number; view?: CoverView['view']; parts?: Record<string, CoverPart | null>; texts?: (Partial<CoverText> & { text: string })[]; light?: (Partial<CoverLight> & Pick<CoverLight, 'on'>) | null; layout?: CoverLayout }
export type GestureInput = Pick<OwnGesture, 'name' | 'frames' | 'loop' | 'item' | 'empty'>
export const api = {
  settings: () => call<SettingsView>('/api/settings'),
  saveSettings: (s: SettingsView, patch: Partial<Pick<SettingsView, 'theme' | 'tray' | 'startup' | 'comfyUrl' | 'voiceUrl' | 'voiceDir' | 'omniUrl' | 'omniDir' | 'resultsDir'>>) => call<SettingsView>('/api/settings', { ...patch, rev: s.rev }),
  useDataDir: (s: SettingsView, dataDir: string) => call<SettingsView>('/api/settings/data-dir', { dataDir, rev: s.rev }),
  update: () => call<UpdateView>('/api/update'),
  checkUpdate: () => call<UpdateView>('/api/update/check', {}),
  installUpdate: () => call<UpdateView>('/api/update/install', {}),
  setUpdateToken: (token: string | null) => call<UpdateView>('/api/update/token', { token }),
  backup: (folder?: string) => call<{ file: string; files: number; bytes: number }>('/api/backup', { folder }),
  agents: () => call<AgentView[]>('/api/agents'),
  setAgent: (id: AgentName, connected: boolean) => call<AgentView[]>(`/api/agents/${id}`, { connected }),

  meta: () => call<Meta>('/api/meta'),
  doctor: () => call<Doctor>('/api/doctor'),
  jobs: () => call<Job[]>('/api/jobs'),
  cancelAll: () => call<{ cancelled: number }>('/api/jobs/cancel-all', {}),
  retry: (id: string) => call<Job>(`/api/jobs/${id}/retry`, {}),
  styles: () => call<{ candidates: StyleCandidate[]; active: StyleSet | null; versions: StyleVersion[]; rev: number }>('/api/styles'),
  useStyle: (version: number, rev: number) => call(`/api/styles/versions/${version}/use`, { rev }),
  transfer: () => call<TransferView>('/api/transfer'),
  weigh: (slug: string) => call<EpisodeWeight>(episode(slug, '/transfer')),
  share: (slug: string, way: Exclude<ShareWay, 'file'>, renders: boolean) => call<TransferView>('/api/transfer/share', { slug, way, renders }),
  exportEpisode: (slug: string, renders: boolean, folder?: string) => call<TransferView>('/api/transfer/export', { slug, renders, folder }),
  stopSharing: () => call<TransferView>('/api/transfer/stop', {}),
  fetchEpisode: (link: string) => call<TransferView>('/api/transfer/fetch', { link }),
  uploadEpisode: (file: File) => call<TransferView>('/api/transfer/upload', file, 'application/x-paper-puppet'),
  receiveEpisode: () => call<TransferView>('/api/transfer/receive', {}),
  discardEpisode: () => call<TransferView>('/api/transfer/discard', {}),
  installTunnel: (kind: TunnelKind) => call<TransferView>(`/api/transfer/tools/${kind}`, {}),
  ngrokToken: (token: string | null) => call<TransferView>('/api/transfer/ngrok-token', { token }),
  seedStyles: () => call<StyleCandidate[]>('/api/styles/seed', {}),
  paperStyle: () => call<StyleCandidate>('/api/styles/paper', {}),
  generateStyle: (id: string, sample?: string) => call<Job[]>(`/api/styles/${id}/generate`, { sample }),
  pickSample: (s: StyleCandidate, sample: string, assetId: string) => call<StyleCandidate>(`/api/styles/${s.id}/pick`, { sample, assetId, rev: s.rev }),
  lockStyle: (id: string) => call<StyleSet>(`/api/styles/${id}/lock`, {}),
  characters: () => call<Character[]>('/api/characters'),
  createCharacter: (name: string, description?: string) => call<Character>('/api/characters', { name, description }),
  options: (slug: string, note?: string) => call<Job[]>(`${character(slug)}/options`, { note }),
  paperCharacter: (slug: string, recipe: object) => call<{ asset: ImageAsset; notes: string[] }>(`${character(slug)}/paper`, { recipe }),
  chooseBase: (c: Character, assetId: string) => call<Character>(`${character(c.slug)}/base`, { assetId, rev: c.rev }),
  sizeCharacter: (c: Character, size: number | null) => call<Character>(`${character(c.slug)}/size`, { size, rev: c.rev }),
  setFaceBox: (c: Character, box: FaceBox) => call<Character>(`${character(c.slug)}/face-box`, { box, rev: c.rev }),
  express: (slug: string, name: string, note?: string) => call<Job[]>(`${character(slug)}/expressions/${name}`, { note }),
  review: (c: Character, target: ReviewTarget, status: AssetStatus, note?: string) =>
    call<Character>(`${character(c.slug)}/review`, { target, status, note, rev: c.rev }),

  library: (kind: ItemKind) => call<LibraryItem[]>(`/api/library/${kind}`),
  createItem: (kind: ItemKind, name: string, description: string) => call<LibraryItem>(`/api/library/${kind}`, { name, description }),
  drawItem: (x: LibraryItem, note?: string) => call<Job[]>(`${item(x)}/draw`, { note }),
  paperItem: (x: LibraryItem, recipe: object) => call<{ asset: ImageAsset; notes: string[] }>(`${item(x)}/paper`, { recipe }),
  addItemImage: (x: LibraryItem, file: Blob) => call<LibraryItem>(`${item(x)}/image`, file),
  sizeItem: (x: LibraryItem, size: number | null) => call<LibraryItem>(`${item(x)}/size`, { size, rev: x.rev }),
  reviewItem: (x: LibraryItem, assetId: string, status: AssetStatus) => call<LibraryItem>(`${item(x)}/review`, { assetId, status, rev: x.rev }),

  restyle: (slug: string) => call<Filled>(episode(slug, '/restyle'), {}),
  keepDraft: (slug: string) => call<Look>(episode(slug, '/restyle'), { keepDraft: true }),
  drawMissing: (slug: string, source: DrawSource) => call<Filled>(episode(slug, '/draw-missing'), { source }),
  decidePoint: (d: EpisodeDetail, id: string, decision: StoryPoint['decision']) => call<StoryReviewsView>(episode(d.episode.slug, `/review/${id}/decide`), { decision, rev: d.review.rev }),

  storyPrompt: ({ topic, wish, episode: slug, rewrite }: { topic: string; wish?: string; episode?: string; rewrite?: boolean }) =>
    call<{ prompt: string; hasLines: boolean }>(`/api/story-prompt?${new URLSearchParams({ topic, ...(wish && { wish }), ...(slug && { episode: slug }), ...(rewrite && { rewrite: '1' }) })}`),
  addShort: (d: EpisodeDetail, title: string, lineIds: string[]) => call<ShortsView>(episode(d.episode.slug, '/shorts'), { title, lineIds }),
  editShort: (d: EpisodeDetail, id: string, change: { title?: string; lineIds?: string[] }) => call<ShortsView>(episode(d.episode.slug, `/shorts/${id}/edit`), { ...change, rev: d.shorts.rev }),
  approveShort: (d: EpisodeDetail, id: string, approved: boolean) => call<ShortsView>(episode(d.episode.slug, `/shorts/${id}/approve`), { approved, rev: d.shorts.rev }),
  removeShort: (d: EpisodeDetail, id: string) => call<ShortsView>(episode(d.episode.slug, `/shorts/${id}/remove`), { rev: d.shorts.rev }),

  voice: (slug: string) => call<VoiceView>(episode(slug, '/voice')),
  /** `text` là lời đang hiện lúc bấm thu, để biết bản thu có khớp lời hiện tại không. */
  addTake: (slug: string, lineId: string, audio: Blob, source: 'record' | 'upload', text: string) =>
    call<VoiceView>(episode(slug, `/voice/${encodeURIComponent(lineId)}/takes?${new URLSearchParams({ source, text })}`), audio),
  chooseTake: (slug: string, lineId: string, takeId: string, rev: number) => call<VoiceView>(episode(slug, `/voice/${encodeURIComponent(lineId)}/choose`), { takeId, rev }),
  tts: () => call<TtsView>('/api/tts'),
  startVoice: (engine: TtsEngine, download = false) => call<VoiceHostView>('/api/tts/start', { engine, download }),
  stopVoice: (engine: TtsEngine) => call<VoiceHostView>('/api/tts/stop', { engine }),
  voiceSample: (voice: string) => sound(`/api/tts/sample?voice=${encodeURIComponent(voice)}`),
  omniVoices: () => call<OmniVoicesView>('/api/omni/voices'),
  designVoice: (design: VoiceDesign) => sound(`/api/omni/design?${new URLSearchParams(design)}`),
  addOmniVoice: (audio: Blob, { allowed, ...about }: Pick<OmniVoice, 'name' | 'text' | 'source'> & { allowed?: boolean }) =>
    call<OmniVoicesView>(`/api/omni/voices?${new URLSearchParams({ ...about, ...(allowed && { allowed: '1' }) })}`, audio),
  removeOmniVoice: (name: string, rev: number) => call<OmniVoicesView>('/api/omni/voices/remove', { name, rev }),
  /** `start`: giọng AI đang tắt thì bật lên rồi đọc. */
  speak: (slug: string, lineIds?: string[], start?: boolean) => call<{ queued: number; needsVoice?: boolean }>(episode(slug, '/voice/speak'), { lineIds, start }),
  /** Đọc lại cho khớp giọng đang đặt của một người. */
  speakAs: (slug: string, speaker: string) => call<{ queued: number }>(episode(slug, '/voice/speak'), { speakers: [speaker] }),
  castVoices: (slug: string, voices: Record<string, string | null>, rev: number) => call<VoiceView>(episode(slug, '/voice/cast'), { voices, rev }),
  cancelSpeaking: () => call<{ cancelled: number }>('/api/tts/cancel', {}),

  timeline: (slug: string) => call<TimelineView | { timeline: null }>(episode(slug, '/timeline')),
  buildTimeline: (slug: string) => call<TimelineView>(episode(slug, '/timeline/build'), {}),
  editTimeline: (slug: string, patches: ClipPatch[], rev: number) => call<TimelineView>(episode(slug, '/timeline/edit'), { patches, rev }),
  setLively: (slug: string, on: boolean, rev: number) => call<TimelineView>(episode(slug, '/timeline/lively'), { on, rev }),
  setMusic: (slug: string, music: MusicInput[], rev: number) => call<TimelineView>(episode(slug, '/timeline/music'), { music, rev }),
  credits: (slug: string, shortId?: string) => call<{ text: string; sounds: string[] }>(episode(slug, `/credits${shortId ? `?${new URLSearchParams({ short: shortId })}` : ''}`)),
  undoTimeline: (slug: string, rev: number) => call<TimelineView>(episode(slug, '/timeline/undo'), { rev }),
  redoTimeline: (slug: string, rev: number) => call<TimelineView>(episode(slug, '/timeline/redo'), { rev }),
  videoChanges: (slug: string) => call<VideoChangesView>(episode(slug, '/changes')),
  restoreVideo: (slug: string, id: string, rev: number) => call<TimelineView>(episode(slug, `/changes/${encodeURIComponent(id)}/restore`), { rev }),
  videoNotes: (slug: string) => call<VideoNotesView>(episode(slug, '/video-notes')),
  addVideoNote: (slug: string, note: { shortId?: string; from: number; to: number; text: string }) => call<VideoNotesView>(episode(slug, '/video-notes'), note),
  editVideoNote: (slug: string, id: string, change: { from: number; to: number; text: string }, rev: number) => call<VideoNotesView>(episode(slug, `/video-notes/${id}/edit`), { ...change, rev }),
  settleVideoNote: (slug: string, id: string, ok: boolean, rev: number) => call<VideoNotesView>(episode(slug, `/video-notes/${id}/settle`), { ok, rev }),
  removeVideoNote: (slug: string, id: string, rev: number) => call<VideoNotesView>(episode(slug, `/video-notes/${id}/remove`), { rev }),
  renders: (slug: string) => call<RenderView[]>(episode(slug, '/renders')),
  tidyTimeline: (slug: string) => call<{ moved: Moved[]; rev: number }>(episode(slug, '/timeline/tidy'), {}),
  renderCheck: (slug: string, shortId?: string) => call<RenderCheck>(episode(slug, `/render-check${shortId ? `?${new URLSearchParams({ short: shortId })}` : ''}`)),
  startRender: (slug: string, what: { shortId?: string; folder?: string }) => call<RenderView>(episode(slug, '/renders'), what),
  publish: (slug: string) => call<PublishView>(episode(slug, '/publish')),
  editPublish: (slug: string, change: { shortId?: string; title?: string; description?: string; hashtags?: string[]; coverId?: string }, rev: number) => call<PublishView>(episode(slug, '/publish/edit'), { ...change, rev }),
  /** Mẫu này đặt cạnh ảnh bìa các tập gần nhất. */
  coverRow: (slug: string, id: string, version: string) => episode(slug, `/publish/covers/${id}/beside?v=${version}`),
  cover: (slug: string, id: string) => call<CoverView>(episode(slug, `/publish/covers/${id}`)),
  /** `version` đổi theo mỗi lần sửa, để trình duyệt không dùng lại hình cũ. */
  coverImage: (slug: string, id: string, version: string) => episode(slug, `/publish/covers/${id}/image?v=${version}`),
  addCover: (slug: string, cover: CoverChange) => call<CoverView>(episode(slug, '/publish/covers'), cover),
  editCover: (slug: string, id: string, change: CoverChange, rev: number) => call<CoverView>(episode(slug, `/publish/covers/${id}/edit`), { ...change, rev }),
  removeCover: (slug: string, id: string, rev: number) => call<PublishView>(episode(slug, `/publish/covers/${id}/remove`), { rev }),
  exportCover: (slug: string, id: string, folder?: string) => call<{ path: string; bytes: number }>(episode(slug, `/publish/covers/${id}/export`), { folder }),
  /** Mọi video đang xuất và đang chờ, của mọi tập. */
  renderQueue: () => call<QueuedRender[]>('/api/renders'),
  removeDrafts: (slug: string) => call<{ removed: number; bytes: number; kept: number }>('/api/renders/drafts/remove', { slug }),
  cancelRenders: () => call<{ cancelled: number }>('/api/renders/cancel', {}),
  cancelRender: (slug: string, id: string) => call<{ cancelled: boolean }>(episode(slug, `/renders/${encodeURIComponent(id)}/cancel`), {}),
  parts: () => call<OwnPartsView>('/api/parts'),
  addPart: (part: Pick<OwnPart, 'kind' | 'name' | 'svg'> & Partial<Pick<OwnPart, 'words' | 'colors' | 'covers' | 'back' | 'sleeve' | 'lower' | 'side'>>) => call<{ part: OwnPart }>('/api/parts', part),
  reviewPart: (id: string, status: AssetStatus, rev: number) => call<OwnPartsView>(`/api/parts/${encodeURIComponent(id)}/review`, { status, rev }),
  editPart: (id: string, change: Partial<Pick<OwnPart, 'name' | 'words' | 'side'>>, rev: number) => call<OwnPartsView>(`/api/parts/${encodeURIComponent(id)}/edit`, { ...change, rev }),
  removePart: (id: string, rev: number) => call<OwnPartsView>(`/api/parts/${encodeURIComponent(id)}/remove`, { rev }),
  turns: () => call<OwnTurnsView>('/api/turns'),
  addTurn: (turn: Pick<OwnTurn, 'name' | 'angle' | 'move'>) => call<{ turn: OwnTurn }>('/api/turns', turn),
  reviewTurn: (id: string, status: AssetStatus, rev: number) => call<OwnTurnsView>(`/api/turns/${encodeURIComponent(id)}/review`, { status, rev }),
  editTurn: (id: string, change: Partial<Pick<OwnTurn, 'name' | 'angle' | 'move'>>, rev: number) => call<OwnTurnsView>(`/api/turns/${encodeURIComponent(id)}/edit`, { ...change, rev }),
  removeTurn: (id: string, rev: number) => call<OwnTurnsView>(`/api/turns/${encodeURIComponent(id)}/remove`, { rev }),
  gestures: () => call<OwnGesturesView>('/api/gestures'),
  addGesture: (gesture: GestureInput) => call<{ gesture: OwnGesture }>('/api/gestures', gesture),
  reviewGesture: (id: string, status: AssetStatus, rev: number) => call<OwnGesturesView>(`/api/gestures/${encodeURIComponent(id)}/review`, { status, rev }),
  editGesture: (id: string, change: Partial<GestureInput>, rev: number) => call<OwnGesturesView>(`/api/gestures/${encodeURIComponent(id)}/edit`, { ...change, rev }),
  removeGesture: (id: string, rev: number) => call<OwnGesturesView>(`/api/gestures/${encodeURIComponent(id)}/remove`, { rev }),
  sounds: () => call<SoundsView>('/api/sounds'),
  addSound: (file: Blob, about: Required<SoundAbout>) => call<SoundsView>(`/api/sounds?${new URLSearchParams(about)}`, file),
  editSound: (id: string, change: Partial<SoundAbout>, rev: number) => call<SoundsView>(`/api/sounds/${encodeURIComponent(id)}/edit`, { ...change, rev }),
  removeSound: (id: string, rev: number) => call<SoundsView>(`/api/sounds/${encodeURIComponent(id)}/remove`, { rev }),
  assets: (slug: string) => call<VideoAssets>(episode(slug, '/assets')),

  profile: () => call<Profile>('/api/profile'),
  addRule: (rule: { text: string; about: RuleAbout; from?: { slug: string; at: number } }, rev: number) => call<Profile>('/api/profile/rules', { ...rule, rev }),
  editRule: (id: string, change: { text: string; about: RuleAbout }, rev: number) => call<Profile>(`/api/profile/rules/${id}/edit`, { ...change, rev }),
  removeRule: (id: string, rev: number) => call<Profile>(`/api/profile/rules/${id}/remove`, { rev }),
  saveProfile: (p: Profile) => call<Profile>('/api/profile', p),
  episodes: () => call<Episode[]>('/api/episodes'),
  episode: (slug: string) => call<EpisodeDetail>(episode(slug)),
  setAuto: (slug: string, on: boolean, until?: AutoStop) => call<AutoStatus>(episode(slug, '/auto'), { on, until }),
  studio: () => call<StudioView>('/api/studio'),
  renameEpisode: (slug: string, title: string, rev: number) => call<Episode>(episode(slug, '/rename'), { title, rev }),
  markEpisode: (slug: string, mark: Mark, rev: number) => call<EpisodeMark>(episode(slug, '/mark'), { mark, rev }),
  trashEpisode: (slug: string) => call<unknown>(episode(slug, '/trash'), {}),
  restoreEpisode: (slug: string) => call<unknown>(`/api/trash/${encodeURIComponent(slug)}/restore`, {}),
  deleteEpisode: (slug: string) => call<unknown>(`/api/trash/${encodeURIComponent(slug)}/delete`, {}),
  copies: (slug: string) => call<CopiesView>(episode(slug, '/copies')),
  makeCopy: (slug: string, name: string) => call<CopyCard>(episode(slug, '/copies'), name.trim() ? { name } : {}),
  compareCopy: (slug: string, id: string) => call<CopyDiff>(episode(slug, `/copies/${id}/compare`)),
  restoreCopy: (slug: string, id: string, parts: CopyPart[]) => call<CopyRestored>(episode(slug, `/copies/${id}/restore`), { parts }),
  removeCopy: (slug: string, id: string) => call<CopiesView>(episode(slug, `/copies/${id}/remove`), {}),
  createEpisode: (title: string, topic: string) => call<Episode>('/api/episodes', { title, topic }),
  addCast: (slug: string, cast: CastInput[]) => call<ScriptView>(episode(slug, '/cast'), { cast }),
  sketch: (slug: string, beat: string) => call<{ proposal: boolean; takes: Take[] }>(episode(slug, `/board/${encodeURIComponent(beat)}/sketch`)),
  /** `version` chỉ để trình duyệt tải lại khi cảnh đổi. */
  sketchSheet: (slug: string, beat: string, from: number, count: number, version: string) => `${episode(slug, `/board/${encodeURIComponent(beat)}/sketch/sheet`)}?${new URLSearchParams({ from: String(from), count: String(count), v: version })}`,
  checkQuotes: (slug: string) => call<Research>(episode(slug, '/check-quotes'), {}),
  chooseAngle: (d: EpisodeDetail, angleId: string, replace: boolean) => call<ScriptView>(episode(d.episode.slug, '/angle'), { angleId, replace, rev: d.research.rev }),
  setBeats: (d: EpisodeDetail, beats: { id?: string; idea: string; factIds: string[] }[]) =>
    call<ScriptView>(episode(d.episode.slug, '/beats'), { beats: beats.map(({ id, idea, factIds }) => ({ id, idea, factIds })), rev: d.script!.rev }),
  chooseStaging: (d: EpisodeDetail, id: string, stagingId: string, discardEdits: boolean) => onBeat(d, id, 'choose', { stagingId, discardEdits }),
  editLines: (d: EpisodeDetail, id: string, lines: Line[]) => onBeat(d, id, 'lines', { lines }),
  undoLines: (d: EpisodeDetail, id: string) => onBeat(d, id, 'undo'),
  noteBeat: (d: EpisodeDetail, id: string, note: string) => onBeat(d, id, 'note', { note }),
  /** `researchRev` là bản tư liệu đang hiện lúc bấm, để không duyệt nhầm sự kiện vừa đổi. */
  approveBeat: (d: EpisodeDetail, id: string, approved: boolean, researchRev?: number) => onBeat(d, id, 'approve', { approved, researchRev }),
  acceptScenes: (d: EpisodeDetail, id: string, proposalId: string) => onScenes(d, id, 'accept', { proposalId }),
  declineScenes: (d: EpisodeDetail, id: string, proposalId: string) => onScenes(d, id, 'decline', { proposalId }),
  editScenes: (d: EpisodeDetail, id: string, scenes: Scene[]) => onScenes(d, id, 'scenes', { scenes }),
  noteScenes: (d: EpisodeDetail, id: string, note: string) => onScenes(d, id, 'note', { note }),
  approveScenes: (d: EpisodeDetail, id: string, approved: boolean) => onScenes(d, id, 'approve', { approved }),
}
export const media = (file: string) => `/media/${file}`
