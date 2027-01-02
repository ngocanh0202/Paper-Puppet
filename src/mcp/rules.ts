import type { Profile } from '../shared/episode.ts'
import type { RuleAbout } from '../shared/rules.ts'

/** Luật của kênh cho bước này. Đọc luật trục trặc thì vẫn trả kết quả chính. */
export const rulesFor = async (get: (path: string) => Promise<any>, about: RuleAbout): Promise<string[]> =>
  get('/api/profile').then((p: Profile) => (p.rules ?? []).filter((r) => r.about === about).map((r) => r.text), () => [])
