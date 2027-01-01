import { useState } from 'react'
import { NARRATOR, type EpisodeDetail } from '../../shared/episode.ts'
import { api } from '../api.ts'
import type { Run } from './common.tsx'

/** Bản hình khác của một người: tay không, mặc giáp... Vẫn chung tên, lời và giọng. */
export function Looks({ detail: { episode, script }, run }: { detail: EpisodeDetail; run: Run }) {
  const [of, setOf] = useState('')
  const [known, setKnown] = useState('')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  if (!script) return null
  const { cast, beats } = script
  const nameOf = (slug: string) => cast.find((c) => c.slug === slug)?.name ?? slug
  const people = cast.filter((c) => c.slug !== NARRATOR && !c.of)
  const silent = people.filter((c) => c.slug !== of && c.slug !== script.host && !cast.some((x) => x.of === c.slug) && !beats.some((b) => b.lines.some((l) => l.speaker === c.slug)))
  const old = silent.find((c) => c.slug === known)
  const add = async () => {
    const version = old ? { slug: old.slug, name: old.name, of } : { name, of, ...(description.trim() && { description: description.trim() }) }
    if (!(await run((d) => api.addCast(d.episode.slug, [version])))) return
    setKnown('')
    setName('')
    setDescription('')
  }
  const versions = cast.filter((c) => c.of)
  return (
    <section className="needs looks" aria-label="Bản hình khác">
      <h3>Một người, nhiều bản hình</h3>
      <p className="dim">Dùng khi một người đổi hình ở vài cảnh, như Thạch Sanh tay không hay mặc giáp. Lời và giọng vẫn là của người gốc. Thêm xong thì chọn bản đó ở ô Nhân vật của cảnh.</p>
      {versions.length > 0 && <ul>{versions.map((c) => (
        <li key={c.slug}><b>{c.name}</b>, bản khác của {nameOf(c.of!)} <button onClick={() => run(() => api.addCast(episode.slug, [{ slug: c.slug, name: c.name, of: null }]))}>Tách thành người riêng</button></li>
      ))}</ul>}
      <div className="line">
        <select aria-label="Người gốc" value={of} onChange={(e) => setOf(e.target.value)}><option value="">Chọn người gốc</option>{people.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}</select>
        {silent.length > 0 && <select aria-label="Bản nào" value={old?.slug ?? ''} onChange={(e) => setKnown(e.target.value)}><option value="">Bản mới</option>{silent.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}</select>}
        {!old && <input aria-label="Tên bản mới" placeholder="Tên bản, ví dụ Thạch Sanh Tay Không" value={name} onChange={(e) => setName(e.target.value)} />}
        {!old && <input aria-label="Ngoại hình" placeholder="Ngoại hình, tiếng Anh" value={description} onChange={(e) => setDescription(e.target.value)} />}
        <button disabled={!of || (!old && !name.trim())} onClick={add}>Thêm bản</button>
      </div>
    </section>
  )
}
