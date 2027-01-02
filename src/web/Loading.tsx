import { useEffect, useState, type ImgHTMLAttributes } from 'react'

/** Chờ quá chừng này thì nói thêm một câu, để không ai tưởng app bị treo. */
const LONG_WAIT = 10_000

/** Báo đang tải. Để nguyên thì chiếm cả chỗ trống của trang; `small` là một dòng nằm trong khung khác. */
export function Loading({ text, small }: { text: string; small?: boolean }) {
  const [late, setLate] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), LONG_WAIT)
    return () => clearTimeout(timer)
  }, [])
  return (
    <div className={small ? 'loading small' : 'loading'} role="status">
      <svg viewBox="0 0 48 72" aria-hidden="true">
        <path className="string" d="M24 0V16" />
        <g className="limbs"><path d="M17 36 6 50M31 36 42 50M20 52 16 70M28 52 32 70" /></g>
        <circle cx="24" cy="23" r="8" /><path d="M16 33H32L34 54H14Z" />
      </svg>
      <p>{text}{late && <small>Lâu hơn mọi khi, bạn chờ thêm chút nhé</small>}</p>
    </div>
  )
}

/** Hình do server vẽ lúc cần nên có khi vài giây mới có. Khung chứa phải có `position: relative`. */
export function SlowImage({ src, onError, ...rest }: ImgHTMLAttributes<HTMLImageElement> & { src: string }) {
  const [settled, setSettled] = useState(false)
  return (
    <>
      <img {...rest} src={src} onLoad={() => setSettled(true)} onError={(e) => { setSettled(true); onError?.(e) }} />
      {!settled && <span className="drawing" aria-hidden="true" />}
    </>
  )
}
