import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Loading } from '../Loading.tsx'
import { MAX_NARRATED, type Episode, type Host, type Profile } from '../../shared/episode.ts'
import { clock } from '../../shared/moment.ts'
import { parseTags, writeTags } from '../../shared/publish.ts'
import { RULE_ABOUT } from '../../shared/rules.ts'
import type { Act, Data } from '../App.tsx'
import { api } from '../api.ts'
import { useKept } from '../useKept.ts'
import { useLive } from '../useLive.ts'
import { RuleForm } from '../video/RuleForm.tsx'
import { Receive } from './Receive.tsx'
import { Share } from './Share.tsx'
import { AutoPanel } from './AutoPanel.tsx'
import { ScriptStep } from './BeatCard.tsx'
import { ResearchStep } from './ResearchStep.tsx'
import { StoryPrompt } from './StoryPrompt.tsx'
import { ShortStep } from './ShortStep.tsx'
import { VoiceStep } from '../voice/VoiceStep.tsx'
import { StoryboardStep } from './StoryboardStep.tsx'
import { minutes, useEpisode } from './common.tsx'
import './script.css'

/** Tập đang mở, dùng chung cho mọi tab. */
export const REMEMBERED = 'paper-puppet-episode'

type Panel = 'new' | 'profile' | 'auto' | 'ask' | 'share' | 'receive'
export function ScriptTab({ data, act, at }: { data: Data; act: Act; at?: number }) {
  const [episodes, setEpisodes] = useState<Episode[] | null>(null)
  const [slug, setSlug] = useState(() => localStorage.getItem(REMEMBERED))
  const [panel, setPanel] = useState<Panel | null>(null)
  const transfer = useLive(() => api.transfer(), panel === 'share' || panel === 'receive' ? 700 : 3000, [])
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
  if (!episodes) return <Loading text="Đang mở Kịch bản" />
  const { share, incoming } = transfer.value ?? {}
  const toggle = (name: Panel) => setPanel(panel === name ? null : name)
  const picker = (
    <>
      {current && <label>Tập <select value={current.slug} onChange={(e) => open(e.target.value)}>{episodes.map((e) => <option key={e.slug} value={e.slug}>{e.title}</option>)}</select></label>}
      <button aria-pressed={panel === 'new'} onClick={() => toggle('new')}>+ Tập mới</button>
      <button className={incoming ? 'running' : ''} aria-pressed={panel === 'receive'} onClick={() => toggle('receive')} title="Nhận trọn một tập từ máy khác, bằng link hoặc file">Nhận tập phim</button>
    </>
  )
  const profile = <>{current && <button className={share?.state === 'on' ? 'running' : ''} aria-pressed={panel === 'share'} onClick={() => toggle('share')} title="Gửi trọn tập này sang máy khác">{share?.state === 'on' ? 'Đang chia sẻ' : 'Chia sẻ tập'}</button>} <button aria-pressed={panel === 'ask'} onClick={() => toggle('ask')} title="Chép lời nhờ ChatGPT, Gemini tìm truyện và viết kịch bản">Nhờ AI khác viết</button> <button aria-pressed={panel === 'profile'} onClick={() => toggle('profile')}>Hồ sơ kênh</button></>
  const sheet = panel && panel !== 'auto' && (
    <div className={`sheet pop ${panel}`} onKeyDown={(e) => { if (e.key === 'Escape') setPanel(null) }}>
      {panel === 'new' ? <NewEpisode act={act} onCreated={async (s) => { await load(); open(s); setPanel(null) }} />
        : panel === 'share' ? current && <Share key={current.slug} episode={current} live={transfer} act={act} />
          : panel === 'receive' ? <Receive live={transfer} act={act} data={data} onOpen={async (s) => { await load(); open(s); setPanel(null) }} />
        : panel === 'ask' ? <StoryPrompt key={current?.slug} episode={current} />
          : <ProfileForm act={act} onDone={() => setPanel(null)} />}
    </div>
  )
  return (
    <main className="script">
      {current
        ? <EpisodePage key={current.slug} episode={current} data={data} act={act} at={at} picker={picker} end={profile} sheet={sheet} auto={panel === 'auto'} onAuto={() => toggle('auto')} />
        : <>
            <div className="bar">{picker}<span className="end">{profile}</span></div>
            <div className="under">{sheet}</div>
            <div className="empty"><p>Chưa có tập nào. Nhắn agent: <code>làm tập về trận Bạch Đằng</code></p><p className="dim">hoặc bấm <i>+ Tập mới</i> để tạo tập trống.</p></div>
          </>}
    </main>
  )
}

