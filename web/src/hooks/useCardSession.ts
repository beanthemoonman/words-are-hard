import { useState } from 'react'
import { useSeenWords } from './useSeenWords'

/** Card state that outlives the card page, so a visit to History or About does not lose it. */
export interface CardSession {
  seen: ReturnType<typeof useSeenWords>
  guessOn: boolean
  /** Slug of the last word revealed in guess mode. */
  revealed: string | null
  /** Where "Back to words" goes. */
  back: { pathname: string; slug: string } | null
}

export function useCardSession(): CardSession {
  const seen = useSeenWords()
  const [session] = useState<CardSession>(() => ({ seen, guessOn: false, revealed: null, back: null }))
  return session
}
