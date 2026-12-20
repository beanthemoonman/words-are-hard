import { describe, expect, it } from 'vitest'
import type { Card, RelatedResponse } from './types'

describe('api contract types', () => {
  it('accepts the design sample card with score', () => {
    const card: Card = {
      slug: 'lacuna',
      lemma: 'lacuna',
      pos: 'noun',
      ipa: '/ləˈkjuːnə/',
      band: 2,
      bandLabel: 'rare',
      score: 32,
      definition: 'A gap or missing part, especially in a text or an argument.',
      example: 'The diary has a lacuna covering the whole summer.',
      etymology: "From Latin lacuna, 'hollow, pool'.",
      related: [
        { slug: 'hiatus', kind: 'synonym' },
        { slug: 'gap', kind: 'broader' },
      ],
      source: 'https://en.wiktionary.org/wiki/lacuna',
      dataBuild: '2026-12-01.a3f9c1',
    }
    expect(card.band).toBe(2)
    expect(card.bandLabel).toBe('rare')
    expect(card.related[0]).toEqual({ slug: 'hiatus', kind: 'synonym' })
  })

  it('allows nullable fields and an empty related list', () => {
    const response: RelatedResponse = { slug: 'gap', related: [] }
    const card: Card = {
      slug: 'gap',
      lemma: 'gap',
      pos: 'noun',
      ipa: null,
      band: 1,
      bandLabel: 'uncommon',
      score: 16,
      definition: 'An opening or unfilled space between things.',
      example: null,
      etymology: null,
      related: [],
      source: 'https://en.wiktionary.org/wiki/gap',
      dataBuild: '2026-12-01.a3f9c1',
    }
    expect(response.related).toEqual([])
    expect(card.ipa).toBeNull()
  })
})
