# Plan

Sources: the [design page](design/vocab-app-design.html) covers architecture,
data, API and CI. The [wireframes](wireframes/) cover layout, themes, history and
score. Where they disagree, this plan follows the wireframes, which are newer.

## What we are building

A word card app for fluent English speakers. Every path leads to a card, and
every action on a card leads to another one.

- **Random word** from one of three rarity bands: uncommon, rare, obscure.
- **Guess mode** is on from the start: pick the right definition out of up to four
  to earn the word's points, or tap Reveal to give up.
- **Revisit** asks about the words in your history again.
- **Related words** link to the card for a synonym or broader word.
- **Today's word** is the same for everyone, from the UTC date.
- **Share link** `/w/{slug}` reopens the exact card.
- **History and score** count the words you have interacted with and the points
  your correct guesses earned, stored only in your browser.

Not building: accounts, server-side tracking, cookies, or any server writes.

## Architecture

```
build time   kaikki.org + Open English WordNet + frequency list
                 -> cmd/builddata -> vocab.db
                                       | copied into an image layer
runtime      browser -> Go server -> vocab.db (mode=ro, immutable=1)
```

All filtering, joining and ranking happens in `builddata`, so a request is only
a few indexed reads. The image is distroless, nonroot and budgeted at 60 MB.

### Repository layout

Items marked `+` do not exist yet; create each one in the phase that needs it.

```
cmd/server/            flags, open db, HTTP routes
cmd/builddata/         offline pipeline entry point
internal/store/        schema.sql, open and create
                       + queries.sql and sqlc output (phase 2)
internal/static/       embedded frontend build
+ internal/pipeline/   kaikki, oewn, freq, bands (phase 1)
+ internal/service/    picker, today, related (phase 2)
+ internal/httpapi/    handlers, rate limit, cache headers (phase 2)
web/src/               React app
+ web/e2e/             Playwright (phase 3)
data/sources.lock.json source URLs and sha256, part of the data cache key
.github/workflows/     ci.yml
                       + data-refresh.yml (phase 4)
+ deploy/compose.yaml  (phase 5)
+ DATA-LICENSES.md     (phase 1, once the sources are fixed)
```

### API

| Endpoint | Returns | Cache-Control |
|---|---|---|
| `GET /api/random?band=2` | one card | `no-store` |
| `GET /api/word/{slug}` | one card | `public, max-age=86400` |
| `GET /api/today` | one card | `public`, until 00:00 UTC |
| `GET /api/word/{slug}/related` | up to 8 links | `public, max-age=86400` |
| `/assets/*` | hashed build files, 404 if missing | `public`, one year, `immutable` |
| any other path | the app shell, with an `ETag` | `no-cache` |
| `GET /healthz` (exists) | version, data build id | `no-store` |

Every route also answers `HEAD`. The sample card JSON is on the design page. It
also needs a `score` field, which the wireframes added later, an optional
`exampleRef`, the citation when the example is a quotation, and `decoys`, up to
three wrong definitions for guess mode.

### Schema

The schema is in [`internal/store/schema.sql`](../internal/store/schema.sql). It
differs from the design page in four ways:

- `words.score`, because the save spec says it is computed at build time.
- A `meta` table holding the data build id that `/healthz` reports.
- `examples.ref`, the citation for a quotation.
- Keys on `senses`, `examples` and `related`, so card lookups are indexed.

## Frontend

### Layout

Mobile-first, one DOM order, with `min-width` queries.

| Breakpoint | Range | Layout | Word size |
|---|---|---|---|
| Mobile | 0–767 px | Single column, actions in a bottom bar, nav behind a menu button | 36 px |
| Tablet | 768–1023 px | Nav links appear, card centered at max 600 px, actions in the card footer | 48 px |
| Laptop | 1024–1439 px | Card takes 8 of 12 columns, side panel 4: today's word, related, shortcuts | 52 px |
| Desktop | 1440+ px | Same as laptop, in a centered 1200 px container | 64 px |

- Light and dark follow the system setting; a header toggle overrides it. The
  main tokens are already in `web/src/index.css`. The seen, new, danger and
  skeleton colors are in `Screen.dc.html`.
- Every button and chip is at least 44 px tall, and no action is hover-only.
- Keys: N next, Space reveal, 1–3 rarity, H history. Hints show from 1024 px on
  fine pointers only.
