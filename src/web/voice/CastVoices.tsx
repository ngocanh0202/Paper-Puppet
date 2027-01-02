import { NARRATOR, type EpisodeDetail } from '../../shared/episode.ts'
import { isOmni, voiceLabel, voiceOf, voicesInUse, wantsVoice, type TtsView, type TtsVoice, type VoiceView } from '../../shared/voice.ts'
import type { Act } from '../App.tsx'
import { api } from '../api.ts'
import { useKept } from '../useKept.ts'
import { Sample } from './VoicePower.tsx'

/** Tên giọng OmniVoice đã nằm trong phần mô tả. */
export const voiceOption = ({ name, description }: TtsVoice) => (isOmni(name) ? `${name.slice(name.indexOf(':') + 1)} (${description})` : `${name}${description && ` (${description})`}`)

/** Mỗi người nói một giọng AI. Ai chưa chọn thì theo người dẫn chuyện, rồi tới giọng chung của kênh. */
export function CastVoices({ detail, voice, tts, act, put, reloadTts }: {
  detail: EpisodeDetail; voice: VoiceView; tts: TtsView; act: Act; put: (v: VoiceView) => void; reloadTts: () => Promise<unknown>
}) {
  const { slug } = detail.episode
  const [open, setOpen] = useKept(`${slug}/castVoices`, () => false)
  const lines = voice.lines.filter((l) => l.text.trim())
  const speakers = [...new Set(lines.map((l) => l.speaker))]
  const nameOf = (who: string) => (who === NARRATOR ? 'Người dẫn chuyện' : detail.script?.cast.find((c) => c.slug === who)?.name ?? who)
  const chosen = speakers.filter((who) => voice.voices[who]).length
  const unsaved = Object.fromEntries(Object.entries(voicesInUse(lines)).filter(([who]) => !voice.voices[who]))
  const count = Object.keys(unsaved).length
  return (
    <details className="cast-voices" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Giọng từng vai <span className="dim">{chosen}/{speakers.length} vai đã chọn giọng riêng</span></summary>
      {count > 0 && <p className="dim">{count} vai đã có tiếng nhưng app chưa nhớ giọng. <button onClick={() => void act(async () => put(await api.castVoices(slug, unsaved, voice.rev)))}>Nhớ giọng đang dùng</button></p>}
      <ul>
        {speakers.map((who) => {
          const own = voice.voices[who]
          const using = voiceOf(voice.voices, who)
          const mine = lines.filter((l) => l.speaker === who)
          const other = own ? mine.filter((l) => l.takes.length && wantsVoice(l, own)).length : 0
          return (
            <li key={who}>
              <b>{nameOf(who)}</b>
              <small className="dim">{mine.length} câu</small>
              <select aria-label={`Giọng của ${nameOf(who)}`} value={own ?? ''} onChange={(e) => void act(async () => put(await api.castVoices(slug, { [who]: e.target.value || null }, voice.rev)))}>
                <option value="">{who === NARRATOR ? 'Theo giọng chung của kênh' : 'Theo người dẫn chuyện'}</option>
                {own && !tts.voices.some((v) => v.name === own) && <option value={own}>{voiceLabel(own)} {isOmni(own) ? '(đã xóa khỏi kho)' : tts.online ? '(không có trong VieNeu)' : ''}</option>}
                {tts.voices.map((v) => <option key={v.name} value={v.name}>{voiceOption(v)}</option>)}
              </select>
              <Sample voice={using ?? ''} act={act} />
              {other > 0 && <button disabled={tts.waiting > 0} onClick={() => void act(() => api.speakAs(slug, who)).then(reloadTts)}>Đọc lại {other} câu bằng giọng này</button>}
            </li>
          )
        })}
      </ul>
    </details>
  )
}
