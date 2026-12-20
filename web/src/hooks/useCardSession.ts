import { useState } from 'react'
import { useSeenWords } from './useSeenWords'

/** Card state that outlives the card page, so a visit to History or About does not lose it. */
export interface CardSession {
  seen: ReturnType<typeof useSeenWords>
  guessOn: boolean
  /** The last word guessed or revealed. `result` is empty when it was revealed. */
  answered: { slug: string; result: string } | null
  /** Saved words the server no longer has, so Revisit asks for each only once. */
  gone: Set<string>
  /** Where "Back to words" goes. */
  back: { pathname: string; slug: string } | null
}

export function useCardSession(): CardSession {
  const seen = useSeenWords()
  const [session] = useState<CardSession>(() => ({ seen, guessOn: true, answered: null, gone: new Set(), back: null }))
  return session
}
