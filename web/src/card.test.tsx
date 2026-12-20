import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { BACKUP_KEY, SAVE_KEY } from './save'
import {
  gap,
  lacuna,
  makeCard,
  makeResponse,
  mockApi,
  mockBackend,
  quotidian,
  renderApp,
  sedulous,
  susurrus,
} from './test/helpers'

const SAVE_KEY_NAME = SAVE_KEY

function storedSave() {
  const raw = localStorage.getItem(SAVE_KEY_NAME)
  return raw ? JSON.parse(raw) : null
}

function stubClipboard(writeText: (text: string) => Promise<void>) {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  })
}

describe('card states', () => {
  it('shows a loading skeleton and Finding a word while fetching', async () => {
    let resolveRandom: (response: Response) => void = () => {}
    const fetchMock = mockApi((url) => {
      if (url.pathname === '/api/random') {
        return new Promise<Response>((resolve) => {
          resolveRandom = resolve
        })
      }
      return Promise.resolve(makeResponse(quotidian))
    })
    renderApp('/')
    expect(screen.getByText('Finding a word…')).toBeInTheDocument()
    expect(screen.getByLabelText('Loading a word')).toBeInTheDocument()

    await act(async () => {
      resolveRandom(makeResponse(lacuna))
    })
    expect(await screen.findByRole('heading', { level: 1, name: 'lacuna' })).toBeInTheDocument()
    expect(screen.queryByText('Finding a word…')).not.toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalled()
  })

  it('shows an error alert and retries with Try again', async () => {
    let randomCalls = 0
    mockApi((url) => {
      if (url.pathname === '/api/random') {
        randomCalls += 1
        if (randomCalls === 1) return makeResponse({ error: 'down' }, false, 500)
        return makeResponse(lacuna)
      }
      if (url.pathname === '/api/today') return makeResponse(quotidian)
      if (url.pathname.endsWith('/related')) return makeResponse({ slug: 'lacuna', related: lacuna.related })
      return makeResponse({ error: 'not found' }, false, 404)
    })
    renderApp('/')
    const alert = await screen.findByRole('alert')
    expect(within(alert).getByText("Couldn't load a word")).toBeInTheDocument()
    const retry = within(alert).getByRole('button', { name: 'Try again' })
    fireEvent.click(retry)
    expect(await screen.findByRole('heading', { level: 1, name: 'lacuna' })).toBeInTheDocument()
    expect(randomCalls).toBe(2)
    expect(storedSave()).toBeNull()
  })

  it('renders a ready card with badges, metadata, related links, source and today panel', async () => {
    const fetchMock = mockBackend()
    renderApp('/')
    expect(await screen.findByRole('heading', { level: 1, name: 'lacuna' })).toBeInTheDocument()
    expect(screen.getByText('noun · /ləˈkjuːnə/')).toBeInTheDocument()
    expect(screen.getByText(lacuna.definition)).toBeInTheDocument()
    expect(screen.getByText('“The diary has a lacuna covering the whole summer.”')).toBeInTheDocument()
    expect(screen.getByText("Origin: From Latin lacuna, 'hollow, pool'.")).toBeInTheDocument()
    expect(screen.getByText('Rare · 32 pts')).toBeInTheDocument()
    expect(screen.getByText('New')).toBeInTheDocument()

    const source = screen.getByRole('link', { name: 'Source: Wiktionary' })
    expect(source).toHaveAttribute('href', 'https://en.wiktionary.org/wiki/lacuna')

    const gapButton = screen.getByRole('button', { name: /gap/ })
    expect(within(gapButton).getByText('broader')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /hiatus/ })).toBeInTheDocument()

    expect(await screen.findByText('Today\'s word')).toBeInTheDocument()
    expect(screen.getByText('Ordinary; part of everyday life.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: "Open today's word" })).toHaveAttribute('href', '/today')
    expect(screen.getAllByText('Next word').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText('1 · 2 · 3')).toBeInTheDocument()

    const urls = fetchMock.mock.calls.map((call) => String(call[0]))
    expect(urls).toContain('/api/random?band=2')
    expect(urls).toContain('/api/word/lacuna/related')
    expect(urls).toContain('/api/today')

    await waitFor(() => expect(screen.getByText('quotidian')).toBeInTheDocument())
    expect(storedSave()).toBeNull()
  })

  it('records nothing on exact word load and shows null IPA/example/origin cleanly', async () => {
    mockBackend()
    renderApp('/w/gap')
    expect(await screen.findByRole('heading', { level: 1, name: 'gap' })).toBeInTheDocument()
    expect(screen.getByText('noun')).toBeInTheDocument()
    expect(screen.queryByText(/Origin:/)).not.toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText('Finding a word…')).not.toBeInTheDocument())
    expect(storedSave()).toBeNull()
  })

  it('loads today from /api/today without recording', async () => {
    const fetchMock = mockBackend()
    renderApp('/today')
    expect(await screen.findByRole('heading', { level: 1, name: 'quotidian' })).toBeInTheDocument()
    expect(storedSave()).toBeNull()
    const urls = fetchMock.mock.calls.map((call) => String(call[0]))
    expect(urls).toContain('/api/today')
  })
})

