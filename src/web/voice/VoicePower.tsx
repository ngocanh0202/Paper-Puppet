import { useEffect, useRef, useState } from 'react'
import type { SettingsView } from '../../shared/settings.ts'
import { OMNI_URL, VOICE_URL, type TtsEngine, type VoiceHostView } from '../../shared/voice.ts'
import type { Act } from '../App.tsx'
import { api } from '../api.ts'
import { inShell, pickFolder } from '../shell.ts'
import { useHush } from '../sound.ts'
import './voice.css'

const INSTALL = 'git clone https://github.com/pnnbao97/VieNeu-TTS.git\ncd VieNeu-TTS\nuv sync'
const ENGINES = {
  vieneu: { name: 'VieNeu', turn: 'giọng AI', url: VOICE_URL, model: '0,5 GB', wait: 'chừng 15 giây', example: 'D:\\VieNeu-TTS', keys: { url: 'voiceUrl', dir: 'voiceDir' }, wrong: '. Trang dùng thử của VieNeu (cổng 7860) cũng không dùng được ở đây' },
  omnivoice: { name: 'OmniVoice', turn: 'OmniVoice', url: OMNI_URL, model: '3,3 GB', wait: 'từ nửa phút tới vài phút', example: 'D:\\OmniVoice', keys: { url: 'omniUrl', dir: 'omniDir' }, wrong: '' },
} as const

/** Lời báo ngắn về dịch vụ giọng AI. */
export function voiceState(service: VoiceHostView, engine: TtsEngine, url = 'địa chỉ đã đặt'): string {
  const { name, model, wait, wrong } = ENGINES[engine]
  if (service.state === 'on') return service.mine ? 'Đang chạy' : 'Đang chạy, bật từ ngoài app'
  if (service.state === 'starting') return service.downloading ? `Đang tải model, khoảng ${model}. Lần sau không phải tải nữa` : `Đang bật, mất ${wait}`
  if (service.state === 'wrong') return `Ở ${url} đang là chương trình khác, không phải dịch vụ đọc giọng${wrong}`
  if (service.state === 'failed') return service.error!
  return service.folder ? 'Đang tắt' : `Chưa biết ${name} nằm ở đâu trên máy`
}

/** Các nút bật, tắt, chọn thư mục. Dùng ở Cài đặt và ở bước Giọng. `quiet`: cạnh đó đã có nút chính khác. */
export function VoicePower({ engine, service, act, reload, quiet }: { engine: TtsEngine; service: VoiceHostView; act: Act; reload: () => Promise<unknown>; quiet?: boolean }) {
  const { state, mine, folder, needsModel } = service
  const { name, turn, url, example, keys } = ENGINES[engine]
  const start = (download = false) => api.startVoice(engine, download)
  const stop = () => api.stopVoice(engine)
  const [busy, setBusy] = useState(false)
  const [typing, setTyping] = useState<string | null>(null)
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true)
    const ok = await act(work)
    await reload()
    setBusy(false)
    return ok
  }
  const save = async (patch: Partial<Pick<SettingsView, 'voiceUrl' | 'voiceDir' | 'omniUrl' | 'omniDir'>>) => api.saveSettings(await api.settings(), patch)
  const use = (dir: string) => run(async () => { await save({ [keys.dir]: dir }); if (state !== 'wrong') await start() })
  const choose = async () => {
    if (!inShell) return setTyping(folder ?? '')
    const picked = await pickFolder(folder)
    if (picked) await use(picked)
  }
  if (typing !== null) {
    return (
      <form className="edit" onSubmit={async (e) => { e.preventDefault(); if (await use(typing.trim())) setTyping(null) }} onKeyDown={(e) => { if (e.key === 'Escape') setTyping(null) }}>
        <input autoFocus spellCheck={false} autoComplete="off" aria-label={`Thư mục ${name}`} placeholder={example} value={typing} onChange={(e) => setTyping(e.target.value)} />
        <button className="main" disabled={busy || !typing.trim()}>Lưu</button><button type="button" onClick={() => setTyping(null)}>Thôi</button>
      </form>
    )
  }
  if (state === 'on') return mine ? <button disabled={busy} onClick={() => run(stop)}>Tắt {turn}</button> : null
  if (state === 'starting') return <button disabled={busy} onClick={() => run(stop)}>Thôi, đừng bật</button>
  if (state === 'wrong') return <button className="main" disabled={busy} onClick={() => run(async () => { await save({ [keys.url]: url }); if (folder) await start() })}>Dùng cổng {new URL(url).port}</button>
  return (
    <>
      <button className={folder ? '' : 'main'} disabled={busy} onClick={choose}>{folder ? 'Đổi thư mục' : `Chọn thư mục ${name}`}</button>
      {folder && <button className={quiet && !needsModel ? '' : 'main'} disabled={busy} onClick={() => run(() => start(needsModel))}>{needsModel ? 'Tải model rồi bật' : `Bật ${turn}`}</button>}
    </>
  )
}

