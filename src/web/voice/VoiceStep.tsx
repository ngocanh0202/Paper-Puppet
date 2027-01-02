import { useEffect, useRef, useState } from 'react'
import { Loading } from '../Loading.tsx'
import { NARRATOR, type EpisodeDetail } from '../../shared/episode.ts'
import { CastVoices, voiceOption } from './CastVoices.tsx'
import { OmniVoices } from './OmniVoices.tsx'
import { Sample, VoiceGuide, VoicePower, voiceState } from './VoicePower.tsx'
import { plainText, voiceLabel, type Take, type TtsView, type VoiceLineView, type VoiceView } from '../../shared/voice.ts'
import type { Act } from '../App.tsx'
import { api, media } from '../api.ts'
import { inShell } from '../shell.ts'
import { useHush } from '../sound.ts'
import { minutes } from '../script/common.tsx'
import { isAudio, useDrop } from '../drop.ts'
import { useKept } from '../useKept.ts'
import { useLive } from '../useLive.ts'
import { useKeys } from '../video/Preview.tsx'
import { useRecorder, type Recorder } from './recorder.ts'
import './voice.css'

const SOURCE: Record<Take['source'], string> = { record: 'Tôi thu', upload: 'File', vieneu: 'AI', omnivoice: 'OmniVoice' }
const FILES = '.wav,.mp3,.m4a,.webm,.ogg'
const needsVoice = (l: VoiceLineView) => Boolean(l.text.trim()) && (!l.chosen || l.stale)
const matches = (t: Take, l: VoiceLineView) => plainText(t.text) === plainText(l.text)

