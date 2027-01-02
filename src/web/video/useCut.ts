import { useCallback, useEffect, useRef, useState } from 'react'
import type { MusicCue, MusicInput } from '../../shared/music.ts'
import type { TimelineView } from '../../shared/timeline.ts'
import type { Act } from '../App.tsx'
import { api } from '../api.ts'
import { useLive } from '../useLive.ts'
import { latestView, saveEdit, type Make } from './edits.ts'

type Loaded = TimelineView | { timeline: null }

/** Timeline đang mở. Giọng, lời hay cảnh đổi thì tự cập nhật; chỗ đã chỉnh tay do server giữ. */
export function useCut(slug: string, act: Act) {
  const kept = useRef<Loaded | null>(null)
  // Bản tải lại mà không có gì mới thì giữ đối tượng cũ, để trang không vẽ lại hàng trăm khối.
  const steady = useCallback((next: Loaded) => (kept.current = latestView(kept.current, next)), [])
  const { value: loaded, put } = useLive(async () => steady(await api.timeline(slug)), 2000, [slug])
  const show = useCallback((next: Loaded) => put(steady(next)), [put, steady])
  const view = loaded?.timeline ? loaded : null

  // Mỗi lúc một thao tác, để thao tác sau luôn tính trên kết quả của thao tác trước.
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const run = useCallback((work: (now: TimelineView) => Promise<TimelineView>) => {
    const next = queue.current.then(async () => {
      const now = kept.current
      if (!now?.timeline) throw new Error('Tập này chưa dựng timeline')
      const done = await work(now)
      show(done)
      return done
    })
    queue.current = next.catch(() => {})
    return next
  }, [show])
  const edit = useCallback((make: Make) => run((now) => saveEdit(make, now.timeline, {
    send: (patches, rev) => api.editTimeline(slug, patches, rev),
    reload: async () => {
      const fresh = await api.timeline(slug)
      if (!fresh.timeline) throw new Error('Tập này chưa dựng timeline')
      show(fresh)
      return fresh.timeline
    },
  })), [slug, run, show])
  const music = useCallback((make: (now: MusicCue[]) => MusicInput[]) => run((now) => api.setMusic(slug, make(now.timeline.music ?? []), now.timeline.rev)), [slug, run])
  const lively = useCallback((on: boolean) => run((now) => api.setLively(slug, on, now.timeline.rev)), [slug, run])
  const undo = useCallback(() => run((now) => api.undoTimeline(slug, now.timeline.rev)), [slug, run])
  const redo = useCallback(() => run((now) => api.redoTimeline(slug, now.timeline.rev)), [slug, run])

  const restore = useCallback((id: string) => run((now) => api.restoreVideo(slug, id, now.timeline.rev)), [slug, run])

  const building = useRef(false)
  const [drafting, setDrafting] = useState(false)
  const build = useCallback(async () => {
    if (building.current) return
    building.current = true
    setDrafting(true)
    try {
      await act(async () => show(await api.buildTimeline(slug)))
    } finally {
      building.current = false
      setDrafting(false)
    }
  }, [slug, act, show])
  const stale = Boolean(view?.stale)
  useEffect(() => { if (stale) void build() }, [stale, view?.timeline.rev])
  return { loaded: loaded !== null, drafting, view, build, edit, music, lively, undo, redo, restore }
}
export type Cut = ReturnType<typeof useCut>
