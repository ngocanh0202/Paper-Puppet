import type { FastifyRequest } from 'fastify'

/** Lời chủ kênh đã nói, do agent chép lại khi làm thay. */
export function ownerSaid(headers: Record<string, unknown>): string {
  try {
    return decodeURIComponent(String(headers['x-paper-puppet-owner-said'] ?? '')).trim()
  } catch {
    return ''
  }
}

export const isAgent = (req: FastifyRequest) => req.headers['x-paper-puppet-actor'] === 'agent'
