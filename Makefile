.PHONY: build run test data web docker lint fixture e2e

build: web
	CGO_ENABLED=0 go build -o bin/server ./cmd/server

run: build data/vocab.db
	./bin/server

test:
	go vet ./...
	go test ./...
	cd web && npx tsc --noEmit
	cd web && npx vitest run

data:
	go run ./cmd/builddata

data/vocab.db: data/sources.lock.json
	$(MAKE) data

lint:
	go vet ./...
	cd web && npm run lint

fixture:
	go run ./cmd/fixturedb -out data/fixture.db

web: web/node_modules
	cd web && npm run build
	find internal/static/dist -mindepth 1 ! -name .gitkeep -delete
	cp -r web/dist/. internal/static/dist/

web/node_modules: web/package-lock.json
	cd web && npm ci
	touch $@

e2e: fixture web
	cd web && npx playwright test

docker: data/vocab.db
	docker build -t words-are-hard .
