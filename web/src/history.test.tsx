import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SAVE_KEY } from './save'
import { lacuna, mockBackend, renderApp, sedulous } from './test/helpers'

const seededSave = {
  v: 1,
  total: 121,
  words: {
    apocryphal: {
      score: 18,
      band: 1,
      count: 3,
      actions: { view: 2, reveal: 1 },
      first: '2026-12-14T12:00:00.000Z',
      last: '2026-12-19T12:00:00.000Z',
    },
    susurrus: {
      score: 71,
      band: 3,
      count: 1,
      actions: { share: 1 },
      first: '2026-12-15T12:00:00.000Z',
      last: '2026-12-15T12:00:00.000Z',
    },
    lacuna: {
      score: 32,
      band: 2,
      count: 2,
      actions: { view: 1, related: 1 },
      first: '2026-12-16T12:00:00.000Z',
      last: '2026-12-18T12:00:00.000Z',
    },
  },
}

function expectedDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

describe('History page', () => {
  it('shows stats, rows sorted by last desc, action details, count and score', async () => {
    localStorage.setItem(SAVE_KEY, JSON.stringify(seededSave))
    renderApp('/history')
    expect(screen.getByRole('heading', { level: 1, name: 'Your words' })).toBeInTheDocument()
    expect(screen.getByText('Saved in this browser only · no account')).toBeInTheDocument()

    expect(screen.getByText('Words').closest('.stat')).toHaveTextContent('3')
    expect(screen.getByText('Interactions').closest('.stat')).toHaveTextContent('6')
    expect(screen.getByText('Score').closest('.stat')).toHaveTextContent('121')

    const rows = screen.getAllByRole('listitem')
    expect(rows).toHaveLength(3)
    expect(rows[0]).toHaveTextContent('apocryphal')
    expect(rows[0]).toHaveTextContent(`Uncommon · last ${expectedDate('2026-12-19T12:00:00.000Z')} · view 2, reveal 1`)
    expect(rows[0]).toHaveTextContent('3×')
    expect(rows[0]).toHaveTextContent('+18')
    expect(rows[1]).toHaveTextContent('lacuna')
    expect(rows[1]).toHaveTextContent(`Rare · last ${expectedDate('2026-12-18T12:00:00.000Z')} · view 1, related 1`)
    expect(rows[1]).toHaveTextContent('2×')
    expect(rows[1]).toHaveTextContent('+32')
    expect(rows[2]).toHaveTextContent('susurrus')
    expect(rows[2]).toHaveTextContent(`Obscure · last ${expectedDate('2026-12-15T12:00:00.000Z')} · share 1`)
    expect(rows[2]).toHaveTextContent('1×')
    expect(rows[2]).toHaveTextContent('+71')
  })

  it('shows the empty history message', async () => {
    renderApp('/history')
    expect(screen.getByText('No words yet. Every word you open, reveal, share or explore adds to this list.')).toBeInTheDocument()
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
    expect(screen.getByText('Score').closest('.stat')).toHaveTextContent('0')
  })

  it('toggles the save data JSON', async () => {
    localStorage.setItem(SAVE_KEY, JSON.stringify(seededSave))
    renderApp('/history')
    const toggle = screen.getByRole('button', { name: 'View save data' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText(/"total": 121/)).not.toBeInTheDocument()

    fireEvent.click(toggle)
    expect(screen.getByRole('button', { name: 'Hide save data' })).toHaveAttribute('aria-expanded', 'true')
    const pre = document.querySelector('.save-json')
    expect(pre).not.toBeNull()
    expect(pre?.textContent).toContain('"total": 121')
    expect(pre?.textContent).toContain('"apocryphal"')

    fireEvent.click(screen.getByRole('button', { name: 'Hide save data' }))
    expect(screen.queryByText(/"total": 121/)).not.toBeInTheDocument()
  })

  it('clears history only after a second tap and removes the key', async () => {
    localStorage.setItem(SAVE_KEY, JSON.stringify(seededSave))
    renderApp('/history')
    const clear = screen.getByRole('button', { name: 'Clear history' })
    fireEvent.click(clear)
    expect(screen.getByRole('button', { name: 'Tap again to clear' })).toBeInTheDocument()
    expect(localStorage.getItem(SAVE_KEY)).not.toBeNull()
    expect(screen.getAllByRole('listitem')).toHaveLength(3)

    fireEvent.click(screen.getByRole('button', { name: 'Tap again to clear' }))
    expect(localStorage.getItem(SAVE_KEY)).toBeNull()
    expect(screen.getByRole('button', { name: 'Clear history' })).toBeInTheDocument()
    expect(screen.getByText('No words yet. Every word you open, reveal, share or explore adds to this list.')).toBeInTheDocument()
    expect(screen.getByText('Score').closest('.stat')).toHaveTextContent('0')
  })

  it('reloads the save when another tab fires a storage event', async () => {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      v: 1,
      total: 16,
      words: {
        gap: { score: 16, band: 1, count: 1, actions: { view: 1 }, first: '2026-12-14T12:00:00.000Z', last: '2026-12-14T12:00:00.000Z' },
      },
    }))
    renderApp('/history')
    expect(screen.getAllByRole('listitem')).toHaveLength(1)

    const updated = {
      v: 1,
      total: 48,
      words: {
        gap: { score: 16, band: 1, count: 1, actions: { view: 1 }, first: '2026-12-14T12:00:00.000Z', last: '2026-12-14T12:00:00.000Z' },
        hiatus: { score: 32, band: 1, count: 1, actions: { share: 1 }, first: '2026-12-15T12:00:00.000Z', last: '2026-12-15T12:00:00.000Z' },
      },
    }
    act(() => {
      localStorage.setItem(SAVE_KEY, JSON.stringify(updated))
      window.dispatchEvent(new StorageEvent('storage', { key: SAVE_KEY }))
    })
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(2))
    expect(screen.getByText('hiatus')).toBeInTheDocument()
    expect(screen.getByText('Score').closest('.stat')).toHaveTextContent('48')
  })

  it('reloads from the storage event newValue too', async () => {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      v: 1,
      total: 16,
      words: {
        gap: { score: 16, band: 1, count: 1, actions: { view: 1 }, first: '2026-12-14T12:00:00.000Z', last: '2026-12-14T12:00:00.000Z' },
      },
    }))
    renderApp('/history')
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
    const updated = {
      v: 1,
      total: 32,
      words: {
        hiatus: { score: 32, band: 1, count: 1, actions: { view: 1 }, first: '2026-12-15T12:00:00.000Z', last: '2026-12-15T12:00:00.000Z' },
      },
    }
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: SAVE_KEY, newValue: JSON.stringify(updated) }))
    })
    await waitFor(() => expect(screen.getByText('hiatus')).toBeInTheDocument())
    expect(screen.queryByText('gap')).not.toBeInTheDocument()
  })

  it('shows Not saving when only writes are blocked', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    renderApp('/history')
    expect(screen.getByText('Not saving in this browser')).toBeInTheDocument()
  })

  it('reloads an empty save when another tab clears storage', async () => {
    localStorage.setItem(SAVE_KEY, JSON.stringify(seededSave))
    renderApp('/history')
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
    act(() => {
      localStorage.removeItem(SAVE_KEY)
      window.dispatchEvent(new StorageEvent('storage', { key: null }))
    })
    await waitFor(() => expect(screen.queryAllByRole('listitem')).toHaveLength(0))
    expect(screen.getByText('No words yet. Every word you open, reveal, share or explore adds to this list.')).toBeInTheDocument()
  })

  it('navigates back to words from the mobile bar', async () => {
    mockBackend()
    renderApp('/history')
    const back = screen.getByRole('button', { name: 'Back to words' })
    expect(back).toBeInTheDocument()
    fireEvent.click(back)
    expect(await screen.findByRole('heading', { level: 1, name: 'lacuna' })).toBeInTheDocument()
  })

  it('goes back to the same card with guess mode and the reveal kept, and still skips seen words', async () => {
    let randomCalls = 0
    mockBackend({
      random: () => {
        randomCalls += 1
        return randomCalls === 3 ? sedulous : lacuna
      },
    })
    renderApp('/')
    await screen.findByRole('heading', { level: 1, name: 'lacuna' })
    fireEvent.click(screen.getByRole('button', { name: /Guess mode/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Reveal' }))

    fireEvent.keyDown(document.body, { key: 'h' })
    fireEvent.click(await screen.findByRole('button', { name: 'Back to words' }))
    await screen.findByRole('heading', { level: 1, name: 'lacuna' })
    expect(randomCalls).toBe(1)
    expect(screen.getByRole('button', { name: /Guess mode/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(lacuna.definition)).toBeInTheDocument()

    // Call 2 repeats lacuna, which is still remembered, so call 3 is used.
    fireEvent.click(screen.getByRole('button', { name: 'Next word' }))
    await screen.findByRole('heading', { level: 1, name: 'sedulous' })
    expect(randomCalls).toBe(3)
  })

  it('ignores a save from a newer version written by another tab', () => {
    localStorage.setItem(SAVE_KEY, JSON.stringify(seededSave))
    renderApp('/history')
    const newer = JSON.stringify({ v: 2, anything: true })
    act(() => {
      localStorage.setItem(SAVE_KEY, newer)
      window.dispatchEvent(new StorageEvent('storage', { key: SAVE_KEY, newValue: newer }))
    })
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
    expect(localStorage.getItem(SAVE_KEY)).toBe(newer)
  })

  it('reloads the save when the page returns from the back/forward cache', () => {
    renderApp('/history')
    localStorage.setItem(SAVE_KEY, JSON.stringify(seededSave))
    const event = new Event('pageshow') as PageTransitionEvent
    Object.defineProperty(event, 'persisted', { value: true })
    act(() => {
      window.dispatchEvent(event)
    })
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
  })

  it('shows Not saving in this browser when storage is blocked', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    renderApp('/history')
    expect(screen.getByText('Not saving in this browser')).toBeInTheDocument()
    expect(screen.getByText('Saved in this browser only · no account')).toBeInTheDocument()
  })
})
