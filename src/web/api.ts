import type { AssetStatus, Character, FaceBox, StyleCandidate, StyleSet } from '../shared/schema.ts'
import type { Job } from '../server/jobs.ts'

export type { Job }
export interface Meta { samples: Record<string, { name: string }>; expressions: Record<string, { name: string; core: boolean }> }
export interface Doctor { ok: boolean; device: string; vramTotalGb: number; problems: string[] }
export type ReviewTarget = { assetId: string } | { expression: string; index: number }

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

async function call<T>(path: string, body?: object): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  } catch {
    throw new ApiError(0, 'Paper Puppet chưa chạy. Mở lại bằng lệnh: npm start')
  }
  const data = await res.json().catch(() => ({ error: 'Paper Puppet chưa chạy. Mở lại bằng lệnh: npm start' }))
  if (!res.ok) throw new ApiError(res.status, data.error)
  return data
}

const character = (slug: string) => `/api/characters/${encodeURIComponent(slug)}`
export const api = {
  meta: () => call<Meta>('/api/meta'),
  doctor: () => call<Doctor>('/api/doctor'),
  jobs: () => call<Job[]>('/api/jobs'),
  cancelAll: () => call<{ cancelled: number }>('/api/jobs/cancel-all', {}),
  retry: (id: string) => call<Job>(`/api/jobs/${id}/retry`, {}),
  styles: () => call<{ candidates: StyleCandidate[]; active: StyleSet | null }>('/api/styles'),
  seedStyles: () => call<StyleCandidate[]>('/api/styles/seed', {}),
  generateStyle: (id: string, sample?: string) => call<Job[]>(`/api/styles/${id}/generate`, { sample }),
  pickSample: (s: StyleCandidate, sample: string, assetId: string) => call<StyleCandidate>(`/api/styles/${s.id}/pick`, { sample, assetId, rev: s.rev }),
  lockStyle: (id: string) => call<StyleSet>(`/api/styles/${id}/lock`, {}),
  characters: () => call<Character[]>('/api/characters'),
  createCharacter: (name: string, description?: string) => call<Character>('/api/characters', { name, description }),
  options: (slug: string, note?: string) => call<Job[]>(`${character(slug)}/options`, { note }),
  chooseBase: (c: Character, assetId: string) => call<Character>(`${character(c.slug)}/base`, { assetId, rev: c.rev }),
  setFaceBox: (c: Character, box: FaceBox) => call<Character>(`${character(c.slug)}/face-box`, { box, rev: c.rev }),
  express: (slug: string, name: string, note?: string) => call<Job[]>(`${character(slug)}/expressions/${name}`, { note }),
  review: (c: Character, target: ReviewTarget, status: AssetStatus, note?: string) =>
    call<Character>(`${character(c.slug)}/review`, { target, status, note, rev: c.rev }),
}
export const media = (file: string) => `/media/${file}`
