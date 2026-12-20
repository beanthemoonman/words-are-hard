import { describe, expect, it } from 'vitest'
import {
  BACKUP_KEY,
  BAND_KEY,
  SAVE_KEY,
  THEME_KEY,
  clearSave,
  emptySave,
  getEntry,
  loadBand,
  loadSave,
  loadTheme,
  parseSave,
  persistSave,
  recordInteraction,
  revisitOrder,
  saveBand,
  saveTheme,
} from './save'
import { lacuna, gap } from './test/helpers'

const now = new Date('2026-12-14T20:10:00.000Z')

function blockedStorage(): Storage {
  return {
    getItem() {
      throw new Error('blocked')
    },
    setItem() {
      throw new Error('blocked')
    },
    removeItem() {
      throw new Error('blocked')
    },
  } as unknown as Storage
}

describe('save scoring and interactions', () => {
  it('starts with an empty v1 save', () => {
    expect(emptySave()).toEqual({ v: 1, total: 0, words: {} })
  })

  it('scores nothing for any action but a correct guess', () => {
    for (const action of ['view', 'reveal', 'related', 'share', 'wrong'] as const) {
      const next = recordInteraction(emptySave(), lacuna, action, now)
      expect(next.total).toBe(0)
      expect(next.words.lacuna).toMatchObject({ score: 0, count: 1, actions: { [action]: 1 } })
    }
  })

  it('lets a missed word earn its points later, once', () => {
    const missed = recordInteraction(emptySave(), lacuna, 'wrong', now)
    const right = recordInteraction(missed, lacuna, 'correct', now)
    const again = recordInteraction(right, lacuna, 'correct', now)
    expect(right.total).toBe(32)
    expect(right.words.lacuna.score).toBe(32)
    expect(again.total).toBe(32)
    expect(again.words.lacuna).toMatchObject({ score: 32, count: 3, actions: { wrong: 1, correct: 2 } })
  })

  it('keeps points an older version gave for viewing, without adding them again', () => {
    const old = { score: 32, band: 2 as const, count: 1, actions: { view: 1 }, first: '', last: '' }
    const next = recordInteraction({ v: 1, total: 32, words: { lacuna: old } }, lacuna, 'correct', now)
    expect(next.total).toBe(32)
    expect(next.words.lacuna.score).toBe(32)
  })

  it('orders words for Revisit by the least recent interaction', () => {
    const entry = (last: string) => ({ score: 0, band: 2 as const, count: 1, actions: {}, first: '', last })
    const words = { b: entry('2026-12-02'), c: entry('2026-12-03'), a: entry('2026-12-01') }
    expect(revisitOrder({ v: 1, total: 0, words })).toEqual(['a', 'b', 'c'])
    expect(revisitOrder(emptySave())).toEqual([])
  })

  it('adds a word score once on the first correct guess', () => {
    const next = recordInteraction(emptySave(), lacuna, 'correct', now)
    expect(next.total).toBe(32)
    expect(next.words.lacuna).toEqual({
      score: 32,
      band: 2,
      count: 1,
      actions: { correct: 1 },
      first: '2026-12-14T20:10:00.000Z',
      last: '2026-12-14T20:10:00.000Z',
    })
  })

  it('repeat interactions raise count and actions but never score again', () => {
    const first = recordInteraction(emptySave(), lacuna, 'correct', now)
    const later = new Date('2026-12-19T21:02:00.000Z')
    const second = recordInteraction(first, lacuna, 'reveal', later)
    expect(second.total).toBe(32)
    expect(second.words.lacuna.count).toBe(2)
    expect(second.words.lacuna.actions).toEqual({ correct: 1, reveal: 1 })
    expect(second.words.lacuna.first).toBe('2026-12-14T20:10:00.000Z')
    expect(second.words.lacuna.last).toBe('2026-12-19T21:02:00.000Z')
    expect(first.words.lacuna.count).toBe(1)
    expect(first.words.lacuna.actions).toEqual({ correct: 1 })
  })

  it('sums scores across words and keeps one entry per slug', () => {
    const a = recordInteraction(emptySave(), lacuna, 'correct', now)
    const b = recordInteraction(a, gap, 'correct', now)
    const c = recordInteraction(b, lacuna, 'share', now)
    expect(c.total).toBe(32 + 16)
    expect(Object.keys(c.words)).toEqual(['lacuna', 'gap'])
    expect(c.words.lacuna.count).toBe(2)
    expect(c.words.lacuna.actions).toEqual({ correct: 1, share: 1 })
    expect(c.words.gap.band).toBe(1)
  })

  it('rejects malformed save shapes', () => {
    for (const value of [null, 3, [], { v: 2, total: 0, words: {} }, { v: 1, total: 0, words: [] }, { v: 1, total: 0 }]) {
      expect(parseSave(JSON.stringify(value))).toBeNull()
    }
    expect(parseSave('{not json')).toBeNull()
    const badBand = { score: 16, band: 0, count: 1, actions: {}, first: '', last: '' }
    expect(parseSave(JSON.stringify({ v: 1, total: 0, words: { gap: badBand } }))?.complete).toBe(false)
    expect(parseSave(JSON.stringify(emptySave()))).toEqual({ save: emptySave(), complete: true })
  })

  it('records and finds words named after Object.prototype members', () => {
    for (const slug of ['constructor', 'valueOf']) {
      expect(getEntry(emptySave(), slug)).toBeUndefined()
      const once = recordInteraction(emptySave(), { slug, score: 59, band: 2 }, 'correct', now)
      const twice = recordInteraction(once, { slug, score: 59, band: 2 }, 'reveal', now)
      expect(twice.total).toBe(59)
      expect(getEntry(twice, slug)).toMatchObject({ count: 2, actions: { correct: 1, reveal: 1 } })
      expect(parseSave(JSON.stringify(twice))).toEqual({ save: twice, complete: true })
    }
  })
})