describe('guess mode and reveal', () => {
  it('hides the definition, reveals it once per reveal and counts repeats without extra score', async () => {
    mockBackend()
    renderApp('/')
    await screen.findByRole('heading', { level: 1, name: 'lacuna' })

    const guess = screen.getByRole('button', { name: /Guess mode/ })
    expect(guess).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByText('Definition hidden. Make your guess, then tap Reveal.')).not.toBeInTheDocument()

    fireEvent.click(guess)
    expect(guess).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Definition hidden. Make your guess, then tap Reveal.')).toBeInTheDocument()
    expect(screen.queryByText(lacuna.definition)).not.toBeInTheDocument()
    const reveal = screen.getByRole('button', { name: 'Reveal' })
    expect(reveal).toBeEnabled()

    fireEvent.click(reveal)
    expect(screen.getByText(lacuna.definition)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reveal' })).toBeDisabled()
    expect(screen.getByText('Seen 1×')).toBeInTheDocument()
    let save = storedSave()
    expect(save.total).toBe(32)
    expect(save.words.lacuna).toMatchObject({
      score: 32,
      band: 2,
      count: 1,
      actions: { reveal: 1 },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Reveal' }))
    save = storedSave()
    expect(save.words.lacuna.count).toBe(1)

    fireEvent.click(guess)
    expect(guess).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText(lacuna.definition)).toBeInTheDocument()
    fireEvent.click(guess)
    expect(screen.queryByText(lacuna.definition)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reveal' }))
    save = storedSave()
    expect(save.total).toBe(32)
    expect(save.words.lacuna.count).toBe(2)
    expect(save.words.lacuna.actions).toEqual({ reveal: 2 })
  })
})

describe('next word, seen retries and band changes', () => {
  it('records view for the new card on Next and skips a seen slug', async () => {
    let randomCalls = 0
    mockBackend({
      random: () => {
        randomCalls += 1
        if (randomCalls === 1) return lacuna
        if (randomCalls === 2) return lacuna
        if (randomCalls === 3) return sedulous
        return sedulous
      },
    })
    renderApp('/')
    await screen.findByRole('heading', { level: 1, name: 'lacuna' })
    expect(storedSave()).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Next word' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'sedulous' })).toBeInTheDocument()
    expect(randomCalls).toBe(3)
    expect(screen.getByText('Seen 1×')).toBeInTheDocument()
    const save = storedSave()
    expect(save.total).toBe(45)
    expect(save.words.lacuna).toBeUndefined()
    expect(save.words.sedulous).toMatchObject({ count: 1, actions: { view: 1 } })
  })

  it('falls back to a repeated card after bounded retries instead of looping forever', async () => {
    let randomCalls = 0
    mockBackend({
      random: () => {
        randomCalls += 1
        return lacuna
      },
    })
    renderApp('/')
    await screen.findByRole('heading', { level: 1, name: 'lacuna' })
    expect(randomCalls).toBe(1)

    fireEvent.click(screen.getByRole('button', { name: 'Next word' }))
    await waitFor(() => expect(randomCalls).toBe(7))
    expect(await screen.findByRole('heading', { level: 1, name: 'lacuna' })).toBeInTheDocument()
    await waitFor(() => expect(storedSave()?.words.lacuna.count).toBe(1))
    expect(storedSave().total).toBe(32)
  })

  it('changes band, persists wah:band and records view for the new card', async () => {
    const fetchMock = mockBackend()
    renderApp('/')
    await screen.findByRole('heading', { level: 1, name: 'lacuna' })

    fireEvent.click(screen.getByRole('button', { name: 'Obscure' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'susurrus' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Obscure' })).toHaveAttribute('aria-pressed', 'true')
    expect(localStorage.getItem('wah:band')).toBe('3')
    const save = storedSave()
    expect(save.total).toBe(71)
    expect(save.words.susurrus).toMatchObject({ band: 3, actions: { view: 1 } })
    const urls = fetchMock.mock.calls.map((call) => String(call[0]))
    expect(urls).toContain('/api/random?band=3')
  })

  it('starts with the stored band from wah:band', async () => {
    localStorage.setItem('wah:band', '3')
    const fetchMock = mockBackend()
    renderApp('/')
    expect(await screen.findByRole('heading', { level: 1, name: 'susurrus' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Obscure' })).toHaveAttribute('aria-pressed', 'true')
    const urls = fetchMock.mock.calls.map((call) => String(call[0]))
    expect(urls).toContain('/api/random?band=3')
    expect(storedSave()).toBeNull()
  })
})

describe('related words, share and side panel navigation', () => {
  it('counts related for the card left and records nothing for the card opened', async () => {
    const fetchMock = mockBackend()
    renderApp('/w/lacuna')
    await screen.findByRole('heading', { level: 1, name: 'lacuna' })
    expect(storedSave()).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /gap/ }))
    expect(await screen.findByRole('heading', { level: 1, name: 'gap' })).toBeInTheDocument()
    expect(screen.getByText('New')).toBeInTheDocument()
    const save = storedSave()
    expect(save.total).toBe(32)
    expect(save.words.lacuna).toMatchObject({ count: 1, actions: { related: 1 }, band: 2 })
    expect(save.words.gap).toBeUndefined()
    const urls = fetchMock.mock.calls.map((call) => String(call[0]))
    expect(urls).toContain('/api/word/gap')
  })

  it('copies the absolute share link, records share on success and shows feedback', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    stubClipboard(writeText)
    mockBackend()
    renderApp('/w/lacuna')
    await screen.findByRole('heading', { level: 1, name: 'lacuna' })

    fireEvent.click(screen.getByRole('button', { name: 'Copy share link' }))
    expect(await screen.findByText('Link copied')).toBeInTheDocument()
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/w/lacuna`)
    const save = storedSave()
    expect(save.total).toBe(32)
    expect(save.words.lacuna).toMatchObject({ count: 1, actions: { share: 1 } })
  })

  it('does not record share when copying fails', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'))
    stubClipboard(writeText)
    Object.defineProperty(document, 'execCommand', { configurable: true, value: vi.fn().mockReturnValue(false) })
    mockBackend()
    renderApp('/w/lacuna')
    await screen.findByRole('heading', { level: 1, name: 'lacuna' })

    fireEvent.click(screen.getByRole('button', { name: 'Copy share link' }))
    expect(await screen.findByText("Couldn't copy link")).toBeInTheDocument()
    expect(storedSave()).toBeNull()
    delete (document as unknown as { execCommand?: unknown }).execCommand
  })

  it('follows the today link to /today', async () => {
    mockBackend()
    renderApp('/')
    await screen.findByRole('heading', { level: 1, name: 'lacuna' })
    const link = await screen.findByRole('link', { name: "Open today's word" })
    fireEvent.click(link)
    expect(await screen.findByRole('heading', { level: 1, name: 'quotidian' })).toBeInTheDocument()
    expect(storedSave()).toBeNull()
  })
})

describe('keyboard shortcuts', () => {
  it('Space reveals when hidden and prevents page scroll', async () => {
    mockBackend()
    renderApp('/')
    await screen.findByRole('heading', { level: 1, name: 'lacuna' })
    fireEvent.click(screen.getByRole('button', { name: /Guess mode/ }))
    expect(screen.queryByText(lacuna.definition)).not.toBeInTheDocument()

    const notCancelled = fireEvent.keyDown(document.body, { key: ' ', code: 'Space' })
    expect(notCancelled).toBe(false)
    expect(screen.getByText(lacuna.definition)).toBeInTheDocument()
    expect(storedSave().words.lacuna.actions).toEqual({ reveal: 1 })
  })

  it('does not hijack Space when a button is focused', async () => {
    mockBackend()
    renderApp('/')
    await screen.findByRole('heading', { level: 1, name: 'lacuna' })
    fireEvent.click(screen.getByRole('button', { name: /Guess mode/ }))
    const reveal = screen.getByRole('button', { name: 'Reveal' })
    const notCancelled = fireEvent.keyDown(reveal, { key: ' ', code: 'Space' })
    expect(notCancelled).toBe(true)
    expect(screen.queryByText(lacuna.definition)).not.toBeInTheDocument()
    expect(storedSave()).toBeNull()
  })

  it('handles N next, 1-3 rarity and H history', async () => {
    let randomCalls = 0
    const fetchMock = mockBackend({
      random: (band) => {
        if (band === 2) {
          randomCalls += 1
          return randomCalls === 1 ? lacuna : sedulous
        }
        if (band === 1) return gap
        return susurrus
      },
    })
    renderApp('/')
    await screen.findByRole('heading', { level: 1, name: 'lacuna' })

    fireEvent.keyDown(document.body, { key: 'n' })
    expect(await screen.findByRole('heading', { level: 1, name: 'sedulous' })).toBeInTheDocument()
    expect(storedSave().words.sedulous.actions).toEqual({ view: 1 })

    fireEvent.keyDown(document.body, { key: '1' })
    expect(await screen.findByRole('heading', { level: 1, name: 'gap' })).toBeInTheDocument()
    expect(localStorage.getItem('wah:band')).toBe('1')
    expect(storedSave().words.gap.actions).toEqual({ view: 1 })

    fireEvent.keyDown(document.body, { key: '3' })
    expect(await screen.findByRole('heading', { level: 1, name: 'susurrus' })).toBeInTheDocument()
    expect(localStorage.getItem('wah:band')).toBe('3')

    fireEvent.keyDown(document.body, { key: 'h' })
    expect(await screen.findByRole('heading', { level: 1, name: 'Your words' })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalled()
  })

  it('ignores shortcuts while typing in an input', async () => {
    const fetchMock = mockBackend()
    renderApp('/')
    await screen.findByRole('heading', { level: 1, name: 'lacuna' })
    fireEvent.click(screen.getByRole('button', { name: /Guess mode/ }))
    const input = document.createElement('input')
    document.body.appendChild(input)
    input.focus()
    const callsBefore = fetchMock.mock.calls.length

    fireEvent.keyDown(input, { key: ' ', bubbles: true })
    expect(screen.queryByText(lacuna.definition)).not.toBeInTheDocument()
    fireEvent.keyDown(input, { key: 'n', bubbles: true })
    fireEvent.keyDown(input, { key: 'h', bubbles: true })
    expect(screen.getByRole('heading', { level: 1, name: 'lacuna' })).toBeInTheDocument()
    expect(fetchMock.mock.calls.length).toBe(callsBefore)
    expect(storedSave()).toBeNull()
    input.remove()
  })
})

describe('blocked storage on the card', () => {
  it('keeps the save in memory and shows Not saving in this browser on History', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    mockBackend()
    renderApp('/')
    await screen.findByRole('heading', { level: 1, name: 'lacuna' })
    fireEvent.click(screen.getByRole('button', { name: /Guess mode/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Reveal' }))

    expect(screen.getByRole('button', { name: 'Your score and history' })).toHaveTextContent('32 pts')
    fireEvent.keyDown(document.body, { key: 'h' })
    expect(await screen.findByRole('heading', { level: 1, name: 'Your words' })).toBeInTheDocument()
    expect(screen.getByText('Not saving in this browser')).toBeInTheDocument()
    expect(screen.getByText('lacuna')).toBeInTheDocument()
    expect(screen.getByText('+32')).toBeInTheDocument()
  })
})

describe('error edge cases', () => {
  it('retries a failed Next with the pending view action', async () => {
    let randomCalls = 0
    mockApi((url) => {
      if (url.pathname === '/api/random') {
        randomCalls += 1
        if (randomCalls === 1) return makeResponse(lacuna)
        if (randomCalls === 2) return makeResponse({ error: 'down' }, false, 500)
        return makeResponse(gap)
      }
      if (url.pathname === '/api/today') return makeResponse(quotidian)
      if (url.pathname.endsWith('/related')) {
        const slug = url.pathname.split('/')[3]
        return makeResponse({ slug, related: slug === 'lacuna' ? lacuna.related : [] })
      }
      return makeResponse({ error: 'not found' }, false, 404)
    })
    renderApp('/')
    await screen.findByRole('heading', { level: 1, name: 'lacuna' })
    fireEvent.click(screen.getByRole('button', { name: 'Next word' }))
    const alert = await screen.findByRole('alert')
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'gap' })).toBeInTheDocument()
    expect(storedSave().words.gap.actions).toEqual({ view: 1 })
    expect(storedSave().total).toBe(16)
  })
})

describe('error messages', () => {
  it('says an unknown word is missing and offers Next instead of a retry', async () => {
    mockBackend()
    renderApp('/w/notaword')
    const alert = await screen.findByRole('alert')
    expect(within(alert).getByText("We don't have that word")).toBeInTheDocument()
    expect(within(alert).queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
    fireEvent.click(within(alert).getByRole('button', { name: 'Next word' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'lacuna' })).toBeInTheDocument()
  })

  it('tells rate limiting, server trouble and a lost connection apart', async () => {
    for (const [status, text] of [
      [429, /Too many requests/],
      [500, /The server had a problem/],
      [null, /Check your connection/],
    ] as const) {
      mockApi(() => {
        if (status === null) throw new TypeError('Failed to fetch')
        return makeResponse({ error: 'x' }, false, status)
      })
      const { unmount } = renderApp('/')
      expect(await screen.findByRole('alert')).toHaveTextContent(text)
      unmount()
    }
  })
})

describe('words and saves that need care', () => {
  it('treats "constructor" like any other word', async () => {
    const constructor = makeCard({ slug: 'constructor', score: 59 })
    const words: Record<string, typeof constructor> = { constructor }
    mockBackend({ words })
    renderApp('/w/constructor')
    await screen.findByRole('heading', { level: 1, name: 'constructor' })
    expect(screen.getByText('New')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Guess mode/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Reveal' }))
    expect(screen.getByText('Seen 1×')).toBeInTheDocument()
    expect(storedSave().total).toBe(59)
  })

  it('adds to what another tab saved even when no storage event arrived', async () => {
    mockBackend({ random: () => [lacuna, sedulous] })
    renderApp('/')
    await screen.findByRole('heading', { level: 1, name: 'lacuna' })
    const other = { score: 16, band: 1, count: 1, actions: { view: 1 }, first: '', last: '' }
    localStorage.setItem(SAVE_KEY, JSON.stringify({ v: 1, total: 16, words: { gap: other } }))

    fireEvent.click(screen.getByRole('button', { name: 'Next word' }))
    await screen.findByRole('heading', { level: 1, name: 'sedulous' })
    expect(Object.keys(storedSave().words)).toEqual(['gap', 'sedulous'])
    expect(storedSave().total).toBe(16 + 45)
  })

  it('never overwrites a save it could neither read nor back up', async () => {
    localStorage.setItem(SAVE_KEY, '{not json')
    const setItem = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (key === BACKUP_KEY) throw new Error('quota')
      setItem.call(this, key, value)
    })
    mockBackend({ random: () => [lacuna, sedulous] })
    renderApp('/')
    await screen.findByRole('heading', { level: 1, name: 'lacuna' })
    fireEvent.click(screen.getByRole('button', { name: 'Next word' }))
    await screen.findByRole('heading', { level: 1, name: 'sedulous' })
    expect(localStorage.getItem(SAVE_KEY)).toBe('{not json')
    expect(screen.getByRole('button', { name: 'Your score and history' })).toHaveTextContent('45 pts')
  })

  it('shows the citation under a quotation', async () => {
    const quoted = makeCard({ slug: 'quoted', example: 'A line.', exampleRef: '1900, A. Writer' })
    mockBackend({ words: { quoted } })
    renderApp('/w/quoted')
    expect(await screen.findByText('1900, A. Writer')).toBeInTheDocument()
  })
})

describe('accessibility and layout structure', () => {
  it('focuses and announces a new card after Next and keeps focus after Reveal', async () => {
    mockBackend({
      random: (band) => (band === 2 ? [lacuna, sedulous] : lacuna),
    })
    renderApp('/')
    const heading = await screen.findByRole('heading', { level: 1, name: 'lacuna' })
    expect(screen.getByText('Showing lacuna')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Next word' }))
    const nextHeading = await screen.findByRole('heading', { level: 1, name: 'sedulous' })
    await waitFor(() => expect(document.activeElement).toBe(nextHeading))
    expect(screen.getByText('Showing sedulous')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Guess mode/ }))
    const reveal = screen.getByRole('button', { name: 'Reveal' })
    reveal.focus()
    fireEvent.click(reveal)
    await waitFor(() => expect(document.activeElement).toBe(nextHeading))
    expect(heading).not.toBeInTheDocument()
  })

  it('keeps Next usable in the mobile action bar after an error', async () => {
    mockApi((url) => {
      if (url.pathname === '/api/random') return makeResponse({ error: 'down' }, false, 500)
      if (url.pathname === '/api/today') return makeResponse(quotidian)
      return makeResponse({ error: 'not found' }, false, 404)
    })
    renderApp('/')
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy share link' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Reveal' })).toBeDisabled()
    const bar = screen.getByLabelText('Card actions')
    expect(within(bar).getByRole('button', { name: 'Next word' })).toBeEnabled()
  })

  it('places related words inside the card on narrow screens and beside it on wide screens', async () => {
    const mockMatch = (matches: boolean) =>
      vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
        matches,
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList)

    mockBackend()
    const narrowMock = mockMatch(false)
    const narrow = renderApp('/w/lacuna')
    await screen.findByRole('heading', { level: 1, name: 'lacuna' })
    const card = screen.getByRole('region', { name: 'Word card' })
    expect(within(card).getByRole('region', { name: 'Related words' })).toBeInTheDocument()
    narrow.unmount()
    narrowMock.mockRestore()

    mockMatch(true)
    renderApp('/w/lacuna')
    await screen.findByRole('heading', { level: 1, name: 'lacuna' })
    const wideCard = screen.getByRole('region', { name: 'Word card' })
    expect(within(wideCard).queryByRole('region', { name: 'Related words' })).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Related words' })).toBeInTheDocument()
  })
})

describe('navigation from exact and today cards', () => {
  it('Next from an exact card navigates to the random root and records the new card once', async () => {
    const fetchMock = mockBackend({ random: () => sedulous })
    renderApp('/w/lacuna')
    await screen.findByRole('heading', { level: 1, name: 'lacuna' })
    fireEvent.click(screen.getByRole('button', { name: 'Next word' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'sedulous' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Random' })).toHaveAttribute('aria-current', 'page')
    expect(storedSave().total).toBe(45)
    expect(storedSave().words.sedulous).toMatchObject({ count: 1, actions: { view: 1 } })
    expect(storedSave().words.lacuna).toBeUndefined()
    const urls = fetchMock.mock.calls.map((call) => String(call[0]))
    expect(urls.filter((url) => url.startsWith('/api/random'))).toHaveLength(1)
    expect(urls).not.toContain('/api/word/sedulous')
  })

  it('changing rarity from an exact card loads that band and returns to the root', async () => {
    const fetchMock = mockBackend()
    renderApp('/w/lacuna')
    await screen.findByRole('heading', { level: 1, name: 'lacuna' })
    fireEvent.click(screen.getByRole('button', { name: 'Obscure' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'susurrus' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Random' })).toHaveAttribute('aria-current', 'page')
    expect(localStorage.getItem('wah:band')).toBe('3')
    expect(storedSave().words.susurrus).toMatchObject({ band: 3, actions: { view: 1 } })
    const urls = fetchMock.mock.calls.map((call) => String(call[0]))
    expect(urls).toContain('/api/random?band=3')
  })
})
