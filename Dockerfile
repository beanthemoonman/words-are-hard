# syntax=docker/dockerfile:1
FROM node:22-alpine AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ .
RUN npm run build

FROM golang:1.27-alpine AS gobase
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .

FROM gobase AS data
RUN mkdir /out && go run ./cmd/builddata -lock data/sources.lock.json -out /out/vocab.db

FROM gobase AS api
ARG VERSION=dev
COPY --from=web /web/dist ./internal/static/dist
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w -X main.version=${VERSION}" -o /out/app ./cmd/server

# Data layer first, so code-only releases reuse it.
FROM gcr.io/distroless/static:nonroot
COPY --from=data /out/vocab.db /data/vocab.db
COPY --from=api /out/app /app
EXPOSE 8080
USER nonroot
ENTRYPOINT ["/app", "-db", "file:/data/vocab.db?mode=ro&immutable=1"]
