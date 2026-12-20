import { expect, test, type Page } from '@playwright/test'

interface SaveEntry {
  score: number
  band: number
  count: number
  actions: Record<string, number>
  first: string
  last: string
}

interface Save {
  v: 1
  total: number
  words: Record<string, SaveEntry>
}

async function storedSave(page: Page): Promise<Save | null> {
  const raw = await page.evaluate(() => window.localStorage.getItem('wah:save:v1'))
  return raw ? (JSON.parse(raw) as Save) : null
}

test('full card flow: open, next, reveal, related, share, reopen, history score', async ({ page, context }) => {
  await page.goto('/')
  const heading = page.getByRole('heading', { level: 1 })
  await expect(heading).toBeVisible()
  const first = (await heading.textContent()) ?? ''
  expect(first.length).toBeGreaterThan(0)
  await expect(page.getByRole('button', { name: 'Your score and history' })).toContainText('0 pts')
  expect(await storedSave(page)).toBeNull()

  await page.getByRole('button', { name: 'Next word' }).click()
  await expect(heading).not.toHaveText(first)
  const nextSlug = (await heading.textContent()) ?? ''
  const afterNext = await storedSave(page)
  expect(afterNext).not.toBeNull()
  expect(afterNext?.total).toBe(0)
  expect(afterNext?.words[nextSlug]).toMatchObject({ score: 0, band: 2, count: 1, actions: { view: 1 } })
  expect(afterNext?.words[first]).toBeUndefined()
  await expect(page.getByRole('button', { name: 'Your score and history' })).toContainText('0 pts')

  await page.goto('/w/quotidian')
  await expect(heading).toHaveText('quotidian')
  expect((await storedSave(page))?.total).toBe(0)
  const cardRegion = page.getByRole('region', { name: 'Word card' })

  // Every other word in its band is related, so there are no choices to offer.
  await expect(cardRegion.getByText('Definition hidden. Make your guess, then tap Reveal.')).toBeVisible()
  await expect(cardRegion.getByText('Ordinary; part of everyday life.')).toHaveCount(0)
  await page.getByRole('button', { name: 'Reveal' }).click()
  await expect(cardRegion.getByText('Ordinary; part of everyday life.')).toBeVisible()
  const afterReveal = await storedSave(page)
  expect(afterReveal?.total).toBe(0)
  expect(afterReveal?.words.quotidian).toMatchObject({ score: 0, band: 1, count: 1, actions: { reveal: 1 } })

  const related = page.getByRole('region', { name: 'Related words' })
  await expect(related.getByRole('button')).toHaveCount(8)
  await related.getByRole('button', { name: /^gap\b/ }).click()
  await expect(page).toHaveURL(/\/w\/gap$/)
  await expect(heading).toHaveText('gap')
  const afterRelated = await storedSave(page)
  expect(afterRelated?.total).toBe(0)
  expect(afterRelated?.words.quotidian).toMatchObject({ count: 2, actions: { reveal: 1, related: 1 } })
  expect(afterRelated?.words.gap).toBeUndefined()

  await page.getByRole('button', { name: 'An opening or unfilled space between things.' }).click()
  await expect(cardRegion.getByText('Correct! +16 pts')).toBeVisible()
  await page.getByRole('button', { name: 'Copy share link' }).click()
  await expect(page.locator('.share-status')).toHaveText('Link copied')
  const afterShare = await storedSave(page)
  expect(afterShare?.total).toBe(16)
  expect(afterShare?.words.gap).toMatchObject({ score: 16, band: 1, count: 2, actions: { correct: 1, share: 1 } })

  const sharedUrl = await page.evaluate(() => navigator.clipboard.readText())
  expect(sharedUrl).toBe(`${new URL(page.url()).origin}/w/gap`)

  const reopened = await context.newPage()
  await reopened.goto(sharedUrl)
  await expect(reopened.getByRole('heading', { level: 1 })).toHaveText('gap')
  await expect(reopened.getByText('An opening or unfilled space between things.')).toBeVisible()
  expect((await storedSave(reopened))?.total).toBe(16)

  await reopened.getByRole('link', { name: 'History' }).click()
  await expect(reopened.getByRole('heading', { level: 1, name: 'Your words' })).toBeVisible()
  const stats = reopened.locator('.stats')
  await expect(stats).toContainText('Score16')
  await expect(stats).toContainText('Words3')
  await expect(stats).toContainText('Interactions5')
  const rows = reopened.getByRole('listitem')
  await expect(rows).toHaveCount(3)
  await expect(rows.filter({ hasText: 'gap' })).toContainText('+16')
  await expect(rows.filter({ hasText: 'quotidian' })).toContainText('2×')
  await expect(rows.filter({ hasText: 'quotidian' })).toContainText('+0')
  await expect(rows.filter({ hasText: nextSlug })).toContainText('+0')
})

