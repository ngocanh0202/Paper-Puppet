import { InvalidError } from './errors.ts'

export function slugify(name: string): string {
  const slug = name
    .replace(/[đĐ]/g, 'd')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  if (!slug) throw new InvalidError('Tên không hợp lệ: cần có ít nhất một chữ hoặc số')
  return slug
}

export function uniqueSlug(name: string, taken: string[]): string {
  const base = slugify(name)
  let slug = base
  for (let n = 2; taken.includes(slug); n++) slug = `${base}-${n}`
  return slug
}
