import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { boundsOf, placeOf } from '../../shared/draw.ts'
import { isPlaced } from '../../shared/fx.ts'
import { layoutTimes, type Clip, type Place, type Timeline } from '../../shared/timeline.ts'
import { findClip, placeClip, type Make } from './edits.ts'
import type { Player } from './player.ts'

type Mode = 'move' | 'scale' | 'rotate'
interface Drag { id: string; mode: Mode; x: number; y: number; place: Place; make: Make | null }
const within = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v))

/** Lớp trong suốt nằm trên khung xem: bấm để chọn hình, kéo để dời, kéo góc để phóng, kéo núm trên để xoay. */
export function Stage({ timeline, player, selected, select, preview, save, width, height }: {
  timeline: Timeline; player: Player; selected: string | null; select: (id: string | null) => void
  preview: (make: Make | null) => void; save: (make: Make) => void; width: number; height: number
}) {
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<Drag | null>(null)
  const size = { images: player.images, width, height }
  const tall = height > width
  /** Các hình đang hiện, hình ở trên cùng đứng cuối. */
  const shown = () => {
    const times = layoutTimes(timeline)
    const i = Math.max(0, times.findLastIndex((x) => x.start <= player.time + 1e-6))
    const scene = timeline.scenes[i]
    const t = player.time - (times[i]?.start ?? 0)
    const clips = (scene?.clips ?? []).filter((c) => (c.track === 'actor' || c.track === 'prop' || (c.track === 'fx' && c.id === selected && isPlaced(c.ref))) && t >= c.start - 1e-6 && t < c.start + c.duration)
    return { scene, clips: clips.sort((a, b) => layer(a) - layer(b)) }
  }
  const [, redraw] = useState('')
  useEffect(() => {
    const look = () => redraw(shown().clips.map((c) => c.id).join())
    look()
    return player.onTick(look)
  }, [player, timeline])

  const { scene, clips } = shown()
  const clip = clips.find((c) => c.id === selected)
  const point = (e: PointerEvent) => new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse())
  const down = (e: PointerEvent) => {
    if (e.button !== 0 || !scene) return
    const { x, y } = point(e)
    const mode = (e.target as SVGElement).dataset.mode as Mode | undefined
    const hit = mode ? clip : clips.findLast((c) => {
      const b = boundsOf(c, scene, size)
      return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h
    })
    select(hit?.id ?? null)
    if (!hit) return
    player.pause()
    svg.current!.setPointerCapture(e.pointerId)
    drag.current = { id: hit.id, mode: mode ?? 'move', x, y, place: placeOf(hit, scene, size), make: null }
  }
  const move = (e: PointerEvent) => {
    const d = drag.current
    if (!d) return
    const { x, y } = point(e)
    if (!d.make && Math.hypot(x - d.x, y - d.y) < width / 300) return
    const { place, id } = d
    const foot = { x: place.x * width, y: place.y * height }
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
  const box = clip && scene && boundsOf(clip, scene, size)
  const place = clip && scene && placeOf(clip, scene, size)
  const knob = Math.max(width, height) / 90
  return (
    <svg ref={svg} viewBox={`0 0 ${width} ${height}`} onPointerDown={down} onPointerMove={move} onPointerUp={up}
      onPointerCancel={() => { drag.current = null; preview(null) }}>
      {box && place && findClip(timeline, clip.id) && (
        <g transform={`rotate(${place.rotate} ${place.x * width} ${place.y * height})`}>
          <rect x={box.x} y={box.y} width={box.w} height={box.h} />
          <line x1={box.x + box.w / 2} x2={box.x + box.w / 2} y1={box.y} y2={box.y - knob * 2.5} />
          <circle data-mode="rotate" cx={box.x + box.w / 2} cy={box.y - knob * 2.5} r={knob}><title>Xoay</title></circle>
          <circle data-mode="scale" cx={box.x + box.w} cy={box.y} r={knob}><title>Phóng to, thu nhỏ</title></circle>
        </g>
      )}
    </svg>
  )
}
/** Hiệu ứng bao quanh nhân vật, nên bấm trúng nhân vật thì chọn nhân vật. */
const layer = (c: Clip) => (c.track === 'fx' ? -Infinity : c.layer ?? (c.track === 'actor' ? 20 : 10))
