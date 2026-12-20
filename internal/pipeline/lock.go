// Package pipeline builds vocab.db from open dictionary sources.
package pipeline

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"strings"
	"time"
)

// Source pins one downloaded input file by URL and checksum.
type Source struct {
	Name   string `json:"name"`
	URL    string `json:"url"`
	SHA256 string `json:"sha256"`
}

// Lock is the contents of data/sources.lock.json.
type Lock struct {
	Sources []Source `json:"sources"`
}

// ParseLock reads and validates a sources lock file.
func ParseLock(data []byte) (*Lock, error) {
	var lock Lock
	if err := json.Unmarshal(data, &lock); err != nil {
		return nil, fmt.Errorf("parse source lock: %w", err)
	}
	seen := make(map[string]bool, len(lock.Sources))
	for i, src := range lock.Sources {
		if src.Name == "" || src.URL == "" || src.SHA256 == "" {
			return nil, fmt.Errorf("source %d: name, url and sha256 are required", i)
		}
		if seen[src.Name] {
			return nil, fmt.Errorf("duplicate source %q", src.Name)
		}
		seen[src.Name] = true
		if _, err := hex.DecodeString(src.SHA256); err != nil || len(src.SHA256) != 64 {
			return nil, fmt.Errorf("source %q: sha256 must be 64 hex characters", src.Name)
		}
		if _, err := url.ParseRequestURI(src.URL); err != nil {
			return nil, fmt.Errorf("source %q: bad url: %w", src.Name, err)
		}
	}
	return &lock, nil
}

// Source returns the named source.
func (l *Lock) Source(name string) (Source, error) {
	for _, src := range l.Sources {
		if src.Name == name {
			return src, nil
		}
	}
	return Source{}, fmt.Errorf("source %q missing from lock file", name)
}

// EnsureSource returns the path of the cached, checksum-verified source file.
// A valid cached file is reused; a missing or corrupt one is downloaded.
func EnsureSource(rawDir string, src Source) (string, error) {
	if len(src.SHA256) != 64 {
		return "", fmt.Errorf("source %q: invalid sha256", src.Name)
	}
	if _, err := hex.DecodeString(src.SHA256); err != nil {
		return "", fmt.Errorf("source %q: invalid sha256: %w", src.Name, err)
	}
	base := path.Base(src.URL)
	if base == "" || base == "." || base == "/" {
		return "", fmt.Errorf("source %q: URL has no filename", src.Name)
	}
	if err := os.MkdirAll(rawDir, 0o755); err != nil {
		return "", err
	}
	dst := filepath.Join(rawDir, base)
	if ok, err := fileMatches(dst, src.SHA256); err == nil && ok {
		return dst, nil
	}

	client := &http.Client{Timeout: 30 * time.Minute}
	resp, err := client.Get(src.URL)
	if err != nil {
		return "", fmt.Errorf("download %s: %w", src.Name, err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("download %s: unexpected status %s", src.Name, resp.Status)
	}

	tmp, err := os.CreateTemp(rawDir, base+".*.tmp")
	if err != nil {
		return "", err
	}
	tmpName := tmp.Name()
	defer func() { _ = os.Remove(tmpName) }()
	h := sha256.New()
	if _, err := io.Copy(io.MultiWriter(tmp, h), resp.Body); err != nil {
		_ = tmp.Close()
		return "", fmt.Errorf("download %s: %w", src.Name, err)
	}
	if err := tmp.Close(); err != nil {
		return "", err
	}
	if got := hex.EncodeToString(h.Sum(nil)); !strings.EqualFold(got, src.SHA256) {
		return "", fmt.Errorf("download %s: sha256 %s, want %s", src.Name, got, src.SHA256)
	}
	if err := os.Rename(tmpName, dst); err != nil {
		return "", err
	}
	return dst, nil
}

func fileMatches(name, want string) (bool, error) {
	f, err := os.Open(name)
	if err != nil {
		return false, err
	}
	defer func() { _ = f.Close() }()
	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return false, err
	}
	return strings.EqualFold(hex.EncodeToString(h.Sum(nil)), want), nil
}