- The bottom bar pads by `env(safe-area-inset-bottom)`.
- Cards cross-fade only when `prefers-reduced-motion` allows it.
- States to build: ready, guess, loading, error with retry, history, empty
  history, and empty revisit.

### Local save

`localStorage` key `wah:save:v1`, with the theme choice in `wah:theme`. The full
shape is in `SaveSpec.dc.html`.

- Score is `round(freq_rank / 1000)`. A word adds its score to the total once, on
  the first correct guess; until then its entry has a `score` of 0. Other
  interactions raise only its count. This replaces the rule in `SaveSpec.dc.html`,
  which scored the first interaction; points earned that way are kept.
- Interactions are `view`, `reveal`, `related`, `share`, `correct` and `wrong`. Loading a page
  records nothing.
- Wrap all storage access in try/catch. If storage is unavailable, keep the save
  in memory and say so on History.
- If the JSON does not parse or `v` is unknown, copy the raw string to
  `wah:save:backup` and start fresh. If that copy fails, leave the save alone and
  treat storage as unavailable. Never throw on load.
- If single words are damaged, back up the raw string, keep the rest and
  recompute the total. Unknown action names are kept.
- Re-read storage before each write, and listen for `storage` and `pageshow`, so
  two tabs do not overwrite each other.
- Clearing history takes a second tap.

## Phases

Each phase ends with an exit check. Data comes first because it is the riskiest
part: it decides the bands, the image size and whether the cards are any good.

### 0. Skeleton (done)

- [x] Server with `/healthz` and the embedded SPA, including client-side routes
- [x] `builddata` writes an empty `vocab.db` with the real schema
- [x] Vite, React and TypeScript shell with theme tokens
- [x] Dockerfile and a CI workflow with test, smoke test and size gate

### 1. Data spike

- [x] Choose the frequency list and confirm its license allows shipping ranks
- [x] Download kaikki.org English JSONL, OEWN and the list; record URLs and
      sha256 in `sources.lock.json`
- [x] Stream and filter by tags and part of speech: drop archaic, obsolete,
      slang, vulgar, proper nouns and inflected forms
- [x] Join frequency; assign `score`, `band` and contiguous `band_seq`
- [x] Join OEWN synonyms and hypernyms, keeping only targets present in `words`
- [x] VACUUM and ANALYZE, then measure file size and rows per band
- [x] Fail the build on empty glosses or an empty band
- [x] Write `DATA-LICENSES.md`
- [ ] Review 50 random words per band (user review still pending)

**Exit:** 50 random words per band look right to you, and `vocab.db` is measured.

### 2. Backend

- [x] `queries.sql` with sqlc; random pick, today and related services
- [x] The four `/api` endpoints with the cache headers above
- [x] Per-IP rate limit on `/api/*`
- [x] Tests with a fixed RNG seed against a small handcrafted fixture db built
      directly through `store.Create` (`internal/fixture`), plus one test that
      serves a database built by the pipeline

**Exit:** every endpoint passes its tests against the fixture db.

### 3. Frontend

- [x] Routes `/`, `/w/:slug`, `/today`, `/history`, `/about`
- [x] Card, rarity control, related list, side panel, and all six states
- [x] Save module with tests for scoring, corrupt data and blocked storage
- [x] Guess mode, keyboard shortcuts, theme toggle, share
- [x] Multiple choice in guess mode, on by default, and `/revisit`
- [x] Skip recently seen words: up to 200 slugs in memory for as long as
      the page is open, refetch on a repeat
- [x] Wiktionary link on every card; data licenses in the footer and on About

**Exit:** a Playwright run opens the app, taps next, reveals, follows a related
word, shares, reopens the same card, and sees the right score in History.

### 4. CI and releases

- [x] Cache `vocab.db` in CI, keyed by the hash of `sources.lock.json` and the
      pipeline and store code
- [x] golangci-lint and eslint
- [x] On merge to main: Trivy scan, push to GHCR, Playwright against the image
- [x] `data-refresh.yml`: monthly rebuild that opens a PR with a diff summary

**Exit:** a clean push produces a scanned image under the size budget.

### 5. Deploy and launch

- [ ] Pick a host that runs one container; put TLS and a CDN in front
- [ ] Cache `/api/word` and `/api/today` at the CDN, never `/api/random`
- [ ] Uptime check on `/healthz`; store no IPs long term
- [ ] Manual approval before deploy

**Exit:** a public URL serves cards, and the first monthly data PR merges cleanly.

