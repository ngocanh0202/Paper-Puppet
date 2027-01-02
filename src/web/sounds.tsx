import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Loading } from './Loading.tsx'
import { SOUND_KINDS, findSounds, type Sound, type SoundAbout, type SoundKind, type SoundsView } from '../shared/sound.ts'
import type { Act } from './App.tsx'
import { api, media } from './api.ts'
import { isAudio, useDrop } from './drop.ts'
import { changedFields } from './script/drafts.ts'
import { useKept } from './useKept.ts'
import { useLive } from './useLive.ts'
import './sounds.css'

const KINDS = Object.entries(SOUND_KINDS) as [SoundKind, string][]
const seconds = (s: number) => (s < 60 ? `${s.toFixed(1).replace('.', ',')} giây` : `${Math.floor(s / 60)} phút ${Math.round(s % 60)} giây`)

/** Ô tìm và lọc nhóm, trả về những tiếng khớp. Chỗ đang tìm được nhớ theo `name`. */
export function useSoundSearch(name: string, sounds: Sound[]): { found: Sound[]; box: ReactNode } {
  const [text, setText] = useKept(`${name}/text`, () => '')
  const [kind, setKind] = useKept<SoundKind | ''>(`${name}/kind`, () => '')
  return {
    found: findSounds(sounds, text, kind || undefined),
    box: (
      <div className="soundsearch">
        <input type="search" aria-label="Tìm âm thanh" placeholder="Tìm: kiem va, song nuoc" value={text} onChange={(e) => setText(e.target.value)} />
        <select aria-label="Nhóm" value={kind} onChange={(e) => setKind(e.target.value as SoundKind | '')}>
          <option value="">Mọi nhóm</option>
          {KINDS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </div>
    ),
  }
}

export function SoundCard({ sound, children }: { sound: Sound; children?: ReactNode }) {
  return (
    <div className="sound">
      <div className="soundname"><b>{sound.name}</b><small className="dim">{SOUND_KINDS[sound.kind]}, {seconds(sound.seconds)}</small></div>
      {sound.description ? <p>{sound.description}</p> : <p className="warning">Chưa có mô tả nên AI không biết khi nào dùng</p>}
      {sound.nonCommercial && <small className="warning">Không được phép kiếm tiền</small>}
      <audio controls preload="none" src={media(sound.file)} />
      {children}
    </div>
  )
}

function Fields({ about, set }: { about: Required<SoundAbout>; set: (change: Partial<SoundAbout>) => void }) {
  const text = (key: 'name' | 'source' | 'license', label: string, placeholder: string) => (
    <label>{label}<input value={about[key]} placeholder={placeholder} onChange={(e) => set({ [key]: e.target.value })} /></label>
  )
  return (
    <>
      {text('name', 'Tên', 'Trống trận')}
      <label>Mô tả cho AI<textarea rows={3} value={about.description} placeholder="Nghe thấy gì, hợp lúc nào. Ví dụ: hồi trống dồn dập, hợp lúc hai quân sắp đánh" onChange={(e) => set({ description: e.target.value })} /></label>
      <label>Nhóm<select value={about.kind} onChange={(e) => set({ kind: e.target.value as SoundKind })}>{KINDS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
      {text('source', 'Nguồn', 'Đường dẫn hoặc tên người làm')}
      {text('license', 'Giấy phép', 'CC0, tự thu')}
      <label>Phần phải ghi khi đăng video<textarea rows={2} value={about.credit} placeholder="Chép từ trang nguồn, nếu họ yêu cầu ghi tên" onChange={(e) => set({ credit: e.target.value })} /></label>
    </>
  )
}
const isReady = ({ name, source, license }: SoundAbout) => [name, source, license].every((v) => v.trim())
const EMPTY: Required<SoundAbout> = { name: '', description: '', kind: 'other', source: '', license: '', credit: '' }
const nameOf = (file: File) => file.name.replace(/\.\w+$/, '')

/** Mẫu thêm âm thanh. `dropped` là file vừa kéo thả vào trang. */
export function NewSound({ act, onSounds, dropped, onDone, kind = 'other' }: { kind?: SoundKind; act: Act; onSounds: (all: SoundsView) => void; dropped: File | null; onDone: () => void }) {
  const [file, setFile] = useState<File | null>(dropped)
  const [about, setAbout] = useState({ ...EMPTY, kind, name: dropped ? nameOf(dropped) : '' })
  const [busy, setBusy] = useState(false)
  const form = useRef<HTMLDetailsElement>(null)
  useEffect(() => { if (dropped) form.current?.scrollIntoView({ block: 'nearest' }) }, [dropped])
  return (
    <details ref={form} className="soundform" open={dropped ? true : undefined}>
      <summary>Thêm nhạc hoặc tiếng động</summary>
      <form onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        if (await act(async () => onSounds(await api.addSound(file!, about)))) {
          setFile(null)
          setAbout({ ...EMPTY, kind })
          onDone()
        }
        setBusy(false)
      }}>
        <label className="file">{file?.name ?? 'Chọn file'}<input type="file" accept="audio/*" onChange={(e) => {
          const picked = e.target.files?.[0]
          if (!picked) return
          setFile(picked)
          if (!about.name) setAbout({ ...about, name: nameOf(picked) })
        }} /></label>
        <Fields about={about} set={(change) => setAbout({ ...about, ...change })} />
        <button className="main" disabled={busy || !file || !isReady(about)}>{busy ? 'Đang thêm' : 'Thêm vào kho'}</button>
      </form>
    </details>
  )
}

