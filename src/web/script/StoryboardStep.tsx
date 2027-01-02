import { Fragment, useState } from 'react'
import { MOODS, type Light } from '../../shared/light.ts'
import { REACTS, type React, type ReactKind } from '../../shared/alive.ts'
import type { BeatView, BoardView, EpisodeDetail, Look, Scene, SceneActor, SceneCut, SceneSound, ScriptView } from '../../shared/episode.ts'
import { FX, FX_TEXT, comesFrom, isAct, isStrike, isTaking, isTransition, type FxName, type SceneFx } from '../../shared/fx.ts'
import { FxOptions, StanceOptions } from '../video/Inspector.tsx'
import type { Act, Data } from '../App.tsx'
import { SOUND_KINDS, type Sound, type SoundKind } from '../../shared/sound.ts'
import { useLive } from '../useLive.ts'
import type { DrawSource, Filled } from '../../server/fill.ts'
import { api, media } from '../api.ts'
import { approvedInUse, currentTake } from '../../shared/takes.ts'
import { STILL } from '../../shared/paper/gesture.ts'
import { GestureOptions } from '../paper/Gestures.tsx'
import { TurnOptions } from '../paper/Turns.tsx'
import { DraftText, Status, runSettled, type Run } from './common.tsx'
import { Looks } from './Looks.tsx'
import { Review } from './Review.tsx'
import { Sketch, StagingNotes } from './Sketch.tsx'
import { STANCES, type StanceName } from '../../shared/paper/stance.ts'
import { sameProp } from '../../shared/seats.ts'
import { CAMERA_MOVES, DEPTHS, GO, SHOT_SIZES, isWider, moveProblem, type CameraMove, type ShotSize } from '../../shared/shot.ts'
import { dropScene, fitLines, hasKept, moveLine, newScene, settle, tidy } from './drafts.ts'

const POSITIONS = { left: 'Trái', center: 'Giữa', right: 'Phải' }
const LOOKS = { trai: 'Nhìn trái', thang: 'Nhìn thẳng', phai: 'Nhìn phải', lung: 'Quay lưng' }
const NEEDS = 'can-ve'
type Entry = BoardView['beats'][number]

export function StoryboardStep({ detail, data, run, act }: { detail: EpisodeDetail; data: Data; run: Run; act: Act }) {
  const { script, board } = detail
  const { value: stock } = useLive(() => api.sounds(), 5000, [])
  const sounds = stock?.sounds ?? []
  if (!script) return <p className="dim">Hãy chọn góc kể ở bước Góc kể trước.</p>
  const { characters, expressions, backgrounds, props } = detail.needs
  const wanted = characters.length + expressions.length + backgrounds.length + props.length
  return (
    <>
      {board.beats.every((b) => !b.current) && <p className="dim">Duyệt lời ở bước Lời, rồi nhắn agent: <code>chia cảnh cho tập {detail.episode.title}</code></p>}
      <Review name={`${detail.episode.slug}/storyboard`} label="Cảnh của các ý" extra={wanted || board.beats.some((b) => b.current) ? { id: NEEDS, title: 'Cần vẽ', note: wanted ? `${wanted} thứ` : 'Đã đủ hình' } : undefined}
        items={script.beats.map((beat) => {
          const entry = board.beats.find((b) => b.beatId === beat.id)
          const count = entry?.current?.scenes.length
          return { id: beat.id, title: beat.idea, note: entry?.proposal ? 'Có đề xuất mới' : count ? `${count} cảnh` : 'Chưa chia cảnh', approved: Boolean(entry?.approved), stale: entry?.stale }
        })}>
        {(id) => {
          if (id === NEEDS) return <><NeedsList detail={detail} data={data} act={act} /><StagingNotes script={script} board={board} /><Looks detail={detail} run={run} /></>
          const entry = board.beats.find((b) => b.beatId === id)
          return entry && <BeatScenes key={id} slug={detail.episode.slug} board={board} beat={script.beats.find((b) => b.id === id)!} entry={entry} index={script.beats.findIndex((b) => b.id === id)} script={script} data={data} run={run} sounds={sounds} />
        }}
      </Review>
    </>
  )
}

