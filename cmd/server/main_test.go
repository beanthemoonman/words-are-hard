package main

import (
	"encoding/json"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"

	"words-are-hard/internal/api"
	"words-are-hard/internal/fixture"
	"words-are-hard/internal/store"
)

func TestRoutes(t *testing.T) {
	db, err := store.Create(filepath.Join(t.TempDir(), "vocab.db"), "test-build")
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close() }()
	id, err := store.DataBuild(db)
	if err != nil {
		t.Fatal(err)
	}
	h, err := newHandler(db, id, fstest.MapFS{
		"index.html":    {Data: []byte("shell")},
		"assets/app.js": {Data: []byte("script")},
	})
	if err != nil {
		t.Fatal(err)
	}

	for _, tc := range []struct {
		path string
		code int
		body string
	}{
		{"/healthz", 200, `"dataBuild":"test-build"`},
		{"/", 200, "shell"},
		{"/w/lacuna", 200, "shell"},
		{"/assets", 200, "shell"},
		{"/assets/app.js", 200, "script"},
		{"/api/nope", 404, "not found"},
	} {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest("GET", tc.path, nil))
		if rec.Code != tc.code || !strings.Contains(rec.Body.String(), tc.body) {
			t.Errorf("GET %s = %d %q, want %d containing %q", tc.path, rec.Code, rec.Body, tc.code, tc.body)
		}
	}
}

func TestRoutesServeCardsFromFixture(t *testing.T) {
	db, err := fixture.Create(filepath.Join(t.TempDir(), "vocab.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close() }()
	h, err := newHandler(db, fixture.DataBuild, fstest.MapFS{
		"index.html": {Data: []byte("shell")},
	})
	if err != nil {
		t.Fatal(err)
	}

	for _, path := range []string{"/api/random?band=2", "/api/word/lacuna", "/api/today", "/api/word/lacuna/related"} {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest("GET", path, nil))
		if rec.Code != 200 {
			t.Fatalf("GET %s = %d %q", path, rec.Code, rec.Body)
		}
		if ct := rec.Header().Get("Content-Type"); ct != "application/json" {
			t.Errorf("GET %s Content-Type = %q", path, ct)
		}
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest("GET", "/api/word/lacuna", nil))
	var card api.Card
	if err := json.Unmarshal(rec.Body.Bytes(), &card); err != nil {
		t.Fatal(err)
	}
	if card.Slug != "lacuna" || card.DataBuild != fixture.DataBuild {
		t.Errorf("card = %+v", card)
	}
}
