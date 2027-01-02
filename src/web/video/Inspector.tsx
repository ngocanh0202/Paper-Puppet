import { useEffect, useRef, useState, type ReactNode } from 'react'
import { imageKey, isTurned, placeOf } from '../../shared/draw.ts'
import { FX, FX_GROUPS, FX_NAMES, FX_TEXT, comesFrom, isAct, isFx, isPlaced, isStrike, isTaking, isTransition, type FxGroup, type FxName } from '../../shared/fx.ts'
import { sameProp, seatOf } from '../../shared/seats.ts'
import { STANCES, STANCE_NAMES, type PoseUse, type StanceName } from '../../shared/paper/stance.ts'
import { EFFECTS, type EffectName } from '../../shared/motion.ts'
import type { Sound, SoundsView } from '../../shared/sound.ts'
import type { GestureUse } from '../../shared/paper/gesture.ts'
import { FRONT, type Facing, clipEnd, layoutTimes, sceneSeconds, type Clip, type ClipFields, type Overlap, type Place, type Timeline } from '../../shared/timeline.ts'
import type { VideoAssets } from '../../shared/voice.ts'
import type { Act, Data } from '../App.tsx'
import { api, media } from '../api.ts'
import { NewSound, SoundCard, useSoundSearch } from '../sounds.tsx'
import { NumberInput } from '../NumberInput.tsx'
import { GestureOptions, useGestures } from '../paper/Gestures.tsx'
import { TurnOptions, recipeOf } from '../paper/Turns.tsx'
import { BEHIND, DEFAULT_TURN } from '../../shared/paper/turn.ts'
import { addClip, actParts, fighters, findClip, fxFields, isSounding, lookOf, opposite, placeClip, turnPatches, type LookTo, setClip, unlockClip, type Make } from './edits.ts'
import { moveOf } from '../../shared/fight.ts'
import { DEFAULT_SHOT } from '../../shared/camera.ts'
import { CAMERA_MOVES, SHOT_SIZES, type CameraMove, type ShotSize } from '../../shared/shot.ts'
import type { Player } from './player.ts'

const TITLE: Record<Clip['track'], string> = { camera: 'Camera', background: 'Cảnh nền', prop: 'Đạo cụ', actor: 'Nhân vật', fx: 'Hiệu ứng', caption: 'Chữ thoại', voice: 'Giọng kể', sound: 'Âm thanh' }

const LOOK_TO: Record<LookTo, string> = { trai: 'Trái', thang: 'Thẳng', phai: 'Phải', lung: 'Lưng' }

