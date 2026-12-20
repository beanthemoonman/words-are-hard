# AGENTS.md

**words are hard** is a free vocabulary app that shows fluent English speakers
random uncommon words. A Go server embeds a React app and reads a SQLite file
built offline from open dictionary data. There are no accounts; history and
score stay in the browser.

Read [docs/PLAN.md](docs/PLAN.md) before starting work. It has the phases, the
API, the save format and the open questions.

## Layout

```
words-are-hard/
├── cmd/
│   ├── server/            HTTP routes, opens vocab.db
│   └── builddata/         offline: dictionary sources -> vocab.db
├── internal/
│   ├── store/             schema.sql, create and read the database
│   └── static/            embeds the frontend (dist/ is generated)
├── web/
│   ├── src/               React + TypeScript app
│   └── e2e/               Playwright specs (not created yet)
├── data/
│   ├── sources.lock.json  source URLs and checksums
│   └── vocab.db           generated
├── docs/
│   ├── PLAN.md            what to build, in what order
│   ├── design/            original design page (do not edit)
│   └── wireframes/        original wireframes (do not edit)
├── .github/workflows/     CI
├── Dockerfile
└── Makefile
```

## Commands

```sh
make run      # build and serve on :8080
make test     # go vet, go test, tsc
make build    # frontend + server binary
make docker   # container image
```

## Rules

- The server never writes. `vocab.db` is opened read-only, and heavy work belongs
  in `builddata`.
- No accounts, cookies, tracking or user data sent to the server.
- Prefer the standard library. A new dependency needs a reason in the PR.
- Never edit or commit generated files: `internal/static/dist/`, `web/dist/`,
  `data/vocab.db`.
- If the plan and the code disagree, ask or update the plan. Do not guess.

## Definition of done

A change is done only when all of these are true:

- [ ] **Unit tests** cover the new behavior, including a failure or edge case. A
      bug fix starts with a test that fails without it. Go tests sit beside the
      code as `_test.go`; frontend tests use Vitest as `*.test.ts(x)`.
- [ ] **E2E tests** cover every user-facing flow added or changed. They use
      Playwright in `web/e2e/` and run against the real server, not mocks.
- [ ] `make test`, `make build` and the E2E suite pass locally and in CI.
- [ ] No test was skipped, deleted or weakened to get there.
- [ ] UI changes match the wireframes in light and dark, at mobile and laptop
      widths, and work by keyboard.
- [ ] `docs/PLAN.md` is updated: boxes ticked, decisions recorded.

Changes with no behavior, such as docs or comments, need no new tests.

**Not set up yet:** Vitest and Playwright. The first change that needs one adds
it, along with `make` targets and a CI step. A missing harness is not a reason to
skip the tests.

When reporting work as done, say which tests you added and what you ran. If
something was not tested, say so.
