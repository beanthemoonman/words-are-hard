export const meta = {
  name: 'implement-phases-1-4',
  description: 'Implement phases 1-4 of docs/PLAN.md through foundation, parallel build tracks, integration, verification, and fixes',
  phases: [
    { title: 'Foundation' },
    { title: 'Build' },
    { title: 'Integrate' },
    { title: 'Verify' },
    { title: 'Fix' },
  ],
}

const schema = {
  type: 'object',
  required: ['status', 'filesChanged', 'testsRun', 'sharedChangesNeeded', 'blockers'],
  properties: {
    status: { type: 'string', enum: ['ok', 'blocked', 'failed'] },
    filesChanged: { type: 'array', items: { type: 'string' } },
    testsRun: {
      type: 'array',
      items: {
        type: 'object',
        required: ['command', 'result'],
        properties: {
          command: { type: 'string' },
          result: { type: 'string' },
        },
      },
    },
    sharedChangesNeeded: { type: 'array', items: { type: 'string' } },
    blockers: { type: 'array', items: { type: 'string' } },
    notes: { type: 'string' },
    findings: {
      type: 'array',
      items: {
        type: 'object',
        required: ['severity', 'file', 'line', 'issue', 'fix'],
        properties: {
          severity: { type: 'string', enum: ['critical', 'high', 'medium', 'low'] },
          file: { type: 'string' },
          line: { type: 'integer' },
          issue: { type: 'string' },
          fix: { type: 'string' },
        },
      },
    },
  },
}

const repo = '/home/upmoon/Development/words-are-hard'
const common = [
  'Repository: ' + repo + ' (your current working directory).',
  'You start with no context. Read AGENTS.md, docs/PLAN.md, docs/design/vocab-app-design.html and the wireframes in docs/wireframes/ (Main, Screen, SaveSpec, States, History, Mobile, Tablet, Laptop, Desktop) before working.',
  'Never edit docs/design/ or docs/wireframes/. Never commit, push, or deploy. Never skip, delete, or weaken a test to make it pass.',
  'Definition of done (AGENTS.md): unit tests cover new behavior including failure/edge cases; E2E covers every user-facing flow added/changed using Playwright against the real server; make test, make build and the E2E suite pass; no skipped/deleted/weakened tests; UI matches wireframes in light and dark at mobile and laptop widths and works by keyboard; docs/PLAN.md updated (Integrate/Fix only; Fix owns final update).',
  'Open-question defaults are binding: (1) related words only from words with cards, measure coverage; (2) one row per lemma using its first Wiktionary entry; (3) bands 1-3 everywhere including save; (4) band cutoffs start 15k/30k/60k; (5) todays word is in rare band = 2; (6) remember last-used band in localStorage key wah:band; (7) following a related word counts related for the card you leave, the new card counts only when acted on; (8) rate limit uses direct IP for now, no forwarded header; (9) no code license decision needed.',
  'Unit tests and E2E must use the small fixture vocab.db, never the full dictionary download. Only the Data track full build downloads sources.',
  'Report shared files you did not edit under sharedChangesNeeded. Use blockers only for true blockers preventing completion (status blocked/failed). status is ok when your goal is complete.',
  'Return the structured schema: status, filesChanged, testsRun [{command,result}], sharedChangesNeeded, blockers, notes. Verify agents also return findings [{severity,file,line,issue,fix}] with line numbers.',
].join(' ')

