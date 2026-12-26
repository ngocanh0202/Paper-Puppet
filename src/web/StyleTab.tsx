import { useEffect, useState } from 'react'
import { pickedImage, type ImageAsset } from '../shared/schema.ts'
import type { Act, Data } from './App.tsx'
import { api, media } from './api.ts'
import { useArrivals } from './useArrivals.ts'

export function StyleTab({ data, act, isDrawing }: { data: Data; act: Act; isDrawing: (id: string) => boolean }) {
  const { candidates, active, meta } = data
  const [making, setMaking] = useState(false)
  const paper = async () => {
    setMaking(true)
    await act(api.paperStyle)
    setMaking(false)
  }
  const [chosen, setChosen] = useState<string | null>(null)
  const arrived = useArrivals(candidates.flatMap((s) => Object.values(s.images).flat().map((i) => i.id)))
  const [zoom, setZoom] = useState<ImageAsset | null>(null)
  useEffect(() => {
    const close = (e: KeyboardEvent) => e.key === 'Escape' && setZoom(null)
    addEventListener('keydown', close)
    return () => removeEventListener('keydown', close)
  }, [])

  if (candidates.length === 0) {
    return (
      <main className="empty">
        <p>Chưa có style nào. Style giấy xếp lớp có hình ngay, app tự lắp từ bộ khung có sẵn.<br />Hoặc tạo 5 style mẫu rồi vẽ bằng ComfyUI. Style nào cũng vẽ cùng 3 nhân vật để bạn so.</p>
        <button className="main" disabled={making} onClick={paper}>{making ? 'Đang vẽ' : 'Tạo style giấy xếp lớp'}</button>{' '}
        <button onClick={() => act(api.seedStyles)}>Tạo 5 style mẫu</button>
      </main>
    )
  }
  const samples = Object.entries(meta.samples)
  return (
    <main className="page scroll">
      <p className="dim">
        {active ? <>Style đang dùng: <b>{active.name}</b>, phiên bản {active.version}. Đã khóa.</> : 'Chưa chốt style. So từng cột để xem cùng một nhân vật ở các style khác nhau.'}
      </p>
      {!candidates.some((s) => s.id === 'giay-xep-lop') && <p><button disabled={making} onClick={paper}>{making ? 'Đang vẽ' : 'Thêm style giấy xếp lớp'}</button> <span className="dim">Có hình ngay, không cần ComfyUI.</span></p>}
      {candidates.every((s) => s.id === 'giay-xep-lop') && <p><button onClick={() => act(api.seedStyles)}>Thêm 5 style mẫu</button> <span className="dim">Vẽ bằng ComfyUI. Chốt một style ở đây rồi thì đổi được cả tập từ bản nháp sang style đó.</span></p>}
      <table className="styles">
        <thead><tr><th>Style</th>{samples.map(([id, s]) => <th key={id}>{s.name}</th>)}</tr></thead>
        <tbody>
          {candidates.map((style) => (
            <tr key={style.id}>
              <th scope="row">
                <span>{style.name}</span>
                <button disabled={isDrawing(style.id)} onClick={() => act(() => api.generateStyle(style.id))}>
                  {isDrawing(style.id) ? 'Đang vẽ' : Object.keys(style.images).length ? 'Vẽ lại cả 3' : 'Vẽ thử'}
                </button>
                {chosen === style.id
                  ? <div className="confirm">
                      <p>Chốt rồi không sửa được. Nhân vật tạo sau sẽ vẽ theo style này.{active && ' Tập đã có hình thì giữ nguyên; muốn đổi thì vào Kịch bản, Cảnh, Cần vẽ.'}</p>
                      <button className="main" onClick={async () => (await act(() => api.lockStyle(style.id))) && setChosen(null)}>Chốt</button>
                      <button onClick={() => setChosen(null)}>Chưa</button>
                    </div>
                  : <button className="main" disabled={samples.some(([id]) => !pickedImage(style, id)?.cutoutFile)} onClick={() => setChosen(style.id)}>Chọn style này</button>}
              </th>
              {samples.map(([id, sample]) => {
                const image = pickedImage(style, id)
                const rounds = style.images[id] ?? []
                return (
                  <td key={id}>
                    {image
                      ? <button key={image.id} className={`picture ${arrived(image.id)}`} onClick={() => setZoom(image)}><img src={media(image.cutoutFile ?? image.file)} alt={`${sample.name}, ${style.name}`} /></button>
                      : <div className="picture blank">Chưa vẽ</div>}
                    {image?.warning && <p className="warning">{image.warning}</p>}
                    {image && (
                      <div className="rounds">
                        {rounds.length > 1 && rounds.map((r, i) => (
                          <button key={r.id} aria-pressed={r.id === image.id} disabled={!r.cutoutFile} title={r.warning ?? `Dùng hình lượt ${i + 1}`}
                            onClick={() => act(() => api.pickSample(style, id, r.id))}><img src={media(r.cutoutFile ?? r.file)} alt={`Lượt ${i + 1}`} /></button>
                        ))}
                        <button disabled={isDrawing(style.id)} onClick={() => act(() => api.generateStyle(style.id, id))}>Vẽ lại hình này</button>
                      </div>
                    )}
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