/** Các lần đổi hướng của một người trong khối: từ giây nào thì nhìn sang đâu. */
function Facings({ clip, now, save }: { clip: Clip; now: () => number; save: (faces: Facing[]) => void }) {
  const faces = clip.faces ?? []
  const put = (next: Facing[]) => save(next.toSorted((a, b) => a.start - b.start))
  const change = (i: number, set: Partial<Facing>) => put(faces.map((f, k) => (k === i ? { ...f, ...set } : f)))
  const aim = (to: LookTo, old?: string): Omit<Facing, 'start'> => (to === 'lung' ? { turn: BEHIND, face: undefined } : to === 'thang' ? { turn: FRONT, face: undefined }
    : { turn: old && old !== BEHIND && old !== FRONT ? old : DEFAULT_TURN, face: to })
  return (
    <>
      {faces.map((f, i) => (
        <div key={i} className="line">
          <label>Từ giây<NumberInput value={f.start} save={(start) => change(i, { start })} step={0.1} min={0} /></label>
          <select aria-label={`Hướng thứ ${i + 1}`} value={lookOf({ track: 'actor', ...f })} onChange={(e) => change(i, { ...aim(e.target.value as LookTo, f.turn), ...(e.target.value === 'lung' && { head: undefined }) })}>{Object.entries(LOOK_TO).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
          {f.turn !== BEHIND && <label className="check"><input type="checkbox" checked={Boolean(f.head)} onChange={(e) => change(i, { head: e.target.checked || undefined })} /> Chỉ đầu</label>}
          <button aria-label={`Bỏ lần đổi hướng ${i + 1}`} onClick={() => put(faces.filter((_, k) => k !== i))}>✕</button>
        </div>
      ))}
      <button onClick={() => put([...faces, { start: Math.min(clip.duration, Math.max(0, now())), ...aim('lung') }])}>Đổi hướng ở đầu phát</button>
    </>
  )
}

/** Các lần đổi dáng của một người trong khối. */
function Poses({ clip, now, save }: { clip: Clip; now: () => number; save: (poses: PoseUse[]) => void }) {
  const poses = clip.poses ?? []
  const put = (next: PoseUse[]) => save(next.toSorted((a, b) => a.start - b.start))
  const change = (i: number, set: Partial<PoseUse>) => put(poses.map((p, k) => (k === i ? { ...p, ...set } : p)))
  return (
    <>
      {poses.map((p, i) => (
        <div key={i} className="line">
          <label>Từ giây<NumberInput value={p.start} save={(start) => change(i, { start })} step={0.1} min={0} /></label>
          <select aria-label={`Dáng thứ ${i + 1}`} title={`Hợp lúc ${STANCES[p.pose].when}`} value={p.pose} onChange={(e) => change(i, { pose: e.target.value as StanceName })}><StanceOptions /></select>
          <button aria-label={`Bỏ lần đổi dáng ${i + 1}`} onClick={() => put(poses.filter((_, k) => k !== i))}>✕</button>
        </div>
      ))}
        <button onClick={() => put([{ start: 0, pose: 'ngoi' }, ...poses.filter((p) => p.start > 0)])}>Đổi dáng từ đầu</button>
        <button onClick={() => put([...poses, { start: Math.round(Math.min(clip.duration, Math.max(0, now())) * 100) / 100, pose: 'quy' }])}>Đổi dáng ở đầu phát</button>
    </>
  )
}
export const StanceOptions = () => STANCE_NAMES.map((id) => <option key={id} value={id}>{STANCES[id].name}</option>)

export interface InspectorProps {
  timeline: Timeline; selected: string | null; save: (make: Make) => void; act: Act; data: Data; assets: VideoAssets
  player: Player; size: { width: number; height: number }; sounds: Sound[]; overlaps: Overlap[]; onSounds: (all: SoundsView) => void; select: (id: string) => void
  /** File tiếng vừa kéo từ Explorer vào timeline. */
  dropped: File | null; onDropped: () => void
}

export function Inspector(props: InspectorProps) {
  const found = props.selected ? findClip(props.timeline, props.selected) : null
  return <div className="inspector">{found ? <ClipPanel key={found.clip.id} {...props} {...found} /> : <Nothing {...props} />}</div>
}

function ClipPanel({ clip, scene, save, act, data, assets, player, size, sounds, timeline }: InspectorProps & NonNullable<ReturnType<typeof findClip>>) {
  const tall = size.height > size.width
  const set = (change: Partial<ClipFields>) => save((t) => setClip(t, clip.id, change))
  const field = (name: string, label: string, input: ReactNode) => (
    <div className="field">
      <span>{label}{clip.auto && (clip.locked.includes(name) || clip.kept.includes(name)) && (
        <button className="lock" title="Đã chỉnh tay. Bấm để trả về tự động" aria-label={`Trả ${label} về tự động`} onClick={() => save((t) => unlockClip(t, clip.id, name))}>Đã chỉnh ↺</button>
      )}</span>
      {input}
    </div>
  )
  const number = (label: string, value: number, change: (v: number) => void, { step = 0.1, min, max }: { step?: number; min?: number; max?: number } = {}) => (
    <label key={label}>{label}<NumberInput value={value} save={change} step={step} min={min} max={max} /></label>
  )
  const looks = clip.track === 'actor' || clip.track === 'prop'
  const place: Place = clip.track === 'caption'
    ? { x: 0.5, y: tall ? 0.8 : 0.95, scale: 1, rotate: 0, flip: false, ...(tall ? clip.tall : clip.place) } : placeOf(clip, scene, { images: player.images, ...size })
  const shot = clip.shot ?? DEFAULT_SHOT
  const moved = clip.track === 'camera' ? (['place', 'to', 'tall'] as const).filter((f) => clip[f]) : []
  /** Đổi cỡ cảnh thì bỏ khung đã kéo tay, nếu không sẽ không thấy gì đổi. */
  const reshoot = (change: Partial<ClipFields>) => save((t) => [{ sceneId: findClip(t, clip.id)!.scene.id, id: clip.id, set: change, ...(moved.length && { unlock: moved }) }])
  const move = (change: Partial<Place>) => save((t) => placeClip(t, clip.id, change, tall, place))
  const placed = looks || (clip.track === 'fx' && isPlaced(clip.ref))
  const people = [...new Set(scene.clips.filter((c) => c.track === 'actor').map((c) => c.ref!))]
  const things = [...new Set(scene.clips.filter((c) => c.track === 'prop').map((c) => c.ref!))]
  const known = clip.track === 'actor' && data.characters.find((c) => c.slug === clip.ref)
  // Chưa có hình thì cứ cho chọn kiểu, vì có thể sẽ lắp từ bộ khung.
  const kit = !known || !known.baseId || Boolean(recipeOf(known))
  const undrawn = clip.track === 'actor' && !assets.images[imageKey({ ...clip, turn: undefined })!]
  const names = clip.track === 'background' || clip.track === 'prop' ? [...new Set([clip.ref!, ...data.library[clip.track].map((x) => x.name)])] : []
  return (
    <>
      <h2>{TITLE[clip.track]}{clip.track !== 'camera' && ': '}{clip.track === 'actor' ? assets.names[clip.ref!] ?? clip.ref : clip.track === 'sound' ? sounds.find((s) => s.id === clip.ref)?.name : clip.track === 'fx' ? isFx(clip.ref) && FX[clip.ref].name : names.length ? clip.ref : ''}</h2>
      {names.length > 1 && field('ref', 'Hình', <select value={clip.ref} onChange={(e) => set({ ref: e.target.value })}>{names.map((n) => <option key={n}>{n}</option>)}</select>)}
      {clip.track === 'fx' && isFx(clip.ref) && <>
        {field('ref', 'Kiểu', <select value={clip.ref} onChange={(e) => {
          const name = e.target.value as FxName
          set({ ...fxFields(name, sceneSeconds(scene) - (isTransition(name) ? 0 : clip.start)), ...(isStrike(name) && fighters(scene, clip)), ...(isAct(name) && actParts(name, scene, clip)) })
        }}><FxOptions /></select>)}
        <p className="dim">Hợp lúc {FX[clip.ref].when}.{isTransition(clip.ref) && ' Luôn nằm ở đầu cảnh, chuyển từ cảnh trước sang cảnh này.'}</p>
        {FX_TEXT[clip.ref] && field('text', clip.ref === 'lat-nam' ? 'Từ năm nào về năm nào' : 'Chữ trên bảng', <TextInput value={clip.text ?? ''} save={(text) => set({ text })} />)}
        {FX_TEXT[clip.ref] && <p className="dim">Ví dụ: {FX_TEXT[clip.ref]}</p>}
        {isStrike(clip.ref) && <>
          {field('who', 'Ai ra đòn', <select value={clip.who} onChange={(e) => set({ who: e.target.value, ...(e.target.value === clip.foe && { foe: clip.who }) })}>{people.map((p) => <option key={p} value={p}>{assets.names[p] ?? p}</option>)}</select>)}
          {clip.ref !== 'don-quet' && field('foe', 'Đánh ai', <select value={clip.foe} onChange={(e) => set({ foe: e.target.value, ...(e.target.value === clip.who && { who: clip.foe }) })}>{people.map((p) => <option key={p} value={p}>{assets.names[p] ?? p}</option>)}</select>)}
          {field('fall', 'Người bị đánh', <select value={String(clip.fall ?? FX[clip.ref].seconds === 0)} onChange={(e) => { const fall = e.target.value === 'true'; set({ fall, ...(fall ? { duration: Math.max(1, sceneSeconds(scene) - clip.start), fill: true } : { duration: 1.9 }) }) }}><option value="false">Loạng choạng rồi đứng lại</option><option value="true">Ngã, nằm tới hết khối</option></select>)}
          {field('volume', 'Tiếng vung và va chạm', <Slider value={clip.volume ?? 0.6} min={0} max={2} save={(v) => set({ volume: v })} />)}
          <p className="dim">Trúng đòn ở giây {(clip.start + moveOf(clip).hit).toFixed(1).replace('.', ',')} của cảnh. Kéo khối để dời cả đòn.</p>
        </>}
        {isAct(clip.ref) && <>
          {field('who', isTaking(clip.ref) ? 'Ai làm' : clip.ref === 'bay-len' ? 'Ai, cái gì bay' : 'Đồ vật nào', <select value={clip.who} onChange={(e) => set({ who: e.target.value })}>
            {(isTaking(clip.ref) ? people : clip.ref === 'bay-len' ? [...people, ...things] : things).map((p) => <option key={p} value={p}>{assets.names[p] ?? p}</option>)}
          </select>)}
          {isTaking(clip.ref) && field('foe', 'Lấy cái gì', <select value={clip.foe} onChange={(e) => set({ foe: e.target.value })}>{things.map((p) => <option key={p}>{p}</option>)}</select>)}
          {comesFrom(clip.ref) && people.length > 0 && field('foe', 'Ra từ ai', <select value={clip.foe} onChange={(e) => set({ foe: e.target.value })}>{people.map((p) => <option key={p} value={p}>{assets.names[p] ?? p}</option>)}</select>)}
        </>}
        {clip.ref === 'nuoc-ban' && field('who', 'Nước đập vào đâu', <select value={clip.who ?? ''} onChange={(e) => set({ who: e.target.value })}>
          {![...things, ...people].includes(clip.who ?? '') && <option value={clip.who ?? ''}>Giữa khung</option>}
          {[...things, ...people].map((p) => <option key={p} value={p}>{assets.names[p] ?? p}</option>)}
        </select>)}
        {FX[clip.ref].group === 'mark' && people.length > 0 && field('who', 'Nhấn vào ai', <select value={clip.who ?? ''} onChange={(e) => set({ who: e.target.value })}>
          {!people.includes(clip.who ?? '') && <option value={clip.who ?? ''}>Người đứng trước nhất</option>}
          {people.map((p) => <option key={p} value={p}>{assets.names[p] ?? p}</option>)}
        </select>)}
      </>}
      {clip.track === 'camera' && <>
        {field('shot', 'Cỡ cảnh', <>
          <select aria-label="Cỡ cảnh" value={shot.size} onChange={(e) => reshoot({ shot: { ...shot, size: e.target.value as ShotSize } })}>{Object.entries(SHOT_SIZES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
          <select aria-label="Camera di chuyển" value={shot.move} onChange={(e) => reshoot({ shot: { ...shot, move: e.target.value as CameraMove } })}>{Object.entries(CAMERA_MOVES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
        </>)}
        {people.length > 0 && field('who', 'Nhìn vào ai', <select value={clip.who ?? ''} onChange={(e) => reshoot({ who: e.target.value })}>
          <option value="">Người nói trước</option>
          {people.map((p) => <option key={p} value={p}>{assets.names[p] ?? p}</option>)}
          {things.length > 0 && (shot.size === 'can' || shot.size === 'dac-ta') && <optgroup label="Đạo cụ">{things.map((p) => <option key={p} value={p}>{p}</option>)}</optgroup>}
        </select>)}
        {shot.size === 'qua-vai' && <p className="dim">{people.length < 2 ? 'Qua vai cần hai người trong cảnh.' : 'Người đứng gần người được nhìn nhất sẽ quay lưng ở mép khung.'}</p>}
        <p className="dim">Khung đỏ trên hình là khung camera thấy lúc đầu; khung nét đứt là lúc cuối. Kéo để dời, kéo góc để phóng.</p>
        {moved.length > 0 && <button onClick={() => save((t) => [{ sceneId: findClip(t, clip.id)!.scene.id, id: clip.id, unlock: moved }])}>Bỏ khung đã kéo, theo cỡ cảnh</button>}
      </>}
      {clip.track === 'actor' && !tall && field('path', 'Đi ngang trong cảnh', clip.path ? <div className="grid">
        {number('Tới ngang %', clip.path.x * 100, (v) => set({ path: { ...clip.path!, x: v / 100 } }), { step: 1, min: -100, max: 200 })}
        {number('Từ giây', clip.path.start, (v) => set({ path: { ...clip.path!, start: v } }), { min: 0 })}
        {number('Đi mấy giây (0: hết khối)', clip.path.duration, (v) => set({ path: { ...clip.path!, duration: v } }), { min: 0 })}
        <button onClick={() => (clip.auto ? set({ path: { ...clip.path!, x: place.x } }) : save((t) => unlockClip(t, clip.id, 'path')))}>Đứng một chỗ</button>
      </div> : <div className="line">
        <button onClick={() => set({ path: { x: Math.max(-0.25, place.x - 0.4), start: 0, duration: Math.min(1.5, clip.duration) } })}>Đi sang trái</button>
        <button onClick={() => set({ path: { x: Math.min(1.25, place.x + 0.4), start: 0, duration: Math.min(1.5, clip.duration) } })}>Đi sang phải</button>
      </div>)}
      {clip.track === 'actor' && !tall && field('from', 'Vào từ ngoài khung', clip.from ? <div className="grid">
        {number('Từ ngang %', clip.from.x * 100, (v) => set({ from: { ...clip.from!, x: v / 100 } }), { step: 1, min: -100, max: 200 })}
        {number('Mất mấy giây', clip.from.duration, (v) => set({ from: { ...clip.from!, duration: v } }), { min: 0.1 })}
        <button onClick={() => (clip.auto && clip.entering ? set({ from: { ...clip.from!, x: place.x } }) : save((t) => unlockClip(t, clip.id, 'from')))}>Đứng sẵn trong khung</button>
      </div> : <div className="line">
        <button onClick={() => set({ from: { x: -0.25, start: 0, duration: Math.min(1.2, clip.duration) } })}>Từ bên trái</button>
        <button onClick={() => set({ from: { x: 1.25, start: 0, duration: Math.min(1.2, clip.duration) } })}>Từ bên phải</button>
      </div>)}
      {clip.track === 'actor' && field('expression', 'Biểu cảm', <>
        <select value={clip.expression} onChange={(e) => set({ expression: e.target.value })}>
          {Object.entries(data.meta.expressions).map(([key, { name }]) => (
            <option key={key} value={key}>{name}{assets.images[imageKey({ ...clip, expression: key, turn: undefined })!] ? '' : ' (chưa vẽ)'}</option>
          ))}
        </select>
        {undrawn && <button onClick={() => act(() => api.express(clip.ref!, clip.expression!))}>Vẽ biểu cảm này</button>}
      </>)}
      {clip.track === 'actor' && field('turn', 'Hướng mặt', <>
        <div className="line" role="group" aria-label="Hướng mặt">
          {(Object.keys(LOOK_TO) as LookTo[]).map((to) => <button key={to} aria-pressed={lookOf(clip) === to} onClick={() => save((t) => turnPatches(t, clip.id, to))}>{LOOK_TO[to]}</button>)}
        </div>
        {lookOf(clip) === 'lung' ? !kit && <p className="dim">Hình ComfyUI chưa có bản quay lưng nên vẫn hiện hình thường.</p> : lookOf(clip) !== 'thang' && (kit
          ? <select aria-label="Kiểu quay" value={clip.turn ?? DEFAULT_TURN} onChange={(e) => { const style = e.target.value; save((t) => turnPatches(t, clip.id, lookOf(clip), style)) }}><TurnOptions inUse={clip.turn} /></select>
          : <p className="dim">Hình ComfyUI vốn vẽ hơi quay sang phải, nên chỉ lật trái phải.</p>)}
      </>)}
      {clip.track === 'actor' && !tall && field('faces', 'Đổi hướng giữa chừng', <Facings clip={clip} now={() => player.time - layoutTimes(timeline)[timeline.scenes.indexOf(scene)]!.start - clip.start} save={(faces) => set({ faces })} />)}
      {clip.track === 'actor' && !tall && kit && field('poses', 'Dáng', <Poses clip={clip} now={() => player.time - layoutTimes(timeline)[timeline.scenes.indexOf(scene)]!.start - clip.start} save={(poses) => set({ poses })} />)}
      {clip.track === 'actor' && !tall && kit && (things.length > 0 || clip.on) && field('on', 'Ở trên đồ vật', <>
        <select value={things.find((p) => sameProp(p, clip.on?.prop)) ?? ''} onChange={(e) => { const prop = e.target.value; set({ on: { prop }, poses: prop ? [{ start: 0, pose: seatOf(prop).pose }] : [] }) }}>
          <option value="">Đứng dưới đất</option>
          {things.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        {clip.on?.prop && <div className="grid">
          {number('Lệch ngang %', (clip.on.x ?? seatOf(clip.on.prop).x) * 100, (v) => set({ on: { ...clip.on!, x: v / 100 } }), { step: 1, min: -100, max: 100 })}
          {number('Ngồi cao %', (clip.on.y ?? seatOf(clip.on.prop).y) * 100, (v) => set({ on: { ...clip.on!, y: v / 100 } }), { step: 1, min: -50, max: 150 })}
        </div>}
      </>)}
      {clip.track === 'actor' && !tall && field('gestures', 'Cử chỉ của tay', kit
        ? <Gestures clip={clip} now={() => player.time - layoutTimes(timeline)[timeline.scenes.indexOf(scene)]!.start - clip.start} save={(gestures) => set({ gestures })} />
        : <p className="dim">Hình ComfyUI có tay dính liền nên không cử động được.</p>)}
      {clip.track === 'caption' && field('text', 'Lời hiện trên màn hình', <TextInput value={clip.text ?? ''} save={(text) => set({ text })} />)}
      {clip.track === 'caption' && field('size', 'Cỡ chữ', <Slider value={clip.size ?? 1} min={0.3} max={3} save={(v) => set({ size: v })} />)}
      {isSounding(clip) && field('volume', 'Âm lượng', <Slider value={clip.volume ?? 1} min={0} max={2} save={(v) => set({ volume: v })} />)}
      {clip.track === 'voice' && <p className="dim">Đọc lại câu này ở tab Kịch bản, bước Giọng.</p>}
      {(placed || clip.track === 'caption') && field(tall ? 'tall' : 'place', tall ? 'Vị trí ở khung dọc' : 'Vị trí', <div className="grid">
        {number('Ngang %', place.x * 100, (v) => move({ x: v / 100 }), { step: 1, min: -100, max: 200 })}
        {number('Dọc %', place.y * 100, (v) => move({ y: v / 100 }), { step: 1, min: -100, max: 200 })}
        {placed && number('Cao %', place.scale * 100, (v) => move({ scale: v / 100 }), { step: 1, min: 2, max: 400 })}
        {placed && number('Xoay °', place.rotate, (v) => move({ rotate: v }), { step: 1, min: -360, max: 360 })}
        {looks && <button onClick={() => (lookOf(clip) === 'lung' ? set({ face: opposite(clip.face) }) : isTurned(clip) ? save((t) => turnPatches(t, clip.id, opposite(clip.face))) : move({ flip: !place.flip }))}>Lật ngang</button>}
      </div>)}
      {looks && field('layer', 'Lớp', <div className="line"><button onClick={() => set({ layer: (clip.layer ?? 20) + 5 })}>Lên trên</button><button onClick={() => set({ layer: (clip.layer ?? 20) - 5 })}>Xuống dưới</button></div>)}
      {tall ? <p className="dim">Đang xem short nên chỉ chỉnh được khung dọc và nội dung. Giờ, độ dài và hiệu ứng thì chỉnh ở Video dài.</p> : <>
        {!(clip.track === 'fx' && isTransition(clip.ref)) && field('start', 'Bắt đầu (giây trong cảnh)', <NumberInput value={clip.start} save={(v) => set({ start: v })} step={0.1} min={0} />)}
        {field('duration', 'Dài (giây)', <NumberInput value={clip.duration} save={(v) => set({ duration: v })} step={0.1} min={0.034} />)}
        {clip.track !== 'fx' && clip.track !== 'camera' && field('effects', 'Hiệu ứng', <Effects clip={clip} save={(effects) => set({ effects })} />)}
      </>}
      {!tall && timeline.scenes.at(-1) !== scene && clip.track === 'voice' && (
        <label className="field"><span>Nghỉ cuối cảnh (giây)</span><NumberInput value={scene.tail} step={0.1} min={0} max={30} save={(tail) => save(() => [{ sceneId: scene.id, tail }])} /></label>
      )}
    </>
  )
}

/** Danh sách hiệu ứng, chia theo nhóm. */
export const FxOptions = () => (Object.keys(FX_GROUPS) as FxGroup[]).map((g) => (
  <optgroup key={g} label={FX_GROUPS[g]}>{FX_NAMES.filter((n) => FX[n].group === g).map((n) => <option key={n} value={n}>{FX[n].name}</option>)}</optgroup>
))

function Effects({ clip, save }: { clip: Clip; save: (effects: Clip['effects']) => void }) {
  const change = (i: number, next: Partial<Clip['effects'][number]>) => save(clip.effects.map((e, j) => (j === i ? { ...e, ...next } : e)))
  const allowed = (Object.keys(EFFECTS) as EffectName[]).filter((n) => (isSounding(clip) || clip.track === 'caption' ? n.startsWith('fade') : clip.track === 'background' ? /zoom|shake/.test(n) : true))
  return (
    <>
      {clip.effects.map((e, i) => (
        <div key={i} className="effect">
          <b>{EFFECTS[e.name]}</b><button aria-label={`Bỏ ${EFFECTS[e.name]}`} onClick={() => save(clip.effects.filter((_, j) => j !== i))}>Bỏ</button>
          <label>Từ<NumberInput value={e.start} step={0.1} min={0} save={(start) => change(i, { start })} /></label>
          <label>Dài (0: hết khối)<NumberInput value={e.duration} step={0.1} min={0} save={(duration) => change(i, { duration })} /></label>
        </div>
      ))}
      <select value="" onChange={(e) => {
        const name = e.target.value as EffectName
        const length = Math.min(name === 'spin' ? 0.3 : 0.4, clip.duration)
        save([...clip.effects, name === 'fade-out' ? { name, start: clip.duration - length, duration: length } : name === 'spin' ? { name, start: Math.max(0, (clip.duration - length) / 2), duration: length } : { name, start: 0, duration: /slide|fade/.test(name) ? length : name.startsWith('lean') ? Math.min(1.5, clip.duration) : 0 }])
      }}>
        <option value="" disabled>Thêm hiệu ứng</option>
        {allowed.map((n) => <option key={n} value={n}>{EFFECTS[n]}</option>)}
      </select>
    </>
  )
}

function Gestures({ clip, now, save }: { clip: Clip; now: () => number; save: (gestures: GestureUse[]) => void }) {
  const all = clip.gestures ?? []
  const { nameOf, loops } = useGestures()
  const change = (i: number, next: Partial<GestureUse>) => save(all.map((g, j) => (j === i ? { ...g, ...next } : g)))
  return (
    <>
      {all.map((g, i) => (
        <div key={i} className="effect">
          <b>{nameOf(g.id)}</b><button aria-label={`Bỏ ${nameOf(g.id)}`} onClick={() => save(all.filter((_, j) => j !== i))}>Bỏ</button>
          <label>Từ<NumberInput value={g.start} step={0.1} min={0} save={(start) => change(i, { start })} /></label>
          <label>Dài (0: vừa đủ)<NumberInput value={g.duration} step={0.1} min={0} save={(duration) => change(i, { duration })} /></label>
        </div>
      ))}
      <select aria-label="Thêm cử chỉ" value="" onChange={(e) => {
        // Đầu phát đang ở trong khối thì cử chỉ bắt đầu từ đó.
        const head = now()
        const start = head > 0 && head < clip.duration - 0.2 ? Math.round(head * 100) / 100 : 0
        save([...all, { id: e.target.value, start, duration: loops(e.target.value) ? Math.min(2, clip.duration - start) : 0 }])
      }}>
        <option value="" disabled>Thêm cử chỉ</option>
        <GestureOptions />
      </select>
    </>
  )
}

function Nothing({ timeline, overlaps, sounds, onSounds, act, save, player, select, size, dropped, onDropped }: InspectorProps) {
  const tall = size.height > size.width
  const { found, box } = useSoundSearch('video', sounds)
  return (
    <>
      <h2>Chưa chọn khối nào</h2>
      <p className="dim">Bấm một khối ở dưới, hoặc bấm thẳng vào hình trên khung xem để chỉnh.</p>
      {overlaps.length > 0 && <>
        <h2>Cần xem lại</h2>
        {overlaps.slice(0, 20).map((o) => <button key={o.clipIds.join()} className="item" onClick={() => {
          select(o.clipIds[0]!)
          let start = 0
          for (const s of timeline.scenes) { if (s.id === o.sceneId) break; start += Math.max(...s.clips.filter((c) => c.track === 'voice').map(clipEnd), 0) + s.tail }
          player.seek(start)
        }}>{o.message}</button>)}
      </>}
      <h2>Kho âm thanh</h2>
      {box}
      {found.map((s) => (
        <SoundCard key={s.id} sound={s}>
          {!tall && <button onClick={() => save((t) => addClip(t, 'sound', player.time, { ref: s.id, duration: s.seconds, volume: s.seconds > 15 ? 0.2 : 1 }))}>Thêm vào đầu phát</button>}
        </SoundCard>
      ))}
      <NewSound key={dropped ? `${dropped.name}${dropped.lastModified}` : ''} act={act} onSounds={onSounds} dropped={dropped} onDone={onDropped} />
    </>
  )
}

function TextInput({ value, save }: { value: string; save: (v: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  return <textarea rows={3} value={draft ?? value} onChange={(e) => setDraft(e.target.value)} onBlur={() => {
    if (draft !== null && draft !== value) save(draft)
    setDraft(null)
  }} />
}
function Slider({ value, min, max, save }: { value: number; min: number; max: number; save: (v: number) => void }) {
  const [draft, setDraft] = useState<number | null>(null)
  const done = () => {
    if (draft !== null && draft !== value) save(draft)
    setDraft(null)
  }
  return <div className="line slide"><input type="range" min={min} max={max} step={0.05} value={draft ?? value} onChange={(e) => setDraft(Number(e.target.value))} onPointerUp={done} onKeyUp={done} onBlur={done} /><span>{Math.round((draft ?? value) * 100)}%</span></div>
}
