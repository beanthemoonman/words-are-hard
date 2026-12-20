import { useEffect, useRef } from 'react'
import type { Band } from '../types'

export interface KeyboardHandlers {
  onNext: () => void
  onReveal: () => void
  onBand: (band: Band) => void
  onHistory: () => void
  revealEnabled: boolean
}

export function useKeyboard(handlers: KeyboardHandlers) {
  const ref = useRef(handlers)
  ref.current = handlers

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (target) {
        const tag = target.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return
      }
      if (event.key === ' ' || event.key === 'Spacebar') {
        if (target?.closest?.('button, a, input, textarea, select, [role="button"]')) return
        if (ref.current.revealEnabled) {
          event.preventDefault()
          ref.current.onReveal()
        }
        return
      }
      if (event.key === 'n' || event.key === 'N') {
        ref.current.onNext()
      } else if (event.key === 'h' || event.key === 'H') {
        ref.current.onHistory()
      } else if (event.key === '1' || event.key === '2' || event.key === '3') {
        ref.current.onBand(Number(event.key) as Band)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
