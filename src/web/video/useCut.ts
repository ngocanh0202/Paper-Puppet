import { useCallback, useEffect, useRef } from 'react'
import type { TimelineView } from '../../shared/timeline.ts'
import type { Act } from '../App.tsx'
import { api } from '../api.ts'
import { useLive } from '../useLive.ts'

/** Timeline đang mở. Giọng, lời hay cảnh đổi thì tự cập nhật; chỗ đã chỉnh tay do server giữ. */
export function useCut(slug: string, act: Act) {
  const { value: view, put, reload } = useLive(() => api.timeline(slug), 2000, [slug])
  const latest = useRef<TimelineView | null>(null)
  latest.current = view?.timeline ? view : null
  const building = useRef(false)
  const build = useCallback(async () => {
    if (building.current) return
    building.current = true
    try {
      await act(async () => put(await api.buildTimeline(slug)))
    } finally {
      building.current = false
    }
  }, [slug, act, put])
  const stale = Boolean(latest.current?.stale)
  useEffect(() => { if (stale) void build() }, [stale])
  return { loaded: view !== null, view: latest.current, latest, build, put, reload }
}
