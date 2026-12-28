import { memo, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { clipEnd, layoutTimes, totalSeconds, type Clip, type Overlap, type Timeline, type TimelineScene, type Track } from '../../shared/timeline.ts'
import { minutes } from '../script/common.tsx'
import { findClip, moveClip, snap, trimClip, type Make } from './edits.ts'
import { MUSIC_ROW, MusicRow } from './Music.tsx'
import { NOTE_ROW, NotesRow, type Band } from './Notes.tsx'
import type { Player } from './player.ts'

const ROWS: { track: Track; name: string; height: number }[] = [
  { track: 'camera', name: 'Camera', height: 20 },
  { track: 'background', name: 'Cảnh nền', height: 22 },
  { track: 'prop', name: 'Đạo cụ', height: 20 },
  { track: 'actor', name: 'Nhân vật', height: 22 },
  { track: 'fx', name: 'Hiệu ứng', height: 22 },
  { track: 'caption', name: 'Chữ thoại', height: 24 },
  { track: 'voice', name: 'Giọng kể', height: 24 },
  { track: 'sound', name: 'Tiếng động', height: 22 },
]
const RULER = 24
/** Kéo quá bấy nhiêu điểm ảnh mới tính là kéo, để bấm chọn không làm xê dịch khối. */
const DRAG_PX = 3

/** Khối trùng giờ trong cùng một hàng thì nằm ở làn khác nhau. */
function lanesOf(timeline: Timeline, noteLanes: number) {
  const times = layoutTimes(timeline)
  const lane = new Map<string, number>()
  const count: Record<string, number> = {}
  for (const { track } of ROWS) {
    const ends: number[] = []
    const clips = timeline.scenes.flatMap((s, i) => s.clips.filter((c) => c.track === track).map((c) => ({ id: c.id, from: times[i]!.start + c.start, to: times[i]!.start + clipEnd(c) })))
    for (const c of clips.sort((a, b) => a.from - b.from)) {
      const free = ends.findIndex((end) => end <= c.from + 0.001)
      const at = free < 0 ? ends.length : free
      ends[at] = c.to
      lane.set(c.id, at)
    }
    count[track] = Math.max(1, ends.length)
  }
  const music = RULER + noteLanes * NOTE_ROW + 6
  let top = music + MUSIC_ROW + 6
  const rows = ROWS.map((r) => {
    const row = { ...r, top, lanes: count[r.track]! }
    top += row.lanes * r.height + 6
    return row
  })
  return { lane, rows, music, height: top }
}
type Lanes = ReturnType<typeof lanesOf>

/** Bề ngang cột tên, khớp với `.lanes` trong video.css. */
const NAMES_PX = 118

interface Drag { id: string; mode: 'move' | 'start' | 'end'; x: number; from: number; duration: number; sceneStart: number; points: number[]; make: Make | null }

export function TimelineBoard({ timeline, player, selected, select, preview, save, overlaps, readOnly, label, fileSeconds, flash, onMenu, notes, music }: {
  timeline: Timeline; player: Player | null; selected: string | null; select: (id: string | null) => void
  /** Xem thử trong lúc kéo; null là thôi. */
  preview: (make: Make | null) => void
  save: (make: Make) => void
  overlaps: Overlap[]; readOnly: boolean; label: (clip: Clip) => string; fileSeconds: (clip: Clip) => number
  /** Các khối vừa đổi do hoàn tác hoặc làm lại. */
  flash: Set<string>; onMenu?: (at: { x: number; y: number }) => void
  music: Omit<Parameters<typeof MusicRow>[0], 'timeline' | 'top' | 'px' | 'total' | 'readOnly'>
  notes: { bands: Band[]; lanes: number; current: string | null; change: Parameters<typeof NotesRow>[0]['change']; open: (id: string) => void }
}) {
  const [px, setPx] = useState(28)
  const lanes = useMemo(() => lanesOf(timeline, notes.lanes), [timeline, notes.lanes])
  const times = useMemo(() => layoutTimes(timeline), [timeline])
  const wrong = useMemo(() => new Set(overlaps.flatMap((o) => o.clipIds)), [overlaps])
  /** Vùng cuộn, gồm cả cột tên bên trái đứng yên. */
  const box = useRef<HTMLDivElement>(null)
  const film = useRef<HTMLDivElement>(null)
  const head = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const at = (e: PointerEvent) => (e.clientX - film.current!.getBoundingClientRect().left) / px

  useEffect(() => {
    let last = 0
    const show = (t: number, playing: boolean) => {
      if (head.current) head.current.style.transform = `translateX(${t * px}px)`
      const view = box.current
      // Sửa khối cũng vẽ lại hình, nhưng giờ không đổi: khi đó để yên chỗ chủ kênh đang cuộn tới.
      if (!view || (!playing && t === last)) return
      last = t
      const x = t * px - view.scrollLeft
      if (x < 0 || x > view.clientWidth - NAMES_PX - 40) view.scrollLeft = t * px - 60
    }
    show(player?.time ?? 0, false)
    return player?.onTick(show)
  }, [player, px])
  // Đổi độ phóng thì giữ đầu phát trong tầm nhìn.
  useEffect(() => {
    if (box.current && player) box.current.scrollLeft = player.time * px - (box.current.clientWidth - NAMES_PX) / 2
  }, [px])

  const down = (e: PointerEvent) => {
    if (e.button !== 0) return
    const target = e.target as HTMLElement
    const id = target.closest<HTMLElement>('[data-id]')?.dataset.id
    if (!id) {
      select(null)
      player?.seek(at(e))
      return
    }
    select(id)
    const found = findClip(timeline, id)
    if (readOnly || !found) return
    // Khung camera chỉ kéo được trên hình của đúng cảnh đó, nên đầu phát phải ở trong khối.
    const from = times[timeline.scenes.indexOf(found.scene)]!.start + found.clip.start
    if (found.clip.track === 'camera' && player && (player.time < from || player.time >= from + found.clip.duration)) player.seek(at(e))
    e.currentTarget.setPointerCapture(e.pointerId)
    const points = timeline.scenes.flatMap((s, i) => [times[i]!.start, ...s.clips.filter((c) => c.id !== id).flatMap((c) => [times[i]!.start + c.start, times[i]!.start + clipEnd(c)])])
    drag.current = {
      id, mode: (target.dataset.edge as 'start' | 'end') ?? 'move', x: at(e), from: found.clip.start, duration: found.clip.duration,
      sceneStart: times[timeline.scenes.indexOf(found.scene)]!.start, points: [...points, player?.time ?? 0], make: null,
    }
  }
  const move = (e: PointerEvent) => {
    const d = drag.current
    if (!d) return
    const by = at(e) - d.x
    if (!d.make && Math.abs(by) * px < DRAG_PX) return
    const near = (t: number) => snap(d.sceneStart + t, d.points, px) - d.sceneStart
    if (d.mode === 'move') {
      const start = near(d.from + by)
      const end = near(d.from + by + d.duration)
      const to = start !== d.from + by ? start : end - d.duration
      d.make = (t) => moveClip(t, d.id, to)
    } else {
      const to = near(d.from + by + (d.mode === 'end' ? d.duration : 0))
      const { id, mode } = d
      d.make = (t) => trimClip(t, id, mode, to, fileSeconds(findClip(t, id)?.clip ?? ({} as Clip)))
    }
    preview(d.make)
  }
  const up = () => {
    const make = drag.current?.make
    drag.current = null
    if (make) save(make)
  }
  const cancel = () => {
    if (drag.current?.make) preview(null)
    drag.current = null
  }

  return (
    <div className="board">
      <div ref={box} className="lanes">
      <div className="names" style={{ height: lanes.height }}>
        <span style={{ top: RULER }}>Ghi chú</span>
        <span style={{ top: lanes.music }}>Nhạc nền</span>
        {lanes.rows.map((r) => <span key={r.track} style={{ top: r.top }}>{r.name}</span>)}
      </div>
      <div className="tracks" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onContextMenu={(e) => {
        e.preventDefault()
        const id = (e.target as HTMLElement).closest<HTMLElement>('[data-id]')?.dataset.id
        if (!id || !onMenu) return
        select(id)
        onMenu({ x: e.clientX, y: e.clientY })
      }}>
        <div ref={film} className="film" style={{ width: totalSeconds(timeline) * px + 80, height: lanes.height }}>
          {timeline.scenes.map((s, i) => (
            <SceneClips key={s.id} scene={s} left={times[i]!.start * px} width={times[i]!.seconds * px} time={times[i]!.start} px={px} lanes={lanes} wrong={wrong} label={label}
              selected={s.clips.some((c) => c.id === selected) ? selected : null} readOnly={readOnly} flash={flash} />
          ))}
          <NotesRow {...notes} top={RULER} px={px} total={totalSeconds(timeline)} player={player} />
          <MusicRow {...music} timeline={timeline} top={lanes.music} px={px} total={totalSeconds(timeline)} readOnly={readOnly} />
          <div ref={head} className="head" />
        </div>
      </div>
      </div>
      <label className="zoomer">Phóng <input type="range" min={4} max={160} value={px} onChange={(e) => setPx(Number(e.target.value))} /></label>
    </div>
  )
}

const SceneClips = memo(function SceneClips({ scene, left, width, time, px, lanes, wrong, label, selected, readOnly, flash }: {
  scene: TimelineScene; left: number; width: number; time: number; px: number; lanes: Lanes; wrong: Set<string>; label: (clip: Clip) => string; selected: string | null; readOnly: boolean; flash: Set<string>
}) {
  return (
    <div className="part" style={{ left, width }}>
      <time>{minutes(time)}</time>
      {scene.clips.map((c) => {
        const row = lanes.rows.find((r) => r.track === c.track)!
        const style = { left: c.start * px, width: Math.max(3, c.duration * px - 1), top: row.top + (lanes.lane.get(c.id) ?? 0) * row.height, height: row.height - 2 }
        return (
          <div key={c.id} data-id={c.id} className={`clip ${c.track}${wrong.has(c.id) ? ' wrong' : ''}${flash.has(c.id) ? ' flash' : ''}`} aria-current={c.id === selected} title={label(c)} style={style}>
            {label(c)}
            {!readOnly && <><i data-edge="start" /><i data-edge="end" /></>}
          </div>
        )
      })}
    </div>
  )
})
