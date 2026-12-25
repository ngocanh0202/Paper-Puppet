import { useEffect, useMemo, useState } from 'react'
import type { Episode, EpisodeDetail } from '../../shared/episode.ts'
import { forShort, layoutTimes, type Timeline } from '../../shared/timeline.ts'
import type { Act, Data } from '../App.tsx'
import { api } from '../api.ts'
import { minutes } from '../script/common.tsx'
import { useLive } from '../useLive.ts'
import { Preview, usePlayer } from './Preview.tsx'
import type { Player, PlayerInput } from './player.ts'
import { useCut } from './useCut.ts'
import './video.css'

const REMEMBERED = 'paper-puppet-episode'

export function VideoTab({ data, act }: { data: Data; act: Act }) {
  const { value: episodes } = useLive(() => api.episodes(), 3000, [])
  const [slug, setSlug] = useState(() => localStorage.getItem(REMEMBERED))
  const current = episodes?.find((e) => e.slug === slug) ?? episodes?.[0]
  if (!episodes) return null
  if (!current) return <main className="empty"><p>Chưa có tập nào. Bắt đầu ở tab Kịch bản.</p></main>
  const open = (next: string) => {
    localStorage.setItem(REMEMBERED, next)
    setSlug(next)
  }
  return <Editor key={current.slug} episode={current} episodes={episodes} open={open} data={data} act={act} />
}

function Editor({ episode, episodes, open, act }: { episode: Episode; episodes: Episode[]; open: (slug: string) => void; data: Data; act: Act }) {
  const { slug } = episode
  const cut = useCut(slug, act)
  const { value: assets } = useLive(() => api.assets(slug), 3000, [slug, cut.view !== null])
  const { value: detail } = useLive(() => api.episode(slug), 3000, [slug])
  const [shortId, setShortId] = useState<string | null>(null)
  const short = detail?.shorts.shorts.find((s) => s.id === shortId)
  const full = cut.view?.timeline
  const lines = short?.lineIds.join()
  const timeline = useMemo(() => full && (lines !== undefined ? forShort(full, lines.split(',')) : full), [full, lines])
  const input = useMemo<PlayerInput | null>(() => (timeline && assets
    ? { timeline, assets, ...(short ? { width: 720, height: 1280 } : { width: 1280, height: 720 }) } : null), [timeline, assets, Boolean(short)])
  const screen = usePlayer(input)
  // Giờ của video dài và của short không liên quan nhau.
  useEffect(() => screen.player?.seek(0), [screen.player, shortId])

  return (
    <main className="video">
      <div className="bar">
        <label>Tập <select value={slug} onChange={(e) => open(e.target.value)}>{episodes.map((e) => <option key={e.slug} value={e.slug}>{e.title}</option>)}</select></label>
        <nav>
          <button aria-current={!short} onClick={() => setShortId(null)}>Video dài</button>
          {detail?.shorts.shorts.map((s) => <button key={s.id} aria-current={s.id === shortId} onClick={() => setShortId(s.id)}>Short: {s.title}</button>)}
        </nav>
      </div>
      {!cut.loaded ? null : !timeline ? (
        <div className="empty">
          <p>Chưa có timeline. Bản nháp được dựng từ các cảnh đã chia; chưa có giọng hay hình cũng dựng được.</p>
          <button className="main" onClick={() => cut.build()}>Dựng bản nháp</button>
        </div>
      ) : (
        <>
          {cut.view!.unplaced > 0 && <p className="notice">{cut.view!.unplaced} câu chưa nằm trong cảnh nào nên không có trong video. Chia cảnh cho chúng ở tab Kịch bản, bước 3.</p>}
          <div className="desk">
            <SceneList timeline={timeline} detail={detail} player={screen.player} />
            <Preview {...screen} tall={Boolean(short)} />
          </div>
        </>
      )}
    </main>
  )
}

/** Vị trí của cảnh đang phát. */
export function usePlayhead(player: Player | null, timeline: Timeline): number {
  const [index, setIndex] = useState(0)
  useEffect(() => {
    const times = layoutTimes(timeline)
    const at = (t: number) => Math.max(0, times.findLastIndex((x) => x.start <= t + 1e-6))
    setIndex(at(player?.time ?? 0))
    return player?.onTick((t) => setIndex(at(t)))
  }, [player, timeline])
  return index
}

function SceneList({ timeline, detail, player }: { timeline: Timeline; detail: EpisodeDetail | null; player: Player | null }) {
  const times = useMemo(() => layoutTimes(timeline), [timeline])
  const now = usePlayhead(player, timeline)
  // Edge mới trả về Promise từ scrollIntoView, nên phải có ngoặc nhọn.
  useEffect(() => { document.querySelector('.scenelist [aria-current=true]')?.scrollIntoView({ block: 'nearest' }) }, [now])
  const beatNumber = (id: string) => (detail?.script?.beats.findIndex((b) => b.id === id) ?? -1) + 1
  return (
    <div className="scenelist">
      {timeline.scenes.map((s, i) => (
        <button key={s.id} className="item" aria-current={i === now} onClick={() => player?.seek(times[i]!.start)}>
          {beatNumber(s.beatId) > 0 && <>Ý {beatNumber(s.beatId)}. </>}{s.clips.find((c) => c.track === 'background')?.ref ?? 'Cảnh'}
          <small>{minutes(times[i]!.start)}, dài {times[i]!.seconds.toFixed(1)} giây</small>
        </button>
      ))}
    </div>
  )
}
