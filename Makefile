.PHONY: build run test data web docker lint fixture e2e

build: web
	CGO_ENABLED=0 go build -o bin/server ./cmd/server

run: build data/vocab.db
	./bin/server

test: web/node_modules
	go vet ./...
	go test ./...
	cd web && npx --no-install tsc --noEmit
	cd web && npx --no-install vitest run

data:
	go run ./cmd/builddata

# Everything that decides the contents of vocab.db. Keep in step with the cache
# key in .github/workflows/ci.yml and data-refresh.yml.
DATA_INPUTS := data/sources.lock.json go.sum internal/store/schema.sql \
	$(filter-out %_test.go,$(wildcard internal/pipeline/*.go internal/leak/*.go internal/store/*.go cmd/builddata/*.go))

data/vocab.db: $(DATA_INPUTS)
	$(MAKE) data

lint: web/node_modules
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
