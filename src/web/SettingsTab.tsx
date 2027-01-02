import { useState, type ReactNode } from 'react'
import { Loading } from './Loading.tsx'
import type { AgentView } from '../shared/agents.ts'
import { THEMES, type SettingsView, type Theme } from '../shared/settings.ts'
import type { Act } from './App.tsx'
import { api, type Doctor } from './api.ts'
import { inShell, pickFolder, tellShell } from './shell.ts'
import { useLive } from './useLive.ts'
import { VoiceGuide, VoicePower, voiceState } from './voice/VoicePower.tsx'
import './settings.css'

const STATE: Record<AgentView['state'], string> = { connected: 'Đã kết nối', other: 'Đang nối tới bản Paper Puppet khác', off: 'Chưa kết nối', missing: 'Không tìm thấy trên máy này', manual: 'Chạy lệnh này một lần' }
const size = (bytes: number) => (bytes > 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(0.1, bytes / 1e6).toFixed(1)} MB`)
const day = (iso: string) => new Date(iso).toLocaleString('vi', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' })

export function SettingsTab({ settings, put, doctor, act }: { settings: SettingsView; put: (s: SettingsView) => void; doctor: Doctor | string | null; act: Act }) {
  const { value: agents, put: putAgents } = useLive(() => api.agents(), 10_000, [])
  const { value: tts, reload: reloadTts } = useLive(() => api.tts(), 2000, [])
  const [busy, setBusy] = useState('')
  const [saved, setSaved] = useState('')
  const save = (patch: Parameters<typeof api.saveSettings>[1]) => act(async () => put(await api.saveSettings(settings, patch)))
  const during = async (name: string, work: () => Promise<unknown>) => {
    setBusy(name)
    await act(work)
    setBusy('')
  }
  const backup = (folder?: string) => during('backup', async () => {
    setSaved('')
    const { file, files, bytes } = await api.backup(folder)
    setSaved(`Đã lưu ${files} file, ${size(bytes)}: ${file}`)
    put(await api.settings())
  })
  const chooseBackup = async () => {
    const folder = await pickFolder(settings.backupDir)
    if (folder) await backup(folder)
  }
  return (
    <main className="settings scroll">
      <h1>Cài đặt</h1>
      <Card title="Giao diện" about="Đổi cả khung cửa sổ và nội dung bên trong">
        <div className="choices" role="group" aria-label="Giao diện">
          {(Object.keys(THEMES) as Theme[]).map((t) => <button key={t} aria-pressed={settings.theme === t} onClick={() => save({ theme: t })}>{THEMES[t]}</button>)}
        </div>
      </Card>

      {settings.canMoveData && <>
        <h2>Cửa sổ</h2>
        <Tick title="Giữ icon dưới khay khi đóng cửa sổ" on={settings.tray} set={(tray) => save({ tray })}
          about={settings.tray ? 'Bấm X thì app chỉ ẩn đi, việc đang làm vẫn chạy. Muốn tắt hẳn: chuột phải vào icon ở góc đồng hồ, chọn Thoát' : 'Bấm X là tắt hẳn app'} />
        <Tick title="Mở cùng Windows" on={settings.startup} set={(startup) => save({ startup })}
          about={settings.tray ? 'Bật máy là app tự chạy, nằm sẵn dưới khay, không hiện cửa sổ' : 'Bật máy là app tự mở cửa sổ'} />
      </>}

      <h2>Dữ liệu</h2>
      <DataFolder settings={settings} put={put} act={act} />
      <Card title="Sao lưu" about={saved || (settings.lastBackup ? `Lần gần nhất: ${day(settings.lastBackup)}${settings.backupDir ? `, ở ${settings.backupDir}` : ''}` : 'Chưa sao lưu lần nào. Gói mọi thứ vào một file zip, trừ video đã xuất')}>
        {inShell && <button disabled={busy === 'backup'} onClick={chooseBackup}>Chọn nơi lưu</button>}
        <button className="main" disabled={busy === 'backup'} onClick={() => backup()}>{busy === 'backup' ? 'Đang sao lưu' : 'Sao lưu ngay'}</button>
      </Card>
      <PathCard title="Thư mục gửi kết quả" path={settings.resultsDir} hint="Nơi ghi hình thu nhỏ và số đo khi agent gửi kết quả" save={(resultsDir) => save({ resultsDir })} />

      <h2>Kết nối</h2>
      <Address title="ComfyUI" value={settings.comfyUrl} save={(comfyUrl) => save({ comfyUrl })}
        state={doctor === null ? 'Đang kiểm tra' : typeof doctor === 'string' ? 'Chưa nối được' : `Đã nối: ${doctor.device}`} ok={doctor !== null && typeof doctor !== 'string'} />
      <Address title="Địa chỉ giọng AI (VieNeu)" value={settings.voiceUrl} save={async (voiceUrl) => { const ok = await save({ voiceUrl }); await reloadTts(); return ok }} state="" ok={false} />
      {!tts && <Loading small text="Đang xem giọng AI đã bật chưa" />}
      {tts && <Card title="Bật tắt giọng AI" ok={tts.online} about={<>{voiceState(tts.service, 'vieneu', settings.voiceUrl)}{tts.service.folder && <span className="where">Thư mục: {tts.service.folder}</span>}</>}>
        <VoicePower engine="vieneu" service={tts.service} act={act} reload={async () => { put(await api.settings()); await reloadTts() }} />
      </Card>}
      {tts && !tts.online && <VoiceGuide />}
      <Address title="Địa chỉ giọng OmniVoice" value={settings.omniUrl} save={async (omniUrl) => { const ok = await save({ omniUrl }); await reloadTts(); return ok }} state="" ok={false} />
      {tts && <Card title="Bật tắt OmniVoice" ok={tts.omni.state === 'on'} about={<>{voiceState(tts.omni, 'omnivoice', settings.omniUrl)}. Không bắt buộc, và không dùng cho video kiếm tiền{tts.omni.folder && <span className="where">Thư mục: {tts.omni.folder}</span>}</>}>
        <VoicePower engine="omnivoice" service={tts.omni} act={act} reload={async () => { put(await api.settings()); await reloadTts() }} />
      </Card>}
      {tts && tts.omni.state !== 'on' && !tts.omni.folder && <VoiceGuide engine="omnivoice" />}

      <h2>Agent điều khiển qua MCP</h2>
      <p className="dim">Paper Puppet phải đang mở, ẩn dưới khay cũng được, thì agent mới điều khiển được. Nối xong thì mở lại agent đó, gõ <b>/</b> và chọn lệnh có sẵn của Paper Puppet: kich-ban, nhan-vat, dao-dien, dung-video.</p>
      {!agents && <Loading small text="Đang tìm các agent trên máy" />}
      {agents?.map((a) => (
        <Card key={a.id} title={a.name} about={STATE[a.state]} ok={a.state === 'connected'}>
          {a.canConnect && a.state !== 'connected' && <button className="main" disabled={busy === a.id} onClick={() => during(a.id, async () => putAgents(await api.setAgent(a.id, true)))}>{busy === a.id ? 'Đang nối' : 'Kết nối'}</button>}
          {a.canConnect && a.state === 'connected' && <button disabled={busy === a.id} onClick={() => during(a.id, async () => putAgents(await api.setAgent(a.id, false)))}>Ngắt</button>}
          {!a.canConnect && <Copy text={a.command} label={a.id === 'opencode' ? 'Chép cấu hình' : 'Chép lệnh'} />}
        </Card>
      ))}

      <h2>Cập nhật</h2>
      <Updates act={act} />
    </main>
  )
}

const TOKEN_PAGE = 'https://github.com/settings/personal-access-tokens/new?name=Paper+Puppet&contents=read'
const SOON = 14 * 86400_000

function Updates({ act }: { act: Act }) {
  const { value: u, put } = useLive(() => api.update(), 1500, [])
  const [checking, setChecking] = useState(false)
  const [editing, setEditing] = useState(false)
  if (!u) return <Loading small text="Đang xem phiên bản" />
  if (!u.canInstall) return <Card title={`Paper Puppet ${u.current}`} about="Bản mã nguồn: cập nhật bằng git pull rồi chạy lại npm start" />
  const check = async () => {
    setChecking(true)
    await act(async () => put(await api.checkUpdate()))
    setChecking(false)
  }
  const { available: next, downloading, install } = u
  const about = downloading !== null ? `Đang tải bản ${next?.version}, được ${Math.floor(downloading * 100)}%. Bạn cứ làm tiếp`
    : install ? 'Đã tải xong, app sẽ tự đóng để cài. Chưa thấy đóng thì bấm lại'
    : next ? `Đang dùng ${u.current}. Tải ${size(next.size)}, app tự đóng, cài rồi mở lại. Dữ liệu giữ nguyên`
    : u.checkedAt ? `Đang dùng bản mới nhất. Kiểm tra lúc ${day(u.checkedAt)}` : 'App tự kiểm tra khi mở'
  return (
    <>
      <Card title={next ? `Có bản ${next.version}` : `Paper Puppet ${u.current}`} about={<>{about}{u.error && <span className="wrong" role="alert">{u.error}</span>}</>}>
        <button disabled={checking || downloading !== null} onClick={check}>{checking ? 'Đang kiểm tra' : 'Kiểm tra bản mới'}</button>
        {next && <button className="main" disabled={downloading !== null} onClick={() => act(async () => put(await api.installUpdate()))}>{downloading !== null ? 'Đang tải' : 'Tải và cài'}</button>}
      </Card>
      {next?.notes && <details className="card news" open><summary>Có gì mới</summary><p>{next.notes}</p></details>}
      <Card title="Token GitHub" about={editing ? <>Chọn đúng repo Paper-Puppet và quyền <i>Contents: Read-only</i>. <a href={TOKEN_PAGE} target="_blank" rel="noreferrer">Tạo token trên GitHub</a></>
        : u.token ? <>Đã lưu, Windows mã hóa theo tài khoản của bạn.{u.tokenUntil && <span className={Date.parse(u.tokenUntil) - Date.now() < SOON ? 'wrong' : ''}> Hết hạn {day(u.tokenUntil)}</span>}</>
        : 'Chỉ cần khi repo còn riêng tư. Không có token thì phải tự tải bản mới trên GitHub'}>
        {editing ? <Edit value="" secret label="Token GitHub" close={() => setEditing(false)} save={(token) => act(async () => put(await api.setUpdateToken(token)))} />
          : <><button onClick={() => setEditing(true)}>{u.token ? 'Đổi' : 'Dán token'}</button>{u.token && <button onClick={() => act(async () => put(await api.setUpdateToken(null)))}>Xóa</button>}</>}
      </Card>
    </>
  )
}

function Card({ title, about, ok, children }: { title: string; about: ReactNode; ok?: boolean; children?: ReactNode }) {
  return <div className="card"><div><b>{title}</b><small className={ok ? 'online' : 'dim'}>{about}</small></div><div className="actions">{children}</div></div>
}

function Tick({ title, about, on, set }: { title: string; about: string; on: boolean; set: (on: boolean) => void }) {
  return <label className="card tick"><div><b>{title}</b><small className="dim">{about}</small></div><input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} /></label>
}

function Copy({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false)
  return <button title={text} onClick={async () => { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 2000) }}>{done ? 'Đã chép' : label}</button>
}

/** Một dòng chữ sửa được tại chỗ. `save` trả về true thì đóng ô sửa. */
function Edit({ value, label, save, close, secret }: { secret?: boolean; value: string; label: string; save: (v: string) => Promise<boolean>; close: () => void }) {
  const [draft, setDraft] = useState(value)
  return (
    <form className="edit" onSubmit={async (e) => { e.preventDefault(); if (await save(draft.trim())) close() }} onKeyDown={(e) => { if (e.key === 'Escape') close() }}>
      <input autoFocus type={secret ? 'password' : 'text'} autoComplete="off" spellCheck={false} aria-label={label} value={draft} onChange={(e) => setDraft(e.target.value)} />
      <button className="main" disabled={!draft.trim()}>Lưu</button><button type="button" onClick={close}>Thôi</button>
    </form>
  )
}

function Address({ title, value, save, state, ok }: { title: string; value: string; save: (v: string) => Promise<boolean>; state: string; ok: boolean }) {
  const [editing, setEditing] = useState(false)
  return (
    <Card title={title} about={editing ? 'Địa chỉ, ví dụ http://127.0.0.1:8000' : value}>
      {editing ? <Edit value={value} label={`Địa chỉ ${title}`} save={save} close={() => setEditing(false)} />
        : <>{state && <span className={ok ? 'online' : 'dim'}>{state}</span>}<button onClick={() => setEditing(true)}>Sửa</button></>}
    </Card>
  )
}

function PathCard({ title, path, hint, save }: { title: string; path: string; hint: string; save: (v: string) => Promise<boolean> }) {
  const [editing, setEditing] = useState(false)
  const change = async () => {
    if (!inShell) return setEditing(true)
    const folder = await pickFolder(path)
    if (folder) await save(folder)
  }
  return (
    <Card title={title} about={editing ? hint : path}>
      {editing ? <Edit value={path} label={title} save={save} close={() => setEditing(false)} />
        : <>{inShell && <button onClick={() => tellShell({ type: 'open', path })}>Mở</button>}<button title={hint} onClick={change}>Đổi</button></>}
    </Card>
  )
}

function DataFolder({ settings, put, act }: { settings: SettingsView; put: (s: SettingsView) => void; act: Act }) {
  const [next, setNext] = useState<string | null>(null)
  const { dataDir, canMoveData } = settings
  if (next) {
    return (
      <div className="card asking">
        <div><b>Dùng dữ liệu ở {next}?</b><small className="dim">App sẽ tự nạp lại. Dữ liệu ở {dataDir} vẫn còn nguyên, không được chép sang.</small></div>
        <div className="actions"><button className="main" onClick={async () => { await act(async () => put(await api.useDataDir(settings, next))); setNext(null) }}>Dùng thư mục này</button><button onClick={() => setNext(null)}>Thôi</button></div>
      </div>
    )
  }
  return (
    <Card title="Thư mục dữ liệu" about={canMoveData ? dataDir : `${dataDir}. Bản mã nguồn: đổi bằng biến PAPER_PUPPET_DATA`}>
      {inShell && <button onClick={() => tellShell({ type: 'open', path: dataDir })}>Mở</button>}
      {inShell && canMoveData && <button onClick={async () => { const folder = await pickFolder(dataDir); if (folder && folder !== dataDir) setNext(folder) }}>Đổi</button>}
    </Card>
  )
}
