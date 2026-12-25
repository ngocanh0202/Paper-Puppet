import { useState } from 'react'
import type { BeatView, BoardView, EpisodeDetail, Scene, SceneActor, ScriptView } from '../../shared/episode.ts'
import type { Act, Data } from '../App.tsx'
import { api, media } from '../api.ts'
import { DraftText, Status, runSettled, type Run } from './common.tsx'
import { Review } from './Review.tsx'
import { fitLines, hasKept, moveLine, settle } from './drafts.ts'

const POSITIONS = { left: 'Trái', center: 'Giữa', right: 'Phải' }
const NEEDS = 'can-ve'
type Entry = BoardView['beats'][number]

export function StoryboardStep({ detail, data, run, act }: { detail: EpisodeDetail; data: Data; run: Run; act: Act }) {
  const { script, board } = detail
  if (!script) return <p className="dim">Hãy chọn góc kể ở bước Góc kể trước.</p>
  const { characters, expressions, backgrounds, props } = detail.needs
  const wanted = characters.length + expressions.length + backgrounds.length + props.length
  return (
    <>
      {board.beats.every((b) => !b.current) && <p className="dim">Duyệt lời ở bước Lời, rồi nhắn agent: <code>chia cảnh cho tập {detail.episode.title}</code></p>}
      <Review name={`${detail.episode.slug}/storyboard`} label="Cảnh của các ý" extra={wanted ? { id: NEEDS, title: 'Cần vẽ', note: `${wanted} thứ` } : undefined}
        items={script.beats.map((beat) => {
          const entry = board.beats.find((b) => b.beatId === beat.id)
          const count = entry?.current?.scenes.length
          return { id: beat.id, title: beat.idea, note: entry?.proposal ? 'Có đề xuất mới' : count ? `${count} cảnh` : 'Chưa chia cảnh', approved: Boolean(entry?.approved), stale: entry?.stale }
        })}>
        {(id) => {
          if (id === NEEDS) return <NeedsList detail={detail} data={data} act={act} />
          const entry = board.beats.find((b) => b.beatId === id)
          return entry && <BeatScenes beat={script.beats.find((b) => b.id === id)!} entry={entry} index={script.beats.findIndex((b) => b.id === id)} script={script} data={data} run={run} />
        }}
      </Review>
    </>
  )
}