const foundationPrompt = [
  common,
  'PHASE 1 FOUNDATION. Goal: create everything the three build tracks share so make test passes now, without implementing the pipeline, backend services/handlers, or frontend UI (other agents own those).',
  'Owned/shared paths you may create or edit: internal/store/ (keep schema.sql; add queries.sql, sqlc.yaml and generated typed query code covering random card by band+band_seq, card by slug, related links by slug ordered kind/freq_rank limited 8, band count by band, data build; prefer real sqlc via a pinned go run if feasible, otherwise report), internal/api/ (new Go contract types Card, RelatedLink, RelatedResponse, ErrorResponse; exact JSON matching design sample plus score field, bands 1-3, bandLabel lowercase uncommon/rare/obscure, source, dataBuild; nullable ipa/etymology/example; JSON contract test), internal/fixture/ plus cmd/fixturedb/main.go (deterministic small fixture vocab.db builder with Create(path) helper and -out CLI; at least 5-6 words per band, IPA/etymology/example/senses, synonyms and broader related links including a word with at least 9 related rows to test the 8 limit; fixed meta dataBuild; tests), web/src/types.ts (matching TS interfaces for Card/RelatedLink/RelatedResponse), web/package.json + web/package-lock.json (add react-router-dom, vitest, jsdom, @testing-library/react, @testing-library/jest-dom, @testing-library/user-event, @playwright/test, eslint, @eslint/js, typescript-eslint and minimal needed plugins; scripts test/lint/e2e), web/vitest.config.ts + setup, web/playwright.config.ts (tests will live in web/e2e, written by Integrate), web/eslint.config.js, tsconfig updates if needed, go.mod/go.sum (add golang.org/x/time/rate if backend will use it; tidy), Makefile (keep build/run/data/docker; test = go vet ./... + go test ./... + cd web && npx tsc --noEmit + vitest run; add lint, fixture, e2e targets), .gitignore (ignore data/fixture.db and generated test artifacts).',
  'Add one small passing Vitest smoke/type test so make test passes now (do not add failing tests for future features). Run go mod tidy, npm install to update the lockfile, and make test; confirm it passes. Do not implement internal/pipeline, internal/service, internal/httpapi, cmd/builddata semantics, or the UI; do not edit docs/PLAN.md. Report exact test commands/results.',
].join(' ')

const dataPrompt = [
  common,
  'PHASE 2 BUILD - DATA TRACK. Goal: implement Phase 1 Data spike of docs/PLAN.md completely.',
  'Owned paths ONLY: internal/pipeline/, cmd/builddata/, data/, DATA-LICENSES.md. If a shared file (internal/store, internal/api, internal/fixture, Makefile, go.mod, web/, CI) needs changing, report it under sharedChangesNeeded instead of editing it. Run only your own tests.',
  'Frequency list: ship one only if its license clearly allows redistributing ranks; confirm and document the license evidence; otherwise report a blocker. Scouting found SUBTLEX-US TSV at https://www.lexique.org/databases/SUBTLEX-US/SUBTLEXus74286wordstextversion.tsv (New & Brysbaert; openlexicon README states CC-BY-SA) and wordfreq (data explicitly CC BY-SA 4.0). SUBTLEX-US is plain TSV with ~74k words fitting 15k/30k/60k bands. Do not use Norvig count_1w (underlying LDC terms are restricted). Record attribution and share-alike duties in DATA-LICENSES.md.',
  'Sources: kaikki https://kaikki.org/dictionary/English/kaikki.org-dictionary-English.jsonl.gz (~534MB); Open English WordNet 2025 https://en-word.net/downloads/english-wordnet-2025.xml.gz (~11MB, CC BY 4.0; zip WNDB is also available). Pin final URLs and sha256 in data/sources.lock.json in the existing format extended as needed with name/url/sha256. Cache downloads under data/raw/ (gitignored), verify sha256, reuse valid cached files. Keep builddata flags -lock and -out (and a raw/cache dir flag defaulting to data/raw) so the Dockerfile interface works.',
  'Pipeline internal/pipeline: stream the kaikki JSONL line by line (no full load); filter out archaic, obsolete, slang, vulgar, proper nouns, inflected/form-of entries, non-single-word entries; join frequency; drop words absent from frequency or below rank 15000; one row per lemma using first Wiktionary entry; slug lowercase unique; require non-empty gloss; optional example/IPA/etymology; POS single string. Bands 1 uncommon (15000<=rank<30000), 2 rare (30000<=rank<60000), 3 obscure (rank>=60000), labels lowercase; score=round(rank/1000); contiguous band_seq 1..count per band sorted by freq_rank. OEWN: synonyms from same synset, broader from hypernyms (keep only targets present in words, no self, dedupe) and measure coverage. Write bands, words, senses (n=1 gloss), examples (n=1), related; use transactions; fail build on any empty gloss or empty band; VACUUM and ANALYZE; report file size and rows per band. Unit tests with tiny synthetic source files in internal/pipeline (filtering tags/POS, empty gloss and empty band failures, band cutoffs/band_seq/score, related target filtering, freq/OEWN parsing). Never use full download in tests.',
  'Run the full pipeline to produce data/vocab.db from real sources (not in tests), measure rows per band, file size and related coverage. Write DATA-LICENSES.md with all shipped source licenses, attribution, links, modifications. Run your own tests and go vet on your packages. In notes include frequency choice/license evidence, band counts, size, related coverage.',
].join(' ')

