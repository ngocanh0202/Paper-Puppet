export const SIZE = { width: 832, height: 1216 }

export const SAMPLES: Record<string, { name: string; description: string }> = {
  'nguoi-dan-chuyen': {
    name: 'Người dẫn chuyện',
    description: 'a witty young Vietnamese court historian, black scholar hat with two side flaps, teal robe, holding a rolled paper scroll',
  },
  'hoang-thao': {
    name: 'Hoằng Tháo',
    description: 'an arrogant young 10th century Chinese naval commander, dark iron helmet with a red tassel, crimson robe with a black belt, chin raised',
  },
  'linh-nam-han': {
    name: 'Lính Nam Hán',
    description: 'a scrawny nervous 10th century foot soldier, straw conical hat, olive tunic, holding a wooden spear',
  },
}
/** Nhân vật mẫu làm hình tham chiếu cho mọi nhân vật mới của style. */
export const REFERENCE_SAMPLE = 'nguoi-dan-chuyen'

export const SEED_STYLES = [
  { id: 'net-tho', name: 'Nét bút lông thô', prompt: '2D cartoon, thick wobbly hand-inked black outlines, flat muted colors, big head and small body, dot eyes, deadpan webcomic humor' },
  { id: 'giay-cat', name: 'Giấy cắt', prompt: '2D paper cut-out puppet, layered construction paper shapes, thin dark edges, visible paper grain, simple geometric body' },
  { id: 'dong-ho', name: 'Tranh dân gian', prompt: '2D cartoon inspired by Vietnamese Dong Ho folk woodblock prints, bold carved black lines, flat earthy red, ochre and indigo colors' },
  { id: 'mem-tron', name: 'Tròn mềm', prompt: '2D cartoon, clean uniform medium outlines, rounded bean-shaped body, bright flat colors, tiny limbs, large expressive eyebrows' },
  { id: 'phac-chi', name: 'Phác bút chì', prompt: '2D cartoon, loose sketchy charcoal pencil outlines, limited palette of cream, grey and one red accent, long lanky body' },
]

/** `core`: bộ tối thiểu nhân vật nào cũng cần; các biểu cảm khác chỉ vẽ khi storyboard cần. */
export const EXPRESSIONS: Record<string, { name: string; prompt: string; core: boolean }> = {
  'tinh-bo': { name: 'Tỉnh bơ', prompt: 'deadpan and unimpressed', core: true },
  'venh-vao': { name: 'Vênh váo', prompt: 'smug, one eyebrow raised', core: true },
  so: { name: 'Sợ', prompt: 'terrified, eyebrows up, sweat drop', core: true },
  tuc: { name: 'Tức', prompt: 'furious, eyebrows down', core: true },
  vui: { name: 'Vui', prompt: 'cheerful, big smile', core: false },
  buon: { name: 'Buồn', prompt: 'sad, drooping eyebrows, watery eyes', core: false },
  'ngac-nhien': { name: 'Ngạc nhiên', prompt: 'surprised, eyes wide, eyebrows raised high', core: false },
  'nghi-ngo': { name: 'Nghi ngờ', prompt: 'suspicious, squinting, one eyebrow lowered', core: false },
}

const REFERENCE_PROMPT =
  'Draw a new character in exactly the same drawing style, line weight, colors and body proportions as the reference image. Do not copy the reference character. '
const FRAMING =
  'Full body, single character, standing, three-quarter view facing right, arms slightly away from body, neutral expression, mouth closed, centered with margin on all sides, flat solid pure magenta #FF00FF background, no shadow, no ground, no text.'

export const ITEM_SIZE = { background: { width: 1344, height: 768 }, prop: { width: 832, height: 832 } }
const ITEM_FRAMING = {
  background: 'Wide empty scenery, eye level, open space in the lower middle, no people, no animals, no text, fills the whole frame.',
  prop: 'One single object, whole object visible, centered with margin on all sides, no people, no text, no shadow, no ground, flat solid pure magenta #FF00FF background.',
}

const withNote = (prompt: string, note?: string) => (note?.trim() ? `${prompt} ${note.trim()}` : prompt)

export function characterPrompt(style: string, description: string, hasRefs: boolean, note?: string): string {
  return withNote(`${hasRefs ? REFERENCE_PROMPT : ''}${style}. ${description}. ${FRAMING}`, note)
}

export function itemPrompt(kind: 'background' | 'prop', style: string, description: string, note?: string): string {
  return withNote(`Use exactly the same drawing style, line weight and colors as the reference image. Do not draw the reference character. ${style}. ${description}. ${ITEM_FRAMING[kind]}`, note)
}

export function expressionPrompt(expression: string, mouth: 'closed' | 'open', note?: string): string {
  const feeling = EXPRESSIONS[expression]!.prompt
  const lips = mouth === 'closed' ? 'mouth closed' : 'mouth wide open as if talking'
  return withNote(
    `Change only the facial expression to ${feeling}, ${lips}. Keep the same character, pose, clothes, line style, framing and magenta background.`,
    note,
  )
}
