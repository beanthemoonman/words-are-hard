import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { vi } from 'vitest'
import { AppRoutes } from '../App'
import type { Card, RelatedLink } from '../types'

export function makeCard(overrides: Partial<Card> & Pick<Card, 'slug'>): Card {
  const { slug, ...rest } = overrides
  return {
    slug,
    lemma: slug,
    pos: 'noun',
    ipa: null,
    band: 2,
    bandLabel: 'rare',
    score: 30,
    definition: `Definition of ${slug}.`,
    example: null,
    etymology: null,
    related: [],
    source: `https://en.wiktionary.org/wiki/${slug}`,
    dataBuild: '2026-12-01.f1c7a0',
    ...rest,
  }
}

export const lacuna = makeCard({
  slug: 'lacuna',
  lemma: 'lacuna',
  pos: 'noun',
  ipa: '/ləˈkjuːnə/',
  band: 2,
  bandLabel: 'rare',
  score: 32,
  definition: 'A gap or missing part, especially in a text or an argument.',
  decoys: ['Noisy and difficult to control.', 'To bask in the sun.', 'A soft whispering sound.'],
  example: 'The diary has a lacuna covering the whole summer.',
  etymology: "From Latin lacuna, 'hollow, pool'.",
  related: [
    { slug: 'gap', kind: 'broader' },
    { slug: 'hiatus', kind: 'synonym' },
  ],
})

export const gap = makeCard({
  slug: 'gap',
  lemma: 'gap',
  band: 1,
  bandLabel: 'uncommon',
  score: 16,
  definition: 'An opening or unfilled space between things.',
})

export const hiatus = makeCard({
  slug: 'hiatus',
  lemma: 'hiatus',
  band: 1,
  bandLabel: 'uncommon',
  score: 18,
  definition: 'A pause or gap in a sequence or activity.',
  example: 'There was a brief hiatus in the conversation.',
})

export const sedulous = makeCard({
  slug: 'sedulous',
  lemma: 'sedulous',
  pos: 'adjective',
  band: 2,
  bandLabel: 'rare',
  score: 45,
  definition: 'Showing steady, careful attention and effort.',
  related: [{ slug: 'perspicacious', kind: 'synonym' }],
})

export const susurrus = makeCard({
  slug: 'susurrus',
  lemma: 'susurrus',
  band: 3,
  bandLabel: 'obscure',
  score: 71,
  definition: 'A soft whispering or rustling sound.',
  example: 'The susurrus of wind through dry grass.',
})

export const quotidian = makeCard({
  slug: 'quotidian',
  lemma: 'quotidian',
  pos: 'adjective',
  band: 1,
  bandLabel: 'uncommon',
  score: 22,
  definition: 'Ordinary; part of everyday life.',
  example: 'The quotidian business of answering email.',
  related: [{ slug: 'gap', kind: 'synonym' }],
})

export const defaultWords: Record<string, Card> = {
  lacuna,
  gap,
  hiatus,
  sedulous,
  susurrus,
  quotidian,
}

export function makeResponse(body: unknown, ok = true, status = ok ? 200 : 500): Response {
  return {
    ok,
    status,
    json: async () => body,
  } as unknown as Response
}

export function mockApi(handler: (url: URL) => Response | Promise<Response>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    return handler(new URL(raw, 'http://localhost'))
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

interface BackendOptions {
  words?: Record<string, Card>
  random?: (band: number) => Card | Card[]
  today?: Card
  related?: Record<string, RelatedLink[]>
  failToday?: boolean
  failRelated?: boolean
}

export function mockBackend(options: BackendOptions = {}) {
  const words = options.words ?? defaultWords
  const counters: Record<number, number> = {}
  return mockApi((url) => {
    if (url.pathname === '/api/random') {
      const band = Number(url.searchParams.get('band'))
      if (options.random) {
        const value = options.random(band)
        if (Array.isArray(value)) {
          const index = counters[band] ?? 0
          counters[band] = index + 1
          const chosen = value[index] ?? value[value.length - 1]
          if (!chosen) return makeResponse({ error: 'no word' }, false, 404)
          return makeResponse(chosen)
        }
        return makeResponse(value)
      }
      const matching = Object.values(words).filter((c) => c.band === band)
      if (matching.length === 0) return makeResponse({ error: 'no word' }, false, 404)
      return makeResponse(matching[0])
    }
    if (url.pathname === '/api/today') {
      if (options.failToday) return makeResponse({ error: 'down' }, false, 500)
      return makeResponse(options.today ?? quotidian)
    }
    const relatedMatch = url.pathname.match(/^\/api\/word\/([^/]+)\/related$/)
    if (relatedMatch) {
      if (options.failRelated) return makeResponse({ error: 'down' }, false, 500)
      const slug = decodeURIComponent(relatedMatch[1])
      const links = options.related?.[slug] ?? words[slug]?.related ?? []
      return makeResponse({ slug, related: links })
    }
    const wordMatch = url.pathname.match(/^\/api\/word\/([^/]+)$/)
    if (wordMatch) {
      const slug = decodeURIComponent(wordMatch[1])
      const found = words[slug]
      if (!found) return makeResponse({ error: 'not found' }, false, 404)
      return makeResponse(found)
    }
    return makeResponse({ error: 'not found' }, false, 404)
  })
}

/** Shows the definition, origin and related words of a card that has not been answered. */
export function giveUp() {
  fireEvent.click(screen.getByRole('button', { name: 'Reveal' }))
}

export function renderApp(path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  )
}
