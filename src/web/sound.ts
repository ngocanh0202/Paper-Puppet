import { useEffect, useRef } from 'react'

const HUSH = 'pup-hush'

/** Dừng mọi tiếng đang phát và nhả micro, lúc cửa sổ ẩn xuống khay. */
export function hush(): void {
  dispatchEvent(new Event(HUSH))
  for (const media of document.querySelectorAll<HTMLMediaElement>('audio, video')) media.pause()
}

export function useHush(stop: () => void): void {
  const latest = useRef(stop)
  latest.current = stop
  useEffect(() => {
    const listen = () => latest.current()
    addEventListener(HUSH, listen)
    return () => removeEventListener(HUSH, listen)
  }, [])
}
