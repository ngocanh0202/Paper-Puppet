import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Loading } from '../Loading.tsx'
import { FRAME } from '../../shared/timeline.ts'
import { minutes } from '../script/common.tsx'
import { useHush } from '../sound.ts'
import { Player, type PlayerInput } from './player.ts'

const typing = (target: EventTarget | null) => target instanceof HTMLElement && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)

/** Bắt phím của tab, trừ lúc đang gõ chữ. */
export function useKeys(handle: (e: KeyboardEvent) => boolean | void): void {
  const latest = useRef(handle)
  latest.current = handle
  useEffect(() => {
    const listen = (e: KeyboardEvent) => {
      if (!typing(e.target) && latest.current(e)) e.preventDefault()
    }
    addEventListener('keydown', listen)
    return () => removeEventListener('keydown', listen)
  }, [])
}

export function usePlayer(input: PlayerInput | null) {
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null)
  const [player, setPlayer] = useState<Player | null>(null)
  const [playing, setPlaying] = useState(false)
  /** Cảnh đang xem còn hình chưa nạp xong. */
  const [partial, setPartial] = useState(false)
  useEffect(() => {
    if (!canvas) return
    const made = new Player(canvas)
    made.onTick((_, on) => { setPlaying(on); setPartial(made.partial) })
    setPlayer(made)
    return () => { made.close(); setPlayer(null) }
  }, [canvas])
  useEffect(() => { if (player && input) player.load(input) }, [player, input])
  useHush(() => { if (player?.playing) player.pause() })
  useKeys((e) => {
    if (!player) return
    if (e.key === ' ') {
      if (player.playing) player.pause()
      else player.play()
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      player.seek(player.time + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : FRAME))
    } else return
    return true
  })
  return { player, playing, partial, setCanvas }
}

/** Khung xem. `children` nằm đè lên hình, dùng cho tay nắm kéo thả. */
export function Preview({ player, playing, partial, setCanvas, ready, tall, children }: ReturnType<typeof usePlayer> & { ready: boolean; tall: boolean; children?: ReactNode }) {
  return (
    <div className="preview">
      <div className={tall ? 'screen tall' : 'screen'}>
        <canvas ref={setCanvas} />
        {children}
        {!ready ? <div className="veil"><Loading text="Đang chuẩn bị hình và tiếng" /></div> : partial && !playing && <div className="veil corner"><Loading small text="Đang tải hình của cảnh" /></div>}
      </div>
      <div className="line">
        <button className="main" onClick={(e) => { e.currentTarget.blur(); playing ? player?.pause() : player?.play() }}>{playing ? 'Dừng' : 'Phát'}</button>
        <Clock player={player} />
        <small className="dim">Phím cách: phát, dừng. ← →: một khung. Shift + ← →: một giây</small>
      </div>
    </div>
  )
}

function Clock({ player }: { player: Player | null }) {
  const text = useRef<HTMLElement>(null)
  useEffect(() => player?.onTick((t) => {
    if (text.current) text.current.textContent = `${minutes(Math.floor(t))}.${Math.floor((t % 1) * 10)} / ${minutes(player.seconds)}`
  }), [player])
  return <b ref={text} className="clock" />
}