test('rarity change loads the chosen band, stores wah:band, and survives reload', async ({ page }) => {
  await page.goto('/w/lacuna')
  const heading = page.getByRole('heading', { level: 1 })
  await expect(heading).toHaveText('lacuna')

  const responsePromise = page.waitForResponse((res) => res.url().includes('/api/random?band=3') && res.status() === 200)
  await page.getByRole('button', { name: 'Obscure' }).click()
  const card = (await (await responsePromise).json()) as { slug: string; lemma: string; band: number }
  await expect(page).toHaveURL(/\/$/)
  await expect(heading).toHaveText(card.lemma)
  await expect(page.getByRole('button', { name: 'Obscure' })).toHaveAttribute('aria-pressed', 'true')
  expect(await page.evaluate(() => window.localStorage.getItem('wah:band'))).toBe('3')

  const save = await storedSave(page)
  expect(save?.total).toBe(0)
  expect(save?.words[card.slug]).toMatchObject({ score: 0, band: 3, count: 1, actions: { view: 1 } })
  expect(card.band).toBe(3)
  await expect(page.getByRole('button', { name: 'Your score and history' })).toContainText('0 pts')

  await page.reload()
  await expect(page.getByRole('button', { name: 'Obscure' })).toHaveAttribute('aria-pressed', 'true')
  await expect(heading).toHaveText(card.lemma)
  expect((await storedSave(page))?.total).toBe(0)
})