function BeatScenes({ slug, board, beat, entry, index, script, data, run, sounds }: { slug: string; board: BoardView; sounds: Sound[]; beat: BeatView; entry: Entry; index: number; script: ScriptView; data: Data; run: Run }) {
  const group = `${beat.id}-scenes`
  // Còn chữ chưa lưu từ lần trước thì mở sẵn khung sửa để chủ kênh thấy.
  const [editing, setEditing] = useState(() => hasKept(group))
  const [sketching, setSketching] = useState(false)
  const { current, proposal } = entry
  const lineIds = beat.lines.map((l) => l.id)
  /** Sửa trên bản mới nhất, và luôn xếp lại câu cho khớp với lời hiện tại. */
  const save = (edit: (scenes: Scene[]) => Scene[]) => run((d) => {
    const scenes = d.board.beats.find((b) => b.beatId === beat.id)?.current?.scenes ?? []
    const lines = d.script!.beats.find((b) => b.id === beat.id)!.lines.map((l) => l.id)
    return api.editScenes(d, beat.id, fitLines(edit(scenes), lines))
  })
  /** Lời đổi làm cách chia câu đổi theo: phải xếp lại và cho xem trước, không duyệt luôn. */
  const unplaced = beat.lines.filter((l) => !current?.scenes.some((s) => s.lineIds.includes(l.id)))
  const misfit = current && current.scenes.flatMap((s) => s.lineIds).join() !== lineIds.join()
  const approve = async () => {
    if (entry.stale) {
      // Gửi nguyên cách chia đang thấy; lời vừa đổi thêm thì server từ chối.
      const shown = current!.scenes
      void runSettled(run, [group], (d) => api.editScenes(d, beat.id, shown))
    }
    await runSettled(run, [group], (d) => api.approveScenes(d, beat.id, true))
  }
  const toggleEditing = () => {
    if (editing && settle(group)) return void runSettled(run, [group], async () => {})
    setEditing(!editing)
  }
  return (
    <article className="beat">
      <header>
        <b>Ý {index + 1}</b><span className="grow">{beat.idea}</span>
        <Status approved={entry.approved} stale={entry.stale} ready={Boolean(current)} />
        {current && <button aria-pressed={sketching} title="Xem thử từng khung hình, chưa cần vẽ hay đọc giọng" onClick={() => setSketching(!sketching)}>Phác thảo</button>}
        {current && <button aria-pressed={editing} onClick={toggleEditing}>{editing ? 'Xong' : 'Sửa cảnh'}</button>}
      </header>
      {!current && (beat.approved
        ? <p className="dim">Chưa chia cảnh. <button onClick={() => save(() => [{ id: crypto.randomUUID().slice(0, 8), background: 'Nền chưa đặt tên', props: [], actors: [], lineIds }])}>Tự tạo cảnh đầu tiên</button></p>
        : <p className="dim">Lời của ý này chưa được duyệt.</p>)}
      {current && <StagingNotes script={script} board={board} beatId={beat.id} />}
      {current && sketching && <Sketch slug={slug} beatId={beat.id} version={`${board.rev}.${script.rev}`} />}
      <div className={proposal ? 'compare' : ''}>
        {current && (
          <div>
            {proposal && <h3>Đang dùng</h3>}
            <div className="scenes">
              {current.scenes.map((s, n) => (
                <div key={s.id}>
                  <Frame scene={s} beat={beat} script={script} data={data} sounds={sounds} />
                  {editing && <SceneEditor group={group} scene={s} index={n} count={current.scenes.length} beat={beat} sounds={sounds} script={script} data={data} save={save} />}
                </div>
              ))}
            </div>
            {editing && <button disabled={current.scenes.length >= 12} onClick={() => save((scenes) => newScene(scenes, crypto.randomUUID().slice(0, 8)))}>+ Thêm cảnh</button>}
          </div>
        )}
        {proposal && (
          <div className="proposal">
            <h3>Đề xuất mới của AI</h3>
            <div className="scenes">{proposal.scenes.map((s) => <Frame key={s.id} scene={s} beat={beat} script={script} data={data} sounds={sounds} />)}</div>
            <button className="main" onClick={() => runSettled(run, [group], (d) => api.acceptScenes(d, beat.id, proposal.id))}>Nhận</button> <button onClick={() => run((d) => api.declineScenes(d, beat.id, proposal.id))}>Từ chối</button>
          </div>
        )}
      </div>
      {current && unplaced.length > 0 && <div className="warning">Câu chưa nằm trong cảnh nào:{unplaced.map((l) => <p key={l.id}>{l.text}</p>)}</div>}
      {current && (
        <div className="line act">
          <DraftText group={group} id={`${beat.id}-scene-note`} label={`Nhận xét cho AI về cảnh của ý ${index + 1}`} placeholder="Nhận xét cho AI về cảnh" saved={entry.note ?? ''} save={(note) => run((d) => api.noteScenes(d, beat.id, note))} />
          {entry.approved
            ? <button onClick={() => run((d) => api.approveScenes(d, beat.id, false))}>Bỏ duyệt</button>
            : misfit ? <button className="main" onClick={() => save((scenes) => scenes)}>Xếp lại câu vào cảnh</button>
            : <button className="main" data-approve disabled={!beat.approved || Boolean(proposal)} title={!beat.approved ? 'Duyệt lời ở bước Lời trước' : proposal ? 'Nhận hoặc từ chối đề xuất trước' : 'Ctrl+Enter: duyệt rồi sang ý kế tiếp'} onClick={approve}>{entry.stale ? 'Vẫn ổn, duyệt lại' : 'Duyệt cảnh'}</button>}
        </div>
      )}
    </article>
  )
}

