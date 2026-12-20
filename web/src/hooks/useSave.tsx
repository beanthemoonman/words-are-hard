import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Card } from '../types'
import {
  clearSave,
  defaultStorage,
  emptySave,
  loadSave,
  parseSave,
  persistSave,
  recordInteraction,
  SAVE_KEY,
  type ActionKey,
  type SaveLoad,
  type SaveState,
} from '../save'

interface SaveContextValue {
  save: SaveState
  blocked: boolean
  record: (card: Card, action: ActionKey) => void
  clear: () => void
}

const SaveContext = createContext<SaveContextValue | null>(null)

export function useSaveState(): SaveContextValue {
  const storage = useMemo(() => defaultStorage(), [])
  const [state, setState] = useState<SaveLoad>(() => loadSave(storage))
  const saveRef = useRef(state.save)
  saveRef.current = state.save
  const blockedRef = useRef(state.blocked)
  blockedRef.current = state.blocked

  const record = useCallback(
    (card: Card, action: ActionKey) => {
      // Another tab may have saved since we last looked, and a frozen tab misses
      // storage events, so build on what is stored. While storage is blocked the
      // copy in memory is the newer one.
      const stored = loadSave(storage)
      const base = stored.blocked || blockedRef.current ? saveRef.current : stored.save
      const nextSave = recordInteraction(base, card, action)
      const saved = !stored.blocked && persistSave(nextSave, storage)
      saveRef.current = nextSave
      blockedRef.current = !saved
      setState({ save: nextSave, blocked: !saved })
    },
    [storage],
  )

  const clear = useCallback(() => {
    const removed = clearSave(storage)
    const next = emptySave()
    saveRef.current = next
    setState({ save: next, blocked: !removed })
  }, [storage])

  useEffect(() => {
    function reload() {
      const loaded = loadSave(storage)
      if (loaded.blocked) return
      saveRef.current = loaded.save
      setState(loaded)
    }
    function onStorage(event: StorageEvent) {
      if (!storage) return
      if (event.key !== null && event.key !== SAVE_KEY) return
      if (event.key === SAVE_KEY && typeof event.newValue === 'string') {
        // Ignore a save we cannot read: the tab that wrote it may be newer.
        const parsed = parseSave(event.newValue)
        if (!parsed) return
        saveRef.current = parsed.save
        setState({ save: parsed.save, blocked: false })
        return
      }
      reload()
    }
    function onPageShow(event: PageTransitionEvent) {
      if (event.persisted) reload()
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener('pageshow', onPageShow)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('pageshow', onPageShow)
    }
  }, [storage])

  return { save: state.save, blocked: state.blocked, record, clear }
}

export function SaveProvider({ children }: { children: ReactNode }) {
  const value = useSaveState()
  return <SaveContext.Provider value={value}>{children}</SaveContext.Provider>
}

export function useSave(): SaveContextValue {
  const value = useContext(SaveContext)
  if (!value) throw new Error('useSave must be used inside SaveProvider')
  return value
}