describe('localStorage load, backup and blocked storage', () => {
  it('persists and reloads a valid save', () => {
    const save = recordInteraction(emptySave(), lacuna, 'view', now)
    expect(persistSave(save)).toBe(true)
    const loaded = loadSave()
    expect(loaded.blocked).toBe(false)
    expect(loaded.save).toEqual(save)
  })

  it('backs up corrupt JSON and starts fresh without throwing', () => {
    localStorage.setItem(SAVE_KEY, '{not json')
    const loaded = loadSave()
    expect(loaded.blocked).toBe(false)
    expect(loaded.save).toEqual(emptySave())
    expect(localStorage.getItem(BACKUP_KEY)).toBe('{not json')
    expect(localStorage.getItem(SAVE_KEY)).toBeNull()
  })

  it('backs up an unknown version and starts fresh', () => {
    const raw = JSON.stringify({ v: 99, total: 10, words: {} })
    localStorage.setItem(SAVE_KEY, raw)
    const loaded = loadSave()
    expect(loaded.save).toEqual(emptySave())
    expect(localStorage.getItem(BACKUP_KEY)).toBe(raw)
  })

  it('backs up a v1 save with malformed words', () => {
    const raw = JSON.stringify({ v: 1, total: 10, words: { gap: { nope: true } } })
    localStorage.setItem(SAVE_KEY, raw)
    const loaded = loadSave()
    expect(loaded.save).toEqual(emptySave())
    expect(localStorage.getItem(BACKUP_KEY)).toBe(raw)
  })

  it('backs up an empty stored value as invalid JSON and starts fresh', () => {
    localStorage.setItem(SAVE_KEY, '')
    const loaded = loadSave()
    expect(loaded.blocked).toBe(false)
    expect(loaded.save).toEqual(emptySave())
    expect(localStorage.getItem(BACKUP_KEY)).toBe('')
    expect(localStorage.getItem(SAVE_KEY)).toBeNull()
  })

  it('rejects malformed actions in a v1 save', () => {
    const base = { score: 16, band: 1, count: 1, actions: { view: 1 }, first: '', last: '' }
    for (const actions of [{ view: 'x' }, { view: -1 }, [], null]) {
      const raw = JSON.stringify({ v: 1, total: 16, words: { gap: { ...base, actions } } })
      expect(parseSave(raw)?.complete).toBe(false)
      localStorage.setItem(SAVE_KEY, raw)
      const loaded = loadSave()
      expect(loaded.save).toEqual(emptySave())
      expect(localStorage.getItem(BACKUP_KEY)).toBe(raw)
      localStorage.clear()
    }
  })

  it('keeps the good words, recomputes the total and backs up when one word is damaged', () => {
    const save = recordInteraction(recordInteraction(emptySave(), lacuna, 'correct', now), gap, 'correct', now)
    const raw = JSON.stringify({ ...save, words: { ...save.words, broken: { score: 'x' } }, total: 999 })
    localStorage.setItem(SAVE_KEY, raw)
    expect(loadSave()).toEqual({ save, blocked: false })
    expect(localStorage.getItem(BACKUP_KEY)).toBe(raw)
  })

  it('accepts an action added by a newer version', () => {
    const raw = JSON.stringify({
      v: 1,
      total: 16,
      words: { gap: { score: 16, band: 1, count: 2, actions: { view: 1, listen: 1 }, first: '', last: '' } },
    })
    localStorage.setItem(SAVE_KEY, raw)
    expect(loadSave().save).toEqual(JSON.parse(raw))
    expect(localStorage.getItem(BACKUP_KEY)).toBeNull()
  })

  it('leaves an unreadable save in place when the backup cannot be written', () => {
    const items = new Map([[SAVE_KEY, '{not json']])
    const full = {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (key === BACKUP_KEY) throw new Error('quota')
        items.set(key, value)
      },
      removeItem: (key: string) => items.delete(key),
    } as unknown as Storage
    expect(loadSave(full)).toEqual({ save: emptySave(), blocked: true })
    expect(items.get(SAVE_KEY)).toBe('{not json')
  })

  it('keeps the save in memory when storage is blocked or missing', () => {
    expect(loadSave(null)).toEqual({ save: emptySave(), blocked: true })
    const storage = blockedStorage()
    expect(loadSave(storage)).toEqual({ save: emptySave(), blocked: true })
    expect(persistSave(emptySave(), storage)).toBe(false)
    expect(persistSave(emptySave(), null)).toBe(false)
    expect(clearSave(storage)).toBe(false)
    expect(clearSave(null)).toBe(false)
  })

  it('reports blocked when storage can be read but not written', () => {
    const readOnlyStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota')
      },
      removeItem: () => {},
    } as unknown as Storage
    expect(loadSave(readOnlyStorage)).toEqual({ save: emptySave(), blocked: true })
  })

  it('clears the save key', () => {
    localStorage.setItem(SAVE_KEY, JSON.stringify(emptySave()))
    expect(clearSave()).toBe(true)
    expect(localStorage.getItem(SAVE_KEY)).toBeNull()
  })
})

describe('preferences', () => {
  it('defaults the band to 2 and round-trips 1-3 in wah:band', () => {
    expect(loadBand()).toBe(2)
    localStorage.setItem(BAND_KEY, '9')
    expect(loadBand()).toBe(2)
    expect(saveBand(3)).toBe(true)
    expect(localStorage.getItem(BAND_KEY)).toBe('3')
    expect(loadBand()).toBe(3)
    expect(saveBand(1)).toBe(true)
    expect(loadBand()).toBe(1)
    expect(loadBand(blockedStorage())).toBe(2)
    expect(saveBand(2, blockedStorage())).toBe(false)
  })

  it('round-trips theme override in wah:theme', () => {
    expect(loadTheme()).toBeNull()
    expect(saveTheme('dark')).toBe(true)
    expect(localStorage.getItem(THEME_KEY)).toBe('dark')
    expect(loadTheme()).toBe('dark')
    expect(loadTheme(blockedStorage())).toBeNull()
    expect(saveTheme('light', blockedStorage())).toBe(false)
  })
})
