import { useEffect, useRef, useState } from 'react'
import { DESIGN, SAMPLE_SECONDS, type OmniVoicesView, type TtsView, type VoiceDesign } from '../../shared/voice.ts'
import type { Act } from '../App.tsx'
import { api, media } from '../api.ts'
import { isAudio, useDrop } from '../drop.ts'
import { Loading } from '../Loading.tsx'
import { useHush } from '../sound.ts'
import { useKept } from '../useKept.ts'
import { useLive } from '../useLive.ts'
import { VoiceGuide, VoicePower, voiceState } from './VoicePower.tsx'

/** Kho giọng OmniVoice: bật tắt, thêm giọng từ file hoặc theo mô tả. Chọn giọng cho vai thì ở Giọng từng vai. */
export function OmniVoices({ tts, act, reload }: { tts: TtsView; act: Act; reload: () => Promise<unknown> }) {
  const [open, setOpen] = useKept('omniVoices', () => false)
  const { state, folder } = tts.omni
  return (
    <details className="cast-voices" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Giọng OmniVoice <span className="dim">Giọng của riêng bạn, không dùng cho video kiếm tiền</span></summary>
      {open && <>
        <div className="bar"><span className={state === 'failed' || state === 'wrong' ? 'warning' : 'dim'} role="status">{voiceState(tts.omni, 'omnivoice')}</span><VoicePower engine="omnivoice" service={tts.omni} act={act} reload={reload} /></div>
        {!folder && state !== 'on' && <VoiceGuide engine="omnivoice" />}
        <Shelf act={act} running={state === 'on'} reload={reload} />
      </>}
    </details>
  )
}

export function Shelf({ act, running, reload }: { act: Act; running: boolean; reload: () => Promise<unknown> }) {
  const { value: shelf, put } = useLive(() => api.omniVoices(), 5000, [])
  const [asking, setAsking] = useState('')
  const [adding, setAdding] = useState<'file' | 'design' | null>(null)
  if (!shelf) return <Loading small text="Đang mở kho giọng" />
  const saved = async (next: OmniVoicesView) => { put(next); setAdding(null); await reload() }
  return (
    <>
      {!shelf.voices.length && <p className="dim">Chưa có giọng nào. Thêm một giọng rồi chọn nó ở <b>Giọng từng vai</b>.</p>}
      <ul>
        {shelf.voices.map((v) => (
          <li key={v.name}>
            <b>{v.name}</b>
            <small className="dim">{v.seconds.toFixed(1)} giây</small>
            <audio controls preload="none" src={media(v.file)} aria-label={`Đoạn mẫu của ${v.name}`} />
            {asking === v.name
              ? <><button onClick={() => void act(async () => saved(await api.removeOmniVoice(v.name, shelf.rev))).then(() => setAsking(''))}>Chắc chắn xóa hẳn</button><button onClick={() => setAsking('')}>Thôi</button></>
              : <button title="Xóa cả đoạn mẫu. Câu đã đọc vẫn còn" onClick={() => setAsking(v.name)}>Xóa</button>}
          </li>
        ))}
      </ul>
      <div className="line">
        <button aria-expanded={adding === 'file'} onClick={() => setAdding(adding === 'file' ? null : 'file')}>Thêm từ file</button>
        <button aria-expanded={adding === 'design'} onClick={() => setAdding(adding === 'design' ? null : 'design')}>Tả giọng bằng chữ</button>
      </div>
      {adding === 'file' && <FromFile act={act} saved={saved} />}
      {adding === 'design' && <FromWords act={act} saved={saved} running={running} />}
    </>
  )
}

