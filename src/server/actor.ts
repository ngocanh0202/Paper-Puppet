import type { FastifyRequest } from 'fastify'

function words(value: unknown): string {
  try {
    return decodeURIComponent(String(value ?? '')).trim()
  } catch {
    return ''
  }
}

/** Lời chủ kênh đã nói, do agent chép lại khi làm thay. */
export const ownerSaid = (headers: Record<string, unknown>) => words(headers['x-paper-puppet-owner-said'])
/** Lời chủ kênh cho phép agent sửa video đã dựng. Vẫn là agent sửa, không phải làm thay chủ kênh. */
export const askedFor = (headers: Record<string, unknown>) => words(headers['x-paper-puppet-asked'])

export const isAgent = (req: FastifyRequest) => req.headers['x-paper-puppet-actor'] === 'agent'