test('Back returns to the word you left, with guess mode kept', async ({ page }) => {
  await page.goto('/')
  const heading = page.getByRole('heading', { level: 1 })
  // Only some fixture words have related links, so step to one of them.
  const related = page.getByRole('region', { name: 'Related words' }).getByRole('button')
  await page.getByRole('button', { name: /Guess mode/ }).click()
  await expect(async () => {
    if ((await related.count()) === 0) await page.keyboard.press('n')
    await expect(related.first()).toBeVisible({ timeout: 500 })
  }).toPass()
  // Back on, so the rest checks that the setting is kept.
  await page.getByRole('button', { name: /Guess mode/ }).click()
  const word = (await heading.textContent()) ?? ''

  await related.first().click()
  await expect(page).toHaveURL(/\/w\//)
  await expect(heading).not.toHaveText(word)
  await page.goBack()
  await expect(page).toHaveURL(/\/$/)
  await expect(heading).toHaveText(word)

  await page.getByRole('link', { name: 'History' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Your words' })).toBeVisible()
  await page.goBack()
  await expect(heading).toHaveText(word)
  await expect(page.getByRole('button', { name: /Guess mode/ })).toHaveAttribute('aria-pressed', 'true')
})

test('an unknown word says so and Next leads to a card at every width', async ({ page }) => {
  for (const width of [390, 834, 1280]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/w/nosuchword')
    const alert = page.getByRole('alert')
    await expect(alert).toContainText("We don't have that word")
    await expect(alert.getByRole('button', { name: 'Try again' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Next word' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(alert).toHaveCount(0)
  }
})

test('the saved theme is applied before the app script runs', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.addInitScript(() => window.localStorage.setItem('wah:theme', 'dark'))
  await page.route('**/assets/*.js', (route) => route.abort())
  await page.goto('/')
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(15, 17, 21)')
})

test('laptop side panels are stacked 16px apart however tall the card is', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/w/gap')
  await expect(page.locator('.today-panel')).toBeVisible()
  // Stand in for a long entry; the fixture words are all short.
  await page.locator('.card').evaluate((el) => {
    el.style.minHeight = '900px'
  })
  const today = await page.locator('.today-panel').boundingBox()
  const keyboard = await page.locator('.keyboard-panel').boundingBox()
  expect(Math.round((keyboard?.y ?? 0) - ((today?.y ?? 0) + (today?.height ?? 0)))).toBe(16)
})

test('today is the deterministic rare word from /api/today', async ({ page, request }) => {
  const response = await request.get('/api/today')
  expect(response.ok()).toBe(true)
  const today = (await response.json()) as { slug: string; lemma: string; definition: string; band: number }
  expect(today.band).toBe(2)

  await page.goto('/today')
  const heading = page.getByRole('heading', { level: 1 })
  await expect(heading).toHaveText(today.lemma)
  expect(await storedSave(page)).toBeNull()
  await page.getByRole('button', { name: 'Reveal' }).click()
  await expect(page.getByRole('region', { name: 'Word card' }).getByText(today.definition)).toBeVisible()

  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  const panel = page.getByRole('region', { name: "Today's word" })
  await expect(panel).toBeVisible()
  await expect(panel).toContainText(today.lemma)
  // The panel would give the answer away while guess mode is on.
  await expect(panel).not.toContainText(today.definition)
  await page.getByRole('button', { name: /Guess mode/ }).click()
  await expect(panel).toContainText(today.definition)
  await panel.getByRole('link', { name: "Open today's word" }).click()
  await expect(page).toHaveURL(/\/today$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(today.lemma)
})

test('empty history and two-tap clear', async ({ page }) => {
  await page.goto('/history')
  await expect(page.getByRole('heading', { level: 1, name: 'Your words' })).toBeVisible()
  await expect(page.getByText('No words yet. Every word you open, reveal, share or explore adds to this list.')).toBeVisible()
  await expect(page.getByRole('listitem')).toHaveCount(0)
  const stats = page.locator('.stats')
  await expect(stats).toContainText('Words0')
  await expect(stats).toContainText('Interactions0')
  await expect(stats).toContainText('Score0')

  const seeded: Save = {
    v: 1,
    total: 32,
    words: {
      lacuna: {
        score: 32,
        band: 2,
        count: 1,
        actions: { reveal: 1 },
        first: '2026-12-19T12:00:00.000Z',
        last: '2026-12-19T12:00:00.000Z',
      },
    },
  }
  await page.evaluate((save) => window.localStorage.setItem('wah:save:v1', JSON.stringify(save)), seeded)
  await page.reload()
  await expect(page.getByRole('listitem')).toHaveCount(1)
  await expect(page.getByRole('listitem')).toContainText('Rare · last Dec 19 · reveal 1')
  await expect(stats).toContainText('Score32')

  await page.getByRole('button', { name: 'View save data' }).click()
  await expect(page.locator('.save-json')).toContainText('"total": 32')
  await page.getByRole('button', { name: 'Hide save data' }).click()

  await page.getByRole('button', { name: 'Clear history' }).click()
  await expect(page.getByRole('button', { name: 'Tap again to clear' })).toBeVisible()
  await expect(page.getByRole('listitem')).toHaveCount(1)
  expect(await storedSave(page)).not.toBeNull()

  await page.getByRole('button', { name: 'Tap again to clear' }).click()
  await expect(page.getByText('No words yet. Every word you open, reveal, share or explore adds to this list.')).toBeVisible()
  await expect(page.getByRole('listitem')).toHaveCount(0)
  expect(await storedSave(page)).toBeNull()
})

test('theme toggle persists and system dark is followed without an override', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/about')
  await expect(page.getByRole('heading', { level: 1, name: 'About words are hard' })).toBeVisible()
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  await expect.poll(background).toBe('rgb(255, 255, 255)')
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBeUndefined()

  await page.getByRole('button', { name: 'Switch light or dark theme' }).click()
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark')
  expect(await page.evaluate(() => window.localStorage.getItem('wah:theme'))).toBe('dark')
  await expect.poll(background).toBe('rgb(15, 17, 21)')

  await page.reload()
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark')
  await expect.poll(background).toBe('rgb(15, 17, 21)')

  await page.getByRole('button', { name: 'Switch light or dark theme' }).click()
  expect(await page.evaluate(() => window.localStorage.getItem('wah:theme'))).toBe('light')
  await expect.poll(background).toBe('rgb(255, 255, 255)')

  await page.emulateMedia({ colorScheme: 'dark' })
  await page.evaluate(() => window.localStorage.removeItem('wah:theme'))
  await page.reload()
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBeUndefined()
  await expect.poll(background).toBe('rgb(15, 17, 21)')
})

test('the choices never use the word itself', async ({ page }) => {
  const choices = page.getByRole('group', { name: 'Choose the definition' }).getByRole('button')
  // Another word in the same band is defined as "A pause or gap in a sequence or activity."
  // The choices are random, so look more than once.
  for (let i = 0; i < 8; i++) {
    await page.goto('/w/gap')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('gap')
    await expect(choices).toHaveCount(4)
    await expect(choices.filter({ hasText: /gap/i })).toHaveCount(0)
  }
})

test('keyboard shortcuts reveal, change rarity, next word and open history', async ({ page }) => {
  await page.goto('/w/lacuna')
  const heading = page.getByRole('heading', { level: 1 })
  await expect(heading).toHaveText('lacuna')

  const cardRegion = page.getByRole('region', { name: 'Word card' })
  const choices = page.getByRole('group', { name: 'Choose the definition' }).getByRole('button')
  await expect(choices).toHaveCount(4)
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('Space')
  await expect(choices).toHaveCount(0)
  await expect(cardRegion.getByText('A gap or missing part, especially in a text or an argument.')).toBeVisible()
  expect((await storedSave(page))?.total).toBe(0)

  await page.keyboard.press('3')
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('button', { name: 'Obscure' })).toHaveAttribute('aria-pressed', 'true')
  await expect(heading).not.toHaveText('lacuna')
  const obscureSlug = (await heading.textContent()) ?? ''
  expect(await page.evaluate(() => window.localStorage.getItem('wah:band'))).toBe('3')
  const afterBand = await storedSave(page)
  expect(afterBand?.total).toBe(0)
  expect(afterBand?.words[obscureSlug]).toMatchObject({ band: 3, count: 1, actions: { view: 1 } })

  await page.keyboard.press('n')
  await expect(heading).not.toHaveText(obscureSlug)
  const nextSlug = (await heading.textContent()) ?? ''
  const afterNext = await storedSave(page)
  expect(afterNext?.total).toBe(0)
  expect(afterNext?.words[nextSlug]).toMatchObject({ band: 3, count: 1, actions: { view: 1 } })

  await page.keyboard.press('h')
  await expect(page).toHaveURL(/\/history$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Your words' })).toBeVisible()
  await expect(page.locator('.stats')).toContainText('Score0')
})

test('about page and footer show licenses and links', async ({ page }) => {
  await page.goto('/about')
  await expect(page.getByRole('heading', { level: 1, name: 'About words are hard' })).toBeVisible()
  const about = page.getByRole('region', { name: 'About' })
  await expect(about.getByRole('link', { name: 'Wiktionary' }).first()).toHaveAttribute('href', 'https://en.wiktionary.org/')
  await expect(about.getByRole('link', { name: 'Open English WordNet' }).first()).toHaveAttribute('href', 'https://en-word.net/')
  await expect(about.getByRole('link', { name: 'CC BY-SA 4.0' }).first()).toHaveAttribute('href', 'https://creativecommons.org/licenses/by-sa/4.0/')
  await expect(about.getByRole('link', { name: 'CC BY 4.0' }).first()).toHaveAttribute('href', 'https://creativecommons.org/licenses/by/4.0/')
  await expect(about.getByRole('link', { name: 'SUBTLEX-US' }).first()).toHaveAttribute(
    'href',
    'https://www.ugent.be/pp/experimentele-psychologie/en/research/documents/subtlexus',
  )
  await expect(about.getByRole('link', { name: 'OpenLexicon' })).toHaveAttribute('href', 'https://github.com/chrplr/openlexicon')
  await expect(about.getByRole('link', { name: 'GNU Free Documentation License' }).first()).toHaveAttribute(
    'href',
    'https://www.gnu.org/licenses/fdl-1.3.html',
  )
  await expect(about).toContainText('Boris New and Marc Brysbaert')
  await expect(about).toContainText('filtered and adapted')
  await expect(about).toContainText('change rarity')

  const footer = page.getByRole('contentinfo')
  await expect(footer).toContainText('Definitions from Wiktionary (CC BY-SA 4.0) · Related words from Open English WordNet (CC BY 4.0) · Your history stays in this browser')
  await expect(footer).toContainText('Frequency ranks derived from SUBTLEX-US by New & Brysbaert / OpenLexicon (CC BY-SA 4.0)')
  const github = footer.getByRole('link', { name: 'Source code on GitHub' })
  await expect(github).toBeVisible()
  await expect(github).toHaveAttribute('href', 'https://github.com/beanthemoonman/words-are-hard')
  await expect(footer.getByRole('link', { name: 'Wiktionary' })).toHaveAttribute('href', 'https://en.wiktionary.org/')
  await expect(footer.getByRole('link', { name: 'Open English WordNet' })).toHaveAttribute('href', 'https://en-word.net/')
  await expect(footer.getByRole('link', { name: 'SUBTLEX-US' })).toHaveAttribute(
    'href',
    'https://www.ugent.be/pp/experimentele-psychologie/en/research/documents/subtlexus',
  )
  await expect(footer.getByRole('link', { name: 'OpenLexicon' })).toHaveAttribute('href', 'https://github.com/chrplr/openlexicon')
  await expect(footer.getByRole('link', { name: 'GFDL' })).toHaveAttribute(
    'href',
    'https://www.gnu.org/licenses/fdl-1.3.html',
  )

  await page.goto('/w/lacuna')
  const source = page.getByRole('link', { name: 'Source: Wiktionary' })
  await expect(source).toHaveAttribute('href', 'https://en.wiktionary.org/wiki/lacuna')
  await expect(source).toHaveAttribute('target', '_blank')
})

test('a lost connection shows the error and Try again recovers', async ({ page, context }) => {
  await page.goto('/w/lacuna')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('lacuna')

  await context.setOffline(true)
  await page.keyboard.press('n')
  const alert = page.getByRole('alert')
  await expect(alert).toContainText("Couldn't load a word")
  await expect(alert).toContainText('Check your connection, then try again. Your saved words are still on this device.')
  expect(await storedSave(page)).toBeNull()

  await context.setOffline(false)
  await alert.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(alert).toHaveCount(0)
  expect(Object.keys((await storedSave(page))?.words ?? {})).toHaveLength(1)
})

test.describe('responsive layout', () => {
  test('mobile menu, bottom bar, and laptop side panels', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/w/lacuna')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('lacuna')

    const menu = page.getByRole('button', { name: 'Open menu' })
    await expect(menu).toBeVisible()
    const nav = page.getByRole('navigation', { name: 'Main' })
    await expect(nav).toBeHidden()
    await menu.click()
    await expect(page.getByRole('button', { name: 'Close menu' })).toHaveAttribute('aria-expanded', 'true')
    await expect(nav).toBeVisible()
    await nav.getByRole('link', { name: 'History' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Your words' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Back to words' })).toBeVisible()
    await expect(nav).toBeHidden()
    await page.getByRole('button', { name: 'Back to words' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    await page.goto('/w/lacuna')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('lacuna')
    await expect
      .poll(() => page.locator('.actions').evaluate((el) => getComputedStyle(el).position))
      .toBe('fixed')
    await expect(page.locator('.share-label')).toBeHidden()
    await expect(page.locator('.today-panel')).toBeHidden()
    expect(await page.locator('.word-title').evaluate((el) => getComputedStyle(el).fontSize)).toBe('36px')
    const bar = await page.locator('.actions').boundingBox()
    expect(bar).not.toBeNull()
    expect(Math.round((bar?.y ?? 0) + (bar?.height ?? 0))).toBeGreaterThanOrEqual(844)

    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/w/lacuna')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('lacuna')
    await expect(page.getByRole('button', { name: 'Open menu' })).toBeHidden()
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
    await expect(page.locator('.share-label')).toBeVisible()
    await expect
      .poll(() => page.locator('.actions').evaluate((el) => getComputedStyle(el).position))
      .toBe('static')
    await expect(page.locator('.today-panel')).toBeVisible()
    expect(await page.locator('.word-title').evaluate((el) => getComputedStyle(el).fontSize)).toBe('52px')
    const finePointer = await page.evaluate(() => window.matchMedia('(pointer: fine)').matches)
    if (finePointer) await expect(page.locator('.keyboard-panel')).toBeVisible()
    else await expect(page.locator('.keyboard-panel')).toBeHidden()

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/w/lacuna')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('lacuna')
    expect(await page.locator('.word-title').evaluate((el) => getComputedStyle(el).fontSize)).toBe('64px')
  })

  test('tablet shows nav links, a 600px card, 48px word, related in card before actions', async ({ page }) => {
    await page.setViewportSize({ width: 834, height: 1112 })
    await page.goto('/w/lacuna')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('lacuna')
    await expect(page.getByRole('button', { name: 'Open menu' })).toBeHidden()
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
    expect(await page.locator('.word-title').evaluate((el) => getComputedStyle(el).fontSize)).toBe('48px')
    const cardBox = await page.locator('.card').boundingBox()
    expect(cardBox).not.toBeNull()
    expect(cardBox?.width ?? 9999).toBeLessThanOrEqual(600)
    await expect
      .poll(() => page.locator('.actions').evaluate((el) => getComputedStyle(el).position))
      .toBe('static')

    await page.getByRole('button', { name: 'Reveal' }).click()
    const card = page.getByRole('region', { name: 'Word card' })
    const related = card.getByRole('region', { name: 'Related words' })
    await expect(related).toBeVisible()
    const relatedBox = await related.boundingBox()
    const sourceBox = await page.getByRole('link', { name: 'Source: Wiktionary' }).boundingBox()
    const actionsBox = await page.locator('.actions').boundingBox()
    expect((relatedBox?.y ?? 0) < (sourceBox?.y ?? 0)).toBe(true)
    expect((sourceBox?.y ?? 0) < (actionsBox?.y ?? 0)).toBe(true)
  })

  test('dark theme applies wireframe tokens at mobile and laptop widths', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/w/lacuna')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('lacuna')
    const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
    const ink = () => page.evaluate(() => getComputedStyle(document.body).color)
    const cardBg = () => page.evaluate(() => getComputedStyle(document.querySelector('.card') as Element).backgroundColor)
    await expect.poll(bg).toBe('rgb(15, 17, 21)')
    await expect.poll(ink).toBe('rgb(236, 238, 243)')
    await expect.poll(cardBg).toBe('rgb(20, 23, 29)')
    expect(await page.locator('.word-title').evaluate((el) => getComputedStyle(el).fontSize)).toBe('36px')
    await expect
      .poll(() => page.locator('.actions').evaluate((el) => getComputedStyle(el).position))
      .toBe('fixed')

    await page.setViewportSize({ width: 1024, height: 820 })
    await page.goto('/w/lacuna')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('lacuna')
    await expect.poll(bg).toBe('rgb(15, 17, 21)')
    await expect.poll(cardBg).toBe('rgb(20, 23, 29)')
    expect(await page.locator('.word-title').evaluate((el) => getComputedStyle(el).fontSize)).toBe('52px')
    await expect(page.locator('.today-panel')).toBeVisible()
  })

  test('mobile menu works by keyboard and focus survives card transitions', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/w/lacuna')
    const heading = page.getByRole('heading', { level: 1 })
    await expect(heading).toHaveText('lacuna')

    const menu = page.getByRole('button', { name: 'Open menu' })
    await menu.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('button', { name: 'Close menu' })).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Random' })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Today' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: 'Open menu' })).toBeFocused()
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden()

    await page.getByRole('button', { name: 'Next word' }).click()
    await expect(heading).not.toHaveText('lacuna')
    await expect(heading).toBeFocused()
    await page.getByRole('button', { name: 'Reveal' }).click()
    await expect(heading).toBeFocused()
  })

  test('reduced motion disables the card fade animation', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/w/lacuna')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('lacuna')
    const animation = await page
      .locator('.card-content')
      .evaluate((el) => getComputedStyle(el).animationName)
    expect(animation).toBe('none')
  })

  test('visible controls meet the 44px touch target at mobile and tablet widths', async ({ page }) => {
    for (const viewport of [
      { width: 390, height: 844 },
      { width: 834, height: 1112 },
    ]) {
      await page.setViewportSize(viewport)
      await page.goto('/w/lacuna')
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('lacuna')
      await expect(page.locator('.choice')).toHaveCount(4)
      const small = await page
        .locator('button:visible, .related-item:visible, .source-link:visible, .nav-link:visible')
        .evaluateAll((elements) =>
          elements
            .map((el) => ({
              label: ((el.getAttribute('aria-label') || el.textContent || '').trim()).slice(0, 40),
              height: el.getBoundingClientRect().height,
            }))
            .filter((item) => item.height < 44),
        )
      expect(small).toEqual([])
    }
  })

  test('keyboard Tab traversal reaches card controls with a visible outline', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/w/lacuna')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('lacuna')
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    const labels: string[] = []
    for (let i = 0; i < 25; i += 1) {
      await page.keyboard.press('Tab')
      const info = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null
        if (!el || el === document.body) return null
        const style = getComputedStyle(el)
        return {
          tag: el.tagName,
          label: ((el.getAttribute('aria-label') || el.textContent || '').trim()).slice(0, 80),
          outlineStyle: style.outlineStyle,
          outlineWidth: style.outlineWidth,
        }
      })
      if (!info) continue
      labels.push(info.label)
      if (info.tag === 'BUTTON' || info.tag === 'A') {
        expect(info.outlineStyle).not.toBe('none')
        expect(parseFloat(info.outlineWidth)).toBeGreaterThanOrEqual(1)
      }
      if (labels.includes('Next word') && labels.includes('About') && labels.includes('Your score and history')) {
        break
      }
    }
    for (const label of [
      'words are hard',
      'Random',
      'About',
      'Your score and history',
      'Switch light or dark theme',
      'Guess mode',
      'A gap or missing part, especially in a text or an argument.',
      'Source: Wiktionary',
      'Copy share link',
      'Next word',
    ]) {
      expect(labels).toContain(label)
    }
  })
})

