import type { Band, Card } from './types'

export const SAVE_KEY = 'wah:save:v1'
export const BACKUP_KEY = 'wah:save:backup'
export const BAND_KEY = 'wah:band'
export const THEME_KEY = 'wah:theme'

export type ActionKey = 'view' | 'reveal' | 'related' | 'share' | 'correct' | 'wrong'

export interface WordEntry {
  /** Points earned: 0 until the word is guessed correctly. */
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
  // Action names we do not know are fine: a newer version may have added them.
  return Object.values(entry.actions).every(
    (count) => typeof count === 'number' && Number.isFinite(count) && count >= 0,
  )
}

/**
 * Reads a stored save. Returns null when it is not a v1 save at all. Damaged
 * words are left out, and `complete` is false, so one bad entry does not cost
 * the rest of the history.
 */
export function parseSave(raw: string): { save: SaveState; complete: boolean } | null {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  if (!value || typeof value !== 'object') return null
  const { v, total, words } = value as Record<string, unknown>
  if (v !== 1 || !words || typeof words !== 'object' || Array.isArray(words)) return null
  const all = Object.entries(words)
  const good = all.filter((pair): pair is [string, WordEntry] => isWordEntry(pair[1]))
  const complete = good.length === all.length && typeof total === 'number' && Number.isFinite(total)
  return {
    save: {
      v: 1,
      total: complete ? total : good.reduce((sum, [, entry]) => sum + entry.score, 0),
      words: Object.fromEntries(good),
    },
    complete,
  }
}

/** The saved entry for a slug. Words such as "constructor" exist on every object, so check ownership. */
export function getEntry(save: SaveState, slug: string): WordEntry | undefined {
  return Object.hasOwn(save.words, slug) ? save.words[slug] : undefined
}

/** Every saved slug, least recently used first. */
export function revisitOrder(save: SaveState): string[] {
  return Object.keys(save.words).sort((a, b) => save.words[a].last.localeCompare(save.words[b].last))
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

  const parsed = parseSave(raw)
  if (parsed?.complete) return { save: parsed.save, blocked }

  // Something is lost, so keep the original. If it cannot be copied, leave it
  // where it is and report blocked, which stops the caller overwriting it.
  try {
    storage.setItem(BACKUP_KEY, raw)
    if (!parsed) storage.removeItem(SAVE_KEY)
  } catch {
    blocked = true
  }
  return { save: parsed?.save ?? emptySave(), blocked }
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

/** Counts an interaction. Only a correct guess earns the word's points, and only once. */
export function recordInteraction(
  save: SaveState,
  card: Pick<Card, 'slug' | 'score' | 'band'>,
  action: ActionKey,
  now: Date = new Date(),
): SaveState {
  const iso = now.toISOString()
  const existing = getEntry(save, card.slug)
  const words = { ...save.words }
  const before = existing?.score ?? 0
  const score = before || (action === 'correct' ? card.score : 0)
  const total = save.total + score - before
  if (existing) {
    words[card.slug] = {
      ...existing,
      score,
      count: existing.count + 1,
      actions: { ...existing.actions, [action]: (existing.actions[action] ?? 0) + 1 },
      last: iso,
    }
    return { ...save, total, words }
  }
  words[card.slug] = {
    score,
    band: card.band,
    count: 1,
    actions: { [action]: 1 },
    first: iso,
    last: iso,
  }
  return { v: 1, total, words }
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
