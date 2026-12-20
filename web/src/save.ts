import type { Band, Card } from './types'

export const SAVE_KEY = 'wah:save:v1'
export const BACKUP_KEY = 'wah:save:backup'
export const BAND_KEY = 'wah:band'
export const THEME_KEY = 'wah:theme'

export type ActionKey = 'view' | 'reveal' | 'related' | 'share'

export interface WordEntry {
  score: number
  band: Band
  count: number
  actions: Partial<Record<ActionKey, number>>
  first: string
  last: string
}

export interface SaveState {
  v: 1
  total: number
  words: Record<string, WordEntry>
}

export interface SaveLoad {
  save: SaveState
  blocked: boolean
}

export function defaultStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

export function emptySave(): SaveState {
  return { v: 1, total: 0, words: {} }
}

const VALID_ACTIONS: ActionKey[] = ['view', 'reveal', 'related', 'share']

function isWordEntry(value: unknown): value is WordEntry {
  if (!value || typeof value !== 'object') return false
  const entry = value as Record<string, unknown>
  if (
    typeof entry.score !== 'number' ||
    !Number.isFinite(entry.score) ||
    (entry.band !== 1 && entry.band !== 2 && entry.band !== 3) ||
    typeof entry.count !== 'number' ||
    !Number.isFinite(entry.count) ||
    typeof entry.first !== 'string' ||
    typeof entry.last !== 'string'
  ) {
    return false
  }
  if (!entry.actions || typeof entry.actions !== 'object' || Array.isArray(entry.actions)) return false
  return Object.entries(entry.actions as Record<string, unknown>).every(
    ([action, count]) =>
      (VALID_ACTIONS as string[]).includes(action) &&
      typeof count === 'number' &&
      Number.isFinite(count) &&
      count >= 0,
  )
}

export function isSaveState(value: unknown): value is SaveState {
  if (!value || typeof value !== 'object') return false
  const state = value as Record<string, unknown>
  if (state.v !== 1 || typeof state.total !== 'number' || !Number.isFinite(state.total)) return false
  if (!state.words || typeof state.words !== 'object' || Array.isArray(state.words)) return false
  return Object.values(state.words as Record<string, unknown>).every(isWordEntry)
}

export function loadSave(storage: Storage | null = defaultStorage()): SaveLoad {
  if (!storage) return { save: emptySave(), blocked: true }
  let raw: string | null
  try {
    raw = storage.getItem(SAVE_KEY)
  } catch {
    return { save: emptySave(), blocked: true }
  }

  // Probe writes so read-only or full storage still shows the blocked notice.
  let blocked = false
  try {
    storage.setItem('wah:probe', '1')
    storage.removeItem('wah:probe')
  } catch {
    blocked = true
  }

  if (raw === null) return { save: emptySave(), blocked }

  let parsed: unknown
  let parsedOk = true
  try {
    parsed = JSON.parse(raw)
  } catch {
    parsedOk = false
  }
  if (parsedOk && isSaveState(parsed)) return { save: parsed, blocked }

  try {
    storage.setItem(BACKUP_KEY, raw)
  } catch {
    blocked = true
  }
  try {
    storage.removeItem(SAVE_KEY)
  } catch {
    blocked = true
  }
  return { save: emptySave(), blocked }
}

export function persistSave(save: SaveState, storage: Storage | null = defaultStorage()): boolean {
  if (!storage) return false
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(save))
    return true
  } catch {
    return false
  }
}

export function recordInteraction(
  save: SaveState,
  card: Pick<Card, 'slug' | 'score' | 'band'>,
  action: ActionKey,
  now: Date = new Date(),
): SaveState {
  const iso = now.toISOString()
  const existing = save.words[card.slug]
  const words = { ...save.words }
  if (existing) {
    words[card.slug] = {
      ...existing,
      count: existing.count + 1,
      actions: { ...existing.actions, [action]: (existing.actions[action] ?? 0) + 1 },
      last: iso,
    }
    return { ...save, words }
  }
  words[card.slug] = {
    score: card.score,
    band: card.band,
    count: 1,
    actions: { [action]: 1 },
    first: iso,
    last: iso,
  }
  return { v: 1, total: save.total + card.score, words }
}

export function clearSave(storage: Storage | null = defaultStorage()): boolean {
  if (!storage) return false
  try {
    storage.removeItem(SAVE_KEY)
    return true
  } catch {
    return false
  }
}

export function loadBand(storage: Storage | null = defaultStorage()): Band {
  try {
    const raw = storage?.getItem(BAND_KEY)
    if (raw === '1' || raw === '2' || raw === '3') return Number(raw) as Band
  } catch {
    // ignore blocked storage
  }
  return 2
}

export function saveBand(band: Band, storage: Storage | null = defaultStorage()): boolean {
  if (!storage) return false
  try {
    storage.setItem(BAND_KEY, String(band))
    return true
  } catch {
    return false
  }
}

export type ThemeOverride = 'light' | 'dark'

export function loadTheme(storage: Storage | null = defaultStorage()): ThemeOverride | null {
  try {
    const raw = storage?.getItem(THEME_KEY)
    if (raw === 'light' || raw === 'dark') return raw
  } catch {
    // ignore blocked storage
  }
  return null
}

export function saveTheme(theme: ThemeOverride, storage: Storage | null = defaultStorage()): boolean {
  if (!storage) return false
  try {
    storage.setItem(THEME_KEY, theme)
    return true
  } catch {
    return false
  }
}
