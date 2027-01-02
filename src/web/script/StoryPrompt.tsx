import { useEffect, useState } from 'react'
import { Loading } from '../Loading.tsx'
import type { Episode } from '../../shared/episode.ts'
import { api } from '../api.ts'

/** Soạn sẵn lời nhờ ChatGPT, Gemini... tìm truyện và viết kịch bản, để chủ kênh chép đi. */
export function StoryPrompt({ episode }: { episode?: Episode }) {
  const [topic, setTopic] = useState(episode ? [episode.title, episode.topic].filter((x, i, all) => x && all.indexOf(x) === i).join(': ') : '')
  const [wish, setWish] = useState('')
  const [rewrite, setRewrite] = useState(false)
  const [made, setMade] = useState<{ prompt: string; hasLines: boolean } | null>(null)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    let late = false
    setCopied(false)
    if (!topic.trim()) { setMade(null); return }
    const timer = setTimeout(() => api.storyPrompt({ topic, wish, episode: episode?.slug, rewrite }).then(
      (m) => { if (!late) { setMade(m); setError('') } }, (e: Error) => { if (!late) setError(e.message) }), 250)
    return () => { late = true; clearTimeout(timer) }
  }, [topic, wish, rewrite, episode?.slug])
  return (
    <section className="panel storyprompt" aria-label="Nhờ AI khác viết kịch bản">
      <h3>Nhờ ChatGPT, Gemini hoặc AI khác</h3>
      <p className="dim">App soạn sẵn lời nhờ tìm tư liệu, viết lời thoại và chế cho vui, theo hồ sơ kênh của bạn. Chép rồi dán vào AI đó, nhớ bật tìm kiếm trên mạng.</p>
      <label>Truyện nào<input value={topic} placeholder="Sự tích Hồ Gươm" onChange={(e) => setTopic(e.target.value)} /></label>
      <label>Muốn thêm gì, không bắt buộc<textarea rows={2} value={wish} placeholder="Lính Quèn đứng phe địch, đi do thám. Cà khịa ông tướng nhiều vào." onChange={(e) => setWish(e.target.value)} /></label>
      {(made?.hasLines || rewrite) && <label className="check"><input type="checkbox" checked={rewrite} onChange={(e) => setRewrite(e.target.checked)} /> Kèm lời thoại đang có, nhờ viết lại cho hay hơn</label>}
      {error && <p className="warning">{error}</p>}
      {!made && !error && topic.trim() && <Loading small text="Đang soạn lời nhờ" />}
      {made && topic.trim() && (
        <>
          <div className="line"><button className="main" onClick={async () => { await navigator.clipboard.writeText(made.prompt); setCopied(true); setTimeout(() => setCopied(false), 2000) }}>{copied ? 'Đã chép' : 'Chép prompt'}</button></div>
          <label>Nội dung sẽ chép<textarea readOnly rows={8} value={made.prompt} /></label>
          <p className="dim">Có câu trả lời thì dán cho AI đang nối với app (Claude Code, Codex...) và nhắn: <code>đưa kịch bản này vào Paper Puppet</code>. AI sẽ kiểm tra lại nguồn trước khi đưa vào.</p>
        </>
      )}
    </section>
  )
}