export function VoiceStep({ detail, act }: { detail: EpisodeDetail; act: Act }) {
  const { slug } = detail.episode
  const { value: voice, put, reload } = useLive(() => api.voice(slug), 2000, [slug])
  const { value: tts, reload: reloadTts } = useLive(() => api.tts(), 3000, [])
  const [studio, setStudio] = useState<number | null>(null)
  const [pickVoice, setPickVoice] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const recorder = useRecorder(() => void finish())
  const target = useRef<VoiceLineView | null>(null)
  const player = useRef<HTMLAudioElement | null>(null)
  useEffect(() => () => player.current?.pause(), [])
  useHush(() => player.current?.pause())

  const play = (take: Take) => {
    player.current?.pause()
    player.current = new Audio(media(take.file))
    void player.current.play().catch(() => {})
  }
  const save = async (line: VoiceLineView, audio: Blob, source: 'record' | 'upload') => {
    setBusy(line.lineId)
    try {
      return await act(async () => put(await api.addTake(slug, line.lineId, audio, source, line.text)))
    } finally {
      setBusy(null)
    }
  }
  const begin = async (line: VoiceLineView) => {
    player.current?.pause()
    target.current = line
    setPicked(line.lineId)
    await recorder.start()
  }
  const finish = async (): Promise<boolean> => {
    const line = target.current
    target.current = null
    if (!line) return false
    return save(line, await recorder.stop(), 'record')
  }

  const speakable = voice?.lines.filter((l) => l.text.trim()) ?? []
  const [picked, setPicked] = useKept(`${slug}/voice`, () => '')
  const current = speakable.find((l) => l.lineId === picked) ?? speakable.find(needsVoice) ?? speakable[0]
  // Chốt câu đang xem, để thu xong câu này trang không tự nhảy sang câu khác.
  useEffect(() => { if (current && current.lineId !== picked) setPicked(current.lineId) }, [current?.lineId])
  const drop = useDrop(isAudio, (file) => { if (current) void save(current, file, 'upload') })
  useKeys((e) => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[e.key]
    // Đang thu thì ở yên câu đó.
    if (studio !== null || !step || !current || recorder.state === 'recording') return
    setPicked(speakable[Math.max(0, Math.min(speakable.length - 1, speakable.indexOf(current) + step))]!.lineId)
    return true
  })
  useEffect(() => { document.querySelector('.take[aria-current=true]')?.scrollIntoView({ block: 'nearest' }) }, [current?.lineId])

  if (!detail.script) return <p className="dim">Chọn góc kể ở bước Góc kể trước.</p>
  if (!voice) return <Loading text="Đang tải giọng" />
  const { lines } = voice
  // Cùng quy tắc với server: đã có một bản đọc đúng lời thì không đọc thêm.
  const missing = speakable.filter((l) => !l.takes.some((t) => matches(t, l)))
  // Chưa cài bên nào thì phần hướng dẫn cài bên dưới lo.
  const canRead = missing.length > 0 && Boolean(tts && (tts.online || tts.service.folder || tts.omni.state === 'on' || tts.omni.folder))
  const readAll = async () => {
    await act(async () => setPickVoice(Boolean((await api.speak(slug, undefined, true)).needsVoice)))
    await reloadTts()
  }
  const actions: LineActions = {
    recorder, busy, play, begin, finish, target: target.current?.lineId, canSpeak: Boolean(tts?.online || tts?.omni.state === 'on'),
    upload: (line, file) => void save(line, file, 'upload'),
    choose: (line, takeId) => void act(async () => put(await api.chooseTake(slug, line.lineId, takeId, voice.rev))).then(reload),
    speak: (line) => void act(() => api.speak(slug, [line.lineId])).then(reloadTts),
  }
  return (
    <div className="voice">
      <p className="dim">Một người đọc hết cũng được, hoặc chọn cho mỗi vai một giọng AI. Thu lại bao nhiêu lần cũng được, bản cũ vẫn còn. Kéo file thu sẵn vào một câu cũng được.</p>
      <div className="bar">
        <b>{speakable.filter((l) => l.chosen).length}/{speakable.length} câu đã có giọng</b>
        <span className="online">{minutes(voice.seconds)}</span>
        <button className={canRead ? '' : 'main'} onClick={() => setStudio(Math.max(0, speakable.findIndex(needsVoice)))}>Thu liên tục</button>
        {tts && tts.waiting > 0
          ? <span className="busy">{tts.online || tts.omni.state === 'on' ? 'Đang đọc' : 'Đang bật giọng AI để đọc'}, còn {tts.waiting} câu <button onClick={() => act(api.cancelSpeaking).then(reloadTts)}>Dừng</button></span>
          : canRead && <button className="main" onClick={() => void readAll()}>Đọc hết bằng AI ({missing.length} câu)</button>}
      </div>
      {pickVoice && <p className="notice" role="status">Chưa có giọng nào được chọn. Chờ giọng AI bật xong, chọn một giọng ở ô bên dưới, bấm Nghe thử, rồi bấm lại <b>Đọc hết bằng AI</b>.</p>}
      <Narrator tts={tts} reload={reloadTts} act={act} onVoice={() => setPickVoice(false)} quiet={canRead} lines={lines} slug={slug} />
      {tts && <OmniVoices tts={tts} act={act} reload={reloadTts} />}
      {tts && tts.voices.length > 0 && <CastVoices detail={detail} voice={voice} tts={tts} act={act} put={put} reloadTts={reloadTts} />}
      {recorder.state === 'denied' && <MicHelp />}
      <div className="takes" {...drop.target}>
        {detail.script.beats.map((beat, i) => (
          <section key={beat.id}>
            <h3>{i + 1}. {beat.idea}</h3>
            {speakable.filter((l) => l.beatId === beat.id).map((l) => (
              <button key={l.lineId} data-line={l.lineId} className="take" aria-current={l === current} onClick={() => setPicked(l.lineId)}
                onDragEnter={() => setPicked(l.lineId)}>
                <span>{nameOf(detail, l.speaker) && <b>{nameOf(detail, l.speaker)}: </b>}{l.text}</span>
                <small className={l.stale ? 'warning' : l.chosen ? 'online' : 'dim'}>{l.stale ? 'Lời vừa đổi' : l.chosen ? `${l.takes.find((t) => t.id === l.chosen)!.seconds.toFixed(1)} giây` : 'Chưa có'}</small>
              </button>
            ))}
          </section>
        ))}
      </div>
      {current && <div className={drop.over ? 'dock over' : 'dock'} {...drop.target}><Line key={current.lineId} line={current} name={nameOf(detail, current.speaker)} {...actions} /></div>}
      {studio !== null && <Studio lines={speakable} index={studio} setIndex={setStudio} nameOf={(s) => nameOf(detail, s)} {...actions} />}
    </div>
  )
}