type Step = 1 | 2 | 3 | 4 | 5
function EpisodePage({ episode, data, act, at, picker, end, sheet, auto, onAuto }: { episode: Episode; data: Data; act: Act; at?: number; picker: ReactNode; end: ReactNode; sheet: ReactNode; auto: boolean; onAuto: () => void }) {
  const { detail, run } = useEpisode(episode.slug, act)
  const [picked, setStep] = useKept<Step | null>(`${episode.slug}/step`, () => null)
  // Nơi khác trong trang bảo mở đúng một bước.
  useEffect(() => { if (at) setStep(at as Step) }, [at])
  if (!detail) return <><div className="bar">{picker}</div><div className="under">{sheet}</div><Loading text={`Đang mở ${episode.title}`} /></>
  const { script, board, shorts } = detail
  const step = picked ?? (!script ? 1 : board.beats.some((b) => b.current) ? 3 : 2)
  const count = (list: { approved: boolean }[]) => `${list.filter((x) => x.approved).length}/${list.length}`
  const steps = [[1, 'Góc kể'], [2, `Lời${script ? ` (${count(script.beats)})` : ''}`], [3, `Cảnh${script ? ` (${count(board.beats)})` : ''}`], [4, `Short${shorts.shorts.length ? ` (${count(shorts.shorts)})` : ''}`], [5, 'Giọng']] as const
  return (
    <>
      <div className="bar">
        {picker}
        <nav>{steps.map(([n, name]) => <button key={n} aria-current={step === n} onClick={() => setStep(n)}>{name}</button>)}</nav>
        {script && <span className={script.tooShort ? 'busy' : 'online'}>Ước tính {minutes(script.seconds)}{script.tooShort && ', đang ngắn (dưới 10 phút)'}</span>}
        {!!script?.host && script.narrated > MAX_NARRATED && <span className="busy" title="Nhắn AI: cho nhân vật diễn và nói qua lại nhiều hơn">{Math.round(script.narrated * 100)}% là lời kể</span>}
        <span className="end">
          <button className={detail.auto.on ? 'running' : ''} aria-pressed={auto} onClick={onAuto}>{detail.auto.on ? 'AI đang tự làm' : 'Tự động'}</button> {end}
        </span>
      </div>
      <div className="under">
        {sheet}
        {auto && <div className="sheet pop automode" onKeyDown={(e) => { if (e.key === 'Escape') onAuto() }}><AutoPanel detail={detail} run={run} /></div>}
      </div>
      <div key={step} className={step === 1 ? 'step enter scroll' : 'step enter'}>
      {step === 1 ? <ResearchStep detail={detail} run={run} onChosen={() => setStep(2)} />
        : step === 2 ? <ScriptStep detail={detail} run={run} />
          : step === 3 ? <StoryboardStep detail={detail} data={data} run={run} act={act} />
            : step === 4 ? <ShortStep detail={detail} data={data} run={run} />
              : <VoiceStep detail={detail} act={act} />}
      </div>
    </>
  )
}