test('corrupt and unknown-version saves are backed up and replaced on next interaction', async ({ page }) => {
  await page.goto('/w/lacuna')
  const heading = page.getByRole('heading', { level: 1 })
  await expect(heading).toHaveText('lacuna')
  const cases = [
    '{not json',
    JSON.stringify({ v: 99, total: 10, words: {} }),
  ]
  for (const raw of cases) {
    await page.evaluate((value) => {
      window.localStorage.clear()
      window.localStorage.setItem('wah:save:v1', value)
    }, raw)
    await page.reload()
    await expect(heading).toHaveText('lacuna')
    expect(await page.evaluate(() => window.localStorage.getItem('wah:save:backup'))).toBe(raw)
    expect(await page.evaluate(() => window.localStorage.getItem('wah:save:v1'))).toBeNull()

    await page.getByRole('button', { name: 'A gap or missing part, especially in a text or an argument.' }).click()
    const save = await storedSave(page)
    expect(save?.v).toBe(1)
    expect(save?.total).toBe(32)
    expect(save?.words.lacuna).toMatchObject({ count: 1, actions: { correct: 1 } })
  }
})

test('blocked storage keeps the save in memory and shows the History notice', async ({ page }) => {
  await page.addInitScript(() => {
    const fail = () => {
      throw new DOMException('blocked', 'SecurityError')
    }
    Storage.prototype.getItem = fail
    Storage.prototype.setItem = fail
    Storage.prototype.removeItem = fail
  })
  await page.goto('/w/lacuna')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('lacuna')
  await page.getByRole('button', { name: 'A gap or missing part, especially in a text or an argument.' }).click()
  await expect(page.getByRole('button', { name: 'Your score and history' })).toContainText('32 pts')
  await page.getByRole('button', { name: 'Your score and history' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Your words' })).toBeVisible()
  await expect(page.getByText('Not saving in this browser')).toBeVisible()
  await expect(page.getByRole('listitem')).toHaveCount(1)
  await expect(page.getByRole('listitem')).toContainText('lacuna')
  await expect(page.locator('.stats')).toContainText('Score32')
})

test('storage events reload and clear the save across two tabs', async ({ page, context }) => {
  await page.goto('/history')
  await expect(page.getByRole('heading', { level: 1, name: 'Your words' })).toBeVisible()
  const second = await context.newPage()
  await second.goto('/history')
  const seeded = {
    v: 1,
    total: 32,
    words: {
      lacuna: {
        score: 32,
        band: 2,
        count: 1,
        actions: { view: 1 },
        first: '2026-12-19T12:00:00.000Z',
        last: '2026-12-19T12:00:00.000Z',
      },
    },
  }
  await second.evaluate((save) => window.localStorage.setItem('wah:save:v1', JSON.stringify(save)), seeded)
  await expect(page.getByRole('listitem')).toHaveCount(1)
  await expect(page.getByText('lacuna')).toBeVisible()
  await expect(page.locator('.stats')).toContainText('Score32')

  await second.evaluate(() => window.localStorage.removeItem('wah:save:v1'))
  await expect(page.getByText('No words yet. Every word you open, reveal, share or explore adds to this list.')).toBeVisible()
  await expect(page.getByRole('listitem')).toHaveCount(0)
})

test('Next does not repeat a word until the band runs out', async ({ page }) => {
  // The fixture has six rare words and the client retries a repeat five times,
  // so a repeat within three words happens about once in 700 runs.
  await page.goto('/')
  const heading = page.getByRole('heading', { level: 1 })
  await expect(heading).toBeVisible()
  const seen = [(await heading.textContent()) ?? '']
  for (let i = 0; i < 2; i += 1) {
    await page.keyboard.press('n')
    await expect(heading).not.toHaveText(seen[seen.length - 1])
    seen.push((await heading.textContent()) ?? '')
  }
  expect(new Set(seen).size).toBe(3)
})

test('opens in guess mode: a right pick scores, a wrong one does not, and Revisit asks again', async ({ page }) => {
  const answer = 'A gap or missing part, especially in a text or an argument.'
  const card = page.getByRole('region', { name: 'Word card' })
  const heading = page.getByRole('heading', { level: 1 })
  const choices = page.getByRole('group', { name: 'Choose the definition' }).getByRole('button')
  const pill = page.getByRole('button', { name: 'Your score and history' })

  await page.goto('/')
  await expect(page.getByRole('button', { name: /Guess mode/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(choices).toHaveCount(4)

  // Wrong: no points, the right answer is shown, and there is no second pick.
  await page.goto('/w/lacuna')
  await expect(card.getByText(/Origin:/)).toHaveCount(0)
  await choices.filter({ hasNotText: answer }).first().click()
  await expect(card.getByText(/^Not quite/)).toBeVisible()
  await expect(card.getByText(answer)).toBeVisible()
  await expect(card.getByText(/Origin:/)).toBeVisible()
  await expect(choices).toHaveCount(0)
  await expect(pill).toContainText('0 pts')

  // Right, picked by keyboard.
  await page.goto('/w/susurrus')
  await choices.filter({ hasText: 'A soft whispering or rustling sound.' }).focus()
  await page.keyboard.press('Enter')
  await expect(card.getByText('Correct! +71 pts')).toBeVisible()
  await expect(heading).toBeFocused()
  await expect(pill).toContainText('71 pts')

  // Revisit starts with the word left alone the longest, and it can still score.
  await page.getByRole('link', { name: 'Revisit' }).click()
  await expect(page).toHaveURL(/\/revisit$/)
  await expect(heading).toHaveText('lacuna')
  await page.reload()
  await expect(heading).toHaveText('lacuna')
  await choices.filter({ hasText: answer }).click()
  await expect(card.getByText('Correct! +32 pts')).toBeVisible()
  await expect(pill).toContainText('103 pts')

  await page.getByRole('button', { name: 'Next word' }).click()
  await expect(page).toHaveURL(/\/revisit$/)
  await expect(heading).toHaveText('susurrus')
  await choices.filter({ hasText: 'A soft whispering or rustling sound.' }).click()
  await expect(card.getByText('Correct! You already have the points for this word.')).toBeVisible()
  await expect(pill).toContainText('103 pts')
})

test('Revisit with no saved words points to a random one', async ({ page }) => {
  await page.goto('/revisit')
  await expect(page.getByRole('heading', { level: 1, name: 'No words to revisit yet' })).toBeVisible()
  await page.getByRole('link', { name: 'Get a random word' }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('group', { name: 'Choose the definition' })).toBeVisible()
})
