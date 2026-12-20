import type { Band, Card, RelatedResponse } from './types'

export class ApiError extends Error {
  constructor(readonly status: number) {
    super(`Request failed: ${status}`)
  }
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url)
  if (!res.ok) throw new ApiError(res.status)
  return res.json() as Promise<T>
}

export const api = {
  random: (band: Band) => getJson<Card>(`/api/random?band=${band}`),
  word: (slug: string) => getJson<Card>(`/api/word/${encodeURIComponent(slug)}`),
  today: () => getJson<Card>('/api/today'),
  related: (slug: string) => getJson<RelatedResponse>(`/api/word/${encodeURIComponent(slug)}/related`),
}
