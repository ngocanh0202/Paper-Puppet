import { useCallback, useEffect, useState } from 'react'
import { Loading } from './Loading.tsx'
import type { Character, ItemKind, LibraryItem, StyleCandidate, StyleSet } from '../shared/schema.ts'
import { ApiError, api, type Doctor, type Job, type Meta, type StyleVersion } from './api.ts'
import { CharacterTab } from './CharacterTab.tsx'
import { LibraryTab } from './LibraryTab.tsx'
import { StudioTab } from './studio/StudioTab.tsx'
import { ScriptTab } from './script/ScriptTab.tsx'
import { Exporting } from './video/Exporting.tsx'
import { VideoTab } from './video/VideoTab.tsx'
import { SettingsTab } from './SettingsTab.tsx'
import { hush } from './sound.ts'
import { inShell, onShell, tellShell, TABS, type Tab } from './shell.ts'
import { flush } from './script/drafts.ts'
import { StyleTab } from './StyleTab.tsx'
import { followTheme } from './theme.ts'
import { useLive } from './useLive.ts'

export interface Data {
  meta: Meta
  jobs: Job[]
  candidates: StyleCandidate[]
  active: StyleSet | null
  /** Mọi phiên bản style đã khóa, và rev để đổi phiên bản kênh đang dùng. */
  versions: StyleVersion[]
  channelRev: number
  characters: Character[]
  library: Record<ItemKind, LibraryItem[]>
}
/** Chạy một thao tác, báo lỗi nếu có, rồi tải lại dữ liệu. Trả về true khi thành công. */
export type Act = (work: () => Promise<unknown>) => Promise<boolean>

/** Chuyển tới một tab; `step` là bước trong tab Kịch bản. */
export type Go = (tab: Tab, step?: number) => void

const NAMES: Record<Tab, string> = { studio: 'Tập phim', script: 'Kịch bản', style: 'Style', character: 'Nhân vật', library: 'Kho', video: 'Dựng video', settings: 'Cài đặt' }
const LAST = 'paper-puppet-tab'
/** Địa chỉ ComfyUI mà chủ kênh đã tắt lời báo chưa nối. */
const QUIET = 'paper-puppet-quiet-comfy'
const firstTab = (): Tab => TABS.find((t) => t === localStorage.getItem(LAST)) ?? 'studio'

const isActive = (j: Job) => j.state === 'queued' || j.state === 'waiting' || j.state === 'running'

