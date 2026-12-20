// Command server serves the API and the embedded frontend from a read-only vocab.db.
package main

import (
	"database/sql"
	"encoding/json"
	"flag"
	"io/fs"
	"log/slog"
	"net/http"
	"os"
	"strings"
	"time"

	"words-are-hard/internal/static"
	"words-are-hard/internal/store"
)

var version = "dev" // set with -ldflags "-X main.version=..."

func main() {
	addr := flag.String("addr", ":8080", "listen address")
	dsn := flag.String("db", "file:data/vocab.db?mode=ro&immutable=1", "SQLite DSN")
	flag.Parse()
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
	defer db.Close()
	// The file never changes while we run, so read the id once and fail fast.
	dataBuild, err := store.DataBuild(db)
	if err != nil {
		return err
	}

	slog.Info("listening", "addr", addr, "version", version, "dataBuild", dataBuild)
	srv := &http.Server{
		Addr:              addr,
		Handler:           routes(dataBuild, static.Dist()),
		ReadHeaderTimeout: 5 * time.Second,
		WriteTimeout:      10 * time.Second,
		IdleTimeout:       time.Minute,
	}
	return srv.ListenAndServe()
}

func routes(dataBuild string, dist fs.FS) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		json.NewEncoder(w).Encode(map[string]string{"version": version, "dataBuild": dataBuild})
	})
	mux.Handle("GET /api/", http.NotFoundHandler()) // unknown API paths must not get the SPA
	mux.HandleFunc("GET /", func(w http.ResponseWriter, r *http.Request) {
		// Client-side routes such as /w/lacuna are not files: serve the SPA shell.
		name := strings.TrimPrefix(r.URL.Path, "/")
		if info, err := fs.Stat(dist, name); err != nil || info.IsDir() {
			name = "index.html"
		}
		http.ServeFileFS(w, r, dist, name)
	})
	return mux
}
