import { useEffect, useRef, useState } from 'react'
import { NARRATOR, type EpisodeDetail } from '../../shared/episode.ts'
import { plainText, type Take, type TtsStatus, type VoiceLineView, type VoiceView } from '../../shared/voice.ts'
import type { Act } from '../App.tsx'
import { api, media } from '../api.ts'
import { minutes } from '../script/common.tsx'
import { useLive } from '../useLive.ts'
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
  const [busy, setBusy] = useState<string | null>(null)
  const recorder = useRecorder(() => void finish())
  const target = useRef<VoiceLineView | null>(null)
  const player = useRef<HTMLAudioElement | null>(null)
  useEffect(() => () => player.current?.pause(), [])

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
    await recorder.start()
  }
  const finish = async (): Promise<boolean> => {
    const line = target.current
    target.current = null
    if (!line) return false
    return save(line, await recorder.stop(), 'record')
  }

  if (!detail.script) return <p className="dim">Chọn góc kể ở bước 1 trước.</p>
  if (!voice) return <p className="dim">Đang tải giọng</p>
  const { lines } = voice
  const speakable = lines.filter((l) => l.text.trim())
  // Cùng quy tắc với server: đã có một bản đọc đúng lời thì không đọc thêm.
  const missing = speakable.filter((l) => !l.takes.some((t) => matches(t, l)))
  const actions: LineActions = {
    recorder, busy, play, begin, finish, target: target.current?.lineId, canSpeak: Boolean(tts?.online),
    upload: (line, file) => void save(line, file, 'upload'),
    choose: (line, takeId) => void act(async () => put(await api.chooseTake(slug, line.lineId, takeId, voice.rev))).then(reload),
    speak: (line) => void act(() => api.speak(slug, [line.lineId])).then(reloadTts),
  }
  return (
    <div className="voice">
      <p className="dim">Một người dẫn chuyện đọc hết, kể cả lời thoại của nhân vật. Thu lại bao nhiêu lần cũng được, bản cũ vẫn còn.</p>
      <div className="bar">
        <b>{speakable.filter((l) => l.chosen).length}/{speakable.length} câu đã có giọng</b>
        <span className="online">{minutes(voice.seconds)}</span>
        <button className="main" onClick={() => setStudio(Math.max(0, speakable.findIndex(needsVoice)))}>Thu liên tục</button>
      </div>
      <Narrator tts={tts} act={act} missing={missing.length} onSpeak={() => act(() => api.speak(slug)).then(reloadTts)} onCancel={() => act(api.cancelSpeaking).then(reloadTts)} lines={lines} slug={slug} />
      {recorder.state === 'denied' && <MicHelp />}
      {detail.script.beats.map((beat, i) => (
        <section key={beat.id}>
          <h3>{i + 1}. {beat.idea}</h3>
          {lines.filter((l) => l.beatId === beat.id && l.text.trim()).map((l) => <Line key={l.lineId} line={l} name={nameOf(detail, l.speaker)} {...actions} />)}
        </section>
      ))}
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
      Trình duyệt chưa cho dùng micro. Bấm biểu tượng ổ khóa ở đầu thanh địa chỉ, cho phép Micrô, rồi tải lại trang. Bạn vẫn tải file thu sẵn lên được bằng nút <i>Tải lên</i>.
    </p>
  )
}

function Narrator({ tts, act, missing, lines, slug, onSpeak, onCancel }: {
  tts: TtsStatus | null; act: Act; missing: number; lines: VoiceView['lines']; slug: string; onSpeak: () => void; onCancel: () => void
}) {
  const { value: profile, reload } = useLive(() => api.profile(), 5000, [])
  if (!tts || !profile) return null
  if (!tts.online) {
    return <details className="dim"><summary>Muốn máy đọc thay?</summary>Bật dịch vụ giọng AI theo mục "Giọng AI" trong README. Nó chạy ngay trên máy bạn, không gửi lời đi đâu.</details>
  }
  const failed = tts.failed.filter((f) => f.slug === slug)
  return (
    <>
      <div className="bar">
        <label>Giọng AI <select value={profile.narratorVoice ?? ''} onChange={(e) => act(async () => { await api.saveProfile({ ...profile, narratorVoice: e.target.value }); await reload() })}>
          <option value="" disabled>Chọn giọng</option>
          {tts.voices.map((v) => <option key={v.name} value={v.name}>{v.name}{v.description && ` (${v.description})`}</option>)}
        </select></label>
        {tts.waiting > 0
          ? <span className="busy">Đang đọc, còn {tts.waiting} câu <button onClick={onCancel}>Dừng</button></span>
          : missing > 0 && <button disabled={!profile.narratorVoice} onClick={onSpeak}>Đọc {missing} câu còn thiếu</button>}
      </div>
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
    <div className="take" data-line={line.lineId}>
      <p>{name && <b>{name}: </b>}{line.text}</p>
      <div className="line">
        {recording
          ? <button className="rec" onClick={() => void finish()}>Dừng <Meter level={recorder.level} /></button>
          : <button disabled={occupied || busy === line.lineId} onClick={() => void begin(line)}>{busy === line.lineId ? 'Đang lưu' : line.chosen ? 'Thu lại' : 'Thu'}</button>}
        {take && <button onClick={() => play(take)}>Nghe</button>}
        {line.takes.length > 1 && (
          <select aria-label="Bản thu" value={line.chosen ?? ''} onChange={(e) => choose(line, e.target.value)}>
            {!line.chosen && <option value="" disabled>Chọn bản thu</option>}
            {line.takes.map((t, i) => <option key={t.id} value={t.id}>Bản {i + 1}: {t.voice ?? SOURCE[t.source]}, {t.seconds.toFixed(1)} giây{matches(t, line) ? '' : ' (lời cũ)'}</option>)}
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