const nameOf = ({ script }: EpisodeDetail, speaker: string) => (speaker === NARRATOR ? '' : script!.cast.find((c) => c.slug === speaker)?.name ?? speaker)

interface LineActions {
  recorder: Recorder
  busy: string | null
  target?: string
  canSpeak: boolean
  play(take: Take): void
  begin(line: VoiceLineView): Promise<void>
  finish(): Promise<boolean>
  upload(line: VoiceLineView, file: File): void
  choose(line: VoiceLineView, takeId: string): void
  speak(line: VoiceLineView): void
}

function MicHelp() {
  return (
    <p className="notice" role="alert">
      Trình duyệt chưa cho dùng micro. {inShell ? 'Mở Cài đặt của Windows, mục Quyền riêng tư, Micrô, rồi cho phép ứng dụng trên máy dùng micro.' : 'Bấm biểu tượng ổ khóa ở đầu thanh địa chỉ, cho phép Micrô, rồi tải lại trang.'} Bạn vẫn tải file thu sẵn lên được bằng nút <i>Tải lên</i>.
    </p>
  )
}

function Narrator({ tts, reload: reloadTts, act, lines, slug, onVoice, quiet }: {
  tts: TtsView | null; reload: () => Promise<unknown>; act: Act; lines: VoiceView['lines']; slug: string; onVoice: () => void; quiet: boolean
}) {
  const { value: profile, reload } = useLive(() => api.profile(), 5000, [])
  if (!tts || !profile) return <Loading small text="Đang xem giọng AI đã bật chưa" />
  const { state } = tts.service
  const failed = tts.failed.filter((f) => f.slug === slug)
  return (
    <>
      {!tts.online && <>
        <div className="bar"><span><b>Để máy đọc thay</b> <span className={state === 'failed' || state === 'wrong' ? 'warning' : 'dim'} role="status">{voiceState(tts.service, 'vieneu', 'địa chỉ giọng AI')}</span></span><VoicePower engine="vieneu" service={tts.service} act={act} reload={reloadTts} quiet={quiet} /></div>
        {!tts.service.folder && <VoiceGuide />}
      </>}
      {tts.voices.length > 0 && <div className="bar">
        <label>Giọng chung của kênh <select value={profile.narratorVoice ?? ''} onChange={(e) => act(async () => { await api.saveProfile({ ...profile, narratorVoice: e.target.value }); onVoice(); await reload() })}>
          <option value="" disabled>Chọn giọng</option>
          {profile.narratorVoice && !tts.voices.some((v) => v.name === profile.narratorVoice) && <option value={profile.narratorVoice}>{voiceLabel(profile.narratorVoice)}</option>}
          {tts.voices.map((v) => <option key={v.name} value={v.name}>{voiceOption(v)}</option>)}
        </select></label>
        <Sample voice={profile.narratorVoice ?? ''} act={act} />
        {tts.online && <VoicePower engine="vieneu" service={tts.service} act={act} reload={reloadTts} />}
      </div>}
      {failed.length > 0 && (
        <details className="notice"><summary>{failed.length} câu đọc bị lỗi</summary>
          <ul>{failed.map((f) => <li key={f.lineId}>{lines.find((l) => l.lineId === f.lineId)?.text}: {f.error}</li>)}</ul>
        </details>
      )}
    </>
  )
}

