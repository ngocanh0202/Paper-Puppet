import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { WHOLE, cameraAt, viewOf, type View } from '../../shared/camera.ts'
import { boundsOf, placeOf } from '../../shared/draw.ts'
import { isPlaced } from '../../shared/fx.ts'
import { layoutTimes, type Clip, type Place, type Timeline } from '../../shared/timeline.ts'
import { findClip, placeClip, setClip, type Make } from './edits.ts'
import type { Player } from './player.ts'

type Mode = 'move' | 'scale' | 'rotate'
interface Drag { id: string; mode: Mode; lens?: 'start' | 'end'; x: number; y: number; foot: { x: number; y: number }; place: Place; make: Make | null }
const within = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v))

/** Lớp trong suốt nằm trên khung xem: bấm để chọn hình, kéo để dời, kéo góc để phóng, kéo núm trên để xoay. */
export function Stage({ timeline, player, selected, select, preview, save, width, height }: {
  timeline: Timeline; player: Player; selected: string | null; select: (id: string | null) => void
  preview: (make: Make | null) => void; save: (make: Make) => void; width: number; height: number
}) {
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<Drag | null>(null)
  const size = { images: player.images, faces: player.faces, width, height }
  const tall = height > width
  /** Các hình đang hiện, hình ở trên cùng đứng cuối. */
  const shown = () => {
    const times = layoutTimes(timeline)
    const i = Math.max(0, times.findLastIndex((x) => x.start <= player.time + 1e-6))
    const scene = timeline.scenes[i]
    const t = player.time - (times[i]?.start ?? 0)
    const clips = (scene?.clips ?? []).filter((c) => (c.track === 'actor' || c.track === 'prop' || (c.track === 'fx' && c.id === selected && isPlaced(c.ref))) && t >= c.start - 1e-6 && t < c.start + c.duration)
    return { scene, t, clips: clips.sort((a, b) => layer(a) - layer(b)) }
  }
  const [, redraw] = useState('')
  useEffect(() => {
    const look = () => {
      const { clips, scene, t } = shown()
      // Camera hay người đang di chuyển thì khung chọn phải đi theo.
      redraw(`${clips.map((c) => c.id).join()} ${selected ? t : ''} ${JSON.stringify(scene && cameraAt(scene, size, t))}`)
    }
    look()
    return player.onTick(look)
  }, [player, timeline, selected])

  const { scene, clips, t } = shown()
  const camera = scene?.clips.find((c) => c.id === selected && c.track === 'camera')
  useEffect(() => {
    player.showWhole(camera && scene!.id)
    return () => player.showWhole()
  }, [player, camera && scene?.id])
  /** Khung nhìn đang vẽ. Mọi thứ trong nhóm này dùng tọa độ của cảnh. */
  const view = !scene || (camera && !player.playing) ? WHOLE : cameraAt(scene, size, t)
  const world = useRef<SVGGElement>(null)
  const lenses = camera && !player.playing ? lensesOf(camera, viewOf(camera, scene!, size, camera.start), viewOf(camera, scene!, size, camera.start + camera.duration), tall) : []
  const clip = clips.find((c) => c.id === selected)
  /** Camera có thể đuổi theo chính hình đang kéo, nên cả lần kéo dùng góc nhìn lúc đặt tay xuống. */
  const grip = useRef<DOMMatrix | null>(null)
  const point = (e: PointerEvent) => new DOMPoint(e.clientX, e.clientY).matrixTransform(grip.current!)
  const down = (e: PointerEvent) => {
    if (e.button !== 0 || !scene) return
    grip.current = world.current!.getScreenCTM()!.inverse()
    const { x, y } = point(e)
    const mode = (e.target as SVGElement).dataset.mode as Mode | undefined
    const lens = lenses.find((l) => l.end === (e.target as SVGElement).dataset.lens)
    if (camera && lens) {
      svg.current!.setPointerCapture(e.pointerId)
      drag.current = { id: camera.id, mode: mode ?? 'move', lens: lens.end, x, y, foot: { x: 0, y: 0 }, place: { x: lens.view.x, y: lens.view.y, scale: lens.view.zoom, rotate: 0, flip: false }, make: null }
      return
    }
    const hit = mode ? clip : clips.findLast((c) => {
      const b = boundsOf(c, scene, size, t)
      return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h
    })
    select(hit?.id ?? null)
    if (!hit) return
    player.pause()
    const b = boundsOf(hit, scene, size, t)
    svg.current!.setPointerCapture(e.pointerId)
    drag.current = { id: hit.id, mode: mode ?? 'move', x, y, foot: { x: b.x + b.w / 2, y: b.y + b.h }, place: placeOf(hit, scene, size), make: null }
  }
  const move = (e: PointerEvent) => {
    const d = drag.current
    if (!d) return
    const { x, y } = point(e)
    if (!d.make && Math.hypot(x - d.x, y - d.y) < width / 300) return
    const { place, id } = d
    if (d.lens) {
      const [cx, cy] = [place.x * width, place.y * height]
      const zoom = d.mode === 'scale' ? within((place.scale * Math.hypot(d.x - cx, d.y - cy)) / Math.max(1, Math.hypot(x - cx, y - cy)), 1, 6) : place.scale
      const [mx, my] = [0.5 / zoom, 0.5 / zoom]
      const to = { x: within(place.x + (d.mode === 'move' ? (x - d.x) / width : 0), Math.min(mx, 0.5), Math.max(1 - mx, 0.5)), y: within(place.y + (d.mode === 'move' ? (y - d.y) / height : 0), my, 1 - my), scale: zoom }
      d.make = d.lens === 'end' ? (t) => setClip(t, id, { to }) : (t) => placeClip(t, id, to, tall, { ...place, ...to })
      return preview(d.make)
    }
    const { foot } = d
    const angle = (px: number, py: number) => (Math.atan2(px - foot.x, foot.y - py) * 180) / Math.PI
    const change: Partial<Place> = d.mode === 'move' ? { x: within(place.x + (x - d.x) / width, -1, 2), y: within(place.y + (y - d.y) / height, -1, 2) }
      : d.mode === 'scale' ? { scale: within((place.scale * Math.hypot(x - foot.x, y - foot.y)) / Math.max(1, Math.hypot(d.x - foot.x, d.y - foot.y)), 0.02, 4) }
        : { rotate: ((place.rotate + angle(x, y) - angle(d.x, d.y) + 540) % 360) - 180 }
    d.make = (t) => placeClip(t, id, change, tall, place)
    preview(d.make)
  }
  const up = () => {
    const make = drag.current?.make
    drag.current = null
    if (make) save(make)
  }
  const box = clip && scene && boundsOf(clip, scene, size, t)
  const place = clip && scene && placeOf(clip, scene, size)
  const knob = Math.max(width, height) / 90 / view.zoom
  return (
    <svg ref={svg} viewBox={`0 0 ${width} ${height}`} onPointerDown={down} onPointerMove={move} onPointerUp={up}
      onPointerCancel={() => { drag.current = null; preview(null) }}>
      <g ref={world} transform={`translate(${width / 2} ${height / 2}) scale(${view.zoom}) translate(${-view.x * width} ${-view.y * height})`}>
      {lenses.map(({ end, view: v, name }) => {
        const [w, h] = [width / v.zoom, height / v.zoom]
        const [left, top] = [v.x * width - w / 2, v.y * height - h / 2]
        return (
          <g key={end}>
            <rect className={`lens ${end}`} data-lens={end} x={left} y={top} width={w} height={h} />
            <text x={left + knob} y={top + knob * 2.6} fontSize={knob * 2}>{name}</text>
            <circle data-lens={end} data-mode="scale" cx={left + w} cy={top} r={knob}><title>Phóng gần, lùi xa</title></circle>
          </g>
        )
      })}
      {box && place && findClip(timeline, clip.id) && (
        <g transform={`rotate(${place.rotate} ${box.x + box.w / 2} ${box.y + box.h})`}>
          <rect x={box.x} y={box.y} width={box.w} height={box.h} />
          <line x1={box.x + box.w / 2} x2={box.x + box.w / 2} y1={box.y} y2={box.y - knob * 2.5} />
          <circle data-mode="rotate" cx={box.x + box.w / 2} cy={box.y - knob * 2.5} r={knob}><title>Xoay</title></circle>
          <circle data-mode="scale" cx={box.x + box.w} cy={box.y} r={knob}><title>Phóng to, thu nhỏ</title></circle>
        </g>
      )}
      </g>
    </svg>
  )
}
interface Lens { end: 'start' | 'end'; view: View; name: string }
/** Khung đầu, và khung cuối nếu camera có di chuyển. Chạy theo người, hoặc khung dọc, thì chỉ chỉnh được khung đầu. */
function lensesOf({ shot, to }: Clip, start: View, end: View, tall: boolean): Lens[] {
  const moves = !tall && (Boolean(to) || (shot !== undefined && shot.move !== 'yen' && shot.move !== 'theo'))
  return [{ end: 'start', view: start, name: moves ? 'Lúc đầu' : 'Khung hình' }, ...(moves ? [{ end: 'end' as const, view: end, name: 'Lúc cuối' }] : [])]
}
/** Hiệu ứng bao quanh nhân vật, nên bấm trúng nhân vật thì chọn nhân vật. */
const layer = (c: Clip) => (c.track === 'fx' ? -Infinity : c.layer ?? (c.track === 'actor' ? 20 : 10))