const backendPrompt = [
  common,
  'PHASE 2 BUILD - BACKEND TRACK. Goal: implement Phase 2 Backend of docs/PLAN.md completely.',
  'Owned paths ONLY: internal/service/, internal/httpapi/, cmd/server/. Do not edit shared files (internal/store, internal/api, internal/fixture, Makefile, go.mod, web/, CI, docs); report needed shared changes under sharedChangesNeeded. Run only your own tests.',
  'Use the Foundation shared internal/api contract types, internal/store queries, and internal/fixture for tests. Implement internal/service (picker with injectable RNG; today deterministic from UTC date in band 2 rare; related), internal/httpapi (routes, handlers, JSON errors, cache headers, per-IP rate limit middleware), and wire cmd/server while preserving /healthz and SPA fallback.',
  'Endpoints: GET /api/random?band=2 -> one card, Cache-Control no-store, band 1-3 (default 2 if omitted, 400 invalid), band_seq = 1 + rng.IntN(count) using injectable seeded RNG. GET /api/word/{slug} -> card, Cache-Control public, max-age=86400, 404 unknown. GET /api/today -> card in band 2, deterministic hash(UTC YYYY-MM-DD) mod count, Cache-Control public with max-age seconds until next 00:00 UTC, injectable clock for tests. GET /api/word/{slug}/related -> up to 8 links, Cache-Control public, max-age=86400, 404 unknown slug. GET /healthz preserves version/dataBuild no-store. Unknown /api paths return JSON 404 not SPA; wrong methods 405.',
  'Card JSON must match internal/api types exactly (slug, lemma, pos, ipa, band, bandLabel, score, definition, example, etymology, related, source https://en.wiktionary.org/wiki/<urlencoded slug>, dataBuild) and include definition/example from first sense/example. Rate limit /api/* per direct client IP only (no X-Forwarded-For yet), token bucket with sensible limit, return 429 JSON + Retry-After, configurable/disabled for unit tests, prune map. Server never writes, opens read-only as existing; no cookies/tracking/logged personal data.',
  'Tests in your packages using internal/fixture.Create temp db: every endpoint, exact cache headers, body contract, fixed seeds reproducible, invalid band 400, unknown slug 404, related limit/order, today determinism and midnight max-age boundary with fake clock, rate limit 429, unknown API path not SPA, Content-Type JSON. Run go test for your packages and go vet on them. Report exact results.',
].join(' ')

const frontendPrompt = [
  common,
  'PHASE 2 BUILD - FRONTEND TRACK. Goal: implement Phase 3 Frontend of docs/PLAN.md completely.',
  'Owned paths ONLY: web/src/ (including *.test.ts(x)). Do NOT edit web/package.json, web/vitest.config.ts, web/playwright.config.ts, web/e2e/, backend, shared config, or docs; report needed shared changes under sharedChangesNeeded. Run only your own tests (npm test in web and npx tsc --noEmit in web).',
  'Use Foundation web/src/types.ts and installed React Router. Routes: / (random card using stored band, default 2), /w/:slug (exact card), /today, /history, /about. API client calls real /api/random?band=N, /api/word/{slug}, /api/today, /api/word/{slug}/related. Page load records nothing. Build all six states: ready, guess, loading (skeleton + Finding a word...), error (role=alert, Couldn\'t load a word, Try again), history, empty history.',
  'Match docs/wireframes Screen/Main/States/History/SaveSpec and all breakpoint files: header with logo, nav Random/Today/History/About >=768 and accessible menu button <768, score pill (total pts; wide adds word count), theme toggle; rarity segmented control Uncommon/Rare/Obscure with aria-pressed and 44px targets; card badges bandLabel + score pts and Seen N×/New; Guess mode toggle; word sizes 36/48/52/64; pos · ipa; hidden placeholder vs definition; example quotes; origin; related chips in card <=1023 and side panel >=1024 with kind; Wiktionary source link on every card; Share/Reveal/Next inline >=768 and bottom bar <768 padded env(safe-area-inset-bottom); side panel >=1024 with Today\'s word (from /api/today, link /today), Related, Keyboard hints only >=1024 fine pointers; footer license text with links; About page with data licenses/attribution/links. History: Your words, stats Words/Interactions/Score, rows sorted last desc showing band/last date/action detail/count×/+score, View/Hide save data JSON, Clear history two-tap (Tap again to clear), Saved in this browser only · no account, empty message, blocked storage message Not saving in this browser, mobile Back to words bar.',
  'Theme: follow system prefers-color-scheme, header toggle overrides persisted in wah:theme and sets data-theme, light/dark tokens from Screen.dc.html (bg,surface,card,ink,mute,line,accent,accentInk,skel,track,danger,seen,seenInk,fresh,freshInk), WCAG AA contrast. Responsive min-width media queries, max 600px tablet, laptop 8/4 grid, desktop centered 1200px. Reduced-motion guard for cross-fade. Focus-visible outlines, 44px touch targets, no hover-only actions, DOM order card then related then extras.',
  'Save module (e.g. web/src/save.ts): localStorage wah:save:v1 shape {v:1,total,words:{slug:{score,band(1-3),count,actions,first,last}}}; last-used band wah:band; theme wah:theme. Wrap all storage in try/catch; blocked storage keeps in-memory save and History says Not saving in this browser; corrupt JSON or unknown v copies raw to wah:save:backup then starts fresh and never throws; listen for storage event to reload save across tabs; clear history second tap then removes key; score adds once on first interaction using card score, repeats only raise count; interactions: view on Next or rarity change showing a new card, reveal in guess mode, related when tapping related word (counts for the card left, default #7), share when link copied; first/last ISO timestamps. Unit tests for scoring/repeat, corrupt backup, blocked storage, storage event, clear two-tap, band persistence; component/hook tests for keyboard, guess, states, save behavior.',
  'Keyboard: N next, Space reveal (when hidden), 1-3 rarity, H history; ignore typing/focused inputs appropriately, prevent page scroll on space; hints shown only >=1024px fine pointers. Seen: up to 200 slugs in memory, refetch /api/random on repeat with bounded retries (handle tiny fixture pool by allowing fallback after retries, never infinite loop). Share copies absolute /w/{slug} link via clipboard with fallback and accessible feedback; record share on success. Run npm test and npx tsc --noEmit in web; report exact results.',
].join(' ')

