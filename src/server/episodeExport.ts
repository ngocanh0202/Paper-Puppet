import type { Scene, ScriptView } from '../shared/episode.ts'
import { EXPRESSIONS } from './prompts.ts'
import type { Services } from './services.ts'

const escape = (text: string) => text.replace(/[\\`*_[\]<>]/g, '\\$&').replace(/\s+/g, ' ').trim()
const link = (url: string) => new URL(url).href.replace(/\(/g, '%28').replace(/\)/g, '%29')
const clock = (seconds: number) => `${Math.floor(Math.round(seconds) / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}`

/** Bản để đọc một mạch từ đầu tới cuối, kèm nguồn để đối chiếu. */
export async function episodeMarkdown({ episodes, research, script, board }: Pick<Services, 'episodes' | 'research' | 'script' | 'board'>, slug: string): Promise<string> {
  const [episode, { sources, facts, angles }, s, b] = await Promise.all([episodes.get(slug), research.get(slug), script.get(slug), board.get(slug)])
  const out = [`# ${escape(episode.title)}`, `Chủ đề: ${escape(episode.topic)}`]
  if (s) out.push(`Ước tính ${clock(s.seconds)}${s.tooShort ? ', đang ngắn (dưới 10 phút)' : ''}.`)
  const role = angles.find((a) => a.id === s?.angleId)?.role
  if (s?.host && role) out.push(`${nameOf(s, s.host)} trong tập này: ${escape(role)}`)
  if (s?.host) out.push(`Lời kể chiếm ${Math.round(s.narrated * 100)}% thời lượng.`)
  const voices = s?.cast.filter((c) => c.manner) ?? []
  if (voices.length) out.push('## Cách nói', voices.map(({ name, manner: m }) => `- **${escape(name)}**: ${escape(m!.address)}; ${escape(m!.habit)}${m!.hides ? `; đang giấu: ${escape(m!.hides)}` : ''}`).join('\n'))
  for (const [i, beat] of (s?.beats ?? []).entries()) {
    const state = beat.stale ? 'đã cũ' : beat.approved ? 'đã duyệt' : 'chưa duyệt'
    out.push(`## ${i + 1}. ${escape(beat.idea)} (${state})`)
    for (const l of beat.lines.filter((x) => x.text.trim())) out.push(`**${nameOf(s!, l.speaker)}:** ${escape(l.text)}${l.invented ? ' (hư cấu)' : ''}`)
    const scenes = b.beats[i]?.current?.scenes
    if (scenes) out.push(scenes.map((x, n) => `- Cảnh ${n + 1}: ${describe(x, s!)}`).join('\n'))
    if (beat.factIds.length) out.push(`Dựa trên: ${beat.factIds.join(', ')}`)
  }
  if (facts.length) {
    out.push('## Sự kiện', facts.map((f) =>
      `- **${f.id}**: ${escape(f.text)}${f.disputed ? ' (còn tranh cãi)' : ''} Nguồn: ${f.citations.map((c) => `${c.sourceId}, "${escape(c.quote)}"`).join('; ')}`).join('\n'))
  }
  if (sources.length) out.push('## Nguồn', sources.map((x) => `- **${x.id}**: [${escape(x.title)}](${link(x.url)})`).join('\n'))
  return out.join('\n\n') + '\n'
}

const nameOf = ({ cast }: ScriptView, slug: string) => escape(cast.find((c) => c.slug === slug)?.name ?? slug)

function describe({ background, props, actors, motion, cuts }: Scene, script: ScriptView): string {
  const people = actors.map((a) => `${nameOf(script, a.character)} (${EXPRESSIONS[a.expression]?.name ?? a.expression})${a.action ? `, ${escape(a.action)}` : ''}`)
  return [escape(background), ...people, ...props.map(escape), ...(motion ? [escape(motion)] : []), ...(cuts?.length ? [`cắt khung ${cuts.length} lần`] : [])].join('; ')
}
