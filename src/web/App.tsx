import { useCallback, useEffect, useState } from 'react'
import type { Character, ItemKind, LibraryItem, StyleCandidate, StyleSet } from '../shared/schema.ts'
import { ApiError, api, type Doctor, type Job, type Meta } from './api.ts'
import { CharacterTab } from './CharacterTab.tsx'
import { LibraryTab } from './LibraryTab.tsx'
import { ScriptTab } from './script/ScriptTab.tsx'
import { VideoTab } from './video/VideoTab.tsx'
import { StyleTab } from './StyleTab.tsx'

export interface Data {
  meta: Meta
  jobs: Job[]
  candidates: StyleCandidate[]
  active: StyleSet | null
  characters: Character[]
  library: Record<ItemKind, LibraryItem[]>
}
/** Chạy một thao tác, báo lỗi nếu có, rồi tải lại dữ liệu. Trả về true khi thành công. */
export type Act = (work: () => Promise<unknown>) => Promise<boolean>

type Tab = 'script' | 'style' | 'character' | 'library' | 'video'
/** Chuyển tới một tab; `step` là bước trong tab Kịch bản. */
export type Go = (tab: Tab, step?: number) => void

const isActive = (j: Job) => j.state === 'queued' || j.state === 'waiting' || j.state === 'running'

export function App() {
  const [tab, setTab] = useState<Tab>('script')
  const [step, setStep] = useState<number>()
  const [data, setData] = useState<Data | null>(null)
  const [doctor, setDoctor] = useState<Doctor | string | null>(null)
  const [message, setMessage] = useState('')
  const [offline, setOffline] = useState('')

  const refresh = useCallback(async () => {
    try {
      const [meta, jobs, styles, characters, background, prop] = await Promise.all([
        api.meta(), api.jobs(), api.styles(), api.characters(), api.library('background'), api.library('prop'),
      ])
      setData({ meta, jobs, ...styles, characters, library: { background, prop } })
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

  const go: Go = (to, at) => {
    setStep(at)
    setTab(to)
  }
  const active = data?.jobs.filter(isActive) ?? []
  const failed = data?.jobs.filter((j) => j.state === 'failed') ?? []
  const drawing = tab !== 'script' && tab !== 'video'
  const connected = doctor !== null && typeof doctor !== 'string'
  return (
    <>
      <header>
        <b>Paper Puppet</b>
        <nav>
          <button aria-current={tab === 'script'} onClick={() => go('script')}>Kịch bản</button>
          <button aria-current={tab === 'style'} onClick={() => setTab('style')}>Style</button>
          <button aria-current={tab === 'character'} onClick={() => setTab('character')}>Nhân vật</button>
          <button aria-current={tab === 'library'} onClick={() => setTab('library')}>Nền, đạo cụ</button>
          <button aria-current={tab === 'video'} onClick={() => go('video')}>Dựng video</button>
        </nav>
        {active.length > 0 && <span className="busy">Đang vẽ, còn {active.length} hình <button onClick={() => act(api.cancelAll)}>Dừng hết</button></span>}
        <span className={connected ? 'online' : 'offline'}>
          {doctor === null ? 'Đang kiểm tra ComfyUI' : connected ? `Đã nối: ${doctor.device}` : `Mất kết nối ComfyUI, việc đang chờ: ${active.length}`}
        </span>
      </header>
      {drawing && typeof doctor === 'string' && !offline && (
        <p className="notice">{doctor} Nếu ComfyUI dùng cổng khác, ghi địa chỉ vào file <code>config.local.json</code> theo README.</p>
      )}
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
      {data && (tab === 'script' ? <ScriptTab data={data} act={act} at={step} /> : tab === 'video' ? <VideoTab data={data} act={act} go={go} /> : tab === 'style'
        ? <StyleTab data={data} act={act} isDrawing={(id) => active.some((j) => j.target.kind === 'style' && j.target.candidateId === id)} />
        : tab === 'library' ? <LibraryTab data={data} act={act} active={active} />
          : <CharacterTab data={data} act={act} active={active} />)}
    </>
  )
}
