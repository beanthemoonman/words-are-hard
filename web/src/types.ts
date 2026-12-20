export type Band = 1 | 2 | 3
export type BandLabel = 'uncommon' | 'rare' | 'obscure'
export type RelatedKind = 'synonym' | 'broader'

export interface RelatedLink {
  slug: string
  kind: RelatedKind
}

export interface Card {
  slug: string
  lemma: string
  pos: string
  ipa: string | null
  band: Band
  bandLabel: BandLabel
  score: number
  definition: string
  /** Wrong definitions for guess mode. Missing on cards cached before they existed. */
  decoys?: string[]
  example: string | null
  exampleRef?: string
  etymology: string | null
  related: RelatedLink[]
  source: string
  dataBuild: string
}

export interface RelatedResponse {
  slug: string
  related: RelatedLink[]
}

export interface ErrorResponse {
  error: string
}