export function NewEpisode({ act, onCreated }: { act: Act; onCreated: (slug: string) => void }) {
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

/** Luật rút ra từ những lần chê. Mỗi lần bấm là lưu ngay, không đợi nút Lưu hồ sơ. */
function Rules({ profile, act, put }: { profile: Profile; act: Act; put: (p: Profile) => void }) {
  const [open, setOpen] = useState<string | null>(null)
  const { rules = [], rev } = profile
  const run = (work: () => Promise<Profile>) => act(async () => put(await work()))
  return (
    <fieldset className="host rules">
      <legend>Luật của kênh</legend>
      <p className="dim">Điều bạn không muốn gặp lại. AI nhận luật ngay lúc làm đúng phần đó, ở mọi tập. Ghi chú trên video cũng ghi thành luật được.</p>
      {rules.map((r) => (open === r.id ? <RuleForm key={r.id} text={r.text} about={r.about} name="Lưu luật" save={(x) => run(() => api.editRule(r.id, x, rev))} close={() => setOpen(null)} /> : (
        <div key={r.id} className="line"><span>{r.text}<small className="dim"> {RULE_ABOUT[r.about]}{r.from && `, từ tập ${r.from.title} lúc ${clock(r.from.at)}`}</small></span>
          <button type="button" onClick={() => setOpen(r.id)}>Sửa</button><button type="button" onClick={() => void run(() => api.removeRule(r.id, rev))}>Xóa</button></div>
      )))}
      {open === 'new' ? <RuleForm name="Thêm luật" save={(x) => run(() => api.addRule(x, rev))} close={() => setOpen(null)} /> : <button type="button" onClick={() => setOpen('new')}>Thêm luật</button>}
    </fieldset>
  )
}

const NEW_HOST: Host = { name: '', description: '', personality: '' }
function ProfileForm({ act, onDone }: { act: Act; onDone: () => void }) {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [tags, setTags] = useState<string | null>(null)
  // Hỏng thì lỗi đã báo ở đầu trang: đóng khung lại, đừng để chờ mãi.
  useEffect(() => void act(async () => setProfile(await api.profile())).then((ok) => { if (!ok) onDone() }), [])
  if (!profile) return <Loading small text="Đang mở hồ sơ kênh" />
  const set = (patch: Partial<Profile>) => setProfile({ ...profile, ...patch })
  const host = (patch: Partial<Host>) => set({ host: { ...profile.host!, ...patch } })
  const clean = (list: string[]) => list.map((x) => x.trim()).filter(Boolean)
  return (
    <form className="panel" onSubmit={async (e) => {
      e.preventDefault()
      if (await act(() => api.saveProfile({ ...profile, avoid: clean(profile.avoid), research: clean(profile.research), ...(tags !== null && { hashtags: parseTags(tags) }) }))) onDone()
    }}>
      <p className="dim">Agent đọc hồ sơ này trước khi viết. Muốn đổi thể loại kênh thì sửa ở đây.</p>
      <label className="check"><input type="checkbox" checked={Boolean(profile.host)} onChange={(e) => set({ host: e.target.checked ? NEW_HOST : null })} /> Có một nhân vật là tôi, làm vai phụ trong truyện</label>
      {profile.host && (
        <fieldset className="host">
          <legend>Nhân vật của tôi</legend>
          <label>Tên<input required value={profile.host.name} onChange={(e) => host({ name: e.target.value })} /></label>
          <label>Ngoại hình, để vẽ<textarea required rows={2} value={profile.host.description} onChange={(e) => host({ description: e.target.value })} /></label>
          <label>Tính cách, cách nói<textarea rows={3} value={profile.host.personality} onChange={(e) => host({ personality: e.target.value })} /></label>
          <p className="dim">Đổi tên là thành người mới và phải vẽ lại. Đã có hình thì đổi ngoại hình ở tab Nhân vật.</p>
        </fieldset>
      )}
      <label>Giọng kể<textarea rows={2} value={profile.voice} onChange={(e) => set({ voice: e.target.value })} /></label>
      <label>Kiểu hài<textarea rows={2} value={profile.humor} onChange={(e) => set({ humor: e.target.value })} /></label>
      <label>Điều cần tránh, mỗi dòng một điều<textarea rows={4} value={profile.avoid.join('\n')} onChange={(e) => set({ avoid: e.target.value.split('\n') })} /></label>
      <label>Luật tư liệu, mỗi dòng một điều<textarea rows={3} value={profile.research.join('\n')} onChange={(e) => set({ research: e.target.value.split('\n') })} /></label>
      <Rules profile={profile} act={act} put={({ rev, rules }) => set({ rev, rules })} />
      <label>Hashtag của kênh, tự nối vào mô tả mọi video<input value={tags ?? writeTags(profile.hashtags ?? [])} placeholder="#LịchSửViệtNam #HoạtHìnhHài" onChange={(e) => setTags(e.target.value)} /></label>
      <div className="line"><button className="main">Lưu hồ sơ</button><button type="button" onClick={onDone}>Thôi</button></div>
    </form>
  )
}
