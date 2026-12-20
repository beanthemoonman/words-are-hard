# words are hard

A free vocabulary web app for fluent English speakers. It shows random uncommon
words, needs no login, and keeps your history and score in your own browser.

One Go binary embeds the React build and reads a SQLite file that is baked into
the image at build time. There are no accounts, cookies or tracking.

## Run it

Needs Go 1.27+ and Node 22+.

```sh
make run      # build everything, serve on http://localhost:8080
make test     # go vet, go test, tsc, vitest
make lint     # go vet, eslint (CI also runs golangci-lint)
make data     # rebuild data/vocab.db from the pinned sources
make fixture  # build the small fixture database for tests
make e2e      # build the app and run Playwright against the fixture db
make docker   # build the container image from data/vocab.db
```

For frontend work, keep the server running and start `npm run dev` in `web/`.
Vite proxies `/api` to port 8080.

## Docs

- [docs/PLAN.md](docs/PLAN.md): what gets built, in what order, and what is undecided
- [docs/design/](docs/design/vocab-app-design.html): the original design page, unmodified
- [docs/wireframes/](docs/wireframes/): the original wireframes, unmodified
- [DATA-LICENSES.md](DATA-LICENSES.md): data source licenses and attribution

## License

The code is [Beerware](LICENSE). The dictionary data has its own licenses, listed
in [DATA-LICENSES.md](DATA-LICENSES.md).

## Viewing the wireframes

The wireframes load each other over HTTP, so serve the folder rather than
opening the files directly:

```sh
python3 -m http.server -d docs/wireframes 8000
# then open http://localhost:8000/Main.dc.html
```

`support.js` in that folder is the Claude Design runtime they need to render. It
is not part of the app.