function FromFile({ act, saved }: { act: Act; saved: (next: OmniVoicesView) => Promise<void> }) {
  const [file, setFile] = useState<File | null>(null)
  const [name, setName] = useState('')
  const [text, setText] = useState('')
  const [allowed, setAllowed] = useState(false)
  const [busy, setBusy] = useState(false)
  const drop = useDrop(isAudio, setFile)
  return (
    <form className={drop.over ? 'omni-form over' : 'omni-form'} {...drop.target} onSubmit={async (e) => {
      e.preventDefault()
      setBusy(true)
      await act(async () => saved(await api.addOmniVoice(file!, { name, text, source: 'file', allowed })))
      setBusy(false)
    }}>
      <p className="dim">Đoạn mẫu từ {SAMPLE_SECONDS.min} tới {SAMPLE_SECONDS.max} giây, tốt nhất 5-10 giây: một người nói, không nhạc, không ồn. Kéo file vào đây cũng được.</p>
      <label className="file">{file?.name ?? 'Chọn file tiếng'}<input type="file" accept="audio/*" onChange={(e) => setFile(e.target.files?.[0] ?? file)} /></label>
      <label>Tên giọng<input value={name} maxLength={40} placeholder="Giọng của tôi" onChange={(e) => setName(e.target.value)} /></label>
      <label>Lời trong đoạn mẫu, đúng từng chữ<textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} /></label>
      <label className="check"><input type="checkbox" checked={allowed} onChange={(e) => setAllowed(e.target.checked)} /> Đây là giọng của tôi, hoặc người có giọng này đã cho phép</label>
      <button className="main" disabled={busy || !file || !name.trim() || !text.trim() || !allowed}>{busy ? 'Đang thêm' : 'Thêm giọng'}</button>
    </form>
  )
}

const PARTS = [['gender', 'Giọng'], ['age', 'Tuổi'], ['pitch', 'Cao độ']] as const

function FromWords({ act, saved, running }: { act: Act; saved: (next: OmniVoicesView) => Promise<void>; running: boolean }) {
  const [design, setDesign] = useState<VoiceDesign>({ gender: 'male', age: 'young', pitch: 'moderate' })
  const [made, setMade] = useState<{ audio: Blob; url: string } | null>(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState('')
  const player = useRef<HTMLAudioElement>(null)
  useHush(() => player.current?.pause())
  useEffect(() => () => { if (made) URL.revokeObjectURL(made.url) }, [made])
  const during = async (what: string, work: () => Promise<unknown>) => { setBusy(what); await act(work); setBusy('') }
  return (
    <form className="omni-form" onSubmit={(e) => { e.preventDefault(); void during('save', async () => saved(await api.addOmniVoice(made!.audio, { name, text: '', source: 'design' }))) }}>
      <p className="dim">App đọc một câu mẫu, mỗi lần bấm ra một giọng hơi khác. Ưng giọng nào thì lưu giọng đó. Với tiếng Việt, cách này có thể không ổn định bằng thêm từ file.</p>
      <div className="line">
        {PARTS.map(([part, label]) => (
          <label key={part}>{label}<select value={design[part]} onChange={(e) => setDesign({ ...design, [part]: e.target.value })}>
            {Object.entries(DESIGN[part]).map(([id, { label: text }]) => <option key={id} value={id}>{text}</option>)}
          </select></label>
        ))}
      </div>
      <button type="button" className={made ? '' : 'main'} disabled={!running || Boolean(busy)} onClick={() => void during('make', async () => { const audio = await api.designVoice(design); setMade({ audio, url: URL.createObjectURL(audio) }) })}>{busy === 'make' ? 'Đang tạo giọng' : made ? 'Tạo giọng khác' : 'Tạo và nghe thử'}</button>
      {!running && <p className="dim">Bật OmniVoice trước đã.</p>}
      {made && <>
        <audio ref={player} controls autoPlay src={made.url} aria-label="Giọng vừa tạo" />
        <label>Tên giọng<input value={name} maxLength={40} placeholder="Ông lão kể chuyện" onChange={(e) => setName(e.target.value)} /></label>
        <button className="main" disabled={Boolean(busy) || !name.trim()}>{busy === 'save' ? 'Đang lưu' : 'Lưu giọng này'}</button>
      </>}
    </form>
  )
}
