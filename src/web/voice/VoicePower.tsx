import { useEffect, useRef, useState } from 'react'
import type { SettingsView } from '../../shared/settings.ts'
import { VOICE_URL, type TtsView } from '../../shared/voice.ts'
import type { Act } from '../App.tsx'
import { api } from '../api.ts'
import { inShell, pickFolder } from '../shell.ts'
import { useHush } from '../sound.ts'
import './voice.css'

const INSTALL = 'git clone https://github.com/pnnbao97/VieNeu-TTS.git\ncd VieNeu-TTS\nuv sync'

/** Lời báo ngắn về dịch vụ giọng AI. */
export function voiceState({ service }: TtsView, url: string): string {
  if (service.state === 'on') return service.mine ? 'Đang chạy' : 'Đang chạy, bật từ ngoài app'
  if (service.state === 'starting') return service.downloading ? 'Đang tải model, khoảng 0,5 GB. Lần sau không phải tải nữa' : 'Đang bật, mất chừng 15 giây'
  if (service.state === 'wrong') return `Ở ${url} đang là chương trình khác, không phải dịch vụ đọc giọng. Trang dùng thử của VieNeu (cổng 7860) cũng không dùng được ở đây`
  if (service.state === 'failed') return service.error!
  return service.folder ? 'Đang tắt' : 'Chưa biết VieNeu nằm ở đâu trên máy'
}

/** Các nút bật, tắt, chọn thư mục. Dùng ở Cài đặt và ở bước Giọng. `quiet`: cạnh đó đã có nút chính khác. */
export function VoicePower({ tts, act, reload, quiet }: { tts: TtsView; act: Act; reload: () => Promise<unknown>; quiet?: boolean }) {
  const { state, mine, folder, needsModel } = tts.service
  const [busy, setBusy] = useState(false)
  const [typing, setTyping] = useState<string | null>(null)
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true)
    const ok = await act(work)
    await reload()
    setBusy(false)
    return ok
  }
  const save = async (patch: Partial<Pick<SettingsView, 'voiceUrl' | 'voiceDir'>>) => api.saveSettings(await api.settings(), patch)
  const use = (voiceDir: string) => run(async () => { await save({ voiceDir }); if (state !== 'wrong') await api.startVoice() })
  const choose = async () => {
    if (!inShell) return setTyping(folder ?? '')
    const picked = await pickFolder(folder)
    if (picked) await use(picked)
  }
  if (typing !== null) {
    return (
      <form className="edit" onSubmit={async (e) => { e.preventDefault(); if (await use(typing.trim())) setTyping(null) }} onKeyDown={(e) => { if (e.key === 'Escape') setTyping(null) }}>
        <input autoFocus spellCheck={false} autoComplete="off" aria-label="Thư mục VieNeu" placeholder="D:\VieNeu-TTS" value={typing} onChange={(e) => setTyping(e.target.value)} />
        <button className="main" disabled={busy || !typing.trim()}>Lưu</button><button type="button" onClick={() => setTyping(null)}>Thôi</button>
      </form>
    )
  }
  if (state === 'on') return mine ? <button disabled={busy} onClick={() => run(api.stopVoice)}>Tắt giọng AI</button> : null
  if (state === 'starting') return <button disabled={busy} onClick={() => run(api.stopVoice)}>Thôi, đừng bật</button>
  if (state === 'wrong') return <button className="main" disabled={busy} onClick={() => run(async () => { await save({ voiceUrl: VOICE_URL }); if (folder) await api.startVoice() })}>Dùng cổng 8100</button>
  return (
    <>
      <button className={folder ? '' : 'main'} disabled={busy} onClick={choose}>{folder ? 'Đổi thư mục' : 'Chọn thư mục VieNeu'}</button>
      {folder && <button className={quiet && !needsModel ? '' : 'main'} disabled={busy} onClick={() => run(() => api.startVoice(needsModel))}>{needsModel ? 'Tải model rồi bật' : 'Bật giọng AI'}</button>}
    </>
  )
}

/** Hướng dẫn cho người chưa cài. */
export function VoiceGuide() {
  const [copied, setCopied] = useState(false)
  return (
    <details className="voice-guide"><summary>Chưa cài VieNeu? Làm một lần, theo 4 bước</summary>
      <ol>
        <li>Cài <a href="https://git-scm.com" target="_blank" rel="noreferrer">Git</a> và <a href="https://docs.astral.sh/uv/getting-started/installation/" target="_blank" rel="noreferrer">uv</a>.</li>
        <li>Mở thư mục muốn để VieNeu, bấm chuột phải vào chỗ trống, chọn <i>Mở trong Terminal</i>, dán mấy dòng này rồi chờ chạy xong:
          <pre>{INSTALL}</pre>
          <button onClick={async () => { await navigator.clipboard.writeText(INSTALL); setCopied(true); setTimeout(() => setCopied(false), 2000) }}>{copied ? 'Đã chép' : 'Chép mấy dòng này'}</button></li>
        <li>Quay lại đây, bấm <i>Chọn thư mục VieNeu</i> và chọn thư mục <b>VieNeu-TTS</b> vừa có.</li>
        <li>App báo thiếu model thì bấm <i>Tải model rồi bật</i>, khoảng 0,5 GB. Từ lần sau chỉ cần bấm <i>Bật giọng AI</i>.</li>
      </ol>
      <p>App VieNeu cài bằng file .exe và trang dùng thử ở cổng 7860 là hai thứ khác, không nối vào đây được. Giọng chạy bằng CPU ngay trên máy bạn, không gửi lời đi đâu.</p>
    </details>
  )
}

/** Nghe thử một giọng. */
export function Sample({ voice, act }: { voice: string; act: Act }) {
  const [busy, setBusy] = useState(false)
  const player = useRef<HTMLAudioElement | null>(null)
  useEffect(() => () => player.current?.pause(), [voice])
  useHush(() => player.current?.pause())
  const play = async () => {
    player.current?.pause()
    setBusy(true)
    await act(async () => {
      const url = URL.createObjectURL(await api.voiceSample(voice))
      const audio = new Audio(url)
      player.current = audio
      audio.onended = () => URL.revokeObjectURL(url)
      // Bấm giọng khác hoặc rời trang giữa chừng thì không phải lỗi.
      await audio.play().catch((e: Error) => { if (e.name !== 'AbortError') throw e })
    })
    setBusy(false)
  }
  return <button disabled={!voice || busy} onClick={play}>{busy ? 'Đang đọc thử' : 'Nghe thử'}</button>
}
