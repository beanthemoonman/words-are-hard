// Package httpapi exposes the word card API and embedded SPA over net/http.
package httpapi

import (
	"database/sql"
	"encoding/json"
	"errors"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"strconv"
	"strings"
	"time"

	"words-are-hard/internal/api"
	"words-are-hard/internal/service"
)

// Config configures the server handler.
type Config struct {
	Service   *service.Service
	Dist      fs.FS
	Version   string
	DataBuild string
	// RateLimit is nil to disable rate limiting, as unit tests do.
	RateLimit *RateLimitConfig
}

type server struct {
	cfg     Config
	mux     *http.ServeMux
	limiter *rateLimiter
}

// New returns the handler for the API, /healthz and the SPA.
func New(cfg Config) http.Handler {
	s := &server{cfg: cfg, mux: http.NewServeMux()}
	if cfg.RateLimit != nil {
		s.limiter = newRateLimiter(*cfg.RateLimit, cfg.Service.Now)
	}
	s.mux.HandleFunc("/api/random", s.handleRandom)
	s.mux.HandleFunc("/api/today", s.handleToday)
	s.mux.HandleFunc("/api/word/{slug}/related", s.handleRelated)
	s.mux.HandleFunc("/api/word/{slug}", s.handleWord)
	s.mux.HandleFunc("/api/", s.handleAPINotFound)
	s.mux.HandleFunc("/api", s.handleAPINotFound)
	s.mux.HandleFunc("/healthz", s.handleHealthz)
	s.mux.HandleFunc("/", s.handleSPA)
	return s
}

func (s *server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	isAPI := strings.HasPrefix(r.URL.Path, "/api/") || r.URL.Path == "/api"
	if isAPI && s.limiter != nil {
		if ok, retry := s.limiter.allow(clientIP(r)); !ok {
			w.Header().Set("Retry-After", strconv.Itoa(int(retry/time.Second)))
			writeError(w, http.StatusTooManyRequests, "rate limit exceeded")
			return
		}
	}
	s.mux.ServeHTTP(w, r)
}

func (s *server) handleRandom(w http.ResponseWriter, r *http.Request) {
	if !requireGET(w, r) {
		return
	}
	band := api.BandRare
	if vals, ok := r.URL.Query()["band"]; ok {
		if len(vals) != 1 {
			writeError(w, http.StatusBadRequest, "invalid band")
			return
		}
		n, err := strconv.Atoi(vals[0])
		if err != nil || n < api.BandUncommon || n > api.BandObscure {
			writeError(w, http.StatusBadRequest, "invalid band")
			return
		}
		band = n
	}
	card, err := s.cfg.Service.Random(r.Context(), band)
	if err != nil {
		s.writeServiceError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, card)
}

func (s *server) handleWord(w http.ResponseWriter, r *http.Request) {
	if !requireGET(w, r) {
		return
	}
	card, err := s.cfg.Service.Word(r.Context(), r.PathValue("slug"))
	if err != nil {
		s.writeServiceError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=86400")
	writeJSON(w, http.StatusOK, card)
}

func (s *server) handleToday(w http.ResponseWriter, r *http.Request) {
	if !requireGET(w, r) {
		return
	}
	now := s.cfg.Service.Now()
	card, err := s.cfg.Service.TodayAt(r.Context(), now)
	if err != nil {
		s.writeServiceError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "public, max-age="+strconv.Itoa(untilNextUTCMidnight(now)))
	writeJSON(w, http.StatusOK, card)
}

func (s *server) handleRelated(w http.ResponseWriter, r *http.Request) {
	if !requireGET(w, r) {
		return
	}
	related, err := s.cfg.Service.Related(r.Context(), r.PathValue("slug"))
	if err != nil {
		s.writeServiceError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=86400")
	writeJSON(w, http.StatusOK, related)
}

func (s *server) handleAPINotFound(w http.ResponseWriter, r *http.Request) {
	if !requireGET(w, r) {
		return
	}
	writeError(w, http.StatusNotFound, "not found")
}

func (s *server) handleHealthz(w http.ResponseWriter, r *http.Request) {
	if !requireGET(w, r) {
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, map[string]string{
		"version":   s.cfg.Version,
		"dataBuild": s.cfg.DataBuild,
	})
}

func (s *server) handleSPA(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	// Client-side routes such as /w/lacuna are not files: serve the SPA shell.
	name := strings.TrimPrefix(r.URL.Path, "/")
	if info, err := fs.Stat(s.cfg.Dist, name); err != nil || info.IsDir() {
		name = "index.html"
	}
	http.ServeFileFS(w, r, s.cfg.Dist, name)
}

func (s *server) writeServiceError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, service.ErrNotFound):
		writeError(w, http.StatusNotFound, "not found")
	case errors.Is(err, service.ErrInvalidBand):
		writeError(w, http.StatusBadRequest, "invalid band")
	case errors.Is(err, sql.ErrNoRows):
		writeError(w, http.StatusNotFound, "not found")
	default:
		slog.Error("api request failed", "err", err)
		writeError(w, http.StatusInternalServerError, "internal error")
	}
}

func requireGET(w http.ResponseWriter, r *http.Request) bool {
	if r.Method == http.MethodGet {
		return true
	}
	w.Header().Set("Allow", http.MethodGet)
	writeError(w, http.StatusMethodNotAllowed, "method not allowed")
	return false
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, message string) {
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, status, api.ErrorResponse{Error: message})
}

func clientIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err == nil {
		return host
	}
	return r.RemoteAddr
}

func untilNextUTCMidnight(now time.Time) int {
	utc := now.UTC()
	next := time.Date(utc.Year(), utc.Month(), utc.Day()+1, 0, 0, 0, 0, time.UTC)
	remaining := next.Sub(utc)
	secs := int(remaining / time.Second)
	if remaining%time.Second != 0 {
		secs++
	}
	if secs < 1 {
		secs = 1
	}
	return secs
}
