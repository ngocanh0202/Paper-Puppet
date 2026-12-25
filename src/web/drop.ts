import { useState, type DragEvent } from 'react'

/** Nhận file kéo từ Explorer. `over` để tô viền chỗ thả. */
export function useDrop(accept: (file: File) => boolean, take: (file: File) => void) {
  const [over, setOver] = useState(false)
  const hasFile = (e: DragEvent) => e.dataTransfer.types.includes('Files')
  return {
    over,
    target: {
      onDragOver: (e: DragEvent) => {
        if (!hasFile(e)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
        setOver(true)
      },
      onDragLeave: (e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false) },
      onDrop: (e: DragEvent) => {
        if (!hasFile(e)) return
        e.preventDefault()
        setOver(false)
        const file = [...e.dataTransfer.files].find(accept)
        if (file) take(file)
      },
    },
  }
}
export const isAudio = (f: File) => f.type.startsWith('audio/') || /\.(wav|mp3|m4a|webm|ogg)$/i.test(f.name)
export const isPicture = (f: File) => /^image\/(png|jpeg|webp)$/.test(f.type)
