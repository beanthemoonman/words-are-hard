// Command server serves the API and the embedded frontend from a read-only vocab.db.
package main

import (
	"database/sql"
	"flag"
	"io/fs"
	"log/slog"
	"net/http"
	"os"
	"time"

	"words-are-hard/internal/httpapi"
	"words-are-hard/internal/service"
	"words-are-hard/internal/static"
	"words-are-hard/internal/store"
)

var version = "dev" // set with -ldflags "-X main.version=..."

var apiRateLimit = httpapi.RateLimitConfig{Limit: 5, Burst: 30}

func main() {
	addr := flag.String("addr", ":8080", "listen address")
	dsn := flag.String("db", "file:data/vocab.db?mode=ro&immutable=1", "SQLite DSN")
	rateBurst := flag.Int("rate-burst", apiRateLimit.Burst, "API rate limit token bucket burst")
	flag.Parse()
	apiRateLimit.Burst = *rateBurst
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil)))

	if err := run(*addr, *dsn); err != nil {
		slog.Error("server stopped", "err", err)
		os.Exit(1)
	}
}

func run(addr, dsn string) error {
	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return err
	}
	defer func() { _ = db.Close() }()
	// The file never changes while we run, so read the id once and fail fast.
	dataBuild, err := store.DataBuild(db)
	if err != nil {
		return err
	}

	handler, err := newHandler(db, dataBuild, static.Dist())
	if err != nil {
		return err
	}
	slog.Info("listening", "addr", addr, "version", version, "dataBuild", dataBuild)
	srv := &http.Server{
		Addr:              addr,
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
		WriteTimeout:      10 * time.Second,
		IdleTimeout:       time.Minute,
	}
	return srv.ListenAndServe()
}

func newHandler(db *sql.DB, dataBuild string, dist fs.FS) (http.Handler, error) {
	cfg := httpapi.Config{
		Service:   service.New(store.New(db)),
		Dist:      dist,
		Version:   version,
		DataBuild: dataBuild,
	}
	rate := apiRateLimit
	cfg.RateLimit = &rate
	return httpapi.New(cfg)
}
