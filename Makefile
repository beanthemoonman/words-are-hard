.PHONY: build run test data web docker

build: web
	CGO_ENABLED=0 go build -o bin/server ./cmd/server

run: build data/vocab.db
	./bin/server

test:
	go vet ./...
	go test ./...
	cd web && npx tsc --noEmit

data:
	go run ./cmd/builddata

data/vocab.db:
	$(MAKE) data

web: web/node_modules
	cd web && npm run build
	find internal/static/dist -mindepth 1 ! -name .gitkeep -delete
	cp -r web/dist/. internal/static/dist/

web/node_modules: web/package-lock.json
	cd web && npm ci
	touch $@

docker:
	docker build -t words-are-hard .
