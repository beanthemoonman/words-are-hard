import { useCallback, useRef } from 'react'

export const MAX_SEEN = 200

export function useSeenWords() {
  const seen = useRef<string[]>([])
  const has = useCallback((slug: string) => seen.current.includes(slug), [])
  const add = useCallback((slug: string) => {
    if (seen.current.includes(slug)) return
    seen.current.push(slug)
    if (seen.current.length > MAX_SEEN) seen.current.shift()
  }, [])
  return { has, add }
}
