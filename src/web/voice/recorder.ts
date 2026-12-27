import { useCallback, useEffect, useRef, useState } from 'react'
import { useHush } from '../sound.ts'

/** Server cũng chặn ở 60 giây; dừng sớm để không thu công cốc. */
const MAX_MS = 59_000

export interface Recorder {
  state: 'idle' | 'recording' | 'denied'
  /** Độ to đang nghe được, 0-1. */
  level: number
  start(): Promise<void>
  stop(): Promise<Blob>
}

/** Thu bằng micro của trình duyệt. Micro được giữ mở giữa các câu và tắt khi rời trang. */
export function useRecorder(onLimit?: () => void): Recorder {
  const [state, setState] = useState<Recorder['state']>('idle')
  const [level, setLevel] = useState(0)
  const mic = useRef<{ stream: MediaStream; context: AudioContext; analyser: AnalyserNode } | null>(null)
  const active = useRef<{ recorder: MediaRecorder; parts: Blob[]; timer: number; meter: number } | null>(null)
  const gone = useRef(false)
  /** Cửa sổ đã ẩn: thu xong câu này thì nhả micro. */
  const away = useRef(false)
  const limit = useRef(onLimit)
  limit.current = onLimit

  const release = () => {
    mic.current?.stream.getTracks().forEach((t) => t.stop())
    void mic.current?.context.close()
    mic.current = null
  }
  useEffect(() => {
    gone.current = false
    return () => {
      gone.current = true
      if (active.current) {
        clearTimeout(active.current.timer)
        clearInterval(active.current.meter)
        active.current = null
      }
      release()
    }
  }, [])

  useHush(() => {
    away.current = true
    // Đang thu dở thì kết thúc như khi hết giờ, để câu đó vẫn được lưu.
    if (active.current) limit.current?.()
    else release()
  })

  const start = useCallback(async () => {
    if (active.current) return
    away.current = false
    // Micro bị rút ra thì xin lại.
    if (mic.current?.stream.getTracks().some((t) => t.readyState === 'ended')) release()
    if (!mic.current) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: false } })
        const context = new AudioContext()
        const analyser = context.createAnalyser()
        context.createMediaStreamSource(stream).connect(analyser)
        mic.current = { stream, context, analyser }
      } catch {
        setState('denied')
        return
      }
      if (gone.current || away.current) return release()
    }
    const { stream, analyser } = mic.current
    const recorder = new MediaRecorder(stream)
    const parts: Blob[] = []
    recorder.ondataavailable = (e) => parts.push(e.data)
    const wave = new Float32Array(analyser.fftSize)
    const meter = window.setInterval(() => {
      analyser.getFloatTimeDomainData(wave)
      setLevel(Math.min(1, wave.reduce((m, v) => Math.max(m, Math.abs(v)), 0)))
    }, 80)
    active.current = { recorder, parts, meter, timer: window.setTimeout(() => limit.current?.(), MAX_MS) }
    recorder.start()
    setState('recording')
  }, [])

  const stop = useCallback(async () => {
    const now = active.current
    if (!now) return new Blob()
    active.current = null
    clearTimeout(now.timer)
    clearInterval(now.meter)
    if (now.recorder.state !== 'inactive') {
      await new Promise((resolve) => {
        now.recorder.onstop = resolve
        now.recorder.stop()
      })
    }
    if (away.current) release()
    setLevel(0)
    setState('idle')
    return new Blob(now.parts, { type: now.recorder.mimeType })
  }, [])
  return { state, level, start, stop }
}