export function App() {
  const [tab, setTab] = useState<Tab>(firstTab)
  const [step, setStep] = useState<number>()
  const [data, setData] = useState<Data | null>(null)
  const [doctor, setDoctor] = useState<Doctor | string | null>(null)
  const [message, setMessage] = useState('')
  const [offline, setOffline] = useState('')
  const [quiet, setQuiet] = useState(() => localStorage.getItem(QUIET))
  const { value: settings, put: putSettings } = useLive(() => api.settings(), 3000, [])

  const refresh = useCallback(async () => {
    try {
      const [meta, jobs, styles, characters, background, prop] = await Promise.all([
        api.meta(), api.jobs(), api.styles(), api.characters(), api.library('background'), api.library('prop'),
      ])
      setData({ meta, jobs, candidates: styles.candidates, active: styles.active, versions: styles.versions, channelRev: styles.rev, characters, library: { background, prop } })
      setOffline('')
    } catch (e) {
      setOffline((e as Error).message)
    }
  }, [])

  useEffect(() => {
    const check = () => api.doctor().then(setDoctor, (e: Error) => setDoctor(e.message))
    void refresh()
    void check()
    const timers = [setInterval(refresh, 2000), setInterval(check, 10_000)]
    return () => timers.forEach(clearInterval)
  }, [refresh])

  const act: Act = useCallback(async (work) => {
    setMessage('')
    try {
      await work()
      return true
    } catch (e) {
      const conflict = e instanceof ApiError && e.status === 409
      setMessage(conflict ? 'Dữ liệu vừa thay đổi, đã tải lại. Bạn thao tác lại giúp.' : (e as Error).message)
      return false
    } finally {
      await refresh()
    }
  }, [refresh])

  const go: Go = useCallback((to, at) => {
    setStep(at)
    setTab(to)
  }, [])
  useEffect(() => {
    localStorage.setItem(LAST, tab)
    tellShell({ type: 'tab', tab })
  }, [tab])
  useEffect(() => {
    tellShell({ type: 'ready', tab })
    return onShell((m) => {
      if (m.type === 'go') go(m.tab)
      // Không ai còn nghe hay nhìn: lưu chữ đang gõ và dừng tiếng.
      else if (m.type === 'hidden') void flush(), hush()
      else if (m.type === 'closing') void flush().then((unsaved) => tellShell({ type: 'settled', unsaved }))
    })
  }, [])
  const theme = settings?.theme
  useEffect(() => {
    if (!theme) return
    tellShell({ type: 'theme', theme })
    return followTheme(theme)
  }, [theme])
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.altKey || e.shiftKey) return
      const to = e.key === ',' ? 'settings' : TABS[Number(e.key) - 1]
      if (!to || (e.key !== ',' && Number(e.key) > 6)) return
      e.preventDefault()
      go(to)
    }
    // Thả file trượt ra ngoài chỗ nhận thì trình duyệt sẽ mở file đó thay cho trang.
    const stray = (e: DragEvent) => e.preventDefault()
    addEventListener('keydown', keys)
    addEventListener('dragover', stray)
    addEventListener('drop', stray)
    return () => {
      removeEventListener('keydown', keys)
      removeEventListener('dragover', stray)
      removeEventListener('drop', stray)
    }
  }, [go])
  const active = data?.jobs.filter(isActive) ?? []
  const failed = data?.jobs.filter((j) => j.state === 'failed') ?? []
  const drawing = tab === 'style' || tab === 'character' || tab === 'library'
  const connected = doctor !== null && typeof doctor !== 'string'
  // Nối được rồi mà sau này mất nối thì là chuyện mới, phải báo lại.
  useEffect(() => {
    if (!connected) return
    localStorage.removeItem(QUIET)
    setQuiet(null)
  }, [connected])
  const hideComfy = (url: string) => {
    localStorage.setItem(QUIET, url)
    setQuiet(url)
  }
  return (
    <>
      {!inShell && (
        <header>
          <b>Paper Puppet</b>
          <nav>{TABS.map((t) => <button key={t} aria-current={tab === t} onClick={() => go(t)}>{NAMES[t]}</button>)}</nav>
          <span className={connected ? 'online' : 'offline'}>{doctor === null ? 'Đang kiểm tra ComfyUI' : connected ? `Đã nối: ${doctor.device}` : 'Chưa nối ComfyUI'}</span>
        </header>
      )}
      {drawing && active.length > 0 && (
        <p className="strip busy">{connected ? 'Đang vẽ, còn' : 'Đang chờ ComfyUI để vẽ'} {active.length} hình <button onClick={() => act(api.cancelAll)}>Dừng hết</button></p>
      )}
      {drawing && typeof doctor === 'string' && !offline && settings && settings.comfyUrl !== quiet && (
        <div className="notice closable"><span>Chưa nối được ComfyUI ở {settings.comfyUrl}. Hãy mở ComfyUI, hoặc <button onClick={() => go('settings')}>Sửa địa chỉ</button></span><button aria-label="Tắt thông báo này" title="Tắt thông báo này" onClick={() => hideComfy(settings.comfyUrl)}>✕</button></div>
      )}
      <Exporting act={act} />
      {offline && <p className="notice" role="alert">{offline}</p>}
      {message && <p className="notice" role="alert">{message} <button onClick={() => setMessage('')}>Đóng</button></p>}
      {drawing && connected && doctor.problems.length > 0 && (
        <details className="notice" open>
          <summary>ComfyUI chưa sẵn sàng: {doctor.problems.length} việc cần làm</summary>
          <ul>{doctor.problems.map((p) => <li key={p}>{p}</li>)}</ul>
        </details>
      )}
      {failed.length > 0 && (
        <details className="notice">
          <summary>{failed.length} hình vẽ bị lỗi</summary>
          <ul>{failed.map((j) => <li key={j.id}>{j.error} <button onClick={() => act(() => api.retry(j.id))}>Vẽ lại</button></li>)}</ul>
        </details>
      )}
      <div key={tab} className="screenful enter">
      {tab === 'settings' ? settings ? <SettingsTab settings={settings} put={putSettings} doctor={doctor} act={act} /> : <Loading text="Đang mở cài đặt" /> : !data ? <Loading text={`Đang mở ${NAMES[tab]}`} /> : (tab === 'studio' ? <StudioTab data={data} act={act} go={go} /> : tab === 'script' ? <ScriptTab data={data} act={act} at={step} /> : tab === 'video' ? <VideoTab data={data} act={act} go={go} /> : tab === 'style'
        ? <StyleTab data={data} act={act} isDrawing={(id) => active.some((j) => j.target.kind === 'style' && j.target.candidateId === id)} />
        : tab === 'library' ? <LibraryTab data={data} act={act} active={active} />
          : <CharacterTab data={data} act={act} active={active} />)}
      </div>
    </>
  )
}