const integratePrompt = (buildResults) => [
  common,
  'PHASE 3 INTEGRATE. Goal: apply reported shared changes, connect all tracks, write Playwright E2E tests in web/e2e/ against the real server, finish CI workflows, and make all checks pass.',
  'Build track reports (sharedChangesNeeded and notes): ' + JSON.stringify(buildResults),
  'Owned integration paths: web/e2e/, .github/workflows/ci.yml and data-refresh.yml, Dockerfile, .dockerignore, Makefile, web/playwright.config.ts, README if needed, plus shared files named in sharedChangesNeeded. Do not edit docs/design/ or docs/wireframes/. Do not edit docs/PLAN.md (Fix agent updates it). No commit/push/deploy.',
  'Apply the reported shared changes, connect data/backend/frontend, and verify the real server serves the built SPA and API from a fixture db. Write Playwright specs in web/e2e/ against the real server using the fixture db (never the full download). Playwright config should start the real server against fixture db (cmd/fixturedb or make fixture) and build/use the real frontend; cover every user-facing flow: open app, next, guess reveal, follow related word, share and reopen /w/{slug} same card, rarity change, today, history with correct score, empty history, theme toggle/dark mode, keyboard shortcuts (N/Space/1-3/H), mobile menu/bottom bar, About/licenses, and error/retry if feasible. Make tests deterministic and not flaky.',
  'Finish CI: ci.yml keeps push/PR/main lanes; cache vocab.db keyed by sha256 of data/sources.lock.json (actions/cache with hashFiles); golangci-lint + eslint; go test + vitest + tsc; docker buildx; smoke /healthz and /api/random; size gate <=60MB; on merge to main build/tag :sha and :main, Trivy scan fail on high CVEs, push GHCR, Playwright after push against the image using fixture db. Ensure permissions for GHCR. Add data-refresh.yml monthly schedule + workflow_dispatch: fetch/build full data, data checks (band row counts, no empty gloss, size delta), open PR with updated sources.lock.json and diff summary. Keep YAML valid. Make sure Unit/E2E tests never use the full download.',
  'Dockerfile: distroless nonroot, <=60MB, make docker works locally (use data/vocab.db from Data phase and cache-friendly CI path); adjust .dockerignore only as needed. make build must build frontend and copy to internal/static/dist then Go binary.',
  'Run make test, make build, make docker, and the E2E suite (e.g. make e2e or npm run e2e). Never skip/weaken tests. If something fails or blocks, report exact failure under blockers and status blocked. Report exact commands/results and files changed.',
].join(' ')

