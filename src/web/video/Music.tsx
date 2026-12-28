import { useMemo, useRef, useState, type PointerEvent } from 'react'
import { musicSpans } from '../../shared/mix.ts'
import { MUSIC_VOLUME, type MusicCue, type MusicInput } from '../../shared/music.ts'
import type { Sound, SoundsView } from '../../shared/sound.ts'
import { layoutTimes, type Timeline } from '../../shared/timeline.ts'
import type { Act } from '../App.tsx'
import { media } from '../api.ts'
import { NewSound } from '../sounds.tsx'

export const MUSIC_ROW = 22
const DRAG_PX = 3

/** Danh sách nhạc sau khi đổi một đoạn; `id` trống là thêm đoạn mới. */
export const withCue = (music: MusicCue[], cue: MusicInput): MusicInput[] => (cue.id ? music.map((m) => (m.id === cue.id ? cue : plain(m))) : [...music.map(plain), cue])
export const plain = ({ owner, ...cue }: MusicCue): MusicInput => cue

/** Hàng nhạc nền trên timeline. Kéo hai đầu để đổi cảnh bắt đầu, cảnh kết thúc. */
export function MusicRow({ timeline, sounds, top, px, total, current, open, change, readOnly }: {
  timeline: Timeline; sounds: Sound[]; top: number; px: number; total: number; current: string | null; open: (id: string) => void; change: (cue: MusicInput) => void; readOnly: boolean
}) {
  const row = useRef<HTMLDivElement>(null)
  const times = useMemo(() => layoutTimes(timeline), [timeline])
  const [drag, setDrag] = useState<{ cue: MusicCue; edge?: 'start' | 'end'; x: number; going: boolean } | null>(null)
  const at = (e: PointerEvent) => (e.clientX - row.current!.getBoundingClientRect().left) / px
  const shown = drag ? { ...timeline, music: timeline.music?.map((m) => (m.id === drag.cue.id ? drag.cue : m)) } : timeline
  const down = (e: PointerEvent) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('[data-music]')?.dataset.music
    const cue = timeline.music?.find((m) => m.id === id)
    if (!cue || e.button !== 0) return
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    setDrag({ cue, edge: (e.target as HTMLElement).dataset.edge as 'start' | undefined, x: at(e), going: false })
  }
  const move = (e: PointerEvent) => {
    if (!drag || readOnly || (!drag.going && Math.abs(at(e) - drag.x) * px < DRAG_PX)) return
    const index = (id: string) => times.findIndex((t) => t.sceneId === id)
    // Nhạc bắt đầu ở đầu cảnh, kết thúc ở cuối cảnh: lấy mép gần con trỏ nhất.
    const near = (edge: (t: (typeof times)[number]) => number) => times.reduce((best, t, i) => (Math.abs(edge(t) - at(e)) < Math.abs(edge(times[best]!) - at(e)) ? i : best), 0)
    const { cue } = drag
    const next = drag.edge === 'start' ? { ...cue, from: times[Math.min(index(cue.to), near((t) => t.start))]!.sceneId }
      : drag.edge === 'end' ? { ...cue, to: times[Math.max(index(cue.from), near((t) => t.start + t.seconds))]!.sceneId } : cue
    setDrag({ ...drag, cue: next, going: true })
  }
  const up = () => {
    if (!drag) return
    const before = timeline.music?.find((m) => m.id === drag.cue.id)
    if (drag.going && before && (before.from !== drag.cue.from || before.to !== drag.cue.to)) change(plain(drag.cue))
    else open(drag.cue.id)
    setDrag(null)
  }
  return (
    <div ref={row} className="musicrow" style={{ top, height: MUSIC_ROW, width: total * px }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)}>
      {musicSpans(shown).map(({ cue, from, to }) => {
        const name = sounds.find((s) => s.id === cue.sound)?.name ?? 'Nhạc'
        return <div key={cue.id} data-music={cue.id} className="clip music" aria-current={cue.id === current} title={name} style={{ left: from * px, width: Math.max(6, (to - from) * px - 1), height: MUSIC_ROW - 2 }}>{name}{!readOnly && <><i data-edge="start" /><i data-edge="end" /></>}</div>
      })}
    </div>
  )
}

