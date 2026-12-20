package main

import (
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"

	"words-are-hard/internal/store"
)

func TestRoutes(t *testing.T) {
	db, err := store.Create(filepath.Join(t.TempDir(), "vocab.db"), "test-build")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	id, err := store.DataBuild(db)
	if err != nil {
		t.Fatal(err)
	}
	h := routes(id, fstest.MapFS{
		"index.html":    {Data: []byte("shell")},
		"assets/app.js": {Data: []byte("script")},
	})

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
		{"/api/nope", 404, ""},
	} {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest("GET", tc.path, nil))
		if rec.Code != tc.code || !strings.Contains(rec.Body.String(), tc.body) {
			t.Errorf("GET %s = %d %q, want %d containing %q", tc.path, rec.Code, rec.Body, tc.code, tc.body)
		}
	}
}