/** Mấy dòng lệnh để dán vào Terminal. */
function Commands({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <>
      <pre>{text}</pre>
      <button type="button" onClick={async () => { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000) }}>{copied ? 'Đã chép' : 'Chép mấy dòng này'}</button>
    </>
  )
}

const WHEELS = { xpu: 'Card Intel Arc', cu128: 'Card NVIDIA', cpu: 'Không có card rời' } as const
const omniInstall = (wheel: keyof typeof WHEELS) => `mkdir OmniVoice\ncd OmniVoice\nuv venv --python 3.12\nuv pip install torch torchaudio --index-url https://download.pytorch.org/whl/${wheel}\nuv pip install omnivoice num2words`

function OmniGuide() {
  const [wheel, setWheel] = useState<keyof typeof WHEELS>('xpu')
  return (
    <details className="voice-guide"><summary>Chưa cài OmniVoice? Làm một lần, theo 4 bước</summary>
      <p className="warning">Model OmniVoice có giấy phép CC-BY-NC: không được dùng cho video bật kiếm tiền. Kênh kiếm tiền thì dùng VieNeu.</p>
      <ol>
        <li>Cài <a href="https://docs.astral.sh/uv/getting-started/installation/" target="_blank" rel="noreferrer">uv</a>, và cập nhật driver card đồ họa.</li>
        <li>Chọn máy của bạn: <select aria-label="Card đồ họa" value={wheel} onChange={(e) => setWheel(e.target.value as keyof typeof WHEELS)}>{Object.entries(WHEELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>. Mở thư mục muốn để OmniVoice, bấm chuột phải vào chỗ trống, chọn <i>Mở trong Terminal</i>, dán mấy dòng này rồi chờ chạy xong, tải vài GB:
          <Commands text={omniInstall(wheel)} /></li>
        <li>Quay lại đây, bấm <i>Chọn thư mục OmniVoice</i> và chọn thư mục <b>OmniVoice</b> vừa có.</li>
        <li>App báo thiếu model thì bấm <i>Tải model rồi bật</i>, khoảng 3,3 GB. Từ lần sau chỉ cần bấm <i>Bật OmniVoice</i>.</li>
      </ol>
      <p>Không có card rời thì đọc rất chậm. Giọng chạy ngay trên máy bạn, không gửi lời hay đoạn mẫu đi đâu.</p>
    </details>
  )
}

/** Hướng dẫn cho người chưa cài. */
export function VoiceGuide({ engine = 'vieneu' }: { engine?: TtsEngine }) {
  if (engine === 'omnivoice') return <OmniGuide />
  return (
    <details className="voice-guide"><summary>Chưa cài VieNeu? Làm một lần, theo 4 bước</summary>
      <ol>
        <li>Cài <a href="https://git-scm.com" target="_blank" rel="noreferrer">Git</a> và <a href="https://docs.astral.sh/uv/getting-started/installation/" target="_blank" rel="noreferrer">uv</a>.</li>
        <li>Mở thư mục muốn để VieNeu, bấm chuột phải vào chỗ trống, chọn <i>Mở trong Terminal</i>, dán mấy dòng này rồi chờ chạy xong:
          <Commands text={INSTALL} /></li>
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