function BeatScenes({ beat, entry, index, script, data, run }: { beat: BeatView; entry: Entry; index: number; script: ScriptView; data: Data; run: Run }) {
  const group = `${beat.id}-scenes`
  // Còn chữ chưa lưu từ lần trước thì mở sẵn khung sửa để chủ kênh thấy.
  const [editing, setEditing] = useState(() => hasKept(group))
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
        {current && <button aria-pressed={editing} onClick={toggleEditing}>{editing ? 'Xong' : 'Sửa cảnh'}</button>}
      </header>
      {!current && (beat.approved
        ? <p className="dim">Chưa chia cảnh. <button onClick={() => save(() => [{ id: crypto.randomUUID().slice(0, 8), background: 'Nền chưa đặt tên', props: [], actors: [], lineIds }])}>Tự tạo cảnh đầu tiên</button></p>
        : <p className="dim">Lời của ý này chưa được duyệt.</p>)}
      <div className={proposal ? 'compare' : ''}>
        {current && (
          <div>
            {proposal && <h3>Đang dùng</h3>}
            <div className="scenes">
              {current.scenes.map((s, n) => (
                <div key={s.id}>
                  <Frame scene={s} beat={beat} script={script} data={data} />
                  {editing && <SceneEditor group={group} scene={s} index={n} count={current.scenes.length} script={script} data={data} save={save} />}
                </div>
              ))}
            </div>
            {editing && <button disabled={current.scenes.length >= 12} onClick={() => save((scenes) => [...scenes, { ...scenes.at(-1)!, id: crypto.randomUUID().slice(0, 8), lineIds: [] }])}>+ Thêm cảnh</button>}
          </div>
        )}
        {proposal && (
          <div className="proposal">
            <h3>Đề xuất mới của AI</h3>
            <div className="scenes">{proposal.scenes.map((s) => <Frame key={s.id} scene={s} beat={beat} script={script} data={data} />)}</div>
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
export function Frame({ scene, beat, script, data, tall, only }: { scene: Scene; beat: BeatView; script: ScriptView; data: Data; tall?: boolean; only?: string[] }) {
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
        {scene.motion && <small>Chuyển động: {scene.motion}</small>}
      </figcaption>
    </figure>
  )
}

function Puppet({ actor, name, data }: { actor: SceneActor; name: string; data: Data }) {
  const mood = data.meta.expressions[actor.expression]?.name ?? actor.expression
  const file = data.characters.find((c) => c.slug === actor.character)?.expressions[actor.expression]?.findLast((t) => t.status === 'approved')?.closed?.cutoutFile
  return file ? <img src={media(file)} alt={`${name}, ${mood}`} /> : <span className="shadow"><b>{name}</b>{mood}</span>
}

const cleanList = (text: string) => text.split(',').map((p) => p.trim()).filter(Boolean)

function SceneEditor({ group, scene, index, count, script, data, save }: {
  group: string; scene: Scene; index: number; count: number; script: ScriptView; data: Data; save: (edit: (scenes: Scene[]) => Scene[]) => Promise<boolean>
}) {
  const patch = (change: Partial<Scene> | ((s: Scene) => Partial<Scene>)) =>
    save((scenes) => scenes.map((s) => (s.id === scene.id ? { ...s, ...(typeof change === 'function' ? change(s) : change) } : s)))
  const actor = (i: number, change: Partial<SceneActor>) => patch((s) => ({ actors: s.actors.map((a, k) => (k === i ? { ...a, ...change } : a)) }))
  return (
    <div className="editor">
      <DraftText group={group} id={`${scene.id}-bg`} label={`Nền cảnh ${index + 1}`} placeholder="Nền" saved={scene.background} save={(background) => patch({ background })} />
      <DraftText group={group} clean={(text) => cleanList(text).join(', ')} id={`${scene.id}-props`} label={`Đạo cụ cảnh ${index + 1}`} placeholder="Đạo cụ, cách nhau bằng dấu phẩy" saved={scene.props.join(', ')} save={(text) => patch({ props: cleanList(text) })} />
      <DraftText group={group} id={`${scene.id}-motion`} label={`Chuyển động cảnh ${index + 1}`} placeholder="Chuyển động" saved={scene.motion ?? ''} save={(motion) => patch({ motion })} />
      {scene.actors.map((a, i) => (
        <div key={i} className="speech">
          <select aria-label="Nhân vật" value={a.character} onChange={(e) => actor(i, { character: e.target.value })}>{script.cast.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}</select>
          <select aria-label="Biểu cảm" value={a.expression} onChange={(e) => actor(i, { expression: e.target.value })}>{Object.entries(data.meta.expressions).map(([id, { name }]) => <option key={id} value={id}>{name}</option>)}</select>
          <select aria-label="Vị trí" value={a.position} onChange={(e) => actor(i, { position: e.target.value as SceneActor['position'] })}>{Object.entries(POSITIONS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
          <button aria-label="Bỏ nhân vật này" onClick={() => patch((s) => ({ actors: s.actors.filter((x, k) => k !== i || x.character !== a.character) }))}>✕</button>
        </div>
      ))}
      <div className="line">
        <button disabled={scene.actors.length >= 4} onClick={() => patch((s) => ({ actors: [...s.actors, { character: script.cast.at(-1)!.slug, expression: 'tinh-bo', position: 'center' }] }))}>+ Nhân vật</button>
        <button disabled={index === 0 || !scene.lineIds.length} onClick={() => save((scenes) => moveLine(scenes, scenes.findIndex((s) => s.id === scene.id), -1))}>Câu đầu ← cảnh trước</button>
        <button disabled={index === count - 1 || !scene.lineIds.length} onClick={() => save((scenes) => moveLine(scenes, scenes.findIndex((s) => s.id === scene.id), 1))}>Câu cuối → cảnh sau</button>
        <button disabled={count === 1} onClick={() => save((scenes) => scenes.filter((s) => s.id !== scene.id))}>Bỏ cảnh</button>
      </div>
    </div>
  )
}

function NeedsList({ detail: { needs, script }, data, act }: { detail: EpisodeDetail; data: Data; act: Act }) {
  const { characters, expressions, backgrounds, props } = needs
  if (!characters.length && !expressions.length && !backgrounds.length && !props.length) return null
  const beatNumbers = (ids: string[]) => `ý ${ids.map((id) => script!.beats.findIndex((b) => b.id === id) + 1).join(', ')}`
  const drawing = (slug: string, expression: string) => data.jobs.some((j) =>
    ['queued', 'waiting', 'running'].includes(j.state) && j.target.kind === 'expression' && j.target.character === slug && j.target.expression === expression)
  return (
    <section className="needs">
      <h2>Cần vẽ</h2>
      {!data.active && (characters.length > 0 || expressions.length > 0) && <p className="dim">Kênh chưa chốt style, nên chưa tạo nhân vật được. Bạn vẫn duyệt cảnh bình thường.</p>}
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
              {!known?.baseId || !known.faceBox ? <span className="dim">vào tab Nhân vật để chọn hình gốc và khoanh mặt</span>
                : known.expressions[expression]?.at(-1)?.closed ? <span className="dim">đã vẽ, chờ bạn duyệt ở tab Nhân vật</span>
                  : <button disabled={drawing(character, expression)} onClick={() => act(() => api.express(character, expression))}>{drawing(character, expression) ? 'Đang vẽ' : 'Vẽ'}</button>}
            </li>
          )
        })}
        {backgrounds.map((b) => <li key={b.description}>Nền <b>{b.description}</b> <span className="dim">{beatNumbers(b.beatIds)}</span></li>)}
        {props.map((p) => <li key={p.description}>Đạo cụ <b>{p.description}</b> <span className="dim">{beatNumbers(p.beatIds)}</span></li>)}
      </ul>
      {(backgrounds.length > 0 || props.length > 0) && <p className="dim">Thêm và duyệt nền, đạo cụ ở tab Kho hình. Đặt tên đúng như trên đây.</p>}
    </section>
  )
}