### Later, if usage justifies it

Offline pack, ConceptNet "related ideas", topic filters, and Webster's 1913 as a
fallback for weak definitions.

## Decisions and measured data

These defaults are binding for the implementation:

- **Frequency source:** SUBTLEX-US (New & Brysbaert, distributed by OpenLexicon),
  treated as CC BY-SA 4.0. Ranks, scores and bands are derived from it; see
  `DATA-LICENSES.md`.
- **Band cutoffs and numbering:** bands 1–3 everywhere including the save, with
  rank 15,000–29,999 uncommon, 30,000–59,999 rare and 60,000+ obscure.
- **Ties and names:** words with equal counts share a rank, so every obscure word
  (one use in the corpus) scores 60. Words with at least 5 uses, 90% of them
  capitalized, are treated as names and left out.
- **Word filters:** a word is dropped when its leading sense is tagged `slur` or
  `offensive`. `derogatory` words are kept. Plural-only and singular-only nouns
  such as "tongs" and "optics" are kept.
- **Definitions that give the word away:** a word is dropped when its definition uses
  the word or its root, as in "feloniously: in a felonious manner". This removes
  about half the words. `internal/leak` compares spelling, so it misses some
  relatives ("envious", "envy") and drops a few unrelated words.
- **Definitions:** the broadest gloss of the first usable sense, unless that is
  only a heading, in which case the most specific one. Etymology trees are
  stripped. Examples are capped at 300 bytes.
- **Guess mode:** on at every page load, with one pick per word. Origin and related
  words stay hidden until the word is answered, and the today panel leaves out its
  definition, because they would give answers away. Turning guess mode off counts
  as a reveal. The wireframes have no multiple-choice screen; it uses the card's
  existing styles.
- **Decoys:** random definitions from the same band, same part of speech where
  possible, never from a related word and never using the word or its root.
  Picked per request with at most 100 indexed reads, so the schema is unchanged. A card with none offers only Reveal.
- **Revisit:** least recently used word first, always as a guess, with no rarity
  control. Words the server no longer has are skipped.
- **Going back:** a random word keeps its slug in the history entry, so Back and
  reload show the same word. "Back to words" returns to the last card.
- **Today's word:** band 2 (rare), deterministic from the UTC date.
- **Remembered band:** `localStorage` key `wah:band`.
- **Related words:** only targets that have cards are linked, synonyms first. Following a related
  word counts `related` for the card you leave; the new card counts only when
  acted on.
- **Rate limiting:** per direct client IP for now; no forwarded header is trusted.
- **Code license:** Beerware, in `LICENSE`. The data keeps its own licenses.

Measured build (2026-12-20, data build `2026-12-20.a358265149a3`):

- Band rows: 4,725 uncommon / 6,956 rare / 2,758 obscure (14,439 words total).
- `vocab.db`: 7,589,888 bytes (~7.24 MiB); 9,045 examples, 11,882 related links.
- Related coverage: 5,462 / 14,439 words (37.8%) have at least one related link
  (synonyms for 3,718 words, broader links for 3,028 words).
- The 50-words-per-band editorial review is still pending.

## Open questions

Each has a suggested default, so none of them blocks phase 1 from starting.

1. **Related words may be sparse.** Only words in the app's bands have cards, but
   the samples show common ones such as "gap" and "everyday". *Default:* show
   only words that have cards, and measure the coverage in phase 1.
2. **Words with several parts of speech.** `slug` is unique but `pos` is a single
   value. *Default:* one row per lemma, using its first Wiktionary entry.
3. **Band numbering.** The API and shortcuts use 1–3; the sample save uses 0–2.
   *Default:* 1–3 everywhere, including the save.
4. **Band cutoffs.** The wireframes suggest about 15, 30 and 60 thousand.
   *Default:* start there and adjust after phase 1.
5. **Which band today's word uses.** Neither document says. *Default:* rare.
   A data refresh can also change the day's word when the count changes.
6. **Remembering the rarity band.** The design stores the last-used band; the
   wireframes do not. *Default:* store it as `wah:band`.
7. **Following a related word.** The save spec counts it for the card you leave.
   *Default:* as specified, so the new card counts only once you act on it.
8. **Rate limiting behind a CDN.** Every request will appear to come from the
   proxy. *Default:* trust one configured client-IP header, set in phase 5.
9. **Code license.** Decided: Beerware.
