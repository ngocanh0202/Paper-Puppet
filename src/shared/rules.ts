import { z } from 'zod'

/** Luật được đọc lúc làm phần nào. */
export const RULE_ABOUT = { loi: 'Lời thoại, cốt truyện', canh: 'Chia cảnh', hinh: 'Hình và video', giong: 'Giọng đọc', bia: 'Ảnh bìa, đăng video' } as const
export type RuleAbout = keyof typeof RULE_ABOUT
export const RuleAboutSchema = z.enum(Object.keys(RULE_ABOUT) as [RuleAbout, ...RuleAbout[]])
/** Điều chủ kênh không muốn gặp lại, rút ra từ lời chê ở một tập. `from` là tập và giây của lời chê. */
export const ChannelRuleSchema = z.object({ id: z.string(), text: z.string(), about: RuleAboutSchema, from: z.object({ slug: z.string(), title: z.string(), at: z.number() }).optional() })
export type ChannelRule = z.infer<typeof ChannelRuleSchema>
export const MAX_RULES = 40
export const MAX_RULE = 200
