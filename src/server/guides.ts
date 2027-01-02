import { readFile } from 'node:fs/promises'
import { NotFoundError } from './errors.ts'

const DRAW = '`doctor` là check_comfyui, `jobs` là list_jobs, `cancel` là cancel_jobs, `retry` là retry_job, `share` là share_results. `style list|seed|add|generate|lock` là list_styles, seed_styles, add_style, generate_style, lock_style. `char list|show|create|options|face-box|express` là list_characters, get_character, create_character, draw_options, set_face_box, draw_expressions. `style paper` là seed_paper_style, `paper parts` là list_paper_parts, `char paper` là draw_paper_character, `paper item` là draw_paper_item, `ep fill` là draw_missing; các công cụ này trả hình về ngay, và preview_paper cho xem thử mà không lưu. `--file` là tham số recipe, `--from` là from.'
const EPISODE = '`ep profile` là get_channel_profile, `ep list|show|read` là list_episodes, get_episode, read_episode, `ep new` là create_episode, `ep research` là add_research, `ep fact` là correct_fact, `ep stage` là propose_stagings, `ep board` là propose_scenes, `ep needs` là get_drawing_needs, `ep fill` là draw_missing, `ep short` là propose_short, `ep review` là propose_story_review, `ep done` là finish_story_point. Nội dung ghi ra file JSON thì truyền thẳng vào tham số của công cụ.'

/** Hướng dẫn làm việc cho agent, để agent chỉ có MCP cũng làm được như agent mở mã nguồn. */
const GUIDES: Record<string, { skill: string; commands: string }> = {
  style: { skill: 'paper-puppet-characters', commands: DRAW },
  script: { skill: 'paper-puppet-script', commands: EPISODE },
  dialogue: { skill: 'paper-puppet-dialogue', commands: EPISODE },
  interaction: { skill: 'paper-puppet-interaction', commands: EPISODE },
  director: { skill: 'paper-puppet-director', commands: EPISODE },
  voice: { skill: 'paper-puppet-voice', commands: EPISODE },
  video: { skill: 'paper-puppet-video', commands: EPISODE },
  continuity: { skill: 'paper-puppet-continuity', commands: EPISODE },
  publish: { skill: 'paper-puppet-publish', commands: EPISODE },
  auto: { skill: 'paper-puppet-auto', commands: EPISODE },
}

export async function guide(name: string): Promise<{ guide: string }> {
  const found = GUIDES[name]
  if (!found) throw new NotFoundError(`Không có hướng dẫn "${name}". Có: ${Object.keys(GUIDES).join(', ')}`)
  const text = await readFile(new URL(`../../.claude/skills/${found.skill}/SKILL.md`, import.meta.url), 'utf8')
  return { guide: `Bạn đang dùng MCP, nên chỗ nào bên dưới ghi lệnh \`pup\` thì gọi công cụ tương ứng: ${found.commands}\n\n${text.replace(/^---[\s\S]*?---\s*/, '')}` }
}