const verifyBase = [
  common,
  'PHASE 4 VERIFY - READ-ONLY. Do not modify any file in the repository. Do not run commands that write/update repository files (no make build/docker, no e2e that starts servers if avoidable; you may run read-only go test/tsc/vitest if useful). Do not edit docs/design/ or docs/wireframes/. Inspect the current implementation, tests, CI and docs. Return findings with concrete file path and line number (1-based; use 0 only if file-level), severity, issue, and suggested fix. Only report confirmed issues, not style preferences. Set status ok if review completed; filesChanged empty; sharedChangesNeeded empty; blockers empty unless review itself blocked.',
].join(' ')

const verifyDoDPrompt = verifyBase + ' ' + [
  'Check the AGENTS.md definition of done across the whole change: unit tests cover new behavior including failure/edge cases; E2E covers every user-facing flow; no test skipped/deleted/weakened (grep for .skip, .only, test.todo, t.Skip, xit, weakened assertions); make test/build/docker/e2e and CI workflows match the documented commands; docs/PLAN.md readiness (Fix will update it, note missing items); UI wireframes light/dark mobile/laptop keyboard coverage (coordinate with other verifiers, report gaps). Verify license and data review checkbox expectations: the 50-words-per-band user review must remain unticked. Report concrete gaps with file/line.',
].join(' ')

const verifyAPISecPrompt = verifyBase + ' ' + [
  'Check API, data and security: endpoints /api/random, /api/word/{slug}, /api/today, /api/word/{slug}/related, /healthz with exact cache headers, status codes, JSON contract, validation, rate limit on /api/* per IP; today determinism and UTC midnight cache; related limit/order; server read-only (no writes), no cookies/accounts/tracking/user data, no IP logging, safe static/SPA path handling; SQL queries/schema/indexes and sqlc; pipeline filtering/license/sources lock checksum/cache/validation/VACUUM ANALYZE/band cutoffs/score/related coverage; frequency list license clearly allows shipping and DATA-LICENSES.md accurate; fixture db used for unit/E2E never full download; Docker nonroot/distroless/size and CI security (permissions, Trivy, GHCR, cache keyed by sources.lock hash, monthly data-refresh PR). Report concrete findings with file/line.',
].join(' ')

const verifyUIPrompt = verifyBase + ' ' + [
  'Check web/src UI/CSS/behavior against docs/wireframes/Main.dc.html, Screen.dc.html, SaveSpec.dc.html, States.dc.html, History.dc.html, Mobile/Tablet/Laptop/Desktop.dc.html. Verify: light/dark tokens and contrast; breakpoints 0-767/768-1023/1024-1439/1440+ layouts, word sizes 36/48/52/64, 44px touch targets; DOM order; mobile bottom bar safe-area, nav behind menu, inline actions >=768, side panel >=1024 with today/related/shortcuts; keyboard shortcuts N/Space/1-3/H and hints only >=1024 fine pointers, focus/keyboard accessibility; reduced motion; six states incl loading, error retry, guess, history, empty history; save format v1 with band 1-3, wah:band, wah:theme, score once/count repeats, all four interactions including related counts for card left, page load records nothing; corrupt/blocked storage behavior, storage event, clear two-tap, backup key; share copies /w/{slug}; Wiktionary link on every card; licenses in footer and About. Report concrete findings with file/line.',
].join(' ')

const fixPrompt = (findingsJson) => [
  common,
  'PHASE 5 FIX. Goal: confirm and fix the verification findings, rerun every check, and update docs/PLAN.md.',
  'Verification findings (JSON): ' + findingsJson,
  'You may edit any project file except docs/design/ and docs/wireframes/; do not commit/push/deploy. Confirm each finding against code/tests; fix confirmed issues and add/adjust tests for fixes. Reject incorrect or unconfirmed findings and explain briefly in notes. Never skip, delete, or weaken tests.',
  'Rerun every check after fixes: make test, make build, make docker, and the E2E suite (make e2e or npm run e2e). Run lint if tools are installed; otherwise ensure CI lint configuration is valid. If an environment limitation blocks a check, report exact details.',
  'Update docs/PLAN.md: tick completed Phase 1-4 implementation checkboxes, record decisions/defaults and measured data facts (frequency license, band cutoffs/counts/DB size/related coverage, today band 2, bands 1-3 in save, related interaction rule, etc.). Add/leave an UNCHECKED checklist item for Review 50 random words per band (user review still pending; do not tick it and do not claim review done). Leave phases 5 alone. Report exact commands/results, files changed, rejected findings, and plan changes in notes.',
].join(' ')

const isBad = (r) => !r || r.status !== 'ok' || (Array.isArray(r.blockers) && r.blockers.length > 0)

