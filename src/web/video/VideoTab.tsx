import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Loading } from '../Loading.tsx'
import { NARRATOR, type Episode, type EpisodeDetail } from '../../shared/episode.ts'
import { FX, FX_GROUPS, FX_NAMES, isFx, type FxGroup, type FxName } from '../../shared/fx.ts'
import { forShort, layoutTimes, totalSeconds, type Clip, type Timeline, type Track } from '../../shared/timeline.ts'
import { CAMERA_MOVES, SHOT_SIZES } from '../../shared/shot.ts'
import { sizeOfCharacter, sizeOfProp } from '../../shared/size.ts'
import { MOUTH_FPS } from '../../shared/voice.ts'
import type { Act, Data, Go } from '../App.tsx'
import { api } from '../api.ts'
import { minutes } from '../script/common.tsx'
import { REMEMBERED } from '../script/ScriptTab.tsx'
import { clock } from '../../shared/moment.ts'
import { useLive } from '../useLive.ts'
import { isAudio, useDrop } from '../drop.ts'
import { useSplit } from '../Splitter.tsx'
import { useKept } from '../useKept.ts'
import { ChangesPanel } from './Changes.tsx'
import { ClipMenu } from './ClipMenu.tsx'
import { addClip, addFx, duplicateClip, findClip, previewEdit, removeClip, setClip, splitClip, type Make } from './edits.ts'
import { Inspector } from './Inspector.tsx'
import { MusicPanel, newCue, plain, withCue } from './Music.tsx'
import { NotesPanel, bandsOf, type NoteDraft } from './Notes.tsx'
import { Preview, useKeys, usePlayer } from './Preview.tsx'
import { PublishPanel } from './Publish.tsx'
import { RenderPanel } from './RenderPanel.tsx'
import { Stage } from './Stage.tsx'
import { TimelineBoard } from './Timeline.tsx'
import type { Player, PlayerInput } from './player.ts'
import { useCut, type Cut } from './useCut.ts'
import './video.css'

const NONE: Set<string> = new Set()
/** Chỗ đang xem của từng video, để đổi màn rồi quay lại vẫn ở đó. */
const places = new Map<string, number>()

export function VideoTab({ data, act, go }: { data: Data; act: Act; go: Go }) {
  const { value: episodes } = useLive(() => api.episodes(), 3000, [])
  const [slug, setSlug] = useState(() => localStorage.getItem(REMEMBERED))
  const open = (next: string) => {
    localStorage.setItem(REMEMBERED, next)
    setSlug(next)
  }
  const current = episodes?.find((e) => e.slug === slug) ?? episodes?.[0]
  // Nhớ ngay tập đang mở, để agent tạo tập khác không làm trang nhảy đi.
  useEffect(() => { if (current) open(current.slug) }, [current?.slug])
  if (!episodes) return <Loading text="Đang mở Dựng video" />
  if (!current) return <main className="empty"><p>Chưa có tập nào. Bắt đầu ở tab Kịch bản.</p></main>
  return <Editor key={current.slug} episode={current} episodes={episodes} open={open} data={data} act={act} go={go} />
}

