import { useCallback, useEffect, useState } from 'react'
import type { Episode, Profile } from '../../shared/episode.ts'
import type { Act, Data } from '../App.tsx'
import { api } from '../api.ts'
import { ScriptStep } from './BeatCard.tsx'
import { ResearchStep } from './ResearchStep.tsx'
import { ShortStep } from './ShortStep.tsx'
import { StoryboardStep } from './StoryboardStep.tsx'
import { minutes, useEpisode } from './common.tsx'
import './script.css'

const REMEMBERED = 'paper-puppet-episode'

export function ScriptTab({ data, act }: { data: Data; act: Act }) {
  const [episodes, setEpisodes] = useState<Episode[] | null>(null)
  const [slug, setSlug] = useState(() => localStorage.getItem(REMEMBERED))
  const [panel, setPanel] = useState<'new' | 'profile' | null>(null)
  const load = useCallback(() => api.episodes().then(setEpisodes, () => {}), [])
  useEffect(() => {
    void load()
    const timer = setInterval(load, 2000)
    return () => clearInterval(timer)
  }, [load])
  const open = (next: string) => {
    localStorage.setItem(REMEMBERED, next)
    setSlug(next)
  }
  const current = episodes?.find((e) => e.slug === slug) ?? episodes?.[0]
  // Nhớ ngay tập đang mở, để agent tạo tập khác không làm trang nhảy đi.
  useEffect(() => {
    if (current) open(current.slug)
  }, [current?.slug])
  if (!episodes) return null
  const toggle = (name: 'new' | 'profile') => setPanel(panel === name ? null : name)
  return (
    <main className="script">
      <div className="bar">
        {current && <label>Tập <select value={current.slug} onChange={(e) => open(e.target.value)}>{episodes.map((e) => <option key={e.slug} value={e.slug}>{e.title}</option>)}</select></label>}
        <button aria-pressed={panel === 'new'} onClick={() => toggle('new')}>+ Tập mới</button>
        <button className="end" aria-pressed={panel === 'profile'} onClick={() => toggle('profile')}>Hồ sơ kênh</button>
      </div>
      {panel === 'new' && <NewEpisode act={act} onCreated={async (s) => { await load(); open(s); setPanel(null) }} />}
      {panel === 'profile' && <ProfileForm act={act} onDone={() => setPanel(null)} />}
      {current
        ? <EpisodePage key={current.slug} episode={current} data={data} act={act} />
        : <div className="empty"><p>Chưa có tập nào. Nhắn agent: <code>làm tập về trận Bạch Đằng</code></p><p className="dim">hoặc bấm <i>+ Tập mới</i> để tạo tập trống.</p></div>}
    </main>
  )
}

function EpisodePage({ episode, data, act }: { episode: Episode; data: Data; act: Act }) {
  const { detail, run } = useEpisode(episode.slug, act)
  const [picked, setStep] = useState<1 | 2 | 3 | 4 | null>(null)
  if (!detail) return <p className="dim">Đang mở {episode.title}</p>
  const { script, board, shorts } = detail
  const step = picked ?? (!script ? 1 : board.beats.some((b) => b.current) ? 3 : 2)
  const count = (list: { approved: boolean }[]) => `${list.filter((x) => x.approved).length}/${list.length}`
  const steps = [[1, '1. Góc kể'], [2, `2. Lời${script ? ` (${count(script.beats)})` : ''}`], [3, `3. Cảnh${script ? ` (${count(board.beats)})` : ''}`], [4, `4. Short${shorts.shorts.length ? ` (${count(shorts.shorts)})` : ''}`]] as const
  const range = { short: 'hơi ngắn', ok: '', long: 'hơi dài' }
  return (
    <>
      <div className="bar">
        <nav>{steps.map(([n, name]) => <button key={n} aria-current={step === n} onClick={() => setStep(n)}>{name}</button>)}</nav>
        {script && <span className={script.range === 'ok' ? 'online' : 'busy'}>Ước tính {minutes(script.seconds)}, nhắm {detail.episode.minMinutes}-{detail.episode.maxMinutes} phút{range[script.range] && `, ${range[script.range]}`}</span>}
        <LengthForm episode={detail.episode} act={act} />
      </div>
      {step === 1 ? <ResearchStep detail={detail} run={run} onChosen={() => setStep(2)} />
        : step === 2 ? <ScriptStep detail={detail} run={run} />
          : step === 3 ? <StoryboardStep detail={detail} data={data} run={run} act={act} />
            : <ShortStep detail={detail} data={data} run={run} />}
    </>
  )
}

function LengthForm({ episode, act }: { episode: Episode; act: Act }) {
  const [draft, setDraft] = useState<{ min: string; max: string } | null>(null)
  if (!draft) return <button onClick={() => setDraft({ min: String(episode.minMinutes), max: String(episode.maxMinutes) })}>Đổi thời lượng</button>
  return (
    <form className="length" onSubmit={async (e) => {
      e.preventDefault()
      if (await act(() => api.setLength(episode.slug, Number(draft.min), Number(draft.max)))) setDraft(null)
    }}>
      <input type="number" min="1" step="any" required aria-label="Ít nhất mấy phút" value={draft.min} onChange={(e) => setDraft({ ...draft, min: e.target.value })} /> đến
      <input type="number" min="1" step="any" required aria-label="Nhiều nhất mấy phút" value={draft.max} onChange={(e) => setDraft({ ...draft, max: e.target.value })} /> phút
      <button>Lưu</button>
    </form>
  )
}

function NewEpisode({ act, onCreated }: { act: Act; onCreated: (slug: string) => void }) {
  const [title, setTitle] = useState('')
  const [topic, setTopic] = useState('')
  return (
    <form className="panel" onSubmit={(e) => {
      e.preventDefault()
      void act(async () => onCreated((await api.createEpisode(title, topic)).slug))
    }}>
      <label>Tên tập<input required value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <label>Chủ đề<input required value={topic} onChange={(e) => setTopic(e.target.value)} /></label>
      <button className="main">Tạo tập</button>
    </form>
  )
}

function ProfileForm({ act, onDone }: { act: Act; onDone: () => void }) {
  const [profile, setProfile] = useState<Profile | null>(null)
  useEffect(() => void act(async () => setProfile(await api.profile())), [])
  if (!profile) return null
  const set = (patch: Partial<Profile>) => setProfile({ ...profile, ...patch })
  const clean = (list: string[]) => list.map((x) => x.trim()).filter(Boolean)
  return (
    <form className="panel" onSubmit={async (e) => {
      e.preventDefault()
      if (await act(() => api.saveProfile({ ...profile, avoid: clean(profile.avoid), research: clean(profile.research) }))) onDone()
    }}>
      <p className="dim">Agent đọc hồ sơ này trước khi viết. Muốn đổi thể loại kênh thì sửa ở đây.</p>
      <label>Giọng kể<textarea rows={2} value={profile.voice} onChange={(e) => set({ voice: e.target.value })} /></label>
      <label>Kiểu hài<textarea rows={2} value={profile.humor} onChange={(e) => set({ humor: e.target.value })} /></label>
      <label>Điều cần tránh, mỗi dòng một điều<textarea rows={4} value={profile.avoid.join('\n')} onChange={(e) => set({ avoid: e.target.value.split('\n') })} /></label>
      <label>Luật tư liệu, mỗi dòng một điều<textarea rows={3} value={profile.research.join('\n')} onChange={(e) => set({ research: e.target.value.split('\n') })} /></label>
      <div className="line"><button className="main">Lưu hồ sơ</button><button type="button" onClick={onDone}>Thôi</button></div>
    </form>
  )
}