/** `only`: chỉ hiện các câu này; `tall`: khung dọc 9:16. */
export function Frame({ scene, beat, script, data, tall, only, sounds }: { sounds?: Sound[]; scene: Scene; beat: BeatView; script: ScriptView; data: Data; tall?: boolean; only?: string[] }) {
  const nameOf = (slug: string) => script.cast.find((c) => c.slug === slug)?.name ?? slug
  return (
    <figure className={tall ? 'frame tall' : 'frame'}>
      <div className="stage">
        <span className="place">{scene.background}</span>
        {scene.props.length > 0 && <span className="props">{scene.props.join(', ')}</span>}
        {(Object.keys(POSITIONS) as SceneActor['position'][]).map((position) => (
          <div key={position} className="spot">
            {scene.actors.filter((a) => a.position === position).map((a, i) => <Puppet key={i} actor={a} name={nameOf(a.character)} data={data} />)}
          </div>
        ))}
      </div>
      <figcaption>
        {scene.lineIds.filter((id) => !only || only.includes(id)).map((id) => {
          const line = beat.lines.find((l) => l.id === id)
          return line ? <p key={id}><b>{nameOf(line.speaker)}:</b> {line.text}</p> : <p key={id} className="warning">Câu này đã bị bỏ khỏi lời</p>
        })}
        {scene.actors.some((a) => a.action) && <small>{scene.actors.filter((a) => a.action).map((a) => `${nameOf(a.character)}: ${a.action}`).join('; ')}</small>}
        {scene.shot && <small>{SHOT_SIZES[scene.shot.size]}, camera {CAMERA_MOVES[scene.shot.move ?? 'yen'].toLowerCase()}{scene.shot.who && `, nhìn ${nameOf(scene.shot.who)}`}</small>}
        {scene.actors.some((a) => a.go || a.enter || a.look === 'lung') && <small>{scene.actors.filter((a) => a.go || a.enter || a.look === 'lung').map((a) => `${nameOf(a.character)} ${[
          a.enter && `${a.run ? 'chạy' : 'đi'} vào từ bên ${a.enter === 'left' ? 'trái' : 'phải'}`, a.look === 'lung' && 'quay lưng', a.go && `${a.run ? 'chạy' : 'đi'}: ${GO[a.go].toLowerCase()}`,
        ].filter(Boolean).join(', ')}`).join('; ')}</small>}
        {scene.actors.some((a) => a.pose || a.on || a.depth) && <small>{scene.actors.filter((a) => a.pose || a.on || a.depth).map((a) => `${nameOf(a.character)} ${[a.pose && STANCES[a.pose].name.toLowerCase(), a.on && `ở trên ${a.on}`, a.depth && `đứng ${DEPTHS[a.depth].toLowerCase()}`].filter(Boolean).join(', ')}`).join('; ')}</small>}
        {scene.motion && <small>Chuyển động: {scene.motion}</small>}
        {scene.cuts?.map((c, i) => <small key={i}>Cắt sang {SHOT_SIZES[c.size].toLowerCase()}{c.who && `, nhìn ${nameOf(c.who)}`}: {cutText(c, beat).toLowerCase()}</small>)}
        {sounds && scene.fx?.map((f, i) => <small key={i}>Hiệu ứng: {FX[f.name].name}{f.text && ` “${f.text}”`}{f.who && ` (${nameOf(f.who)}${f.foe ? ` đánh ${nameOf(f.foe)}` : ''})`}{!isTransition(f.name) && `, ${cueText(f, beat).toLowerCase()}`}</small>)}
        {sounds && scene.sounds?.map((cue, i) => <small key={i}>Tiếng: {soundName(sounds, cue.sound)}, {cueText(cue, beat).toLowerCase()}</small>)}
      </figcaption>
    </figure>
  )
}

function Puppet({ actor, name, data }: { actor: SceneActor; name: string; data: Data }) {
  const mood = data.meta.expressions[actor.expression]?.name ?? actor.expression
  const known = data.characters.find((c) => c.slug === actor.character)
  const file = known && approvedInUse(known)[actor.expression]?.closed?.cutoutFile
  return file ? <img src={media(file)} alt={`${name}, ${mood}`} /> : <span className="shadow"><b>{name}</b>{mood}</span>
}

const soundName = (sounds: Sound[], id: string) => sounds.find((s) => s.id === id)?.name ?? 'tiếng đã bỏ khỏi kho'
const cut = (text: string) => (text.length > 40 ? `${text.slice(0, 40)}…` : text)
type When = Pick<SceneSound, 'lineId' | 'at'>
const cueText = ({ lineId, at }: When, { lines }: BeatView) =>
  lineId ? `${at === 'end' ? 'Sau câu' : 'Cùng câu'} “${cut(lines.find((l) => l.id === lineId)?.text ?? '')}”` : 'Đầu cảnh'

const cutText = (c: SceneCut, beat: BeatView) => (c.part === undefined ? cueText(c, beat) : `Giữa câu “${cut(beat.lines.find((l) => l.id === c.lineId)?.text ?? '')}”`)

