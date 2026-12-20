# words are hard

A free vocabulary web app for fluent English speakers. It shows random uncommon
words, needs no login, and keeps your history and score in your own browser.

One Go binary embeds the React build and reads a SQLite file that is baked into
the image at build time.

**Status:** skeleton. The server, frontend shell, empty database and image all
build and run. There are no words yet. See [docs/PLAN.md](docs/PLAN.md).

## Run it

Needs Go 1.27+ and Node 22+.

```sh
make run      # build everything, serve on http://localhost:8080
make test     # go vet, go test, tsc
make data     # rebuild data/vocab.db
make docker   # build the container image
```

For frontend work, keep the server running and start `npm run dev` in `web/`.
Vite proxies `/api` to port 8080.

## Docs

- [docs/PLAN.md](docs/PLAN.md): what gets built, in what order, and what is undecided
- [docs/design/](docs/design/vocab-app-design.html): the original design page, unmodified
- [docs/wireframes/](docs/wireframes/): the original wireframes, unmodified

The wireframes load each other over HTTP, so serve the folder rather than
opening the files directly:

```sh
python3 -m http.server -d docs/wireframes 8000
# then open http://localhost:8000/Main.dc.html
```

`support.js` in that folder is the Claude Design runtime they need to render. It
is not part of the app.
