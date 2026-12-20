# syntax=docker/dockerfile:1
FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ .
RUN npm run build

FROM golang:1.27-alpine@sha256:8a75a689dd0c842764e6df05ff6d8a06fd2c2824f3668352f747bef28e6b39fa AS gobase
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download

# The database is built by cmd/builddata (or restored from CI cache) before docker build.
FROM scratch AS data
COPY data/vocab.db /out/vocab.db

FROM gobase AS api
ARG VERSION=dev
COPY cmd ./cmd
COPY internal ./internal
COPY --from=web /web/dist ./internal/static/dist
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w -X main.version=${VERSION}" -o /out/app ./cmd/server

# Data layer first, so code-only releases reuse it.
FROM gcr.io/distroless/static:nonroot@sha256:8ce6dd87e9823c5b48dcfb2c8604714ccb351ce59607327bcc4957448da279b5
COPY --from=data /out/vocab.db /data/vocab.db
COPY DATA-LICENSES.md /DATA-LICENSES.md
COPY --from=api /out/app /app
EXPOSE 8080
USER nonroot
ENTRYPOINT ["/app"]
CMD ["-addr", ":8080", "-db", "file:/data/vocab.db?mode=ro&immutable=1"]
