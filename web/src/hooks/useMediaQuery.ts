import { useEffect, useState } from 'react'

function matchesQuery(query: string): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(query).matches
      : false
  } catch {
    return false
  }
}

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => matchesQuery(query))

  useEffect(() => {
    let media: MediaQueryList | null = null
    try {
      media = typeof window.matchMedia === 'function' ? window.matchMedia(query) : null
    } catch {
      media = null
    }
    if (!media) return
    const onChange = () => setMatches(media?.matches ?? false)
    setMatches(media.matches)
    media.addEventListener?.('change', onChange)
    return () => media.removeEventListener?.('change', onChange)
  }, [query])

  return matches
}
