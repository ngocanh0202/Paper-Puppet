import { useState } from 'react'
import { inShell, pickFolder, tellShell } from '../shell.ts'

/** Hỏi lưu vào đâu trước khi xuất. Luôn điền sẵn thư mục mặc định; `save` nhận undefined khi giữ nguyên. */
export function SaveTo({ usual, what, save, close }: { usual: string; what: string; save: (folder?: string) => Promise<unknown>; close: () => void }) {
  const [folder, setFolder] = useState(usual)
  const [busy, setBusy] = useState(false)
  const change = async () => { const picked = await pickFolder(folder); if (picked) setFolder(picked) }
  return (
    <form className="saveto" onSubmit={async (e) => {
      e.preventDefault()
      setBusy(true)
      await save(folder.trim() === usual ? undefined : folder.trim())
      setBusy(false)
    }}>
      <label>Lưu {what} vào thư mục<input required value={folder} readOnly={inShell} title={folder} onChange={(e) => setFolder(e.target.value)} /></label>
      {inShell && <button type="button" onClick={change}>Đổi thư mục</button>}
      {folder !== usual && <button type="button" onClick={() => setFolder(usual)}>Về thư mục mặc định</button>}
      <button className="main" disabled={busy}>{busy ? 'Đang chuẩn bị' : 'Xuất'}</button>
      <button type="button" onClick={close}>Thôi</button>
    </form>
  )
}

/** File vừa lưu nằm ở đâu, kèm nút mở thư mục khi chạy trong app. */
export function SavedAt({ path }: { path: string }) {
  return <small className="dim saved">Đã lưu: {path} {inShell && <button type="button" onClick={() => tellShell({ type: 'open', path: path.replace(/[\\/][^\\/]*$/, '') })}>Mở thư mục</button>}</small>
}