function EditSound({ sound, rev, act, onSounds, onDone }: { sound: Sound; rev: number; act: Act; onSounds: (all: SoundsView) => void; onDone: () => void }) {
  // So với lúc mở mẫu, không so với bản vừa tải lại: chỗ người khác mới sửa thì không gửi đè.
  const [opened] = useState<Required<SoundAbout>>({ name: sound.name, description: sound.description, kind: sound.kind, source: sound.source, license: sound.license, credit: sound.credit ?? '' })
  const [about, setAbout] = useState(opened)
  const [asking, setAsking] = useState(false)
  const changed = changedFields(opened, about)
  const run = async (work: () => Promise<SoundsView>) => { if (await act(async () => onSounds(await work()))) onDone() }
  return (
    <form className="soundform" onSubmit={(e) => {
      e.preventDefault()
      void run(() => api.editSound(sound.id, changed, rev))
    }}>
      <Fields about={about} set={(change) => setAbout({ ...about, ...change })} />
      <div className="line">
        <button className="main" disabled={!isReady(about) || !Object.keys(changed).length}>Lưu</button>
        <button type="button" onClick={onDone}>Thôi</button>
        {asking
          ? <button type="button" onClick={() => run(() => api.removeSound(sound.id, rev))}>Chắc chắn bỏ khỏi kho</button>
          : <button type="button" title="Video đang dùng tiếng này vẫn giữ nguyên" onClick={() => setAsking(true)}>Bỏ khỏi kho</button>}
      </div>
    </form>
  )
}

/** Phần Âm thanh của tab Kho. */
export function SoundLibrary({ act }: { act: Act }) {
  const { value, put } = useLive(() => api.sounds(), 3000, [])
  const [editing, setEditing] = useState<string | null>(null)
  const [dropped, setDropped] = useState<File | null>(null)
  const { found, box } = useSoundSearch('sounds', value?.sounds ?? [])
  const drop = useDrop(isAudio, setDropped)
  if (!value) return <Loading text="Đang mở kho âm thanh" />
  return (
    <div className={drop.over ? 'page scroll over' : 'page scroll'} {...drop.target}>
      <p className="dim">AI không nghe được, nó chọn tiếng theo tên và mô tả. Mô tả càng rõ thì AI dùng càng đúng chỗ.</p>
      {box}
      <NewSound key={dropped ? `${dropped.name}${dropped.lastModified}` : ''} act={act} onSounds={put} dropped={dropped} onDone={() => setDropped(null)} />
      <div className="soundgrid">
        {found.map((s) => (
          <SoundCard key={s.id} sound={s}>
            {editing === s.id
              ? <EditSound sound={s} rev={value.rev} act={act} onSounds={put} onDone={() => setEditing(null)} />
              : <div className="line"><button onClick={() => setEditing(s.id)}>Sửa</button><small className="dim">{s.license}, {s.source}</small></div>}
          </SoundCard>
        ))}
      </div>
      {!found.length && <p className="dim">{value.sounds.length ? 'Không có tiếng nào khớp.' : 'Kho chưa có âm thanh. Thêm file ở trên, hoặc kéo thả vào đây.'}</p>}
    </div>
  )
}
