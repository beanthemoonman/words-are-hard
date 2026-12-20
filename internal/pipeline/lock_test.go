package pipeline_test

import (
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"

	"words-are-hard/internal/pipeline"
)

func TestParseLock(t *testing.T) {
	sha := sha256.Sum256([]byte("x"))
	good := []byte(`{"sources":[{"name":"a","url":"https://example.com/a.gz","sha256":"` + hex.EncodeToString(sha[:]) + `"}]}`)
	lock, err := pipeline.ParseLock(good)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := lock.Source("a"); err != nil {
		t.Errorf("Source(a): %v", err)
	}
	if _, err := lock.Source("b"); err == nil {
		t.Error("expected missing source error")
	}
	for name, bad := range map[string]string{
		"json":      "not json",
		"missing":   `{"sources":[{"name":"a","url":"https://example.com/a","sha256":""}]}`,
		"bad sha":   `{"sources":[{"name":"a","url":"https://example.com/a","sha256":"xyz"}]}`,
		"duplicate": `{"sources":[{"name":"a","url":"https://example.com/a","sha256":"` + hex.EncodeToString(sha[:]) + `"},{"name":"a","url":"https://example.com/b","sha256":"` + hex.EncodeToString(sha[:]) + `"}]}`,
		"bad url":   `{"sources":[{"name":"a","url":"://bad","sha256":"` + hex.EncodeToString(sha[:]) + `"}]}`,
	} {
		if _, err := pipeline.ParseLock([]byte(bad)); err == nil {
			t.Errorf("%s: expected error", name)
		}
	}
}

func TestEnsureSourceCachesAndVerifies(t *testing.T) {
	payload := []byte("Word\tFREQcount\nfoo\t1\n")
	sum := sha256.Sum256(payload)
	var hits atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		if _, err := w.Write(payload); err != nil {
			t.Errorf("write payload: %v", err)
		}
	}))
	defer srv.Close()
	rawDir := t.TempDir()
	src := pipeline.Source{
		Name:   "subtlex",
		URL:    srv.URL + "/words.tsv",
		SHA256: hex.EncodeToString(sum[:]),
	}

	path, err := pipeline.EnsureSource(rawDir, src)
	if err != nil {
		t.Fatal(err)
	}
	if path != filepath.Join(rawDir, "words.tsv") {
		t.Errorf("path = %q", path)
	}
	if hits.Load() != 1 {
		t.Errorf("hits = %d, want 1", hits.Load())
	}
	if _, err := pipeline.EnsureSource(rawDir, src); err != nil {
		t.Fatal(err)
	}
	if hits.Load() != 1 {
		t.Errorf("cached source was downloaded again, hits = %d", hits.Load())
	}

	// Corrupt cache is replaced.
	if err := os.WriteFile(path, []byte("corrupt"), 0o644); err != nil {
		t.Fatal(err)
	}
	if _, err := pipeline.EnsureSource(rawDir, src); err != nil {
		t.Fatal(err)
	}
	if hits.Load() != 2 {
		t.Errorf("corrupt cache not refetched, hits = %d", hits.Load())
	}

	// A checksum mismatch on download fails and leaves no invalid file.
	bad := src
	bad.SHA256 = hex.EncodeToString(make([]byte, 32))
	badPath := filepath.Join(rawDir, "other.tsv")
	bad.URL = srv.URL + "/other.tsv"
	if _, err := pipeline.EnsureSource(rawDir, bad); err == nil {
		t.Fatal("expected checksum mismatch error")
	}
	if _, err := os.Stat(badPath); !os.IsNotExist(err) {
		t.Errorf("mismatched download left file behind: %v", err)
	}
}
