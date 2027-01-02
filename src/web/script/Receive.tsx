import { useRef, useState } from 'react'
import { Loading } from '../Loading.tsx'
import type { ReceivePlan, TransferView } from '../../shared/transfer.ts'
import type { Act, Data } from '../App.tsx'
import { api } from '../api.ts'
import { useDrop } from '../drop.ts'
import { UseStyle } from '../StyleTab.tsx'
import { weight, type LiveTransfer } from './Share.tsx'
import './share.css'

const isPackage = (f: File) => /\.paperpuppet$/i.test(f.name)

/** Nhận trọn một tập từ máy khác: xem trước rồi mới ghi. */
export function Receive({ live: { value, put }, act, data, onOpen }: { live: LiveTransfer; act: Act; data: Data; onOpen: (slug: string) => void }) {
  const [link, setLink] = useState('')
  const [sending, setSending] = useState(false)
  const pick = useRef<HTMLInputElement>(null)
  const run = (work: () => Promise<TransferView>) => act(async () => put(await work()))
  const send = async (file: File) => {
    setSending(true)
    await run(() => api.uploadEpisode(file))
    setSending(false)
  }
  const drop = useDrop(isPackage, (f) => void send(f))
  if (!value) return <Loading small text="Đang mở phần nhận tập" />
  const { incoming } = value
  const state = incoming?.state

  if (state === 'done' && incoming?.result) {
    const { slug, title, notes, style } = incoming.result
    const finish = () => void run(api.discardEpisode)
    return (
      <section className="panel transfer" aria-label="Đã nhận tập" aria-live="polite">
        <h3>Đã nhận “{title}”</h3>
        {notes.map((n) => <p key={n} className="warning">{n}</p>)}
        {style && data.active?.version !== style.version && <Restyle key={style.version} {...{ style, data, act }} />}
        <div className="line"><button className="main" onClick={() => { finish(); onOpen(slug) }}>Mở tập</button><button onClick={finish}>Nhận tập khác</button></div>
      </section>
    )
  }
  if (incoming && state !== 'failed') {
    const { plan, progress } = incoming
    return (
      <section className="panel transfer" aria-label="Tập đang nhận" aria-live="polite">
        {plan ? <Plan plan={plan} /> : <h3>{state === 'checking' ? 'Đang kiểm tra gói' : 'Đang tải tập về'}</h3>}
        {!plan && (progress ? <><p>{progress}%</p><progress max={100} value={progress} aria-label="Đang tải" /></> : <progress aria-label="Đang làm" />)}
        {incoming.error && <p className="warning" role="alert">{incoming.error}</p>}
        {state === 'receiving' ? <><p>Đang ghi vào kho. Đừng tắt app.</p><progress aria-label="Đang ghi" /></>
          : <div className="line">{state === 'ready' && <button className="main" onClick={() => run(api.receiveEpisode)}>Nhận tập này</button>}<button onClick={() => run(api.discardEpisode)}>{state === 'ready' ? 'Không nhận' : 'Dừng'}</button></div>}
      </section>
    )
  }
  return (
    <section className={`panel transfer ${drop.over ? 'over' : ''}`} aria-label="Nhận tập phim" {...drop.target}>
      <h3>Nhận tập phim từ máy khác</h3>
      <p className="dim">Tập vào kho thành một tập mới. Những gì bạn đang có không bị đổi.</p>
      {incoming?.error && <p className="warning" role="alert">{incoming.error}</p>}
      <form className="line" onSubmit={(e) => { e.preventDefault(); void run(() => api.fetchEpisode(link)) }}>
        <label>Dán link máy gửi đưa<input required value={link} placeholder="http://192.168.1.5:4320/t/…" onChange={(e) => setLink(e.target.value)} /></label>
        <button className="main">Xem trước</button>
      </form>
      <div className="line">
        <button disabled={sending} onClick={() => pick.current?.click()}>{sending ? 'Đang đọc file' : 'Chọn file .paperpuppet'}</button>
        <span className="dim">hoặc kéo file thả vào đây</span>
        <input ref={pick} type="file" accept=".paperpuppet" hidden onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void send(file) }} />
      </div>
    </section>
  )
}

function Plan({ plan: { title, bytes, counts, reused, renamed, notes } }: { plan: ReceivePlan }) {
  const parts = ([['nhân vật', counts.characters], ['nền', counts.backgrounds], ['đạo cụ', counts.props], ['âm thanh', counts.sounds], ['video đã xuất', counts.renders]] as const).filter(([, n]) => n)
  return (
    <>
      <h3>{title} <small className="dim">{weight(bytes)}</small></h3>
      {!!parts.length && <p>{parts.map(([name, n]) => `${n} ${name}`).join(', ')}</p>}
      {!!reused.length && <p><b>Kho đã có sẵn, dùng lại:</b> {reused.join(', ')}</p>}
      {!!renamed.length && <p><b>Cùng tên nhưng khác với kho của bạn, nên thêm thành bản mới:</b> {renamed.map((r) => r.name).join(', ')}</p>}
      {notes.map((n) => <p key={n} className="warning">{n}</p>)}
    </>
  )
}

function Restyle({ style, data, act }: { style: { version: number; name: string }; data: Data; act: Act }) {
  const [asked, setAsked] = useState(false)
  return (
    <div className="tool">
      <p>Tập này vẽ theo style <b>{style.name}</b>, {data.active ? `còn kênh ở máy này đang dùng ${data.active.name}` : 'còn kênh ở máy này chưa chốt style'}. Muốn vẽ thêm cho đồng nét thì đổi style của kênh.</p>
      {asked ? <UseStyle version={style.version} rev={data.channelRev} act={act} close={() => setAsked(false)} /> : <button onClick={() => setAsked(true)}>Dùng style này cho kênh</button>}
    </div>
  )
}
