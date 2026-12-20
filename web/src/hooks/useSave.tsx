import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Card } from '../types'
import {
  clearSave,
  defaultStorage,
  emptySave,
  isSaveState,
  loadSave,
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

  const record = useCallback(
    (card: Card, action: ActionKey) => {
      const nextSave = recordInteraction(saveRef.current, card, action)
      const saved = persistSave(nextSave, storage)
      saveRef.current = nextSave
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
    function onStorage(event: StorageEvent) {
      if (!storage) return
      if (event.key !== null && event.key !== SAVE_KEY) return
      if (event.key === SAVE_KEY && typeof event.newValue === 'string') {
        try {
          const parsed: unknown = JSON.parse(event.newValue)
          if (isSaveState(parsed)) {
            saveRef.current = parsed
            setState({ save: parsed, blocked: false })
            return
          }
        } catch {
          // fall through to reload from storage
        }
      }
      const loaded = loadSave(storage)
      if (loaded.blocked) return
      saveRef.current = loaded.save
      setState(loaded)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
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