/** Chọn tiếng và lúc nó vang lên. Độ to và vị trí chính xác thì chỉnh ở tab Dựng video. */
function CueRow({ cue, scene, beat, sounds, change, remove }: { cue: SceneSound; scene: Scene; beat: BeatView; sounds: Sound[]; change: (cue: SceneSound) => void; remove: () => void }) {
  const { lineId, at, ...rest } = cue
  return (
    <div className="cue">
      <select aria-label="Tiếng động" value={cue.sound} onChange={(e) => change({ ...cue, sound: e.target.value })}>
        {!sounds.some((s) => s.id === cue.sound) && <option value={cue.sound}>{soundName(sounds, cue.sound)}</option>}
        {(Object.keys(SOUND_KINDS) as SoundKind[]).map((kind) => sounds.some((s) => s.kind === kind) && (
          <optgroup key={kind} label={SOUND_KINDS[kind]}>{sounds.filter((s) => s.kind === kind).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>
        ))}
      </select>
      <WhenSelect label="Vang lên lúc nào" cue={{ lineId, at }} scene={scene} beat={beat} change={(when) => change({ ...rest, ...when })} />
      <button aria-label="Bỏ tiếng này" onClick={remove}>✕</button>
    </div>
  )
}

function WhenSelect({ label, cue: { lineId, at }, scene, beat, change }: { label: string; cue: When; scene: Scene; beat: BeatView; change: (when: When) => void }) {
  return (
    <select aria-label={label} value={lineId ? `${at ?? 'start'}:${lineId}` : ''} onChange={(e) => {
      const [when, ...id] = e.target.value.split(':')
      change(e.target.value ? { lineId: id.join(':'), at: when as 'start' | 'end' } : {})
    }}>
      <option value="">Đầu cảnh</option>
      {scene.lineIds.flatMap((id) => (['start', 'end'] as const).map((when) => <option key={when + id} value={`${when}:${id}`}>{cueText({ lineId: id, at: when }, beat)}</option>))}
    </select>
  )
}

/** Đổi khung hình giữa cảnh: lúc nào, cỡ gì, nhìn ai. */
function CutRow({ item, scene, beat, script, change, remove }: { item: SceneCut; scene: Scene; beat: BeatView; script: ScriptView; change: (item: SceneCut) => void; remove: () => void }) {
  const { who, ...rest } = item
  const nameOf = (slug: string) => script.cast.find((c) => c.slug === slug)?.name ?? slug
  const ways = (['lo-ra', 'lia-sang'] as const).filter((move) => !moveProblem(scene, { ...item, move }))
  return (
    <div className="cue cut">
      <select aria-label="Cắt khung lúc nào" value={`${item.part === undefined ? item.at ?? 'start' : 'part'}:${item.lineId}`} onChange={(e) => {
        const [at, ...id] = e.target.value.split(':')
        const { part, ...moved } = item
        change({ ...moved, lineId: id.join(':'), at: at as 'start' | 'end' })
      }}>{item.part !== undefined && <option value={`part:${item.lineId}`}>Cắt khung: {cutText(item, beat).toLowerCase()}</option>}{scene.lineIds.flatMap((id, i) => (['start', 'end'] as const).filter((at) => at === 'start' || i < scene.lineIds.length - 1).map((at) => <option key={at + id} value={`${at}:${id}`}>Cắt khung: {cueText({ lineId: id, at }, beat).toLowerCase()}</option>))}</select>
      <select aria-label="Cắt sang cỡ nào" value={item.size} onChange={(e) => {
        const size = e.target.value as ShotSize
        change({ ...item, size, ...(size === 'qua-vai' && !scene.actors.some((a) => a.character === who) && { who: scene.actors[0]?.character }) })
      }}>{Object.entries(SHOT_SIZES).filter(([id]) => id !== 'qua-vai' || scene.actors.length > 1).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
      <select aria-label="Cắt sang nhìn ai" value={who ?? ''} onChange={(e) => change(e.target.value ? { ...rest, who: e.target.value } : rest)}>
        {item.size !== 'qua-vai' && <option value="">Nhìn người nói câu đó</option>}
        {scene.actors.map((a) => <option key={a.character} value={a.character}>Nhìn {nameOf(a.character)}</option>)}
        {(item.size === 'can' || item.size === 'dac-ta') && scene.props.map((p) => <option key={p} value={p}>Nhìn {p}</option>)}
      </select>
      {ways.length > 0 && <select aria-label="Sang khung này bằng cách nào" title="Kéo ra thì lộ thêm những gì ở quanh. Lia thì camera trượt từ khung trước sang, hợp khi có người chỉ vào thứ gì" value={item.move ?? ''} onChange={(e) => { const { move, ...cut } = item; change(e.target.value ? { ...cut, move: e.target.value as SceneCut['move'] } : cut) }}>
        <option value="">Cắt thẳng</option>
        {ways.map((way) => <option key={way} value={way}>{CAMERA_MOVES[way]}</option>)}
      </select>}
      <button aria-label="Bỏ chỗ cắt này" onClick={remove}>✕</button>
    </div>
  )
}

/** Chọn hiệu ứng, lúc hiện và người được nhấn. Độ dài và chỗ đứng thì chỉnh ở tab Dựng video. */
function FxRow({ item, scene, beat, script, change, remove }: { item: SceneFx; scene: Scene; beat: BeatView; script: ScriptView; change: (item: SceneFx) => void; remove: () => void }) {
  const { name, who, foe, fall, text } = item
  const nameOf = (slug: string) => script.cast.find((c) => c.slug === slug)?.name ?? slug
  const people = [...new Set(scene.actors.map((a) => a.character))]
  const things = scene.props
  /** Cảnh chưa có đạo cụ thì để trống, server sẽ nói cần gì. */
  const actStart = (next: FxName): Pick<SceneFx, 'who' | 'foe'> => (isTaking(next) ? { who: people[0], foe: things[0] } : next === 'bay-len' ? { who: people[0] ?? things[0] } : { who: things[0], ...(comesFrom(next) && people[0] && { foe: people[0] }) })
  return (
    <div className="cue">
      <select aria-label="Hiệu ứng" title={`Hợp lúc ${FX[name].when}`} value={name} onChange={(e) => {
        const next = e.target.value as FxName
        const { text: _, foe: _f, fall: _l, ...rest } = item
        const by = who && people.includes(who) ? who : people[0]
        change(isTransition(next) ? { name: next } : isStrike(next) ? { ...rest, name: next, who: by, foe: foe && foe !== by ? foe : people.find((p) => p !== by) }
          : isAct(next) ? { ...rest, name: next, ...actStart(next) } : next === 'nuoc-ban' ? { ...rest, name: next, who: things[0] ?? people[0] } : { ...rest, name: next, ...((isAct(name) || name === 'nuoc-ban') && { who: undefined }) })
      }}><FxOptions /></select>
      {isTransition(name) ? <span className="dim">Từ cảnh trước sang cảnh này</span>
        : <WhenSelect label="Hiện lúc nào" cue={item} scene={scene} beat={beat} change={(when) => change({ name, ...(who && { who }), ...(foe && { foe }), ...(fall !== undefined && { fall }), ...(text && { text }), ...when })} />}
      {FX_TEXT[name] && <input aria-label={name === 'lat-nam' ? 'Từ năm nào về năm nào' : 'Chữ trên bảng'} placeholder={FX_TEXT[name]} maxLength={40} value={text ?? ''} onChange={(e) => {
        const { text: _, ...rest } = item
        change(e.target.value ? { ...rest, text: e.target.value } : rest)
      }} />}
      {isStrike(name) && <>
        <select aria-label="Ai ra đòn" value={who ?? ''} onChange={(e) => change({ ...item, who: e.target.value, ...(e.target.value === foe && { foe: who }) })}>{people.map((p) => <option key={p} value={p}>{nameOf(p)} đánh</option>)}</select>
        <select aria-label="Đánh ai" value={foe ?? ''} onChange={(e) => change({ ...item, foe: e.target.value, ...(e.target.value === who && { who: foe }) })}>{people.map((p) => <option key={p} value={p}>{nameOf(p)}</option>)}</select>
        <label className="check"><input type="checkbox" checked={fall ?? FX[name].seconds === 0} onChange={(e) => change({ ...item, fall: e.target.checked })} /> Ngã</label>
      </>}
      {name === 'nuoc-ban' && <select aria-label="Nước đập vào đâu" value={who ?? ''} onChange={(e) => change({ ...item, who: e.target.value })}>{[...things, ...people].map((p) => <option key={p} value={p}>{nameOf(p)}</option>)}</select>}
      {isAct(name) && <>
        <select aria-label={isTaking(name) ? 'Ai làm' : 'Cái gì'} value={who ?? ''} onChange={(e) => change({ ...item, who: e.target.value })}>{(isTaking(name) ? people : name === 'bay-len' ? [...people, ...things] : things).map((p) => <option key={p} value={p}>{nameOf(p)}</option>)}</select>
        {isTaking(name) && <select aria-label="Lấy cái gì" value={foe ?? ''} onChange={(e) => change({ ...item, foe: e.target.value })}>{things.map((p) => <option key={p}>{p}</option>)}</select>}
        {comesFrom(name) && people.length > 0 && <select aria-label="Ra từ ai" value={foe ?? ''} onChange={(e) => change({ ...item, foe: e.target.value })}>{people.map((p) => <option key={p} value={p}>{nameOf(p)}</option>)}</select>}
      </>}
      {FX[name].group === 'mark' && scene.actors.length > 1 && (
        <select aria-label="Nhấn vào ai" value={who ?? ''} onChange={(e) => {
          const { who: _, ...rest } = item
          change(e.target.value ? { ...rest, who: e.target.value } : rest)
        }}>
          <option value="">Người đang nói</option>
          {scene.actors.map((a) => <option key={a.character} value={a.character}>{script.cast.find((c) => c.slug === a.character)?.name ?? a.character}</option>)}
        </select>
      )}
      <button aria-label="Bỏ hiệu ứng này" onClick={remove}>✕</button>
    </div>
  )
}

/** Câu đầu tiên, tính từ câu thứ hai, chưa có chỗ cắt lúc bắt đầu. */
const freeCut = ({ lineIds, cuts = [] }: Scene) => lineIds.slice(1).find((id) => !cuts.some((c) => c.lineId === id && c.at !== 'end' && c.part === undefined))
const cleanList = (text: string) => text.split(',').map((p) => p.trim()).filter(Boolean)

/** Nghe xong câu nào thì phản ứng thế nào. Hàng cuối để trống là chỗ thêm mới. */
function Reacts({ reacts = [], cues, change }: { reacts?: React[]; cues: [id: string, text: string][]; change: (reacts: React[]) => void }) {
  if (!cues.length) return null
  return <>{[...reacts, ...(reacts.length < 4 ? [undefined] : [])].map((r, i) => (
    <Fragment key={i}>
      <select aria-label="Phản ứng" title="Bắt đầu một nhịp sau khi câu dứt" value={r?.kind ?? ''} onChange={(e) => {
        const kind = e.target.value as ReactKind
        change(r ? (kind ? reacts.map((x, k) => (k === i ? { ...x, kind } : x)) : reacts.filter((_, k) => k !== i)) : [...reacts, { kind, lineId: cues[0]![0] }])
      }}><option value="">{r ? 'Bỏ phản ứng này' : reacts.length ? '+ Phản ứng nữa' : 'Nghe xong: không phản ứng'}</option>{Object.entries(REACTS).map(([id, { name }]) => <option key={id} value={id}>{name}</option>)}</select>
      {r && <select aria-label="Phản ứng với câu nào" value={r.lineId} onChange={(e) => change(reacts.map((x, k) => (k === i ? { ...x, lineId: e.target.value } : x)))}>{cues.map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select>}
    </Fragment>
  ))}</>
}

function SceneEditor({ group, scene, index, count, beat, sounds, script, data, save }: {
  beat: BeatView; sounds: Sound[]
  group: string; scene: Scene; index: number; count: number; script: ScriptView; data: Data; save: (edit: (scenes: Scene[]) => Scene[]) => Promise<boolean>
}) {
  const patch = (change: Partial<Scene> | ((s: Scene) => Partial<Scene>)) =>
    save((scenes) => scenes.map((s) => (s.id === scene.id ? tidy({ ...s, ...(typeof change === 'function' ? change(s) : change) }) : s)))
  const { shot } = scene
  const actor = (i: number, change: Partial<SceneActor>) => patch((s) => ({ actors: s.actors.map((a, k) => (k === i ? { ...a, ...change } : a)) }))
  return (
    <div className="editor">
      <DraftText group={group} id={`${scene.id}-bg`} label={`Nền cảnh ${index + 1}`} placeholder="Nền" saved={scene.background} save={(background) => patch({ background })} />
      <DraftText group={group} clean={(text) => cleanList(text).join(', ')} id={`${scene.id}-props`} label={`Đạo cụ cảnh ${index + 1}`} placeholder="Đạo cụ, cách nhau bằng dấu phẩy" saved={scene.props.join(', ')} save={(text) => patch((s) => { const props = cleanList(text); return { props, actors: s.actors.map((a) => (a.on && !props.some((p) => sameProp(p, a.on)) ? { ...a, on: undefined } : a)) } })} />
      <DraftText group={group} id={`${scene.id}-motion`} label={`Chuyển động cảnh ${index + 1}`} placeholder="Chuyển động" saved={scene.motion ?? ''} save={(motion) => patch({ motion })} />
      <div className="cue">
        <select aria-label="Cỡ cảnh" value={shot?.size ?? ''} onChange={(e) => patch((s) => ({ shot: e.target.value ? { ...s.shot, size: e.target.value as ShotSize, ...(e.target.value === 'qua-vai' && !s.actors.some((a) => a.character === s.shot?.who) && { who: s.actors[0]?.character }) } : undefined }))}><option value="">Cỡ cảnh: tự chọn</option>{Object.entries(SHOT_SIZES).filter(([id]) => id !== 'qua-vai' || scene.actors.length > 1).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
        {shot && <select aria-label="Camera" value={shot.move ?? 'yen'} onChange={(e) => patch((s) => ({ shot: { ...s.shot!, move: e.target.value as CameraMove } }))}>{Object.entries(CAMERA_MOVES).filter(([id]) => id !== 'lia-sang' && (id !== 'theo' || scene.actors.length) && (id !== 'lo-ra' || (scene.actors.length && isWider(shot.size, 'can')))).map(([id, name]) => <option key={id} value={id}>Camera: {name.toLowerCase()}</option>)}</select>}
        {shot && (scene.actors.length > 0 || scene.props.length > 0) && <select aria-label="Nhìn vào ai" value={shot.who ?? ''} onChange={(e) => patch((s) => ({ shot: { ...s.shot!, who: e.target.value || undefined } }))}><option value="">Nhìn người nói trước</option>{scene.actors.map((a) => <option key={a.character} value={a.character}>Nhìn {script.cast.find((c) => c.slug === a.character)?.name ?? a.character}</option>)}{(shot.size === 'can' || shot.size === 'dac-ta') && scene.props.map((p) => <option key={p} value={p}>Nhìn {p}</option>)}</select>}
        <select aria-label="Ánh sáng" title="Chỉ hiện trong video đang bật Hình sống động" value={scene.light ?? ''} onChange={(e) => patch({ light: (e.target.value || undefined) as Light | undefined })}><option value="">Ánh sáng: theo nền</option>{Object.entries(MOODS).map(([id, { name }]) => <option key={id} value={id}>Ánh sáng: {name.toLowerCase()}</option>)}<option value="khong">Ánh sáng: không nhuộm màu</option></select>
      </div>
      {scene.actors.map((a, i) => (
        <div key={i} className="speech">
          <select aria-label="Nhân vật" value={a.character} onChange={(e) => actor(i, { character: e.target.value })}>{script.cast.map((c) => <option key={c.slug} value={c.slug}>{c.name}{c.of && ` (bản của ${script.cast.find((x) => x.slug === c.of)?.name ?? c.of})`}</option>)}</select>
          <select aria-label="Biểu cảm" value={a.expression} onChange={(e) => actor(i, { expression: e.target.value })}>{Object.entries(data.meta.expressions).map(([id, { name }]) => <option key={id} value={id}>{name}</option>)}</select>
          <select aria-label="Vị trí" value={a.position} onChange={(e) => actor(i, { position: e.target.value as SceneActor['position'] })}>{Object.entries(POSITIONS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
          <select aria-label="Hướng mặt" value={a.look ?? ''} onChange={(e) => actor(i, { look: (e.target.value || undefined) as SceneActor['look'] })}><option value="">Nhìn nhau</option>{Object.entries(LOOKS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
          {a.look !== 'thang' && a.look !== 'lung' && <select aria-label="Kiểu quay" value={a.turn ?? ''} onChange={(e) => actor(i, { turn: e.target.value || undefined })}><option value="">Kiểu thường</option><TurnOptions inUse={a.turn} /></select>}
          <select aria-label="Quay đầu" value={a.heads ? (a.heads.length ? 'rieng' : 'yen') : ''} onChange={(e) => actor(i, { heads: e.target.value === 'yen' ? [] : undefined })}><option value="">Đầu: tự quay</option><option value="yen">Đầu: đứng yên</option>{Boolean(a.heads?.length) && <option value="rieng">Đầu: quay {a.heads!.length} lần đã đặt</option>}</select>
          <select aria-label="Cử chỉ" value={a.gesture ?? ''} onChange={(e) => actor(i, { gesture: e.target.value || undefined, ...(!e.target.value && { gestureAt: undefined }) })}><option value="">Khua tay khi nói</option><option value={STILL}>Đứng yên tay</option><GestureOptions inUse={a.gesture} /></select>
          {a.gesture && a.gesture !== STILL && <select aria-label="Làm cử chỉ lúc nào" value={a.gestureAt ?? ''} onChange={(e) => actor(i, { gestureAt: e.target.value || undefined })}><option value="">Ở câu đầu của họ</option>{scene.lineIds.map((id) => <option key={id} value={id}>{cueText({ lineId: id }, beat)}</option>)}</select>}
          <select aria-label="Dáng" title={a.pose && `Hợp lúc ${STANCES[a.pose].when}`} value={a.pose ?? ''} onChange={(e) => actor(i, { pose: (e.target.value || undefined) as StanceName | undefined })}><option value="">Dáng: tự chọn</option><StanceOptions /></select>
          {scene.props.length > 0 && <select aria-label="Ở trên đồ vật" value={scene.props.find((p) => sameProp(p, a.on)) ?? ''} onChange={(e) => actor(i, { on: e.target.value || undefined })}><option value="">Dưới đất</option>{scene.props.map((p) => <option key={p} value={p}>Trên {p}</option>)}</select>}
          <select aria-label="Đứng gần hay xa" value={a.depth ?? ''} onChange={(e) => actor(i, { depth: (e.target.value || undefined) as SceneActor['depth'] })}><option value="">Hàng thường</option>{Object.entries(DEPTHS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
          <select aria-label="Vào cảnh" value={a.enter ?? ''} onChange={(e) => actor(i, { enter: (e.target.value || undefined) as SceneActor['enter'] })}><option value="">Vào: trượt vào</option><option value="left">Vào từ ngoài bên trái</option><option value="right">Vào từ ngoài bên phải</option></select>
          <select aria-label="Đi tới" value={a.go ?? ''} onChange={(e) => actor(i, { go: (e.target.value || undefined) as SceneActor['go'] })}><option value="">Đứng một chỗ</option>{Object.entries(GO).map(([id, name]) => <option key={id} value={id}>Đi: {name.toLowerCase()}</option>)}</select>
          {a.go && <select aria-label="Đi từ lúc nào" value={a.goAt ?? ''} onChange={(e) => actor(i, { goAt: e.target.value || undefined })}><option value="">Từ đầu cảnh</option>{scene.lineIds.map((id) => <option key={id} value={id}>{cueText({ lineId: id }, beat)}</option>)}</select>}
          {(a.enter || a.go) && <label className="check"><input type="checkbox" checked={Boolean(a.run)} onChange={(e) => actor(i, { run: e.target.checked || undefined })} /> Chạy</label>}
          <Reacts reacts={a.reacts} cues={scene.lineIds.map((id) => [id, cueText({ lineId: id }, beat)])} change={(reacts) => actor(i, { reacts: reacts.length ? reacts : undefined })} />
          <label className="check" title="Không tự chớp mắt, không thở: tượng, người nín thở, người đóng băng"><input type="checkbox" checked={Boolean(a.frozen)} onChange={(e) => actor(i, { frozen: e.target.checked || undefined })} /> Đứng im</label>
          <button aria-label="Bỏ nhân vật này" onClick={() => patch((s) => ({ actors: s.actors.filter((x, k) => k !== i || x.character !== a.character) }))}>✕</button>
        </div>
      ))}
      {scene.cuts?.map((item, i) => (
        <CutRow key={i} item={item} scene={scene} beat={beat} script={script} change={(next) => patch((s) => ({ cuts: s.cuts?.map((x, k) => (k === i ? next : x)) }))}
          remove={() => patch((s) => ({ cuts: s.cuts?.filter((x, k) => k !== i || x.lineId !== item.lineId || x.at !== item.at || x.part !== item.part) }))} />
      ))}
      {scene.sounds?.map((cue, i) => (
        <CueRow key={i} cue={cue} scene={scene} beat={beat} sounds={sounds} change={(next) => patch((s) => ({ sounds: s.sounds?.map((x, k) => (k === i ? next : x)) }))}
          remove={() => patch((s) => ({ sounds: s.sounds?.filter((x, k) => k !== i || x.sound !== cue.sound || x.lineId !== cue.lineId || x.at !== cue.at) }))} />
      ))}
      {scene.fx?.map((item, i) => (
        <FxRow key={i} item={item} scene={scene} beat={beat} script={script} change={(next) => patch((s) => ({ fx: s.fx?.map((x, k) => (k === i ? next : x)) }))}
          remove={() => patch((s) => ({ fx: s.fx?.filter((x, k) => k !== i || x.name !== item.name || x.lineId !== item.lineId || x.at !== item.at) }))} />
      ))}
      <div className="line">
        <button disabled={!scene.actors.length || shot?.move === 'theo' || !freeCut(scene)} title="Đổi khung hình ngay giữa cảnh, đúng lúc một câu bắt đầu" onClick={() => patch((s) => { const lineId = freeCut(s); return lineId ? { cuts: [...(s.cuts ?? []), { lineId, size: 'can' }] } : {} })}>+ Cắt khung</button>
        <button disabled={(scene.fx?.length ?? 0) >= 4} onClick={() => patch((s) => ({ fx: [...(s.fx ?? []), { name: 'cham-hoi' }] }))}>+ Hiệu ứng</button>
        <button disabled={!sounds.length || (scene.sounds?.length ?? 0) >= 6} title={sounds.length ? undefined : 'Kho chưa có âm thanh. Thêm ở tab Kho'} onClick={() => patch((s) => ({ sounds: [...(s.sounds ?? []), { sound: sounds[0]!.id }] }))}>+ Tiếng động</button>
        <button disabled={scene.actors.length >= 4} onClick={() => patch((s) => ({ actors: [...s.actors, { character: script.cast.at(-1)!.slug, expression: 'tinh-bo', position: 'center' }] }))}>+ Nhân vật</button>
        <button disabled={index === 0 || !scene.lineIds.length} onClick={() => save((scenes) => moveLine(scenes, scenes.findIndex((s) => s.id === scene.id), -1))}>Câu đầu ← cảnh trước</button>
        <button disabled={index === count - 1 || !scene.lineIds.length} onClick={() => save((scenes) => moveLine(scenes, scenes.findIndex((s) => s.id === scene.id), 1))}>Câu cuối → cảnh sau</button>
        <button disabled={count === 1} onClick={() => save((scenes) => dropScene(scenes, scene.id))}>Bỏ cảnh</button>
      </div>
    </div>
  )
}

/** Đổi cả tập giữa bản nháp và style đang chốt. */
function Restyle({ slug, look, act, onDone }: { slug: string; look: Look; act: Act; onDone: (f: Filled | null) => void }) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const target = look.paper ? 'bộ khung giấy' : 'ComfyUI'
  const run = async (work: () => Promise<Filled | null>) => {
    setBusy(true)
    await act(async () => onDone(await work()))
    setBusy(false)
    setAsking(false)
  }
  return (
    <div className="restyle">
      <h3>Đổi kiểu vẽ của cả tập</h3>
      {look.changing > 0 && (
        <>
          <p>Đang đổi: còn {look.changing} thứ, video vẫn dùng hình cũ. Nền và đạo cụ thay khi bạn duyệt hình mới ở tab Kho. Nhân vật thì chọn hình gốc mới, khoanh mặt nếu vẽ bằng ComfyUI, rồi quay lại đây bấm vẽ hết; duyệt đủ biểu cảm thì thay cả bộ. Thôi đổi thì nhân vật, nền dùng chung với tập khác cũng về hình cũ.</p>
          <button disabled={busy} onClick={() => run(async () => { await api.keepDraft(slug); return null })}>Thôi đổi, giữ hình cũ</button>
        </>
      )}
      {look.behind > 0 && (asking
        ? <div className="confirm">
            <p>Vẽ lại {look.behind} thứ theo style "{look.style}". Video vẫn dùng hình hiện tại cho tới khi bạn duyệt hình mới. Lời, cảnh và timeline giữ nguyên. Nhân vật, nền dùng chung với tập khác cũng đổi theo.</p>
            <button className="main" disabled={busy} onClick={() => run(() => api.restyle(slug))}>{busy ? 'Đang chuyển' : 'Đổi'}</button>{' '}
            <button disabled={busy} onClick={() => setAsking(false)}>Chưa</button>
          </div>
        : <p><button className="main" onClick={() => setAsking(true)}>Đổi cả tập sang {target}</button> <span className="dim">{look.behind} thứ còn theo kiểu vẽ cũ.</span></p>)}
      {look.behind === 0 && look.changing === 0 && <p className="dim">{look.paper
        ? 'Tập đang dùng bộ khung giấy. Muốn đổi sang hình ComfyUI thì chốt một style vẽ bằng ComfyUI ở tab Style, rồi quay lại đây.'
        : `Tập đang theo style "${look.style}". Muốn đổi thì chốt style khác ở tab Style, rồi quay lại đây.`}</p>}
    </div>
  )
}

function NeedsList({ detail: { episode, needs, script, look }, data, act }: { detail: EpisodeDetail; data: Data; act: Act }) {
  const { characters, expressions, backgrounds, props } = needs
  const [filling, setFilling] = useState<DrawSource | null>(null)
  const [filled, setFilled] = useState<Filled | null>(null)
  const complete = !characters.length && !expressions.length && !backgrounds.length && !props.length
  const beatNumbers = (ids: string[]) => `ý ${ids.map((id) => script!.beats.findIndex((b) => b.id === id) + 1).join(', ')}`
  const fill = async (source: DrawSource) => {
    setFilling(source)
    await act(async () => setFilled(await api.drawMissing(episode.slug, source)))
    setFilling(null)
  }
  const drawing = (slug: string, expression: string) => data.jobs.some((j) =>
    ['queued', 'waiting', 'running'].includes(j.state) && j.target.kind === 'expression' && j.target.character === slug && j.target.expression === expression)
  return (
    <section className="needs">
      <h2>Cần vẽ</h2>
      {!data.active && (characters.length > 0 || expressions.length > 0) && <p className="dim">Kênh chưa chốt style, nên chưa tạo nhân vật được. Bạn vẫn duyệt cảnh bình thường.</p>}
      {complete && <p>Mọi thứ trong storyboard đã có hình được duyệt.</p>}
      {data.active && !complete && (
        <>
          <div className="line">
            {(look.paper ? ['paper', 'comfy'] as const : ['comfy', 'paper'] as const).map((source, i) => (
              <button key={source} className={i === 0 ? 'main' : ''} disabled={filling !== null} onClick={() => fill(source)}>
                {source === 'comfy' ? 'Vẽ hết bằng ComfyUI' : filling === 'paper' ? 'Đang vẽ, tập dài có thể mất hơn một phút' : 'Vẽ hết bằng bộ khung giấy'}
              </button>
            ))}
          </div>
          <p className="dim">Bộ khung giấy có hình ngay. ComfyUI vẽ lần lượt ở máy có card đồ họa. Chọn một cách cho cả tập để hình không lệch nét. Vẽ xong bạn vẫn chọn và duyệt.</p>
        </>
      )}
      {filled && (
        <div role="status">
          <p>{filled.drawn > 0 && `Đã vẽ ${filled.drawn} hình, chờ bạn duyệt ở tab Nhân vật và Kho. `}{filled.queued > 0 && `Đã xếp hàng ${filled.queued} lượt vẽ. `}{!filled.drawn && !filled.queued && 'Không vẽ thêm hình nào.'}</p>
          {filled.skipped.length > 0 && <details open><summary>{filled.skipped.length} thứ chưa vẽ</summary><ul>{filled.skipped.map((s) => <li key={s.name}><b>{s.name}</b>: {s.reason}</li>)}</ul></details>}
        </div>
      )}
      {data.active && <Restyle slug={episode.slug} look={look} act={act} onDone={setFilled} />}
      {!complete && <h3>Danh sách</h3>}
      <ul>
        {characters.map((c) => (
          <li key={c.slug}>Nhân vật <b>{c.name}</b> {data.active && (c.description || data.meta.samples[c.slug]
            ? <button onClick={() => act(() => api.createCharacter(c.name, c.description))}>Tạo nhân vật</button>
            : <span className="dim">chưa có mô tả ngoại hình, hãy nhờ agent bổ sung</span>)}</li>
        ))}
        {expressions.map(({ character, expression }) => {
          const known = data.characters.find((c) => c.slug === character)
          return (
            <li key={`${character}-${expression}`}>{known?.name ?? character}: <b>{data.meta.expressions[expression]?.name}</b>{' '}
              {!known?.baseId || !known.faceBox ? <span className="dim">vào tab Nhân vật để chọn hình gốc</span>
                : known.expressions[expression]?.[currentTake(known, expression)]?.closed ? <span className="dim">đã vẽ, chờ bạn duyệt ở tab Nhân vật</span>
                  : <button disabled={drawing(character, expression)} onClick={() => act(() => api.express(character, expression))}>{drawing(character, expression) ? 'Đang vẽ' : 'Vẽ'}</button>}
            </li>
          )
        })}
        {backgrounds.map((b) => <li key={b.description}>Nền <b>{b.description}</b> <span className="dim">{beatNumbers(b.beatIds)}</span></li>)}
        {props.map((p) => <li key={p.description}>Đạo cụ <b>{p.description}</b> <span className="dim">{beatNumbers(p.beatIds)}</span></li>)}
      </ul>
      {(backgrounds.length > 0 || props.length > 0) && <p className="dim">Thêm và duyệt nền, đạo cụ ở tab Kho. Đặt tên đúng như trên đây.</p>}
    </section>
  )
}
