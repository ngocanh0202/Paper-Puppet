import { useEffect, useState } from 'react'
import type { ImageAsset } from '../shared/schema.ts'
import type { Act, Data } from './App.tsx'
import { api, media } from './api.ts'

export function StyleTab({ data, act, isDrawing }: { data: Data; act: Act; isDrawing: (id: string) => boolean }) {
  const { candidates, active, meta } = data
  const [chosen, setChosen] = useState<string | null>(null)
  const [zoom, setZoom] = useState<ImageAsset | null>(null)
  useEffect(() => {
    const close = (e: KeyboardEvent) => e.key === 'Escape' && setZoom(null)
    addEventListener('keydown', close)
    return () => removeEventListener('keydown', close)
  }, [])

  if (candidates.length === 0) {
    return (
      <main className="empty">
        <p>Chưa có style nào. Bắt đầu với 5 style mẫu, mỗi style vẽ cùng 3 nhân vật để bạn so.</p>
        <button className="main" onClick={() => act(api.seedStyles)}>Tạo 5 style mẫu</button>
      </main>
    )
  }
  const samples = Object.entries(meta.samples)
  return (
    <main className="page">
      <p className="dim">
        {active ? <>Style đang dùng: <b>{active.name}</b>, phiên bản {active.version}. Đã khóa.</> : 'Chưa chốt style. So từng cột để xem cùng một nhân vật ở các style khác nhau.'}
      </p>
      <table className="styles">
        <thead><tr><th>Style</th>{samples.map(([id, s]) => <th key={id}>{s.name}</th>)}</tr></thead>
        <tbody>
          {candidates.map((style) => (
            <tr key={style.id}>
              <th scope="row">
                <span>{style.name}</span>
                <button disabled={isDrawing(style.id)} onClick={() => act(() => api.generateStyle(style.id))}>
                  {isDrawing(style.id) ? 'Đang vẽ' : Object.keys(style.images).length ? 'Vẽ lại' : 'Vẽ thử'}
                </button>
                <button className="main" disabled={samples.some(([id]) => !style.images[id]?.length)} onClick={() => setChosen(style.name)}>Chọn style này</button>
                {chosen === style.name && <p className="tell">Nhắn Claude Code:<br /><code>chốt style {style.name}</code></p>}
              </th>
              {samples.map(([id, sample]) => {
                const image = style.images[id]?.at(-1)
                return (
                  <td key={id}>
                    {image
                      ? <button className="picture" onClick={() => setZoom(image)}><img src={media(image.cutoutFile ?? image.file)} alt={`${sample.name}, ${style.name}`} /></button>
                      : <div className="picture blank">Chưa vẽ</div>}
                    {image?.warning && <p className="warning">{image.warning}</p>}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {zoom && <button className="zoom" aria-label="Đóng hình" onClick={() => setZoom(null)}><img src={media(zoom.cutoutFile ?? zoom.file)} alt="" /></button>}
    </main>
  )
}