export function MusicPanel({ timeline, sounds, cue, open, add, change, remove, close, readOnly, act, onSounds, sceneName }: {
  timeline: Timeline; sounds: Sound[]; cue: MusicCue | undefined; open: (id: string | true) => void; add: (sound: string) => void; change: (cue: MusicInput) => void; remove: (id: string) => void; close: () => void
  readOnly: boolean; act: Act; onSounds: (all: SoundsView) => void; sceneName: (i: number) => string
}) {
  const songs = sounds.filter((s) => s.kind === 'music')
  const listed = cue && !songs.some((s) => s.id === cue.sound) ? [...songs, ...sounds.filter((s) => s.id === cue.sound)] : songs
  const song = cue && sounds.find((s) => s.id === cue.sound)
  const index = (id: string) => timeline.scenes.findIndex((s) => s.id === id)
  const pickScene = (label: string, value: string, set: (id: string) => void, ok: (i: number) => boolean) => (
    <label>{label}<select disabled={readOnly} value={value} onChange={(e) => set(e.target.value)}>{timeline.scenes.map((s, i) => <option key={s.id} value={s.id} disabled={!ok(i)}>{sceneName(i)}</option>)}</select></label>
  )
  return (
    <div className="inspector musicpanel">
      <div className="line"><h2>Nhạc nền</h2><button onClick={close}>Đóng</button></div>
      {cue ? (
        <>
          <div className="field"><label>Bài<select disabled={readOnly} value={cue.sound} onChange={(e) => change({ ...plain(cue), sound: e.target.value })}>{listed.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            {song && <><audio key={song.id} controls preload="none" src={media(song.file)} /><small className="dim">{song.description}</small></>}</div>
          <div className="field">{pickScene('Từ đầu cảnh', cue.from, (from) => change({ ...plain(cue), from }), (i) => i <= index(cue.to))}{pickScene('Tới hết cảnh', cue.to, (to) => change({ ...plain(cue), to }), (i) => i >= index(cue.from))}</div>
          <div className="field"><span>Độ to</span><Volume key={`${cue.id}${cue.volume}`} value={cue.volume} readOnly={readOnly} save={(volume) => change({ ...plain(cue), volume })} />
            <small className="dim">Nhạc tự nhỏ lại khi có người nói.</small></div>
          <div className="line"><button onClick={() => open(true)}>Các đoạn khác</button>{!readOnly && <button onClick={() => remove(cue.id)}>Bỏ đoạn nhạc</button>}</div>
        </>
      ) : (
        <>
          {!songs.length && <p className="dim">Kho chưa có bản nhạc nào. Thêm file nhạc ở dưới, nhóm chọn "Nhạc".</p>}
          {!readOnly && songs.map((s) => (
            <article key={s.id} className="song"><b>{s.name}</b><small className="dim">{s.description}</small><audio controls preload="none" src={media(s.file)} />
              <button onClick={() => add(s.id)}>Đặt từ cảnh đang xem tới hết ý</button></article>
          ))}
          {!readOnly && <NewSound act={act} onSounds={onSounds} dropped={null} onDone={() => {}} kind="music" />}
          {readOnly && <p className="dim">Short lấy nhạc từ video dài. Muốn đổi thì chuyển sang Video dài.</p>}
        </>
      )}
    </div>
  )
}

function Volume({ value, save, readOnly }: { value: number; save: (v: number) => void; readOnly: boolean }) {
  const [now, setNow] = useState(value)
  const done = () => { if (now !== value) save(now) }
  return <div className="line slide"><input type="range" aria-label="Độ to của nhạc" min={0} max={1} step={0.05} disabled={readOnly} value={now} onChange={(e) => setNow(Number(e.target.value))} onPointerUp={done} onKeyUp={done} /><span>{Math.round(now * 100)}%</span></div>
}

/** Đoạn nhạc mới: từ cảnh ở giây `t` tới hết ý đó, hoặc tới trước đoạn nhạc kế tiếp. */
export function newCue(timeline: Timeline, sound: string, t: number): MusicInput {
  const times = layoutTimes(timeline)
  const i = Math.max(0, times.findLastIndex((x) => x.start <= t + 1e-6))
  const starts = new Set((timeline.music ?? []).map((m) => m.from))
  let end = i
  while (timeline.scenes[end + 1]?.beatId === timeline.scenes[i]!.beatId && !starts.has(timeline.scenes[end + 1]!.id)) end++
  return { sound, from: timeline.scenes[i]!.id, to: timeline.scenes[end]!.id, volume: MUSIC_VOLUME }
}
