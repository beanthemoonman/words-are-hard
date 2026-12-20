package httpapi

import (
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"fmt"
	"io/fs"
	"mime"
	"net/http"
	"path"
	"strings"
	"time"
)

// asset is one frontend file, held in memory because the embedded copy has no
// modification time to validate a browser cache against.
type asset struct {
	body, gz    []byte // gz is nil when compression does not help
	contentType string
	etag        string
}

func loadAssets(dist fs.FS) (map[string]asset, error) {
	assets := make(map[string]asset)
	err := fs.WalkDir(dist, ".", func(name string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		body, err := fs.ReadFile(dist, name)
		if err != nil {
			return err
		}
		a := asset{
			body:        body,
			contentType: mime.TypeByExtension(path.Ext(name)),
			etag:        fmt.Sprintf("%.16x", sha256.Sum256(body)),
		}
		if a.contentType == "" {
			a.contentType = http.DetectContentType(body)
		}
		var buf bytes.Buffer
		zw := gzip.NewWriter(&buf)
		if _, err := zw.Write(body); err != nil {
			return err
		}
		if err := zw.Close(); err != nil {
			return err
		}
		if buf.Len() < len(body) {
			a.gz = buf.Bytes()
		}
		assets[name] = a
		return nil
	})
	return assets, err
}

func (s *server) handleSPA(w http.ResponseWriter, r *http.Request) {
	if !requireGET(w, r) {
		return
	}
	name := strings.TrimPrefix(r.URL.Path, "/")
	a, ok := s.assets[name]
	if !ok {
		// A build file that is gone must not answer with HTML: the browser would
		// try to run it, and a CDN could cache it under the script's URL.
		if strings.HasPrefix(name, "assets/") {
			writeError(w, http.StatusNotFound, "not found")
			return
		}
		// Client-side routes such as /w/lacuna are not files: serve the SPA shell.
		if a, ok = s.assets["index.html"]; !ok {
			writeError(w, http.StatusNotFound, "frontend not built")
			return
		}
	}

	h := w.Header()
	h.Set("Content-Type", a.contentType)
	h.Set("Vary", "Accept-Encoding")
	if strings.HasPrefix(name, "assets/") {
		h.Set("Cache-Control", "public, max-age=31536000, immutable") // names carry a content hash
	} else {
		h.Set("Cache-Control", "no-cache")
	}
	body, etag := a.body, a.etag
	if a.gz != nil && acceptsGzip(r) {
		h.Set("Content-Encoding", "gzip")
		body, etag = a.gz, a.etag+"-gz"
	}
	h.Set("ETag", `"`+etag+`"`)
	http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(body))
}

func acceptsGzip(r *http.Request) bool {
	for _, part := range strings.Split(r.Header.Get("Accept-Encoding"), ",") {
		coding, params, _ := strings.Cut(part, ";")
		if strings.EqualFold(strings.TrimSpace(coding), "gzip") {
			q := strings.ReplaceAll(params, " ", "")
			return !strings.HasPrefix(q, "q=0") || strings.Trim(q, "q=0.") != ""
		}
	}
	return false
}
