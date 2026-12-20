import { useCallback, useEffect, useState } from 'react'
import { loadTheme, saveTheme, type ThemeOverride } from '../save'

export type ResolvedTheme = 'light' | 'dark'

function systemTheme(): ResolvedTheme {
  try {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'light'
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

export function useTheme() {
  const [override, setOverride] = useState<ThemeOverride | null>(() => loadTheme())
  const [system, setSystem] = useState<ResolvedTheme>(() => systemTheme())
  const resolved: ResolvedTheme = override ?? system

  useEffect(() => {
    const root = document.documentElement
    if (override) root.dataset.theme = override
    else delete root.dataset.theme
  }, [override])

  useEffect(() => {
    let query: MediaQueryList | null = null
    try {
      query = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null
    } catch {
      query = null
    }
    if (!query) return
    const onChange = (event: MediaQueryListEvent) => setSystem(event.matches ? 'dark' : 'light')
    query.addEventListener?.('change', onChange)
    return () => query.removeEventListener?.('change', onChange)
  }, [])

  const toggle = useCallback(() => {
    const next: ResolvedTheme = resolved === 'dark' ? 'light' : 'dark'
    saveTheme(next)
    setOverride(next)
  }, [resolved])

  return { theme: resolved, override, toggle }
}