function Line({ line, name, recorder, busy, target, canSpeak, play, begin, finish, upload, choose, speak }: LineActions & { line: VoiceLineView; name: string }) {
  const take = line.takes.find((t) => t.id === line.chosen)
  const recording = recorder.state === 'recording' && target === line.lineId
  const occupied = recorder.state === 'recording' && !recording
  return (
    <div className="now" data-now={line.lineId}>
      <p>{name && <b>{name}: </b>}{line.text}</p>
      <div className="line">
        {recording
          ? <button className="rec" onClick={() => void finish()}>Dừng <Meter level={recorder.level} /></button>
          : <button disabled={occupied || busy === line.lineId} onClick={() => void begin(line)}>{busy === line.lineId ? 'Đang lưu' : line.chosen ? 'Thu lại' : 'Thu'}</button>}
        {take && <button onClick={() => play(take)}>Nghe</button>}
        {line.takes.length > 1 && (
          <select aria-label="Bản thu" value={line.chosen ?? ''} onChange={(e) => choose(line, e.target.value)}>
            {!line.chosen && <option value="" disabled>Chọn bản thu</option>}
            {line.takes.map((t, i) => <option key={t.id} value={t.id}>Bản {i + 1}: {t.voice ? voiceLabel(t.voice) : SOURCE[t.source]}, {t.seconds.toFixed(1)} giây{matches(t, line) ? '' : ' (lời cũ)'}</option>)}
          </select>
        )}
        <label className="file">Tải lên<input type="file" accept={FILES} onChange={(e) => {
          const [file] = e.target.files ?? []
          e.target.value = ''
          if (file) upload(line, file)
        }} /></label>
        {canSpeak && <button onClick={() => speak(line)}>Đọc bằng AI</button>}
        {take && !line.stale && <small className="dim">{take.seconds.toFixed(1)} giây</small>}
        {line.stale && <span className="tag old">Giọng đã cũ: lời vừa đổi</span>}
        {take?.nonCommercial && <span className="tag old">Không dùng cho video kiếm tiền</span>}
      </div>
    </div>
  )
}

const Meter = ({ level }: { level: number }) => <i className="meter"><i style={{ width: `${Math.min(100, Math.sqrt(level) * 100)}%` }} /></i>

/** Thu từng câu liền nhau, chỉ dùng bàn phím. */
function Studio({ lines, index, setIndex, nameOf, recorder, busy, begin, finish, play }: LineActions & {
  lines: VoiceLineView[]; index: number; setIndex: (i: number | null) => void; nameOf: (speaker: string) => string
}) {
  const line = lines[Math.min(index, lines.length - 1)]
  const recording = recorder.state === 'recording'
  const take = line?.takes.find((t) => t.id === line.chosen)
  const move = (step: number) => !recording && setIndex(Math.min(lines.length - 1, Math.max(0, index + step)))
  const toggle = async () => {
    if (!line || busy) return
    if (!recording) return begin(line)
    // Lưu hỏng thì ở lại câu này để thu lại.
    if (await finish()) setIndex(Math.min(lines.length - 1, index + 1))
  }
  const close = async () => {
    if (recording) await finish()
    setIndex(null)
  }
  const keys = useRef<(e: KeyboardEvent) => void>(() => {})
  keys.current = (e) => {
    const run = { ' ': toggle, r: () => move(-1), R: () => move(-1), ArrowLeft: () => move(-1), ArrowRight: () => move(1), Escape: close }[e.key]
    if (!run || e.repeat) return
    e.preventDefault()
    void run()
  }
  useEffect(() => {
    const listen = (e: KeyboardEvent) => keys.current(e)
    addEventListener('keydown', listen)
    return () => removeEventListener('keydown', listen)
  }, [])
  if (!line) return null
  return (
    <div className="studio" role="dialog" aria-label="Thu liên tục">
      <p className="dim">Câu {index + 1}/{lines.length}{take && (line.stale ? ', giọng đã cũ' : ', đã có giọng')}</p>
      <p className="says">{nameOf(line.speaker) && <small>{nameOf(line.speaker)}</small>}{line.text}</p>
      <p className="next dim">{lines[index + 1]?.text}</p>
      {recorder.state === 'denied' ? <MicHelp /> : (
        <div className="line">
          <button className={recording ? 'rec' : 'main'} onClick={(e) => { e.currentTarget.blur(); void toggle() }}>{busy ? 'Đang lưu' : recording ? 'Dừng và sang câu sau' : 'Bắt đầu thu'}</button>
          <Meter level={recorder.level} />
          {take && !recording && <button onClick={(e) => { e.currentTarget.blur(); play(take) }}>Nghe</button>}
        </div>
      )}
      <p className="dim"><kbd>Phím cách</kbd> thu và dừng <kbd>R</kbd> thu lại câu vừa rồi <kbd>←</kbd> <kbd>→</kbd> đổi câu <kbd>Esc</kbd> xong</p>
      <button className="out" onClick={() => void close()}>Đóng</button>
    </div>
  )
}
