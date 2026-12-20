import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { THEME_KEY } from './save'
import { lacuna, mockBackend, renderApp } from './test/helpers'

describe('Header, navigation and theme', () => {
  it('renders logo, nav links, score pill and toggles theme with persistence', async () => {
    mockBackend()
    renderApp('/')
    await screen.findByRole('heading', { level: 1, name: 'lacuna' })

    expect(screen.getByRole('link', { name: 'words are hard' })).toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(within(nav).getByRole('link', { name: 'Random' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('link', { name: 'Today' })).toBeInTheDocument()
    expect(within(nav).getByRole('link', { name: 'Revisit' })).toBeInTheDocument()
    expect(within(nav).getByRole('link', { name: 'History' })).toBeInTheDocument()
    expect(within(nav).getByRole('link', { name: 'About' })).toBeInTheDocument()

    const pill = screen.getByRole('button', { name: 'Your score and history' })
    expect(pill).toHaveTextContent('0 pts')
    expect(pill).toHaveTextContent('0 pts · 0 words')

    expect(document.documentElement.dataset.theme).toBeUndefined()
    fireEvent.click(screen.getByRole('button', { name: 'Switch light or dark theme' }))
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('dark'))
    expect(localStorage.getItem(THEME_KEY)).toBe('dark')

    fireEvent.click(screen.getByRole('button', { name: 'Switch light or dark theme' }))
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('light'))
    expect(localStorage.getItem(THEME_KEY)).toBe('light')
  })

  it('restores a stored theme override and follows system theme without one', async () => {
    const matchMedia = vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: query === '(prefers-color-scheme: dark)',
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList)

    mockBackend()
    renderApp('/')
    await screen.findByRole('heading', { level: 1, name: 'lacuna' })
    expect(document.documentElement.dataset.theme).toBeUndefined()

    fireEvent.click(screen.getByRole('button', { name: 'Switch light or dark theme' }))
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('light'))
    expect(localStorage.getItem(THEME_KEY)).toBe('light')
    expect(matchMedia).toHaveBeenCalled()
  })

  it('restores wah:theme on load', async () => {
    localStorage.setItem(THEME_KEY, 'dark')
    mockBackend()
    renderApp('/about')
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('dark'))
  })

  it('opens and closes the accessible menu button and closes on navigation', async () => {
    mockBackend()
    renderApp('/')
    await screen.findByRole('heading', { level: 1, name: 'lacuna' })
    const menu = screen.getByRole('button', { name: 'Open menu' })
    expect(menu).toHaveAttribute('aria-expanded', 'false')
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(nav).not.toHaveClass('open')

    fireEvent.click(menu)
    expect(screen.getByRole('button', { name: 'Close menu' })).toHaveAttribute('aria-expanded', 'true')
    expect(nav).toHaveClass('open')

    fireEvent.click(within(nav).getByRole('link', { name: 'History' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Your words' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Open menu' })).toHaveAttribute('aria-expanded', 'false'))
  })

  it('closes the menu with Escape', async () => {
    mockBackend()
    renderApp('/')
    await screen.findByRole('heading', { level: 1, name: 'lacuna' })
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    expect(screen.getByRole('button', { name: 'Close menu' })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.getByRole('button', { name: 'Open menu' })).toBeInTheDocument()
  })

  it('moves focus into the open mobile menu and returns it to the menu button on Escape', async () => {
    mockBackend()
    renderApp('/')
    await screen.findByRole('heading', { level: 1, name: 'lacuna' })
    const menu = screen.getByRole('button', { name: 'Open menu' })
    fireEvent.click(menu)
    const nav = screen.getByRole('navigation', { name: 'Main' })
    const firstLink = within(nav).getByRole('link', { name: 'Random' })
    expect(document.activeElement).toBe(firstLink)

    fireEvent.keyDown(firstLink, { key: 'Escape' })
    expect(screen.getByRole('button', { name: 'Open menu' })).toBeInTheDocument()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open menu' }))
  })

  it('updates the score pill after an interaction', async () => {
    mockBackend()
    renderApp('/')
    await screen.findByRole('heading', { level: 1, name: 'lacuna' })
    fireEvent.click(screen.getByRole('button', { name: lacuna.definition }))
    const pill = screen.getByRole('button', { name: 'Your score and history' })
    expect(pill).toHaveTextContent('32 pts')
    expect(pill).toHaveTextContent('32 pts · 1 words')
  })

  it('navigates to History from the score pill and renders About with licenses', async () => {
    mockBackend()
    const { unmount } = renderApp('/')
    await screen.findByRole('heading', { level: 1, name: 'lacuna' })
    fireEvent.click(screen.getByRole('button', { name: 'Your score and history' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Your words' })).toBeInTheDocument()
    unmount()

    renderApp('/about')
    expect(screen.getByRole('heading', { level: 1, name: 'About words are hard' })).toBeInTheDocument()
    const about = screen.getByRole('region', { name: 'About' })
    expect(within(about).getAllByRole('link', { name: 'Wiktionary' })[0]).toHaveAttribute('href', 'https://en.wiktionary.org/')
    expect(within(about).getAllByRole('link', { name: 'Open English WordNet' })[0]).toHaveAttribute('href', 'https://en-word.net/')
    expect(within(about).getAllByRole('link', { name: 'CC BY-SA 4.0' })[0]).toHaveAttribute('href', 'https://creativecommons.org/licenses/by-sa/4.0/')
    expect(within(about).getAllByRole('link', { name: 'CC BY 4.0' })[0]).toHaveAttribute('href', 'https://creativecommons.org/licenses/by/4.0/')
    expect(within(about).getAllByRole('link', { name: 'SUBTLEX-US' })[0]).toHaveAttribute(
      'href',
      'https://www.ugent.be/pp/experimentele-psychologie/en/research/documents/subtlexus',
    )
    expect(within(about).getByRole('link', { name: 'OpenLexicon' })).toHaveAttribute('href', 'https://github.com/chrplr/openlexicon')
    expect(within(about).getAllByRole('link', { name: 'GNU Free Documentation License' })[0]).toHaveAttribute(
      'href',
      'https://www.gnu.org/licenses/fdl-1.3.html',
    )
    expect(about).toHaveTextContent('Boris New and Marc Brysbaert')
    expect(about).toHaveTextContent('filtered and adapted')
    expect(about).toHaveTextContent('change rarity')

    const footer = screen.getByRole('contentinfo')
    expect(footer).toHaveTextContent('Definitions from Wiktionary (CC BY-SA 4.0) · Related words from Open English WordNet (CC BY 4.0) · Your history stays in this browser')
    expect(footer).toHaveTextContent('Frequency ranks derived from SUBTLEX-US by New & Brysbaert / OpenLexicon (CC BY-SA 4.0)')
    expect(within(footer).getByRole('link', { name: 'Source code on GitHub' })).toHaveAttribute(
      'href',
      'https://github.com/beanthemoonman/words-are-hard',
    )
    expect(within(footer).getByRole('link', { name: 'Wiktionary' })).toHaveAttribute('href', 'https://en.wiktionary.org/')
    expect(within(footer).getByRole('link', { name: 'Open English WordNet' })).toHaveAttribute('href', 'https://en-word.net/')
    expect(within(footer).getByRole('link', { name: 'SUBTLEX-US' })).toHaveAttribute(
      'href',
      'https://www.ugent.be/pp/experimentele-psychologie/en/research/documents/subtlexus',
    )
    expect(within(footer).getByRole('link', { name: 'OpenLexicon' })).toHaveAttribute('href', 'https://github.com/chrplr/openlexicon')
    expect(within(footer).getByRole('link', { name: 'GFDL' })).toHaveAttribute(
      'href',
      'https://www.gnu.org/licenses/fdl-1.3.html',
    )
  })

  it('navigates to Today from the header and loads /api/today', async () => {
    const fetchMock = mockBackend()
    renderApp('/')
    await screen.findByRole('heading', { level: 1, name: 'lacuna' })
    const nav = screen.getByRole('navigation', { name: 'Main' })
    fireEvent.click(within(nav).getByRole('link', { name: 'Today' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'quotidian' })).toBeInTheDocument()
    const urls = fetchMock.mock.calls.map((call) => String(call[0]))
    expect(urls).toContain('/api/today')
  })
})
