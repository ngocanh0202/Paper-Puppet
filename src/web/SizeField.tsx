import { useState } from 'react'
import { SIZE_LIMIT } from '../shared/size.ts'

/** Kéo mức nhỏ thì cần đi từng chút, mức lớn thì đi nhanh, nên thanh kéo chia theo lũy thừa. */
const [LOW, HIGH] = [Math.log(SIZE_LIMIT.min), Math.log(SIZE_LIMIT.max)]
const round = (v: number) => Math.round(v * 100) / 100

/** Đặt cỡ thật, xem ngay cạnh bóng một người lớn. `by` trống là app đang đoán. */
export function SizeField({ name, picture, size, by, save }: { name: string; picture: string; size: number; by?: 'owner' | 'agent'; save: (size: number | null) => Promise<unknown> }) {
  const [draft, setDraft] = useState<number | null>(null)
  const now = draft ?? size
  const done = async () => {
    if (draft !== null && draft !== size) await save(draft)
    setDraft(null)
  }
  const scale = 150 / Math.max(1, now)
  return (
    <section className="sized">
      <h2>Cỡ thật của {name}</h2>
      <div className="compare">
        <svg viewBox="0 0 48 100" height={scale} role="img" aria-label="Bóng một người lớn"><circle cx="24" cy="17" r="17" /><path d="M8 38h32l6 62H2z" /></svg>
        <img src={picture} alt={name} style={{ height: scale * now }} />
      </div>
      <div className="line">
        <input type="range" aria-label={`Cỡ của ${name} so với người lớn`} min={LOW} max={HIGH} step={0.01} value={Math.log(now)} onChange={(e) => setDraft(round(Math.exp(Number(e.target.value))))} onPointerUp={done} onKeyUp={done} onBlur={done} />
        <span>Cao bằng {now.toLocaleString('vi')} lần người lớn</span>
        {by && <button onClick={() => save(null)}>Để app tự đoán</button>}
      </div>
      <p className="dim">{by === 'owner' ? 'Bạn đã đặt.' : by === 'agent' ? 'AI đã đặt.' : 'App đang đoán.'} Đổi xong thì bấm Cập nhật ở tab Dựng video để tập phim đổi theo.</p>
    </section>
  )
}
