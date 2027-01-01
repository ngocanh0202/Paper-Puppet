import type { CastMember } from './episode.ts'

/** Người thật sự đứng sau một slug: bản hình khác (`of`) thì là người gốc, còn lại là chính họ. */
export const personOf = (cast: CastMember[]) => (slug: string): string => cast.find((c) => c.slug === slug)?.of ?? slug

/** Trong những người này, ai diễn thay `who`: chính họ nếu có mặt, không thì một bản khác của họ. */
export function standIn(cast: CastMember[], actors: { character: string }[]): (who: string) => string | undefined {
  const person = personOf(cast)
  return (who) => (actors.find((a) => a.character === who) ?? actors.find((a) => person(a.character) === who))?.character
}
