import { useState } from 'react'
import { Loading } from '../Loading.tsx'
import type { Episode } from '../../shared/episode.ts'
import { NGROK_MONTHLY, type ShareWay, type TransferView, type TunnelKind } from '../../shared/transfer.ts'
import type { Act } from '../App.tsx'
import { api } from '../api.ts'
import { inShell, pickFolder } from '../shell.ts'
import { useLive } from '../useLive.ts'
import { SavedAt } from '../video/SaveTo.tsx'
import './share.css'

export interface LiveTransfer { value: TransferView | null; put: (value: TransferView) => void }
export const weight = (bytes: number) => (bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} GB` : `${Math.max(1, Math.round(bytes / 1024 ** 2)).toLocaleString('vi-VN')} MB`)

const WAYS: Record<ShareWay, [name: string, about: string]> = {
  lan: ['Máy cùng wifi', 'Nhanh nhất, dữ liệu không ra khỏi mạng nhà.'],
  cloudflare: ['Máy ở nơi khác, qua Cloudflare', 'Không cần tài khoản.'],
  ngrok: ['Máy ở nơi khác, qua ngrok', 'Cần tài khoản ngrok. Bản miễn phí gửi được 1 GB mỗi tháng. Windows Security có thể chặn ngrok.'],
  file: ['Lưu ra file', 'Tự gửi qua USB, Drive, Zalo. Hai máy không cần cùng mở.'],
}

/** Gửi trọn tập đang mở sang máy khác. */
export function Share({ episode, live, act }: { episode: Pick<Episode, 'slug' | 'title'>; live: LiveTransfer; act: Act }) {
  const { value, put } = live
  const [way, setWay] = useState<ShareWay>('lan')
  const [renders, setRenders] = useState(true)
  const [folder, setFolder] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  const { value: size } = useLive(() => api.weigh(episode.slug), 10_000, [episode.slug])
  if (!value) return <Loading small text="Đang mở phần chia sẻ" />
  const { share, tools } = value
  const run = (work: () => Promise<TransferView>) => act(async () => put(await work()))
  if (share && ['packing', 'opening', 'on'].includes(share.state)) return <Running {...{ share, run }} />

  const total = size && size.bytes + (renders ? size.renders.bytes : 0)
  const tool = way === 'cloudflare' || way === 'ngrok' ? tools[way] : null
  const missing = tool && !tool.ready
  const start = async () => {
    setStarting(true)
    await run(() => (way === 'file' ? api.exportEpisode(episode.slug, renders, folder ?? undefined) : api.share(episode.slug, way, renders)))
    setStarting(false)
  }
  return (
    <section className="panel transfer" aria-label="Chia sẻ tập">
      <h3>Chia sẻ tập “{episode.title}” <small className="dim">{total !== null ? weight(total) : 'đang tính dung lượng'}</small></h3>
      <p className="dim">Gửi trọn tập: lời, cảnh, hình, giọng, nhạc, timeline. Cài đặt, hồ sơ kênh và các tập khác không đi theo.</p>
      {share?.state === 'failed' && <p className="warning" role="alert">{share.error}</p>}
      {share?.state === 'saved' && share.file && <SavedAt path={share.file} />}
      {!!size?.renders.count && <label className="check"><input type="checkbox" checked={renders} onChange={(e) => setRenders(e.target.checked)} /> Kèm video đã xuất ({size.renders.count} bản, {weight(size.renders.bytes)})</label>}
      <fieldset className="ways">
        <legend>Gửi bằng cách nào</legend>
        {(Object.keys(WAYS) as ShareWay[]).map((w) => (
          <label key={w} className="check"><input type="radio" name="way" checked={way === w} onChange={() => setWay(w)} /> <span>{WAYS[w][0]}<small className="dim">{WAYS[w][1]}</small></span></label>
        ))}
      </fieldset>
      {tool && <p className="dim">Ai có link đều tải được tập này, và {way === 'ngrok' ? 'ngrok' : 'Cloudflare'} đọc được dữ liệu đi qua. Xong việc thì bấm Dừng.</p>}
      {missing && <Tool kind={way as TunnelKind} tool={tool} run={run} />}
      {way === 'ngrok' && <Token has={Boolean(tool!.token)} run={run} />}
      {way === 'ngrok' && total !== null && total > NGROK_MONTHLY / 2 && <p className="warning">Tập này nặng {weight(total)}, dễ vượt mức 1 GB mỗi tháng của ngrok miễn phí. Nên dùng Cloudflare hoặc lưu ra file.</p>}
      {way === 'file' && (
        <div className="line">
          <label>Lưu vào thư mục<input value={folder ?? value.folder} readOnly={inShell} title={folder ?? value.folder} onChange={(e) => setFolder(e.target.value)} /></label>
          {inShell && <button type="button" onClick={async () => { const picked = await pickFolder(folder ?? value.folder); if (picked) setFolder(picked) }}>Đổi thư mục</button>}
        </div>
      )}
      <button className="main" disabled={starting || Boolean(missing)} onClick={start}>{way === 'file' ? 'Lưu ra file' : 'Bắt đầu chia sẻ'}</button>
    </section>
  )
}

type Run = (work: () => Promise<TransferView>) => Promise<boolean>
function Running({ share, run }: { share: NonNullable<TransferView['share']>; run: Run }) {
  const [copied, setCopied] = useState('')
  const [first, ...others] = share.links
  const copy = async (link: string) => { await navigator.clipboard.writeText(link); setCopied(link); setTimeout(() => setCopied(''), 2000) }
  const row = (link: string) => <div key={link} className="line link"><code>{link}</code><button onClick={() => copy(link)}>{copied === link ? 'Đã chép' : 'Chép link'}</button></div>
  return (
    <section className="panel transfer" aria-label="Đang chia sẻ" aria-live="polite">
      <h3>{share.state === 'on' ? 'Đang chia sẻ' : share.way === 'file' ? 'Đang lưu' : 'Đang chuẩn bị'} “{share.title}” {share.bytes !== undefined && <small className="dim">{weight(share.bytes)}</small>}</h3>
      {share.state === 'packing' && <p>Đang gói tập. Tập nhiều video thì mất vài phút.</p>}
      {share.state === 'opening' && <p>Đang mở đường gửi.</p>}
      {share.state === 'on' && first && (
        <>
          <p>Chép link này cho bên kia. Họ mở Paper Puppet, bấm <b>Nhận tập phim</b> rồi dán vào. Giữ app mở tới khi bên kia tải xong.</p>
          {row(first)}
          {!!others.length && <details><summary>Bên kia không mở được? Thử địa chỉ khác của máy này</summary>{others.map(row)}</details>}
          {share.note && <p className="dim">{share.note}</p>}
          <p>Đã tải xong {share.done} lượt{share.progress !== null && `, đang tải ${share.progress}%`}</p>
          {share.progress !== null && <progress max={100} value={share.progress} aria-label="Bên kia đang tải" />}
        </>
      )}
      <button onClick={() => run(api.stopSharing)}>{share.state === 'on' ? 'Dừng chia sẻ' : 'Thôi'}</button>
    </section>
  )
}

function Tool({ kind, tool, run }: { kind: TunnelKind; tool: TransferView['tools'][TunnelKind]; run: Run }) {
  return (
    <div className="tool">
      {tool.error && <p className="warning" role="alert">{tool.error}</p>}
      {tool.downloading !== null
        ? <><p>Đang tải {tool.name}, {tool.downloading}%</p><progress max={100} value={tool.downloading} aria-label={`Đang tải ${tool.name}`} /></>
        : <><p>Máy này chưa có {tool.name}. App tải được từ {tool.from}, khoảng {tool.megabytes} MB, và kiểm tra trước khi dùng.</p><button onClick={() => run(() => api.installTunnel(kind))}>Đồng ý, tải {tool.name}</button></>}
    </div>
  )
}

function Token({ has, run }: { has: boolean; run: Run }) {
  const [token, setToken] = useState('')
  if (has) return <div className="line"><span>Đã lưu authtoken, mã hóa trên máy này.</span><button onClick={() => run(() => api.ngrokToken(null))}>Xóa</button></div>
  return (
    <form className="line" onSubmit={async (e) => { e.preventDefault(); if (await run(() => api.ngrokToken(token))) setToken('') }}>
      <label>Authtoken của ngrok, chép ở dashboard.ngrok.com<input type="password" autoComplete="off" required value={token} onChange={(e) => setToken(e.target.value)} /></label>
      <button>Lưu</button>
    </form>
  )
}