async function runSafe(prompt, label, phaseName) {
  try {
    const result = await agent(prompt, { label, phase: phaseName, schema, agent: 'general' })
    return { label, result, error: null }
  } catch (e) {
    return { label, result: null, error: String(e && e.message ? e.message : e) }
  }
}

phase('Foundation')
await log('Foundation: shared contracts, store queries, fixture db, test harness')
const fRun = await runSafe(foundationPrompt, 'foundation', 'Foundation')
if (fRun.error || isBad(fRun.result)) {
  return { status: 'stopped', stage: 'Foundation', foundation: fRun, ...(fRun.error ? { error: fRun.error } : {}) }
}
const foundation = fRun.result
await log('Foundation complete: ' + foundation.filesChanged.length + ' files changed')

phase('Build')
await log('Build: Data, Backend, Frontend in parallel')
const buildRuns = await Promise.all([
  runSafe(dataPrompt, 'data', 'Build'),
  runSafe(backendPrompt, 'backend', 'Build'),
  runSafe(frontendPrompt, 'frontend', 'Build'),
])
const build = { data: buildRuns[0], backend: buildRuns[1], frontend: buildRuns[2] }
const buildBad = buildRuns.some((r) => r.error || isBad(r.result))
if (buildBad) {
  return { status: 'stopped', stage: 'Build', foundation, build }
}
const buildResults = {
  data: { sharedChangesNeeded: build.data.result.sharedChangesNeeded, notes: build.data.result.notes || '', filesChanged: build.data.result.filesChanged },
  backend: { sharedChangesNeeded: build.backend.result.sharedChangesNeeded, notes: build.backend.result.notes || '', filesChanged: build.backend.result.filesChanged },
  frontend: { sharedChangesNeeded: build.frontend.result.sharedChangesNeeded, notes: build.frontend.result.notes || '', filesChanged: build.frontend.result.filesChanged },
  foundation: { sharedChangesNeeded: foundation.sharedChangesNeeded, notes: foundation.notes || '' },
}
await log('Build complete; shared changes needed: ' + JSON.stringify(buildResults))

phase('Integrate')
await log('Integrate: connect tracks, E2E tests, CI, run all checks')
const iRun = await runSafe(integratePrompt(buildResults), 'integrate', 'Integrate')
if (iRun.error || isBad(iRun.result)) {
  return { status: 'stopped', stage: 'Integrate', foundation, build, integrate: iRun }
}
const integrate = iRun.result
await log('Integrate complete: ' + integrate.filesChanged.length + ' files changed')

phase('Verify')
await log('Verify: three read-only checks in parallel')
const verifyPrompts = [
  ['dod', verifyDoDPrompt],
  ['api-data-security', verifyAPISecPrompt],
  ['ui-wireframes', verifyUIPrompt],
]
const verifyRuns = await Promise.all(verifyPrompts.map(([label, prompt]) => runSafe(prompt, 'verify-' + label, 'Verify')))
const verify = {}
for (let i = 0; i < verifyRuns.length; i++) {
  verify[verifyPrompts[i][0]] = verifyRuns[i]
}
const allFindings = []
for (const [label, run] of Object.entries(verify)) {
  if (run.result && Array.isArray(run.result.findings)) {
    for (const f of run.result.findings) allFindings.push({ ...f, source: label })
  }
}
const anyVerify = Object.values(verify).some((r) => r.result && !r.error)
if (!anyVerify) {
  return { status: 'stopped', stage: 'Verify', foundation, build, integrate, verify }
}
await log('Verify complete: ' + allFindings.length + ' findings')

phase('Fix')
await log('Fix: confirm and fix findings, rerun checks, update docs/PLAN.md')
const xRun = await runSafe(fixPrompt(JSON.stringify(allFindings)), 'fix', 'Fix')
const fix = xRun.result
let status = 'completed'
let stopReason = null
if (xRun.error || !fix) {
  status = 'stopped'
  stopReason = xRun.error || 'Fix agent returned null'
} else if (isBad(fix)) {
  status = 'stopped'
  stopReason = 'Fix agent reported ' + fix.status + (fix.blockers && fix.blockers.length ? ': ' + fix.blockers.join('; ') : '')
}
await log('Workflow finished: ' + status)
return {
  status,
  ...(stopReason ? { stopReason } : {}),
  foundation,
  build,
  integrate,
  verify,
  findingsCount: allFindings.length,
  fix: xRun,
}