function Editor({ episode, episodes, open, data, act, go }: { episode: Episode; episodes: Episode[]; open: (slug: string) => void; data: Data; act: Act; go: Go }) {
  const { slug } = episode
  const cut = useCut(slug, act)
  const { value: assets } = useLive(() => api.assets(slug), 3000, [slug, cut.view !== null])
  const { value: detail } = useLive(() => api.episode(slug), 3000, [slug])
  const { value: stock, put: putSounds } = useLive(() => api.sounds(), 5000, [])
  const sounds = stock?.sounds
  const [shortId, setShortId] = useKept<string | null>(`${slug}/cut`, () => null)
  const [sound, setSound] = useState<File | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const [flash, setFlash] = useState<Set<string>>(NONE)
  const { percent, splitter } = useSplit('paper-puppet-split')
  const [exporting, setExporting] = useState(false)
  /** Đang mở phần đăng video: giây đang xem của video dài. */
  const [publishing, setPublishing] = useState<number | null>(null)
  const [selected, pick] = useState<string | null>(null)
  const { value: noted, put: putNotes, reload: reloadNotes } = useLive(() => api.videoNotes(slug), 3000, [slug])
  const { value: changed, reload: reloadChanges } = useLive(() => api.videoChanges(slug), 5000, [slug])
  const changes = changed?.changes ?? []
  const [auditing, setAuditing] = useState(false)
  /** Lần sửa mới nhất chủ kênh đã mở ra xem. */
  const seenKey = `paper-puppet-seen-changes/${slug}`
  const [seen, setSeen] = useState(() => localStorage.getItem(seenKey) ?? '')
  const fresh = changes.filter((c) => c.until > seen)
  useEffect(() => {
    if (!auditing || !fresh.length) return
    localStorage.setItem(seenKey, fresh[0]!.until)
    setSeen(fresh[0]!.until)
  }, [auditing, fresh.length])
  const [noting, setNoting] = useState(false)
  /** Cột phải đang mở nhạc nền: id của đoạn, hoặc true là danh sách bài. */
  const [scoring, setScoring] = useState<string | true | null>(null)
  const [draft, setDraft] = useState<NoteDraft | null>(null)
  const [noteId, setNoteId] = useState<string | null>(null)
  /** Bấm vào một khối thì cột phải quay về phần chỉnh khối đó. Đang viết ghi chú thì để yên. */
  const select = useCallback((id: string | null) => {
    pick(id)
    if (id) setAuditing(false)
    if (id) setScoring(null)
    if (id) setNoting((now) => now && draftRef.current !== null)
  }, [])
  const draftRef = useRef(draft)
  draftRef.current = draft
  /** Thao tác đang kéo dở, hoặc đang lưu. */
  const [pending, setPending] = useState<{ make: Make } | null>(null)
  const short = detail?.shorts.shorts.find((s) => s.id === shortId)
  const saved = cut.view?.timeline
  const lines = short?.lineIds.join()
  const timeline = useMemo(() => {
    if (!saved) return null
    let full = saved
    if (pending) try { full = previewEdit(saved, pending.make(saved)) } catch { /* khối vừa mất: lúc lưu sẽ báo */ }
    return lines !== undefined ? forShort(full, lines.split(',')) : full
  }, [saved, lines, pending])
  const size = useMemo(() => (short ? { width: 720, height: 1280 } : { width: 1280, height: 720 }), [Boolean(short)])
  const input = useMemo<PlayerInput | null>(() => (timeline && assets ? { timeline, assets, ...size } : null), [timeline, assets, size])
  const screen = usePlayer(input)
  const { player } = screen
  // Giờ của video dài và của short không liên quan nhau. Chưa nạp xong thì video dài 0 giây, không tua tới đâu được.
  const ready = input !== null
  useEffect(() => {
    if (!player || !ready) return
    const place = `${slug}/${shortId ?? 'long'}`
    player.seek(places.get(place) ?? 0)
    return () => void places.set(place, player.time)
  }, [player, ready, shortId])

  const notes = useMemo(() => (noted?.notes ?? []).filter((n) => (n.shortId ?? null) === shortId), [noted, shortId])
  const bands = useMemo(() => bandsOf(notes, draft), [notes, draft])
  useEffect(() => { setDraft(null); setNoteId(null) }, [shortId])
  const openNote = (id: string) => {
    setAuditing(false)
    const note = notes.find((n) => n.id === id)
    setScoring(null)
    setNoting(true)
    setNoteId(id)
    if (note && note.found !== 'gone') player?.seek(note.from)
  }
  const startNote = () => {
    if (!player || !timeline) return
    setAuditing(false)
    setScoring(null)
    player.pause()
    const total = totalSeconds(timeline)
    const from = Math.min(player.time, Math.max(0, total - 0.5))
    setNoting(true)
    setNoteId(null)
    setDraft({ from, to: Math.min(total, from + 3), text: '' })
  }
  const drawNote = ({ id, from, to, fresh }: { id?: string; from: number; to: number; fresh?: boolean }) => {
    player?.pause()
    setAuditing(false)
    setScoring(null)
    setNoting(true)
    // Kéo khoảng mới lúc đang viết dở thì giữ chữ đã viết.
    setDraft((now) => (id !== undefined && now?.id !== id ? { id, from, to, text: notes.find((n) => n.id === id)?.text ?? '' } : fresh && now?.id ? { from, to, text: '' } : { id: now?.id, text: now?.text ?? '', from, to }))
  }
  const onNotes = (work: () => ReturnType<typeof api.videoNotes>) => act(async () => {
    try { putNotes(await work()) } catch (e) { await reloadNotes(); throw e }
  })
  const saveNote = ({ id, ...note }: NoteDraft) => onNotes(async () => {
    const next = id ? await api.editVideoNote(slug, id, note, noted!.rev) : await api.addVideoNote(slug, { ...note, ...(shortId && { shortId }) })
    setDraft(null)
    return next
  })

  const openMusic = (id: string | true | null) => { setAuditing(false); pick(null); setNoting(false); setDraft(null); setScoring(id) }
  const onMusic = (make: Parameters<Cut['music']>[0]) => act(async () => { await cut.music(make) })
  const addMusic = (sound: string) => act(async () => {
    let had = new Set<string>()
    const { timeline: next } = await cut.music((now) => {
      had = new Set(now.map((m) => m.id))
      return withCue(now, newCue(saved!, sound, player?.time ?? 0))
    })
    openMusic(next.music?.find((m) => !had.has(m.id))?.id ?? true)
  })

  /** Hoàn tác hoặc làm lại, rồi chỉ ra những khối vừa đổi. */
  const step = (work: Cut['undo']) => act(async () => {
    const before = new Map(saved?.scenes.flatMap((s) => s.clips.map((c) => [c.id, JSON.stringify(c)])))
    const { timeline: next } = await work()
    setFlash(new Set(next.scenes.flatMap((s) => s.clips.filter((c) => before.get(c.id) !== JSON.stringify(c)).map((c) => c.id))))
  })
  useEffect(() => {
    if (!flash.size) return
    const timer = setTimeout(() => setFlash(NONE), 500)
    return () => clearTimeout(timer)
  }, [flash])
  const drop = useDrop(isAudio, (file) => { select(null); setSound(file) })

  const preview = useCallback((make: Make | null) => setPending(make && { make }), [])
  /** Lưu một thao tác. Thao tác có thêm khối mới thì chọn luôn khối đó. */
  const save = useCallback(async (make: Make) => {
    const mine = { make }
    const settle = () => setPending((now) => (now === mine ? null : now))
    setPending(mine)
    await act(async () => {
      const ids = (v: Timeline | undefined) => v?.scenes.flatMap((s) => s.clips.map((c) => c.id)) ?? []
      const before = new Set<string>()
      const { timeline: next } = await cut.edit((t) => {
        before.clear()
        for (const id of ids(t)) before.add(id)
        return make(t)
      })
      // Bỏ bản xem thử ngay khi có bản đã lưu, nếu không khối mới sẽ hiện hai lần.
      settle()
      const added = ids(next).filter((id) => !before.has(id))
      // Hiệu ứng thêm vào kèm tiếng: chọn hiệu ứng.
      const chosen = added.length === 1 ? added[0] : added.find((id) => findClip(next, id)?.clip.track === 'fx')
      if (chosen) select(chosen)
    })
    settle()
  }, [act, cut.edit])

  const found = selected && timeline ? findClip(timeline, selected) : null
  const chosen = found?.clip.id
  const editable = !short
  const closeMenu = useCallback(() => setMenu(null), [])
  const split = () => {
    if (!found || !timeline || !player) return
    const at = player.time - layoutTimes(timeline)[timeline.scenes.indexOf(found.scene)]!.start
    void save((t) => splitClip(t, chosen!, at, assets?.gestures))
  }
  useKeys((e) => {
    const key = e.key.toLowerCase()
    const command = e.ctrlKey || e.metaKey
    if (publishing !== null) return
    if (command && key === 'z') void step(e.shiftKey ? cut.redo : cut.undo)
    else if (command && key === 'y') void step(cut.redo)
    else if (!command && key === 'n') startNote()
    else if (!editable || !chosen) return
    else if (command && key === 'd') void save((t) => duplicateClip(t, chosen))
    else if (!command && key === 's') split()
    else if (key === 'delete' || key === 'backspace') void save((t) => removeClip(t, chosen))
    else return
    return true
  })
  const label = useCallback((c: Clip) => {
    const who = (id?: string) => assets?.names[id ?? ''] ?? id ?? ''
    if (c.track === 'actor') return `${who(c.ref)}, ${data.meta.expressions[c.expression ?? '']?.name ?? c.expression}`
    if (c.track === 'caption') return c.text ?? ''
    if (c.track === 'camera') return c.shot ? `${SHOT_SIZES[c.shot.size]}, ${CAMERA_MOVES[c.shot.move].toLowerCase()}` : 'Camera'
    if (c.track === 'fx') return isFx(c.ref) ? FX[c.ref].name : ''
    if (c.track === 'voice') return c.speaker === NARRATOR || !c.speaker ? 'Người dẫn chuyện' : who(c.speaker)
    return c.track === 'sound' ? sounds?.find((s) => s.id === c.ref)?.name ?? 'Âm thanh' : c.ref ?? ''
  }, [assets?.names, data.meta, sounds])
  const fileSeconds = (c: Clip) => (c.track === 'voice' ? (assets?.mouths[c.ref ?? '']?.length ?? Infinity) / MOUTH_FPS : sounds?.find((s) => s.id === c.ref)?.seconds ?? Infinity)
  const add = (value: string) => {
    if (!player) return
    const [track, ref] = [value.slice(0, value.indexOf(':')) as Track, value.slice(value.indexOf(':') + 1)]
    if (track === 'fx') return void save((t) => addFx(t, ref as FxName, player.time, sounds ?? []))
    const extra = track === 'actor' ? { ref, expression: Object.keys(data.meta.expressions)[0] } : track === 'caption' ? { text: 'Chữ mới' } : track === 'camera' ? {} : { ref }
    const who = track === 'actor' && data.characters.find((c) => c.slug === ref)
    const times = who ? sizeOfCharacter(who) : track === 'prop' ? sizeOfProp(ref, data.library.prop.find((x) => x.name === ref)) : undefined
    void save((t) => addClip(t, track, player.time, extra, times))
  }

  return (
    <main className="video">
      <div className="bar">
        <label>Tập <select value={slug} onChange={(e) => open(e.target.value)}>{episodes.map((e) => <option key={e.slug} value={e.slug}>{e.title}</option>)}</select></label>
        <nav>
          <button aria-current={!short} onClick={() => setShortId(null)}>Video dài</button>
          {detail?.shorts.shorts.map((s) => <button key={s.id} aria-current={s.id === shortId} onClick={() => setShortId(s.id)}>Short: {s.title}</button>)}
        </nav>
        {timeline && <button aria-pressed={exporting} onClick={() => { setPublishing(null); setExporting(!exporting) }}>Xuất video</button>}
        {timeline && <button aria-pressed={publishing !== null} title="Ảnh bìa, tiêu đề, mô tả, hashtag" onClick={() => {
          setExporting(false)
          player?.pause()
          setPublishing(publishing !== null ? null : (shortId ? places.get(`${slug}/long`) : player?.time) ?? 0)
        }}>Đăng video</button>}
      </div>
      {!cut.loaded ? <Loading text={`Đang mở ${episode.title}`} /> : !timeline && cut.drafting ? <Loading text="Đang dựng bản nháp" /> : !timeline ? (
        <div className="empty">
          <p>Chưa có timeline. Bản nháp được dựng từ các cảnh đã chia; chưa có giọng hay hình cũng dựng được.</p>
          <button className="main" onClick={() => cut.build()}>Dựng bản nháp</button>
        </div>
      ) : publishing !== null ? <PublishPanel slug={slug} title={episode.title} shortId={shortId} at={publishing} seconds={totalSeconds(saved!)} meta={data.meta} act={act} /> : (
        <>
          {cut.view!.unplaced > 0 && <p className="notice">{cut.view!.unplaced} câu chưa nằm trong cảnh nào nên không có trong video. Chia cảnh cho chúng ở tab Kịch bản, bước Cảnh.</p>}
          {!auditing && fresh.some((c) => c.outside) && <p className="notice">File của tập này vừa bị sửa thẳng, không qua app. <button onClick={() => setAuditing(true)}>Xem</button></p>}
          {exporting && <RenderPanel slug={slug} rev={cut.view!.timeline.rev} shorts={detail?.shorts.shorts ?? []} shortId={shortId} act={act} go={go} jump={(sceneId) => {
            const i = timeline.scenes.findIndex((s) => s.id === sceneId)
            if (i >= 0) player?.seek(layoutTimes(timeline)[i]!.start)
          }} />}
          <div className="desk" style={{ flexBasis: `${percent}%` }}>
            <SceneList timeline={timeline} detail={detail} player={player} />
            <Preview {...screen} ready={ready} tall={Boolean(short)}>
              {player && <Stage timeline={timeline} player={player} selected={chosen ?? null} select={select} preview={preview} save={save} {...size} />}
            </Preview>
            {auditing ? <ChangesPanel changes={changes} timeline={timeline} player={player} close={() => setAuditing(false)} restore={(c) => void step(async () => { const next = await cut.restore(c.id); await reloadChanges(); return next })} />
            : scoring ? <MusicPanel timeline={timeline} sounds={sounds ?? []} cue={timeline.music?.find((m) => m.id === scoring)} readOnly={!editable} act={act} onSounds={putSounds}
              sceneName={(i) => `${i + 1}. ${minutes(layoutTimes(timeline)[i]!.start)} ${timeline.scenes[i]!.clips.find((c) => c.track === 'background')?.ref ?? ''}`}
              open={openMusic} add={(id) => void addMusic(id)} change={(cue) => void onMusic((now) => withCue(now, cue))}
              remove={(id) => { openMusic(true); void onMusic((now) => now.filter((m) => m.id !== id).map(plain)) }} close={() => setScoring(null)} />
            : noting && player ? <NotesPanel rule={(n, rule) => act(async () => { await api.addRule({ ...rule, ...(!n.shortId && { from: { slug, at: n.from } }) }, (await api.profile()).rev) })} notes={notes} draft={draft} setDraft={setDraft} current={noteId} open={openNote} start={startNote} save={saveNote} player={player} total={totalSeconds(timeline)}
              settle={(n, ok) => void onNotes(() => api.settleVideoNote(slug, n.id, ok, noted!.rev))} remove={(n) => { if (draft?.id === n.id) setDraft(null); void onNotes(() => api.removeVideoNote(slug, n.id, noted!.rev)) }}
              close={() => { setNoting(false); setDraft(null) }} order={`Đọc ghi chú trên video của tập "${episode.title}" (get_video_notes) rồi sửa theo từng ghi chú, xem lại và trả lời từng cái.`} />
            : !player || !assets ? <div className="inspector"><Loading small text="Đang mở bảng chỉnh" /></div> : <Inspector timeline={timeline} selected={chosen ?? null} select={select} save={save} act={act} data={data} assets={assets} player={player} size={size}
              sounds={sounds ?? []} onSounds={putSounds} overlaps={cut.view!.overlaps} dropped={sound} onDropped={() => setSound(null)} />}
          </div>
          {splitter}
          <div className={drop.over ? 'lower over' : 'lower'} {...drop.target}>
          <div className="line tools">
            <button disabled={!cut.view!.canUndo} onClick={() => step(cut.undo)} title="Ctrl+Z">Hoàn tác</button>
            <button disabled={!cut.view!.canRedo} onClick={() => step(cut.redo)} title="Ctrl+Shift+Z">Làm lại</button>
            <button disabled={!editable || !chosen} onClick={split} title="S">Cắt đôi</button>
            <button disabled={!editable || !chosen} onClick={() => save((t) => duplicateClip(t, chosen!))} title="Ctrl+D">Nhân bản</button>
            <button disabled={!editable || !chosen} onClick={() => save((t) => removeClip(t, chosen!))} title="Delete">Xóa</button>
            {editable && <select aria-label="Thêm khối vào đầu phát" value="" onChange={(e) => add(e.target.value)}>
              <option value="" disabled>Thêm vào đầu phát</option>
              <option value="caption:">Chữ</option>
              <option value="camera:">Camera: đổi cỡ cảnh từ đây</option>
              {(Object.keys(FX_GROUPS) as FxGroup[]).map((g) => <optgroup key={g} label={`Hiệu ứng: ${FX_GROUPS[g].toLowerCase()}`}>{FX_NAMES.filter((n) => FX[n].group === g).map((n) => <option key={n} value={`fx:${n}`}>{FX[n].name}</option>)}</optgroup>)}
              <optgroup label="Nhân vật">{data.characters.map((c) => <option key={c.slug} value={`actor:${c.slug}`}>{c.name}</option>)}</optgroup>
              <optgroup label="Đạo cụ">{data.library.prop.map((x) => <option key={x.slug} value={`prop:${x.name}`}>{x.name}</option>)}</optgroup>
              <optgroup label="Nền">{data.library.background.map((x) => <option key={x.slug} value={`background:${x.name}`}>{x.name}</option>)}</optgroup>
            </select>}
            <button aria-pressed={noting} disabled={!player} title="N để ghi chú ngay ở chỗ đang xem" onClick={() => { setAuditing(false); setScoring(null); setDraft(null); setNoting(!noting) }}>Ghi chú{notes.some((n) => n.state !== 'done') && ` (${notes.filter((n) => n.state !== 'done').length})`}</button>
            <button aria-pressed={scoring !== null} onClick={() => openMusic(scoring ? null : true)}>Nhạc nền</button>
            <button aria-pressed={auditing} title="Những lần AI đã sửa video này" onClick={() => { setNoting(false); setDraft(null); setScoring(null); setAuditing(!auditing) }}>AI đã sửa{fresh.length > 0 && ` (${fresh.length} mới)`}</button>
            <button aria-pressed={Boolean(timeline.lively)} title="Người tự chớp mắt, thở, có bóng dưới chân và ánh sáng theo giờ của cảnh. Đổi cho cả video, hoàn tác được" onClick={() => void step(() => cut.lively(!timeline.lively))}>Hình sống động</button>
            {player && <CopyMark player={player} make={(t) => {
              const i = Math.max(0, layoutTimes(timeline).findLastIndex((x) => x.start <= t + 1e-6))
              const local = t - layoutTimes(timeline)[i]!.start
              const said = timeline.scenes[i]!.clips.find((c) => c.track === 'caption' && c.text && c.start <= local && local < c.start + c.duration)?.text
              return `Tập "${episode.title}", ${short ? `short "${short.title}"` : 'video dài'}, lúc ${clock(t)}, cảnh ${i + 1}${said ? `, câu "${said}"` : ''}`
            }} />}
            {!editable && <small className="dim">Đang xem short, cắt từ video dài. Muốn đổi giờ hay cắt khối thì chuyển sang Video dài.</small>}
          </div>
          <TimelineBoard timeline={timeline} player={player} selected={chosen ?? null} select={select} preview={preview} save={save} overlaps={cut.view!.overlaps}
            readOnly={!editable} label={label} fileSeconds={fileSeconds} flash={flash} onMenu={editable ? setMenu : undefined}
            music={{ sounds: sounds ?? [], current: typeof scoring === 'string' ? scoring : null, open: openMusic, change: (cue) => void onMusic((now) => withCue(now, cue)) }}
            notes={{ ...bands, current: noteId, change: drawNote, open: openNote }} />
          </div>
          {menu && chosen && <ClipMenu {...menu} close={closeMenu} items={[
            { name: 'Cắt đôi ở đầu phát', hint: 'S', run: split },
            { name: 'Nhân bản', hint: 'Ctrl+D', run: () => void save((t) => duplicateClip(t, chosen)) },
            ...(found!.clip.track === 'actor' || found!.clip.track === 'prop' ? [
              { name: 'Lên trên một lớp', run: () => void save((t) => setClip(t, chosen, { layer: (found!.clip.layer ?? 20) + 5 })) },
              { name: 'Xuống dưới một lớp', run: () => void save((t) => setClip(t, chosen, { layer: (found!.clip.layer ?? 20) - 5 })) },
            ] : []),
            { name: 'Xóa', hint: 'Delete', run: () => void save((t) => removeClip(t, chosen)) },
          ]} />}
        </>
      )}
    </main>
  )
}

/** Chép chỗ đang xem thành một câu, để dán vào khung chat khi nhờ AI sửa. */
function CopyMark({ player, make }: { player: Player; make: (t: number) => string }) {
  const [copied, setCopied] = useState(false)
  return <button title="Chép phút giây, cảnh và câu đang đọc, để dán vào khung chat khi nhờ AI sửa" onClick={async () => {
    await navigator.clipboard.writeText(make(player.time))
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }}>{copied ? 'Đã chép' : 'Chép mốc này'}</button>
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
